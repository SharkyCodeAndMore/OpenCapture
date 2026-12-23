const { app, BrowserWindow, ipcMain, shell, session, powerSaveBlocker, dialog, safeStorage, net, Notification } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { Worker } = require('worker_threads');
const { DiscordPresence } = require('./discord');
const I18N = require('./i18n');
const t = I18N.t;

const APP_NAME = 'OpenCapture';
const OLD_NAME = 'Switch Viewer';
const SELFTEST = process.env.SV_SELFTEST || '';
const SELFTEST_WINDOWS = Number(process.env.SV_WINDOWS || 1);

// Audio sin necesidad de clic previo y sin frenar la app cuando pierde el foco.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
if (['fake', 'gallery', 'editor', 'tutorial', 'about', 'banner', 'updated', 'disconnect', 'crash'].includes(SELFTEST)) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
}

// La prueba automática usa su propio perfil para poder correr con la app abierta.
if (SELFTEST) app.setPath('userData', path.join(app.getPath('temp'), 'opencapture-selftest'));

// Mismo ID que el acceso directo del instalador: así la barra de tareas usa el ícono de OpenCapture.
if (process.platform === 'win32') app.setAppUserModelId('local.switchviewer.app');
else migrateFromOldName();

// La app se llamaba "Switch Viewer": la primera vez se traen sus ajustes y sus archivos guardados.
function migrateFromOldName() {
  try {
    const oldData = path.join(app.getPath('appData'), OLD_NAME);
    const newData = app.getPath('userData');
    if (!fs.existsSync(newData) && fs.existsSync(oldData)) fs.cpSync(oldData, newData, { recursive: true });
  } catch (err) { console.error('No se pudieron migrar los ajustes:', err.message); }
  try {
    const oldOut = path.join(app.getPath('videos'), OLD_NAME);
    const newOut = path.join(app.getPath('videos'), APP_NAME);
    if (!process.env.SV_OUT && fs.existsSync(oldOut)) {
      if (!fs.existsSync(newOut)) {
        try { fs.renameSync(oldOut, newOut); return; } catch {}
      }
      // La carpeta está en uso (por ejemplo abierta en el Explorador): se mueven los archivos uno por uno.
      moveContents(oldOut, newOut);
    }
  } catch (err) { console.error('No se pudo mover la carpeta de archivos:', err.message); }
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

// Cada ventana ocupa un número (1, 2, 3...) con sus propios ajustes y su propia capturadora.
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
  // Dos archivos en el mismo segundo no se pisan: el segundo lleva (2), (3)...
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
    icon: path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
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
  // Identificador de la ventana para Windows: OpenClips lo usa para grabar justo esta ventana.
  let hwnd = 0;
  try { const b = win.getNativeWindowHandle(); hwnd = Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0)); } catch {}
  windows.set(id, { win, slot, deviceId: null, hwnd });

  win.setMenu(null);
  const query = { slot: String(slot) };
  if (SELFTEST && process.env.SV_LANG) query.lang = process.env.SV_LANG; // pruebas en otro idioma
  win.loadFile(path.join(__dirname, 'index.html'), { query });
  win.once('ready-to-show', () => win.show());
  // Nunca dejar una ventana invisible ocupando la capturadora.
  setTimeout(() => { if (!win.isDestroyed() && !win.isVisible()) win.show(); }, 3000);

  // Si la ventana se cuelga o su proceso muere, se recarga: así suelta la capturadora y la vuelve a abrir.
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
    console.error(`Ventana ${slot}: el proceso terminó (${details.reason}), recargando.`);
    const entry = windows.get(id);
    if (entry) entry.deviceId = null;
    closeFilesOf(id); // la grabación de esa ventana se conserva hasta donde llegó
    if (!win.isDestroyed() && details.reason !== 'clean-exit') win.webContents.reload();
  });

  // Mantiene el área de video (sin contar bordes ni barra de título) en 16:9 al redimensionar.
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

  const sendFs = () => { if (!win.isDestroyed()) win.webContents.send('fullscreen-changed', win.isFullScreen()); writeStatus(); };
  win.on('enter-full-screen', sendFs);
  win.on('leave-full-screen', sendFs);
  win.on('closed', () => {
    clearTimeout(hangTimer);
    windows.delete(id);
    closeFilesOf(id); // si se cerró grabando, se conserva lo grabado
    notifyOthers(id); // su capturadora quedó libre
    updatePresence();
  });

  if (SELFTEST) {
    win.webContents.on('console-message', (e) => console.log(`[ventana ${slot}]`, e.message));
  }
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Abrir la app otra vez crea una ventana nueva para otra capturadora.
  app.on('second-instance', () => createWindow());

  app.whenReady().then(() => {
    // La app solo carga su propio contenido local: se permite cámara y micrófono.
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media'));
    session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media');

    powerSaveBlocker.start('prevent-display-sleep');
    createWindow();
    setupUpdater();
    if (SELFTEST !== 'crash') setTimeout(recoverRecordings, 3000);
    for (let i = 1; i < SELFTEST_WINDOWS; i++) setTimeout(createWindow, 1500 * i);
  });

  app.on('window-all-closed', async () => {
    // Si algo se atora al cerrar, la app termina igual para no quedar en segundo plano.
    // La capturadora ya se soltó al cerrar las ventanas; solo se espera (hasta 1 minuto) a que termine
    // de prepararse una grabación. Si no alcanza, se termina en la siguiente apertura.
    discord.stop();
    for (const f of openFiles.values()) { try { await f.fh.close(); } catch {} queueConvert(f.file); }
    openFiles.clear();
    const limit = Date.now() + 60000;
    while ((converting || convertQueue.length) && Date.now() < limit) await new Promise((r) => setTimeout(r, 200));
    setTimeout(() => app.exit(0), 4000).unref();
    app.quit();
  });
}

