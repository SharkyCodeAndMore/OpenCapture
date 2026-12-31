const { app, BrowserWindow, ipcMain, shell, session, powerSaveBlocker, dialog, safeStorage, net, Notification } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');
const { Worker } = require('worker_threads');
const { DiscordPresence } = require('./discord');
const I18N = require('./i18n');
const { ThemeStore, sharedFolder } = require('./themes');
const { PresetImages } = require('./presetimages');
const t = I18N.t;

// The test app (npm run dist:test) is a separate app: its own name, settings and files, and no updates.
const { testBuild: TEST = '' } = require('../package.json');
const APP_NAME = TEST || 'OpenCapture';
const OLD_NAME = 'Switch Viewer';
const SELFTEST = process.env.SV_SELFTEST || '';
const SELFTEST_WINDOWS = Number(process.env.SV_WINDOWS || 1);

// Audio without a prior click, and no throttling when the app loses focus.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
if (['fake', 'gallery', 'editor', 'tutorial', 'about', 'banner', 'updated', 'shots', 'disconnect', 'crash', 'close', 'hold'].includes(SELFTEST)) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream', `fps=${Number(process.env.SV_FAKE_FPS || 20)}`);
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
}

// The automated test uses its own profile so it can run while the app is open.
if (SELFTEST) app.setPath('userData', path.join(app.getPath('temp'), 'opencapture-selftest'));

// Installed from Microsoft Store: Windows gives the app its ID, and the Store updates it.
const STORE = !!process.windowsStore || (!!SELFTEST && !!process.env.SV_STORE);

// Same ID as the installer shortcut, so the taskbar uses the OpenCapture icon.
if (process.platform !== 'win32') migrateFromOldName();
else if (!STORE) app.setAppUserModelId(TEST ? 'local.ocetest.app' : 'local.switchviewer.app');

// The app used to be called "Switch Viewer": the first time, its settings and saved files are brought over.
function migrateFromOldName() {
  try {
    const oldData = path.join(app.getPath('appData'), OLD_NAME);
    const newData = app.getPath('userData');
    if (!fs.existsSync(newData) && fs.existsSync(oldData)) fs.cpSync(oldData, newData, { recursive: true });
  } catch (err) { console.error('Could not migrate the settings:', err.message); }
  try {
    const oldOut = path.join(app.getPath('videos'), OLD_NAME);
    const newOut = path.join(app.getPath('videos'), APP_NAME);
    if (!process.env.SV_OUT && fs.existsSync(oldOut)) {
      if (!fs.existsSync(newOut)) {
        try { fs.renameSync(oldOut, newOut); return; } catch {}
      }
      // The folder is in use (for example open in File Explorer): move the files one by one.
      moveContents(oldOut, newOut);
    }
  } catch (err) { console.error('Could not move the files folder:', err.message); }
}

function moveContents(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const item of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, item.name), dst = path.join(to, item.name);
    if (item.isDirectory()) moveContents(src, dst);
    else if (!fs.existsSync(dst)) fs.renameSync(src, dst);
  }
  try { fs.rmdirSync(from); } catch {}
}

// Each window takes a number (1, 2, 3...) with its own settings and its own capture card.
const windows = new Map(); // webContents.id -> { win, slot, deviceId }
const openFiles = new Map();
let nextFileId = 1;

function outputRoot() {
  return process.env.SV_OUT || path.join(app.getPath('videos'), APP_NAME);
}

function safeName(name) {
  return String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
}