// ---------- Estado en Discord ----------

const discord = new DiscordPresence();
const presenceStart = Date.now();

// Junta lo que reporta cada ventana: el preajuste ("Switch"), o "2 consolas" con varias. Discord ya pone "OpenCapture" arriba.
function updatePresence() {
  writeStatus();
  if (SELFTEST) return;
  const list = [...windows.values()]
    .filter((w) => w.presence && w.presence.enabled)
    .sort((a, b) => a.slot - b.slot);
  if (!list.length) return discord.set(null);
  const live = list.filter((w) => w.presence.live);
  const main = (live[0] || list[0]).presence;
  let details = t(main.label); // "Original" y "Ajuste personalizado" se traducen; los nombres de preajuste no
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

// ---------- Imágenes de preajustes en internet (para Discord) ----------
// Cada usuario conecta su propio almacenamiento (por ejemplo el Worker de tools/discord-images-worker).
// La clave se guarda cifrada con el sistema (safeStorage) y nunca sale hacia la ventana.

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

// Sube una imagen PNG y devuelve su enlace público. El nombre sale del contenido: si ya se subió, no se repite.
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
    if (!res.ok) { console.error('Imágenes: la subida falló', res.status); return ''; }
    const j = await res.json();
    if (!/^https:\/\//.test(j.url || '')) return '';
    c.uploaded[name] = j.url;
    saveImages();
    return j.url;
  } catch (err) {
    console.error('Imágenes: sin conexión', err.message);
    return '';
  }
});

// ---------- Actualizaciones automáticas (GitHub Releases) ----------
// Busca al abrir y cada 6 horas y descarga en segundo plano. Cuando está lista avisa con una
// notificación de Windows y un aviso en la app; al darle "Actualizar ahora" la app se cierra, se
// instala y se vuelve a abrir sola. Si no, se instala al cerrar la app.