function targetPath(folder, name) {
  const dir = path.join(outputRoot(), safeName(folder));
  fs.mkdirSync(dir, { recursive: true });
  // Two files in the same second don't overwrite each other: the second gets (2), (3)...
  const clean = safeName(name);
  const ext = path.extname(clean), base = clean.slice(0, clean.length - ext.length);
  let file = path.join(dir, clean);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${base} (${n})${ext}`);
  return file;
}

function entryOf(e) { return windows.get(e.sender.id); }

function notifyOthers(exceptId) {
  for (const [id, entry] of windows) {
    if (id !== exceptId && !entry.win.isDestroyed()) entry.win.webContents.send('devices-changed');
  }
}

function createWindow() {
  const used = new Set([...windows.values()].map((w) => w.slot));
  let slot = 1;
  while (used.has(slot)) slot++;

  const win = new BrowserWindow({
    icon: TEST ? undefined : path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'), // the test app uses the one of its .exe
    width: 1280,
    height: 720,
    useContentSize: true,
    minWidth: 640,
    minHeight: 360,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: slot === 1 ? APP_NAME : `${APP_NAME} ${slot}`,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  const id = win.webContents.id;
  // Windows handle of the window: OpenClips uses it to record exactly this window.
  let hwnd = 0;
  try { const b = win.getNativeWindowHandle(); hwnd = Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0)); } catch {}
  windows.set(id, { win, slot, deviceId: null, hwnd });

  win.setMenu(null);
  const query = { slot: String(slot) };
  if (SELFTEST && process.env.SV_TAB) query.tab = process.env.SV_TAB; // tests: section of Settings to show
  if (SELFTEST && process.env.SV_LANG) query.lang = process.env.SV_LANG; // tests in another language
  win.loadFile(path.join(__dirname, 'index.html'), { query });
  win.once('ready-to-show', () => win.show());
  // Never leave an invisible window holding the capture card.
  setTimeout(() => { if (!win.isDestroyed() && !win.isVisible()) win.show(); }, 3000);

  // If the window hangs or its process dies, it reloads: that releases the capture card and opens it again.
  let hangTimer = null;
  win.on('unresponsive', () => {
    clearTimeout(hangTimer);
    hangTimer = setTimeout(() => {
      if (!win.isDestroyed()) win.webContents.forcefullyCrashRenderer();
    }, 8000);
  });
  win.on('responsive', () => clearTimeout(hangTimer));
  win.webContents.on('render-process-gone', (e, details) => {
    clearTimeout(hangTimer);
    console.error(`Window ${slot}: the process ended (${details.reason}), reloading.`);
    const entry = windows.get(id);
    if (entry) entry.deviceId = null;
    closeFilesOf(id); // that window's recording is kept up to where it got
    if (!win.isDestroyed() && details.reason !== 'clean-exit') win.webContents.reload();
  });

  // Keeps the video area (without borders or title bar) at 16:9 when resizing.
  win.on('will-resize', (event, nb, details) => {
    if (win.isFullScreen() || win.isMaximized()) return;
    const [ww, wh] = win.getSize();
    const [cw, ch] = win.getContentSize();
    const fw = ww - cw, fh = wh - ch;
    const old = win.getBounds();
    const edge = (details && details.edge) || 'bottom-right';
    let width = nb.width, height = nb.height;
    if (edge === 'top' || edge === 'bottom') width = Math.round((height - fh) * 16 / 9) + fw;
    else height = Math.round((width - fw) * 9 / 16) + fh;
    const x = edge.includes('left') ? old.x + old.width - width : old.x;
    const y = edge.includes('top') ? old.y + old.height - height : old.y;
    event.preventDefault();
    win.setBounds({ x, y, width, height });
  });

  attachHud(win, id);

  const sendFs = () => { if (!win.isDestroyed()) win.webContents.send('fullscreen-changed', win.isFullScreen()); writeStatus(); };
  win.on('enter-full-screen', sendFs);
  win.on('leave-full-screen', sendFs);
  win.on('closed', () => {
    clearTimeout(hangTimer);
    windows.delete(id);
    closeFilesOf(id); // if it closed while recording, the recording is kept
    const clips = readClips();
    if (clips && clips.hwnd === hwnd && clips.recording === 'yes') orderClips('--detener');
    notifyOthers(id); // its capture card is now free
    updatePresence();
  });

  if (SELFTEST) {
    win.webContents.on('console-message', (e) => console.log(`[window ${slot}]`, e.message));
  }
  return win;
}

// ---------- Floating controls ----------
// The bar and the notices go in a see-through window over the console picture (src/hud.js), so programs that
// record this window, like OpenClips, don't get them. It never takes the keyboard: the window in front, for
// Windows and for OpenClips, is always the console's.
const HUD = process.platform === 'win32' && SELFTEST !== 'shots';

// Chromium would take the console's window for covered by the see-through one, and stop drawing it.
if (HUD) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

function attachHud(win, id) {
  let hud = null, wanted = false;
  const alive = () => hud && !hud.isDestroyed();
  const drop = () => { if (alive()) hud.destroy(); hud = null; wanted = false; };
  const place = () => { if (alive() && !win.isDestroyed() && !win.isMinimized()) hud.setBounds(win.getContentBounds()); };

  const apply = () => {
    if (!alive() || win.isDestroyed()) return;
    if (!wanted) { hud.setIgnoreMouseEvents(true); hud.hide(); return; }
    if (win.isMinimized() || !win.isVisible()) return; // 'show' and 'restore' bring it later
    place();
    hud.showInactive();
  };

  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (!HUD || url !== 'about:blank' || frameName !== 'hud') return { action: 'deny' };
    drop();
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...win.getContentBounds(),
        parent: win, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, thickFrame: false,
        roundedCorners: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
        focusable: false, skipTaskbar: true, title: APP_NAME,
        webPreferences: { preload: undefined, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
      },
    };
  });
  win.webContents.on('did-create-window', (child) => {
    hud = child;
    hud.setMenu(null);
    hud.setIgnoreMouseEvents(true);
    hud.setContentProtection(true); // out of recordings of the whole screen too
    hud.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // Alt+F4 or a stray close must not take the controls away from a window that is still open.
    hud.on('closed', () => { if (hud === child) hud = null; });
  });
  for (const e of ['move', 'resize', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(e, place);
  for (const e of ['show', 'restore']) win.on(e, apply);
  win.webContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) drop(); });
  win.webContents.on('render-process-gone', drop);
  win.on('closed', drop);

  windows.get(id).hud = {
    show(on) { wanted = on; apply(); },
    mouse(on) { if (alive()) hud.setIgnoreMouseEvents(!on); },
  };
}

ipcMain.on('hud:show', (e, on) => { const w = entryOf(e); if (w) w.hud.show(!!on); });
// The see-through window only takes the mouse while it is over a control.
ipcMain.on('hud:mouse', (e, on) => { const w = entryOf(e); if (w) w.hud.mouse(!!on); });
// Clicking a control brings the console's window to the front, as when the controls were part of it.
ipcMain.on('hud:focus', (e) => { const w = entryOf(e); if (w && !w.win.isDestroyed() && !w.win.isFocused()) w.win.focus(); });

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Opening the app again creates a new window for another capture card.
  app.on('second-instance', () => createWindow());

  app.whenReady().then(() => {
    // The app only loads its own local content: camera and microphone are allowed.
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media'));
    session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media');

    powerSaveBlocker.start('prevent-display-sleep');
    createWindow();
    setupUpdater();
    if (process.platform === 'win32') setInterval(shareClips, 500);
    if (SELFTEST !== 'crash') setTimeout(recoverRecordings, 3000);
    for (let i = 1; i < SELFTEST_WINDOWS; i++) setTimeout(createWindow, 1500 * i);
  });

  app.on('window-all-closed', async () => {
    // If something hangs while closing, the app quits anyway so it doesn't stay in the background.
    // The capture card was released when the windows closed; it only waits (up to 1 minute) for a
    // recording to finish being prepared. If time runs out, it finishes on the next launch.
    discord.stop();
    for (const f of openFiles.values()) { try { await f.fh.close(); } catch {} queueConvert(f.file); }
    openFiles.clear();
    const limit = Date.now() + 60000;
    while ((closingFiles || converting || convertQueue.length) && Date.now() < limit) await new Promise((r) => setTimeout(r, 200));
    setTimeout(() => app.exit(0), 4000).unref();
    app.quit();
  });
}

// ---------- Discord status ----------

const discord = new DiscordPresence();
const presenceStart = Date.now();

// Combines what each window reports: the preset ("Switch"), or "2 consoles" with several. Discord already shows "OpenCapture" on top.
function updatePresence() {
  writeStatus();
  if (SELFTEST) return;
  const list = [...windows.values()]
    .filter((w) => w.presence && w.presence.enabled)
    .sort((a, b) => a.slot - b.slot);
  if (!list.length) return discord.set(null);
  const live = list.filter((w) => w.presence.live);
  const main = (live[0] || list[0]).presence;
  let details = t(main.label); // "Original" and "Custom adjustment" are translated; preset names are not
  let image = main.image;
  if (live.length > 1) { details = t('{n} consolas', { n: live.length }); image = ''; }
  discord.set({
    details, state: live.length ? undefined : t('Sin señal'), start: presenceStart,
    image, smallImage: image ? main.smallImage : '',
  });
}

ipcMain.handle('presence:update', (e, p) => {
  const entry = entryOf(e);
  if (!entry || !p) return discord.available;
  entry.presence = {
    enabled: !!p.enabled,
    live: !!p.live,
    label: String(p.label || 'Original').slice(0, 60),
    game: String(p.game || '').slice(0, 60),
    audio: String(p.audio || '').slice(0, 200),
    image: /^https:\/\//.test(p.image || '') ? p.image : '',
    smallImage: /^https:\/\//.test(p.smallImage || '') ? p.smallImage : '',
  };
  updatePresence();
  return discord.available;
});

// ---------- Preset images online (for Discord) ----------
// Each user connects their own storage (for example the Worker in tools/discord-images-worker).
// The key is stored encrypted by the system (safeStorage) and never reaches the window.

const imagesFile = () => path.join(app.getPath('userData'), 'discord-imagenes.json');
let imagesCfg = null;
function loadImages() {
  if (imagesCfg) return imagesCfg;
  try { imagesCfg = JSON.parse(fs.readFileSync(imagesFile(), 'utf8')); } catch { imagesCfg = {}; }
  imagesCfg.uploaded = imagesCfg.uploaded || {};
  return imagesCfg;
}
function saveImages() { fs.writeFileSync(imagesFile(), JSON.stringify(imagesCfg)); }
function imagesToken() {
  const c = loadImages();
  if (!c.token) return '';
  try { return c.encrypted ? safeStorage.decryptString(Buffer.from(c.token, 'base64')) : c.token; } catch { return ''; }
}
function imagesStatus() {
  const c = loadImages();
  let host = '';
  try { host = c.url ? new URL(c.url).host : ''; } catch {}
  return { connected: !!(c.url && imagesToken()), host };
}

ipcMain.handle('images:status', () => imagesStatus());

ipcMain.handle('images:import', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const pick = await dialog.showOpenDialog(win, {
    title: t('Importar conexión de imágenes'),
    filters: [{ name: t('Conexión de OpenCapture'), extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (pick.canceled || !pick.filePaths[0]) return { ...imagesStatus(), canceled: true };
  let data;
  try { data = JSON.parse(fs.readFileSync(pick.filePaths[0], 'utf8')); } catch { return { ...imagesStatus(), error: t('El archivo no es válido') }; }
  const url = String(data.url || '').replace(/\/+$/, '');
  if (!/^https:\/\/\S+$/.test(url) || !data.token) return { ...imagesStatus(), error: t('Al archivo le falta la dirección o la clave') };
  const enc = safeStorage.isEncryptionAvailable();
  imagesCfg = {
    url,
    token: enc ? safeStorage.encryptString(String(data.token)).toString('base64') : String(data.token),
    encrypted: enc,
    uploaded: {},
  };
  saveImages();
  return imagesStatus();
});

ipcMain.handle('images:disconnect', () => {
  imagesCfg = { uploaded: {} };
  try { fs.unlinkSync(imagesFile()); } catch {}
  return imagesStatus();
});

// Uploads a PNG image and returns its public link. The name comes from the content: if it was already uploaded, it isn't uploaded again.
ipcMain.handle('images:upload', async (e, bytes) => {
  const c = loadImages();
  const token = imagesToken();
  if (!c.url || !token || !bytes || bytes.byteLength > 1024 * 1024) return '';
  const buf = Buffer.from(bytes);
  const name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32);
  if (c.uploaded[name]) return c.uploaded[name];
  try {
    const res = await net.fetch(`${c.url}/i/${name}.png`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'image/png' },
      body: buf,
    });
    if (!res.ok) { console.error('Images: upload failed', res.status); return ''; }
    const j = await res.json();
    if (!/^https:\/\//.test(j.url || '')) return '';
    c.uploaded[name] = j.url;
    saveImages();
    return j.url;
  } catch (err) {
    console.error('Images: no connection', err.message);
    return '';
  }
});

// ---------- Automatic updates (GitHub Releases) ----------
// Checks on launch and every 6 hours and downloads in the background. When it's ready it shows a
// Windows notification and an in-app notice; "Update now" closes the app, installs the update
// and opens it again. Otherwise it installs when the app closes.
// Nothing is installed without a valid signature for that exact version (src/updatesign.js):
// it is checked when the download ends, before the update is offered or allowed to install on
// quit, and once more right before the installer runs.

const updateSign = require('./updatesign');

let autoUpdater = null;
let verified = null; // { file, version, signature } of the update that passed the check
const update = { state: 'idle', version: '', percent: 0 };
function sendUpdate() {
  sendToWindows('update-status', update);
}
function setUpdate(patch) { Object.assign(update, patch); sendUpdate(); }
function checkUpdates() {
  if (!autoUpdater || update.state === 'downloading' || update.state === 'ready') return;
  autoUpdater.checkForUpdates().catch(() => {});
}
function setupUpdater() {
  if (STORE) { update.state = 'store'; return; }
  if (!app.isPackaged || SELFTEST || TEST) { update.state = 'dev'; return; }
  try { ({ autoUpdater } = require('electron-updater')); } catch { update.state = 'dev'; return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false; // turned on only after the signature is checked
  // Every install goes through doInstall, both "Update now" and on quit.
  const doInstall = autoUpdater.doInstall;
  if (typeof doInstall !== 'function' || typeof autoUpdater.addQuitHandler !== 'function') {
    console.error('Updates: electron-updater changed, updates are off.');
    autoUpdater = null;
    update.state = 'error';
    return;
  }
  autoUpdater.doInstall = function (options) {
    const bad = checkBeforeInstall(this.installerPath);
    if (bad) { rejectUpdate(update.version, bad); return false; }
    return doInstall.call(this, options);
  };
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'none' }));
  autoUpdater.on('update-available', (i) => setUpdate({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => setUpdate({ percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', async (i) => {
    let bad;
    try { bad = updateSign.checkSignature(i.version, await updateSign.hashFile(i.downloadedFile), i.signature); }
    catch (err) { bad = String(err.message || err); }
    if (bad) return rejectUpdate(i.version, bad);
    verified = { file: i.downloadedFile, version: i.version, signature: i.signature };
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.addQuitHandler();
    console.log(`Updates: ${i.version} has a valid signature.`);
    setUpdate({ state: 'ready', version: i.version });
    notifyUpdate(i.version);
  });
  autoUpdater.on('error', (err) => {
    console.error('Updates:', err && err.message);
    if (err && err.code === 'ERR_CHECKSUM_MISMATCH') return rejectUpdate(update.version, 'the download does not match its checksum');
    if (update.state !== 'ready' && update.state !== 'rejected') setUpdate({ state: 'error' });
  });
  setTimeout(checkUpdates, 8000);
  setInterval(checkUpdates, 6 * 60 * 60 * 1000);
  // Uses a local test URL instead of GitHub (only when given at launch).
  if (process.env.OC_UPDATE_URL) autoUpdater.setFeedURL({ provider: 'generic', url: process.env.OC_UPDATE_URL });
}

// Reason not to run the installer, or '' if it is still the one that passed the check.
function checkBeforeInstall(file) {
  if (!verified || !file || path.resolve(file) !== path.resolve(verified.file)) return 'it was not checked';
  try { return updateSign.checkSignature(verified.version, updateSign.hashFileSync(file), verified.signature); }
  catch (err) { return String(err.message || err); }
}
// The update can't be trusted: it is deleted, nothing is installed and the user is told.
function rejectUpdate(version, reason) {
  console.error(`Updates: ${version} was rejected: ${reason}`);
  verified = null;
  autoUpdater.autoInstallOnAppQuit = false;
  const helper = autoUpdater.downloadedUpdateHelper;
  if (helper) helper.clear().catch(() => {});
  setUpdate({ state: 'rejected', version });
}

// Windows notification once the new version is downloaded. Clicking it updates.
let notifiedVersion = '';
function notifyUpdate(version) {
  if (notifiedVersion === version || !Notification.isSupported()) return;
  notifiedVersion = version;
  const n = new Notification({
    title: t('OpenCapture {v} está lista', { v: version }),
    body: t('Haz clic para actualizar. La app se cierra y se vuelve a abrir sola.'),
    icon: path.join(__dirname, 'assets', 'icon.png'),
  });
  n.on('click', () => {
    if (installUpdate() === 'ok') return;
    const w = [...windows.values()][0];
    if (w && !w.win.isDestroyed()) { if (w.win.isMinimized()) w.win.restore(); w.win.focus(); }
    sendToWindows('update-blocked');
  });
  n.show();
}
function sendToWindows(channel, data) {
  for (const { win } of windows.values()) if (!win.isDestroyed()) win.webContents.send(channel, data);
}
// Closes the app, installs silently and opens it again. Not while any window is recording.
function installUpdate() {
  if (update.state !== 'ready' || !autoUpdater) return 'not-ready';
  if (someWindowRecording()) return 'recording';
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return 'ok';
}

// When a different version than last time opens, tell the user it was updated.
function checkJustUpdated() {
  const file = path.join(app.getPath('userData'), 'ultima-version.txt');
  let last = '';
  try { last = fs.readFileSync(file, 'utf8').trim(); } catch {}
  const now = app.getVersion();
  try { fs.writeFileSync(file, now); } catch {}
  return last && last !== now ? { from: last, to: now } : null;
}
const justUpdated = SELFTEST && SELFTEST !== 'updated' ? null : checkJustUpdated();

ipcMain.handle('update:status', () => update);
ipcMain.handle('update:check', () => { checkUpdates(); return update; });
ipcMain.handle('update:install', () => installUpdate());
// Only the first window shows the "updated" notice, once.
let justUpdatedShown = false;
ipcMain.handle('update:just-updated', () => {
  if (!justUpdated || justUpdatedShown) return null;
  justUpdatedShown = true;
  return justUpdated;
});

// ---------- Preset backup ----------

ipcMain.handle('presets:export', async (e, json) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const pick = await dialog.showSaveDialog(win, {
    title: t('Exportar preajustes'),
    defaultPath: path.join(app.getPath('documents'), t('Preajustes de OpenCapture') + '.json'),
    filters: [{ name: t('Preajustes de OpenCapture'), extensions: ['json'] }],
  });
  if (pick.canceled || !pick.filePath) return '';
  fs.writeFileSync(pick.filePath, String(json));
  return pick.filePath;
});

ipcMain.handle('presets:import', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const pick = await dialog.showOpenDialog(win, {
    title: t('Importar preajustes'),
    filters: [{ name: t('Preajustes de OpenCapture'), extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (pick.canceled || !pick.filePaths[0]) return null;
  const file = pick.filePaths[0];
  if (fs.statSync(file).size > 64 * 1024 * 1024) return { error: t('El archivo es demasiado grande') };
  return { text: fs.readFileSync(file, 'utf8') };
});

// ---------- Preset pictures ----------

const presetImages = new PresetImages(path.join(outputRoot(), 'Preajustes'), (file) => shell.trashItem(file));
ipcMain.handle('preset-images:read', (e, files) => presetImages.read(files));
ipcMain.handle('preset-images:save', (e, name, image) => presetImages.save(name, image));
ipcMain.handle('preset-images:rename', (e, file, name) => presetImages.rename(file, name));
ipcMain.handle('preset-images:remove', (e, files) => presetImages.remove(files));

// ---------- Themes ----------
// Shared with OpenRack and OpenClips through one folder (src/themes.js has the rules).
// Tests use their own folder and never touch the person's.

const themes = new ThemeStore(
  process.env.SV_THEMES || (SELFTEST ? path.join(app.getPath('temp'), 'opencapture-selftest-themes') : sharedFolder() || path.join(app.getPath('userData'), 'themes')),
  path.join(__dirname, 'themes'),
);
const themesChanged = () => sendToWindows('themes-changed');
// Errors reach the window as a code, so it can say them in the person's language.
function themeCall(channel, fn, notify = false) {
  ipcMain.handle(channel, async (e, ...args) => {
    try {
      const value = await fn(e, ...args);
      if (notify) themesChanged();
      return { value };
    } catch (err) {
      if (!err.code) console.error('Themes:', err.message);
      return { error: ['invalid', 'newer', 'official', 'io'].includes(err.code) ? err.code : 'io' };
    }
  });
}
async function pickFile(e, title, name, extensions) {
  const pick = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: t(title), filters: [{ name: t(name), extensions }], properties: ['openFile'] });
  return pick.canceled ? null : pick.filePaths[0] || null;
}
themeCall('themes:list', async () => ({
  official: await themes.official(), installed: await themes.installed(), shared: await themes.active(), mine: await themes.mine(),
}));
themeCall('themes:picture', (e, id, slot) => (id === null ? themes.minePicture(slot) : themes.themePicture(id, slot)));
themeCall('themes:install', async (e) => {
  const file = await pickFile(e, 'Instalar tema', 'Temas', ['opentheme']);
  return file && themes.install(file);
}, true);
themeCall('themes:share', (e, id) => themes.share(id), true);
themeCall('themes:folder', async () => {
  await fs.promises.mkdir(themes.dir, { recursive: true });
  await shell.openPath(themes.dir);
});
themeCall('mine:pick', async (e) => {
  const file = await pickFile(e, 'Elegir imagen', 'Imágenes', ['png', 'jpg', 'jpeg', 'webp']);
  return file && ThemeStore.pick(file);
});
themeCall('mine:save', (e, slot, bytes) => themes.savePicture(slot, bytes), true);
themeCall('mine:adjust', (e, slot, changes) => themes.adjustPicture(slot, changes), true);
themeCall('mine:remove', (e, slot) => themes.removePicture(slot), true);
app.whenReady().then(() => themes.watch(themesChanged)); // changes made by the other apps

// ---------- Busy capture card ----------

// Programs that commonly take capture cards and cameras.
const KNOWN_APPS = {
  'obs64.exe': 'OBS Studio',
  'obs32.exe': 'OBS Studio',
  'streamlabs obs.exe': 'Streamlabs',
  'streamlabs desktop.exe': 'Streamlabs',
  'xsplit.core.exe': 'XSplit',
  'twitchstudio.exe': 'Twitch Studio',
  'vmix64.exe': 'vMix',
  '4k capture utility.exe': 'Elgato 4K Capture Utility',
  'gamecapture.exe': 'Elgato Game Capture',
  'windowscamera.exe': 'Cámara de Windows',
  'potplayermini64.exe': 'PotPlayer',
  'vlc.exe': 'VLC',
  'ffmpeg.exe': 'ffmpeg',
  'switch viewer.exe': 'Switch Viewer (versión vieja de esta app)',
};

function listProcesses() {
  return new Promise((resolve) => {
    const script = 'Get-CimInstance Win32_Process | Select-Object Name,ProcessId,ExecutablePath | ConvertTo-Json -Compress';
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 10000, maxBuffer: 16 * 2 ** 20 }, (err, stdout) => {
        if (err) return resolve([]);
        try { resolve([].concat(JSON.parse(stdout))); } catch { resolve([]); }
      });
  });
}

// Finds leftover OpenCapture processes from a previous session and closes them,
// and reports which other open programs might be using the capture card.
ipcMain.handle('device:diagnose', async () => {
  if (process.platform !== 'win32') return { killed: 0, apps: [] };
  const procs = await listProcesses();
  const own = new Set(app.getAppMetrics().map((m) => m.pid));
  own.add(process.pid);
  const exeName = path.basename(process.execPath).toLowerCase();
  const exePath = process.execPath.toLowerCase();

  let killed = 0;
  const apps = new Set();
  for (const p of procs) {
    const name = String(p.Name || '').toLowerCase();
    const file = String(p.ExecutablePath || '').toLowerCase();
    const leftover = !own.has(p.ProcessId)
      && (file === exePath || (exeName === 'opencapture.exe' && name === 'opencapture.exe'));
    if (leftover && !SELFTEST) {
      try { process.kill(p.ProcessId); killed++; } catch {}
    } else if (KNOWN_APPS[name]) {
      apps.add(KNOWN_APPS[name]);
    }
  }
  if (killed) console.log(`Closed ${killed} leftover OpenCapture processes.`);
  return { killed, apps: [...apps] };
});

ipcMain.handle('app:info', (e) => ({
  outputRoot: outputRoot(),
  selftest: SELFTEST,
  selftestSeconds: Number(process.env.SV_RECORD_SECONDS || 4), // tests: length of the recording
  platform: process.platform,
  hud: HUD,
  store: STORE,
  name: APP_NAME,
  version: app.getVersion(),
  slot: entryOf(e) ? entryOf(e).slot : 1,
}));

ipcMain.handle('window:new', () => { createWindow(); });

// Language: each window sends it when it opens (they all share the same one).
ipcMain.on('app:lang', (e, lang) => {
  if (I18N.getLang() === I18N.resolve(lang)) return;
  I18N.setLang(I18N.resolve(lang));
  updatePresence();
});
ipcMain.handle('app:reload-all', () => {
  if (someWindowRecording()) return 'recording';
  for (const w of windows.values()) if (!w.win.isDestroyed()) w.win.webContents.reload();
});

ipcMain.handle('window:toggle-fullscreen', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return false;
  win.setFullScreen(!win.isFullScreen());
  return win.isFullScreen();
});

ipcMain.handle('window:set-fullscreen', (e, value) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setFullScreen(!!value);
});

// Capture cards already used by other windows.
ipcMain.handle('device:others', (e) => {
  const taken = [];
  for (const [id, entry] of windows) if (id !== e.sender.id && entry.deviceId) taken.push(entry.deviceId);
  return taken;
});

ipcMain.handle('device:claim', (e, deviceId) => {
  const entry = entryOf(e);
  if (!entry) return;
  const released = entry.deviceId && entry.deviceId !== deviceId;
  entry.deviceId = deviceId || null;
  if (released) notifyOthers(e.sender.id);
});

// Only opens pages of the OpenCapture (or OpenClips) repository in the browser.
const REPO_URL = 'https://github.com/SharkyCodeAndMore/OpenCapture';
const OPENCLIPS_URL = 'https://github.com/SharkyCodeAndMore/OpenClips';
ipcMain.handle('link:open', async (e, url) => {
  const ok = [REPO_URL, OPENCLIPS_URL].some((r) => url === r || (typeof url === 'string' && url.startsWith(r + '/')));
  if (ok) await shell.openExternal(url);
});

// ---------- OpenClips link ----------
// OpenCapture no longer saves clips: OpenClips (another app by the same author) does that.
// Contract between the two apps (see docs/openclips.md):
//  - OpenCapture writes %APPDATA%\OpenCapture\estado.json with its windows, whether there is signal, and the game (preset).
//  - OpenClips writes %APPDATA%\OpenClips\app.json with the path to its .exe.
//  - "OpenClips.exe --guardar" asks OpenClips to save a clip.
//  - "OpenClips.exe --grabar" and "--detener" start and stop a recording, if app.json says "grabar": true.
//  - OpenClips writes %APPDATA%\OpenClips\estado.json with the window it captures and whether it is recording it.
// Tests use their own folder, so they never reach the real OpenClips.
const clipsFile = (name) => path.join(SELFTEST
  ? process.env.SV_CLIPS || path.join(app.getPath('temp'), 'opencapture-selftest-clips')
  : path.join(app.getPath('appData'), 'OpenClips'), name);

// OpenClips only looks in OpenCapture's folder, so the test app writes there too.
const statusFile = () => path.join(TEST && !SELFTEST ? path.join(app.getPath('appData'), 'OpenCapture') : app.getPath('userData'), 'estado.json');
let lastStatus = '';
function writeStatus() {
  const list = [...windows.values()].filter((w) => w.hwnd && !w.win.isDestroyed()).sort((a, b) => a.slot - b.slot);
  const data = {
    app: 'OpenCapture',
    version: app.getVersion(),
    pid: process.pid,
    exe: process.execPath,
    windows: list.map((w) => ({
      hwnd: w.hwnd,
      slot: w.slot,
      live: !!(w.presence && w.presence.live),
      game: (w.presence && w.presence.game) || '',
      audio: (w.presence && w.presence.audio) || '',
      fullscreen: w.win.isFullScreen(),
    })),
  };
  const text = JSON.stringify(data, null, 1);
  if (text === lastStatus) return;
  lastStatus = text;
  try { fs.writeFileSync(statusFile(), text); } catch {}
}
app.on('will-quit', () => { if (!SELFTEST) { try { fs.unlinkSync(statusFile()); } catch {} } });

// "--guardar" exists since OpenClips 0.4.0; before that, the flag opened its Settings.
const OPENCLIPS_MIN = [0, 4, 0];
function versionAtLeast(v, min) {
  const p = String(v || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < min.length; i++) {
    if ((p[i] || 0) !== min[i]) return (p[i] || 0) > min[i];
  }
  return true;
}
// Where OpenClips is and which version. If app.json points to an .exe that no longer exists,
// it counts as not installed. Without app.json, look in the usual folder (old version).
function openClipsInfo() {
  let info = null;
  try { info = JSON.parse(fs.readFileSync(clipsFile('app.json'), 'utf8')); } catch {}
  if (info) {
    const exe = typeof info.exe === 'string' && /OpenClips\.exe$/i.test(info.exe) && fs.existsSync(info.exe) ? info.exe : '';
    const version = String(info.version || '');
    return { exe, version, canSave: !!exe && versionAtLeast(version, OPENCLIPS_MIN), canRecord: !!exe && info.grabar === true };
  }
  const old = path.join(app.getPath('home'), 'OpenClips', 'OpenClips.exe');
  return { exe: !SELFTEST && fs.existsSync(old) ? old : '', version: '', canSave: false, canRecord: false };
}
const openClipsExe = () => openClipsInfo().exe;
function openClipsRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq OpenClips.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (err, out) => {
      resolve(!err && /"OpenClips\.exe"/i.test(out || ''));
    });
  });
}
ipcMain.handle('openclips:status', async () => {
  const info = openClipsInfo();
  return { installed: !!info.exe, version: info.version, canSave: info.canSave, canRecord: info.canRecord, running: info.exe ? await openClipsRunning() : false };
});
function openOpenClips() {
  const exe = openClipsExe();
  if (!exe) return false;
  if (SELFTEST) return orderClips('--open') && true;
  // Detached: otherwise Windows would close OpenClips along with OpenCapture.
  const child = spawn(exe, [], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return true;
}
ipcMain.handle('openclips:open', openOpenClips);
// Opens it if it is closed, and waits until it says it is ready. It starts in the tray, without a window.
ipcMain.handle('openclips:wake', async () => {
  if (!openOpenClips()) return false;
  for (let i = 0; i < (SELFTEST ? 15 : 75); i++) {
    await sleep(200);
    if (await readClipsWhole()) return true;
  }
  return false;
});
ipcMain.handle('openclips:save', async () => {
  const info = openClipsInfo();
  if (!info.exe) return 'missing';
  if (!info.canSave) return 'old';
  if (!(await openClipsRunning())) return 'closed';
  execFile(info.exe, ['--guardar'], { windowsHide: true }).unref();
  return 'ok';
});

// ---------- Recording with OpenClips ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; }
}

// What OpenClips says it is doing: { hwnd, recording: 'no' | 'yes' | 'saving' }, or null if it isn't open.
let clipsNow = null;
let clipsHalf = false; // the last read caught the file while it was being written
let clipsGone = ''; // file left over from an OpenClips that turned out to be closed
function readClips() {
  clipsHalf = false;
  let text, stamp;
  try {
    stamp = fs.statSync(clipsFile('estado.json')).mtimeMs;
    text = fs.readFileSync(clipsFile('estado.json'), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return (clipsNow = null);
    text = '';
  }
  let s = null;
  try { s = JSON.parse(text); } catch {}
  if (!s || !Number.isInteger(s.pid) || s.pid <= 0) {
    clipsHalf = true; // it is read again soon; meanwhile, the last known state holds
    return (clipsNow = clipsNow && isAlive(clipsNow.pid) ? clipsNow : null);
  }
  const id = `${s.pid} ${stamp}`;
  if (id === clipsGone || !isAlive(s.pid)) return (clipsNow = null);
  const recording = ['yes', 'saving'].includes(s.recording) ? s.recording : 'no';
  return (clipsNow = { id, pid: s.pid, hwnd: Number(s.hwnd) || 0, recording });
}
async function readClipsWhole() {
  for (let i = 0; i < 6; i++) {
    const s = readClips();
    if (!clipsHalf) return s;
    await sleep(50);
  }
  return clipsNow;
}

const isOurWindow = (hwnd) => !!hwnd && [...windows.values()].some((w) => w.hwnd === hwnd);
function someWindowRecording() {
  const s = readClips();
  return openFiles.size > 0 || !!(s && s.recording === 'yes' && isOurWindow(s.hwnd));
}

// What each window needs to know. "here" means OpenClips is capturing that window.
function clipsFor(entry) {
  const here = !!clipsNow && clipsNow.hwnd === entry.hwnd;
  return { open: !!clipsNow, here, recording: here ? clipsNow.recording : 'no' };
}
function shareClips() {
  readClips();
  for (const entry of windows.values()) {
    if (entry.win.isDestroyed()) continue;
    const now = clipsFor(entry), text = JSON.stringify(now);
    if (text === entry.clips) continue;
    entry.clips = text;
    entry.win.webContents.send('openclips-state', now);
  }
}
ipcMain.handle('openclips:state', (e) => { readClips(); return entryOf(e) ? clipsFor(entryOf(e)) : null; });

// Gives OpenClips an order. Resolves to its exit code: 0 delivered, 3 OpenClips isn't open.
// Detached, so the order still arrives when OpenCapture is closing.
function orderClips(order) {
  const { exe, canRecord } = openClipsInfo();
  if (!canRecord) return Promise.resolve(-1); // an older version would open its Settings
  return new Promise((resolve) => {
    const child = SELFTEST
      ? spawn(process.execPath, [path.join(path.dirname(exe), 'orders.js'), order], { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
      : spawn(exe, [order], { detached: true, stdio: 'ignore', windowsHide: true });
    // No answer: the order may have arrived, so it doesn't count as closed (that would record twice).
    const timer = setTimeout(() => resolve(0), 8000);
    child.on('error', () => { clearTimeout(timer); resolve(-1); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 3 && clipsNow) { clipsGone = clipsNow.id; shareClips(); }
      resolve(code);
    });
    child.unref();
  });
}

ipcMain.handle('openclips:record', async (e) => {
  const entry = entryOf(e), info = openClipsInfo();
  if (!entry || !info.exe) return 'missing';
  if (!info.canRecord) return 'old';
  let s = await readClipsWhole();
  // OpenClips follows the window in front and takes up to a second to say so. Until then the order
  // would record the other OpenCapture window.
  for (let i = 0; i < 30 && s && s.recording === 'no' && s.hwnd !== entry.hwnd && isOurWindow(s.hwnd); i++) {
    await sleep(100);
    s = await readClipsWhole();
  }
  if (s && s.hwnd !== entry.hwnd) {
    if (s.recording === 'yes') return 'other';
    if (s.recording === 'saving') return 'other-saving';
    if (isOurWindow(s.hwnd)) return 'other-window';
  }
  const code = await orderClips('--grabar');
  return code === 0 ? 'ok' : code === 3 ? 'closed' : 'failed';
});

// Stops the recording of this window. "cancel": also an order to record that hasn't started yet.
ipcMain.handle('openclips:stop', async (e, cancel) => {
  const entry = entryOf(e), s = await readClipsWhole();
  if (!entry || !s) return 'no';
  const recording = s.hwnd === entry.hwnd && s.recording === 'yes';
  if (!recording && !(cancel && s.recording === 'no')) return 'no';
  return (await orderClips('--detener')) === 0 ? 'stopped' : 'no';
});

ipcMain.handle('folder:open', async (e, folder) => {
  const dir = folder ? path.join(outputRoot(), safeName(folder)) : outputRoot();
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
});

ipcMain.handle('file:save', async (e, folder, name, data) => {
  const file = targetPath(folder, name);
  await fs.promises.writeFile(file, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  return file;
});

// Long recording: written to disk by position as it arrives.
// ---------- Recordings to disk ----------
// The recording is written as fragmented MP4 next to a "<name>.opencapture.json" file
// with what is needed to finish it. When it stops, it is turned into a regular MP4 (src/remux.js).
// If the app closes suddenly, that .json stays and the recording is finished on the next launch.

const sidecar = (file) => file + '.opencapture.json';
const SV_DISKFULL_AFTER = Number(process.env.SV_DISKFULL_AFTER || 0); // tests: simulates a full disk

ipcMain.handle('rec:open', async (e, folder, name) => {
  const file = targetPath(folder, name);
  const fh = await fs.promises.open(file, 'w');
  const id = nextFileId++;
  openFiles.set(id, { fh, file, owner: e.sender.id, written: 0 });
  return { id, file };
});

ipcMain.handle('rec:meta', async (e, id, meta) => {
  const f = openFiles.get(id);
  if (!f) return;
  await fs.promises.writeFile(sidecar(f.file), JSON.stringify({ version: 1, started: new Date().toISOString(), attempts: 0, meta }));
});

ipcMain.handle('rec:write', async (e, id, data, position) => {
  const f = openFiles.get(id);
  if (!f) throw new Error('Archivo de grabación cerrado');
  if (SV_DISKFULL_AFTER && f.written + data.byteLength > SV_DISKFULL_AFTER) {
    const err = new Error('ENOSPC: no space left on device (simulado)');
    err.code = 'ENOSPC';
    throw err;
  }
  await f.fh.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength), 0, data.byteLength, position);
  f.written += data.byteLength;
});

ipcMain.handle('rec:close', async (e, id) => {
  const f = openFiles.get(id);
  if (!f) return;
  openFiles.delete(id);
  await f.fh.close();
  queueConvert(f.file, e.sender.id);
});

let closingFiles = 0; // files being closed, before they reach the conversion queue
function closeFilesOf(owner) {
  for (const [id, f] of openFiles) {
    if (f.owner !== owner) continue;
    openFiles.delete(id);
    closingFiles++;
    f.fh.close().catch(() => {}).then(() => { closingFiles--; queueConvert(f.file, owner); });
  }
}

ipcMain.handle('disk:free', async () => {
  try {
    const dir = path.join(outputRoot(), 'Grabaciones');
    fs.mkdirSync(dir, { recursive: true });
    const s = await fs.promises.statfs(dir);
    return s.bavail * s.bsize;
  } catch { return Infinity; }
});

// Notifies the window that recorded (or all of them if it's gone).
function notifyRec(owner, payload) {
  const all = [...windows.values()].map((w) => w.win).filter((w) => !w.isDestroyed());
  const target = all.find((w) => w.webContents.id === owner);
  for (const w of target ? [target] : all.slice(0, 1)) w.webContents.send('rec-finished', payload);
}

const convertQueue = [];
let converting = false;
function queueConvert(file, owner, recovered = false) {
  if (!fs.existsSync(sidecar(file))) return;
  if (convertQueue.some((j) => j.file === file)) return;
  convertQueue.push({ file, owner, recovered });
  runConvertQueue();
}

async function runConvertQueue() {
  if (converting) return;
  converting = true;
  while (convertQueue.length) {
    const job = convertQueue.shift();
    const result = await convertRecording(job.file);
    console.log('Recording finished:', path.basename(job.file), JSON.stringify(result));
    notifyRec(job.owner, { file: job.file, name: path.basename(job.file), recovered: job.recovered, ...result });
  }
  converting = false;
}

function remuxScript() {
  // In the installed app, remux.js and mp4-muxer live outside the .asar so the worker thread can load them.
  return path.join(__dirname, 'remux.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

async function convertRecording(file) {
  const side = sidecar(file);
  let info;
  try { info = JSON.parse(await fs.promises.readFile(side, 'utf8')); } catch { return { ok: false, error: 'Faltan los datos de la grabación' }; }
  const tmp = file + '.convirtiendo';
  const keepAsIs = async (error) => {
    // Without space it retries on the next launch. For other errors, after two attempts
    // the file is left as is: it plays in most programs.
    if (error !== 'espacio') info.attempts = (info.attempts || 0) + 1;
    if (info.attempts >= 2) { try { await fs.promises.unlink(side); } catch {} }
    else { try { await fs.promises.writeFile(side, JSON.stringify(info)); } catch {} }
    try { await fs.promises.unlink(tmp); } catch {}
    return { ok: false, error, kept: true };
  };
  try {
    const size = (await fs.promises.stat(file)).size;
    const free = await fs.promises.statfs(path.dirname(file)).then((s) => s.bavail * s.bsize).catch(() => Infinity);
    if (free < size * 1.05 + 50 * 2 ** 20) return keepAsIs('espacio');
    const result = await new Promise((resolve) => {
      const w = new Worker(remuxScript(), { workerData: { src: file, dst: tmp, meta: info.meta } });
      let res = null;
      w.on('message', (m) => { if (m.result) res = m.result; });
      w.on('error', (err) => { res = { ok: false, error: String(err.message || err) }; });
      w.on('exit', () => resolve(res || { ok: false, error: 'La conversión se detuvo' }));
    });
    if (!result.ok && result.error === 'vacia') {
      // It stopped before the first second was saved: there is nothing to keep.
      await fs.promises.unlink(file).catch(() => {});
      await fs.promises.unlink(side).catch(() => {});
      await fs.promises.unlink(tmp).catch(() => {});
      return { ok: false, error: 'vacia' };
    }
    if (!result.ok) return keepAsIs(result.error);
    await fs.promises.rename(tmp, file);
    await fs.promises.unlink(side).catch(() => {});
    return result;
  } catch (err) {
    return keepAsIs(String(err.message || err));
  }
}

// On launch: finishes recordings left halfway (the app or the PC shut down while recording).
function recoverRecordings() {
  const dir = path.join(outputRoot(), 'Grabaciones');
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  const open = new Set([...openFiles.values()].map((f) => f.file));
  for (const n of names) {
    const full = path.join(dir, n);
    if (n.endsWith('.convirtiendo')) { try { fs.unlinkSync(full); } catch {} continue; }
    if (!n.endsWith('.opencapture.json')) continue;
    const file = full.slice(0, -'.opencapture.json'.length);
    if (open.has(file)) continue;
    if (!fs.existsSync(file)) { try { fs.unlinkSync(full); } catch {} continue; }
    queueConvert(file, null, true);
  }
}

// "crash" test: kills the app suddenly, like a power cut (without closing files or notifying).
ipcMain.handle('selftest:crash', () => { if (SELFTEST === 'crash') app.exit(1); });

let selftestPending = SELFTEST_WINDOWS;
// README screenshots (SV_SELFTEST=shots): saves the window as <name>.png in SV_OUT.
ipcMain.handle('selftest:shot', async (e, name) => {
  if (SELFTEST !== 'shots' || !/^[a-z0-9-]+$/.test(name)) return;
  const image = await e.sender.capturePage();
  fs.mkdirSync(outputRoot(), { recursive: true });
  fs.writeFileSync(path.join(outputRoot(), `${name}.png`), image.toPNG());
});
// Game pictures shown instead of the fake camera in the README screenshots.
// SV_SHOTS is a JSON file: [{ "name", "image", "crop": [x, y, size] }, ...]
ipcMain.handle('selftest:shot-games', () => {
  const file = process.env.SV_SHOTS;
  if (SELFTEST !== 'shots' || !file) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).map((g) => ({
    ...g, image: 'data:image/png;base64,' + fs.readFileSync(g.image).toString('base64'),
  }));
});

ipcMain.handle('selftest:done', async (e, result) => {
  const entry = entryOf(e);
  console.log(`SELFTEST_RESULT window ${entry ? entry.slot : '?'} ` + JSON.stringify(result));
  try {
    const image = await e.sender.capturePage();
    fs.mkdirSync(outputRoot(), { recursive: true });
    fs.writeFileSync(path.join(outputRoot(), `ui${entry ? entry.slot : ''}.png`), image.toPNG());
  } catch {}
  if (--selftestPending <= 0) setTimeout(() => app.quit(), 200);
});