let autoUpdater = null;
const update = { state: 'idle', version: '', percent: 0 };
function sendUpdate() {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('update-status', update);
}
function setUpdate(patch) { Object.assign(update, patch); sendUpdate(); }
function checkUpdates() {
  if (!autoUpdater || update.state === 'downloading' || update.state === 'ready') return;
  autoUpdater.checkForUpdates().catch(() => {});
}
function setupUpdater() {
  if (!app.isPackaged || SELFTEST) { update.state = 'dev'; return; }
  try { ({ autoUpdater } = require('electron-updater')); } catch { update.state = 'dev'; return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'none' }));
  autoUpdater.on('update-available', (i) => setUpdate({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => setUpdate({ percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (i) => {
    setUpdate({ state: 'ready', version: i.version });
    notifyUpdate(i.version);
  });
  autoUpdater.on('error', (err) => {
    console.error('Actualizaciones:', err && err.message);
    if (update.state !== 'ready') setUpdate({ state: 'error' });
  });
  setTimeout(checkUpdates, 8000);
  setInterval(checkUpdates, 6 * 60 * 60 * 1000);
  // Usa la URL de una prueba local en vez de GitHub (solo si se indica al abrir).
  if (process.env.OC_UPDATE_URL) autoUpdater.setFeedURL({ provider: 'generic', url: process.env.OC_UPDATE_URL });
}

// Notificación de Windows cuando la versión nueva ya se descargó. Al darle clic, se actualiza.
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
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data);
}
// Cierra la app, instala en silencio y la vuelve a abrir. No mientras alguna ventana grabe.
function installUpdate() {
  if (update.state !== 'ready' || !autoUpdater) return 'not-ready';
  if (openFiles.size) return 'recording';
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return 'ok';
}

// Al abrir una versión distinta a la de la última vez, se avisa que se actualizó.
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
// Solo la primera ventana muestra el aviso de "se actualizó", una vez.
let justUpdatedShown = false;
ipcMain.handle('update:just-updated', () => {
  if (!justUpdated || justUpdatedShown) return null;
  justUpdatedShown = true;
  return justUpdated;
});

// ---------- Respaldo de preajustes ----------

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

// ---------- Capturadora ocupada ----------

// Programas que suelen tomar capturadoras y cámaras.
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

// Busca restos de OpenCapture que quedaron vivos de una sesión anterior y los cierra,
// y avisa qué otros programas abiertos podrían estar usando la capturadora.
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
  if (killed) console.log(`Se cerraron ${killed} procesos sobrantes de OpenCapture.`);
  return { killed, apps: [...apps] };
});

ipcMain.handle('app:info', (e) => ({
  outputRoot: outputRoot(),
  selftest: SELFTEST,
  platform: process.platform,
  version: app.getVersion(),
  slot: entryOf(e) ? entryOf(e).slot : 1,
}));

ipcMain.handle('window:new', () => { createWindow(); });

// Idioma: lo manda cada ventana al abrir (todas comparten el mismo).
ipcMain.on('app:lang', (e, lang) => {
  if (I18N.getLang() === I18N.resolve(lang)) return;
  I18N.setLang(I18N.resolve(lang));
  updatePresence();
});
ipcMain.handle('app:reload-all', () => {
  if (openFiles.size) return 'recording'; // alguna ventana está grabando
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

// Capturadoras que ya están usando otras ventanas.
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

// Solo abre en el navegador páginas del repositorio de OpenCapture.
const REPO_URL = 'https://github.com/SharkyCodeAndMore/OpenCapture';
const OPENCLIPS_URL = 'https://github.com/SharkyCodeAndMore/OpenClips';
ipcMain.handle('link:open', async (e, url) => {
  const ok = [REPO_URL, OPENCLIPS_URL].some((r) => url === r || (typeof url === 'string' && url.startsWith(r + '/')));
  if (ok) await shell.openExternal(url);
});

// ---------- Conexión con OpenClips ----------
// OpenCapture ya no guarda clips: de eso se encarga OpenClips (otra app del mismo autor).
// Contrato entre las dos apps (ver docs/openclips.md):
//  - OpenCapture escribe %APPDATA%\OpenCapture\estado.json con sus ventanas, si hay señal y el juego (preajuste).
//  - OpenClips escribe %APPDATA%\OpenClips\app.json con la ruta de su .exe.
//  - "OpenClips.exe --guardar" le pide a OpenClips que guarde un clip.

const statusFile = () => path.join(app.getPath('userData'), 'estado.json');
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

// "--guardar" existe desde OpenClips 0.4.0; antes, esa orden abría sus Ajustes.
const OPENCLIPS_MIN = [0, 4, 0];
function versionAtLeast(v, min) {
  const p = String(v || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < min.length; i++) {
    if ((p[i] || 0) !== min[i]) return (p[i] || 0) > min[i];
  }
  return true;
}
// Dónde está OpenClips y qué versión es. Si app.json apunta a un .exe que ya no existe,
// se trata como no instalada. Sin app.json, se busca en la carpeta de siempre (versión antigua).
function openClipsInfo() {
  let info = null;
  try { info = JSON.parse(fs.readFileSync(path.join(app.getPath('appData'), 'OpenClips', 'app.json'), 'utf8')); } catch {}
  if (info) {
    const exe = typeof info.exe === 'string' && /OpenClips\.exe$/i.test(info.exe) && fs.existsSync(info.exe) ? info.exe : '';
    const version = String(info.version || '');
    return { exe, version, canSave: !!exe && versionAtLeast(version, OPENCLIPS_MIN) };
  }
  const old = path.join(app.getPath('home'), 'OpenClips', 'OpenClips.exe');
  return { exe: fs.existsSync(old) ? old : '', version: '', canSave: false };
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
  return { installed: !!info.exe, version: info.version, canSave: info.canSave, running: info.exe ? await openClipsRunning() : false };
});
ipcMain.handle('openclips:open', () => {
  const exe = openClipsExe();
  if (!exe) return false;
  execFile(exe, [], { windowsHide: false }).unref();
  return true;
});
ipcMain.handle('openclips:save', async () => {
  const info = openClipsInfo();
  if (!info.exe) return 'missing';
  if (!info.canSave) return 'old';
  if (!(await openClipsRunning())) return 'closed';
  execFile(info.exe, ['--guardar'], { windowsHide: true }).unref();
  return 'ok';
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

// Grabación larga: se escribe a disco por posiciones conforme llega.
// ---------- Grabaciones a disco ----------
// La grabación se escribe como MP4 fragmentado junto a un archivo "<nombre>.opencapture.json"
// con lo necesario para terminarla. Al detenerse, se convierte a MP4 normal (src/remux.js).
// Si la app se cierra de golpe, ese .json queda y la grabación se termina al volver a abrir.

const sidecar = (file) => file + '.opencapture.json';
const SV_DISKFULL_AFTER = Number(process.env.SV_DISKFULL_AFTER || 0); // pruebas: simula disco lleno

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

function closeFilesOf(owner) {
  for (const [id, f] of openFiles) {
    if (f.owner !== owner) continue;
    openFiles.delete(id);
    f.fh.close().catch(() => {}).then(() => queueConvert(f.file, owner));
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

// Avisa a la ventana que grabó (o a todas si ya no existe).
function notifyRec(owner, payload) {
  const all = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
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
    console.log('Grabación terminada:', path.basename(job.file), JSON.stringify(result));
    notifyRec(job.owner, { file: job.file, name: path.basename(job.file), recovered: job.recovered, ...result });
  }
  converting = false;
}

function remuxScript() {
  // Dentro del instalador, remux.js y mp4-muxer van fuera del .asar para que el hilo los pueda cargar.
  return path.join(__dirname, 'remux.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

async function convertRecording(file) {
  const side = sidecar(file);
  let info;
  try { info = JSON.parse(await fs.promises.readFile(side, 'utf8')); } catch { return { ok: false, error: 'Faltan los datos de la grabación' }; }
  const tmp = file + '.convirtiendo';
  const keepAsIs = async (error) => {
    // Sin espacio se vuelve a intentar en la siguiente apertura. Por otros errores, tras dos intentos
    // se deja el archivo tal cual: se reproduce en la mayoría de los programas.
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
      // Se cortó antes de guardar el primer segundo: no hay nada que conservar.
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

// Al abrir: termina grabaciones que quedaron a medias (la app o la PC se apagaron mientras se grababa).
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

// Prueba "crash": termina la app de golpe, como un corte de luz (sin cerrar archivos ni avisar).
ipcMain.handle('selftest:crash', () => { if (SELFTEST === 'crash') app.exit(1); });

let selftestPending = SELFTEST_WINDOWS;
ipcMain.handle('selftest:done', async (e, result) => {
  const entry = entryOf(e);
  console.log(`SELFTEST_RESULT ventana ${entry ? entry.slot : '?'} ` + JSON.stringify(result));
  try {
    const image = await e.sender.capturePage();
    fs.mkdirSync(outputRoot(), { recursive: true });
    fs.writeFileSync(path.join(outputRoot(), `ui${entry ? entry.slot : ''}.png`), image.toPNG());
  } catch {}
  if (--selftestPending <= 0) setTimeout(() => app.quit(), 200);
});
