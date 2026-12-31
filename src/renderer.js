let hudDoc = null; // the document of the floating controls (src/hud.js)
const $ = (id) => document.getElementById(id) || (hudDoc && hudDoc.getElementById(id));
// Language: chosen by the user in Settings or taken from the system (Spanish, English or French).
const LANG_KEY = 'oc-lang';
const langPref = new URLSearchParams(location.search).get('lang') || localStorage.getItem(LANG_KEY) || '';
I18N.setLang(I18N.resolve(langPref, navigator.language));
const t = I18N.t;
I18N.translateDom(document);
window.api.setLang(I18N.getLang());

const DEFAULTS = {
  videoDeviceId: '',
  audioDeviceId: '', // '' = automatic, 'none' = no audio
  resolution: '1920x1080',
  fps: 60,
  volume: 100,
  muted: false,
  quality: 1,
  color: { ...COLOR_NEUTRAL },
  presetLabel: 'Original', // what Discord shows
  gameName: '', // last chosen preset: OpenClips uses it as the game name
  presetId: '',
  discord: true,
};

let settings = { ...DEFAULTS, color: { ...COLOR_NEUTRAL } };
// Each window (1, 2, 3...) keeps its own settings and uses its own capture card.
const SLOT = Number(new URLSearchParams(location.search).get('slot')) || 1;
const SETTINGS_KEY = SLOT === 1 ? 'sv-settings' : `sv-settings-${SLOT}`;
const FILE_TAG = SLOT === 1 ? '' : ` (ventana ${SLOT})`;
if (SLOT > 1) document.title = `OpenCapture ${SLOT}`;
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch {}
settings.color = { ...COLOR_NEUTRAL, ...settings.color };
// The 0.3 controls (brightness, contrast and saturation in %) move to the new ones.
if ('brightness' in settings || 'saturation' in settings || 'contrast' in settings) {
  const clampPct = (v) => Math.max(-100, Math.min(100, Math.round(v)));
  if (settings.brightness && settings.brightness !== 100) settings.color.exposure = Math.round(Math.log2(settings.brightness / 100) * 100);
  if (settings.contrast && settings.contrast !== 100) settings.color.contrast = clampPct(settings.contrast - 100);
  if (settings.saturation !== undefined && settings.saturation !== 100) settings.color.saturation = clampPct(settings.saturation - 100);
  delete settings.brightness; delete settings.contrast; delete settings.saturation;
}
const persist = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

const CAPTURE_HINT = /ugreen|capture|hdmi|usb video|usb3|cam link|elgato|avermedia|game/i;
const FOLDERS = { recordings: 'Grabaciones', shots: 'Capturas', presets: 'Preajustes' };

const video = $('video');
const colorView = new ColorView(video, $('colorView'));
const recorder = new Recorder();
let appInfo = { outputRoot: '', selftest: '' };
const appInfoReady = window.api.info();
let videoStream = null;
let audioStream = null;
let audioCtx = null;
let gainNode = null;
let sourceNode = null;
let recStartedAt = 0;
let recTimer = null;
let busy = Promise.resolve();

// ---------- Utilities ----------

function toast(text, icon = 'info', isError = false) {
  if (appInfo.selftest === 'shots') return; // clean README screenshots
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  const i = document.createElement('span');
  i.className = 'material-symbols-outlined';
  i.textContent = icon;
  const msg = document.createElement('span');
  msg.textContent = I18N.t(text);
  el.append(i, msg);
  if (window.noticePicture) { // src/appearance.js
    const pic = document.createElement('img');
    pic.className = 'notice-pic';
    pic.alt = '';
    pic.src = window.noticePicture;
    el.prepend(pic);
  }
  $('toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, isError ? 5000 : 2400);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

function setIcon(btn, name) { btn.querySelector('.material-symbols-outlined').textContent = name; }

// Queues operations that touch the devices so they don't step on each other.
function queue(fn) {
  busy = busy.then(fn).catch((err) => { console.error(err); toast(err.message || String(err), 'error', true); });
  return busy;
}

const liveTrack = (stream, kind) => {
  const t = stream && (kind === 'video' ? stream.getVideoTracks() : stream.getAudioTracks())[0];
  return t && t.readyState === 'live' ? t : null;
};

// ---------- Devices ----------

async function listDevices() {
  let devices = await navigator.mediaDevices.enumerateDevices();
  if (devices.some((d) => d.kind === 'videoinput') && devices.every((d) => !d.label)) {
    try {
      const tmp = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      tmp.getTracks().forEach((t) => t.stop());
    } catch {}
    devices = await navigator.mediaDevices.enumerateDevices();
  }
  const real = (d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications';
  return {
    video: devices.filter((d) => d.kind === 'videoinput' && real(d)),
    audio: devices.filter((d) => d.kind === 'audioinput' && real(d)),
  };
}

// Picks a capture card that no other window is using.
function pickVideo(list, taken) {
  const free = list.filter((d) => !taken.includes(d.deviceId));
  const found = free.find((d) => d.deviceId === settings.videoDeviceId)
    || free.find((d) => CAPTURE_HINT.test(d.label));
  if (found || SLOT > 1) return found || null; // extra windows don't grab the webcam on their own
  return free.find((d) => !/virtual/i.test(d.label)) || free[0] || null;
}

function pickAudio(list, videoDevice) {
  if (settings.audioDeviceId === 'none') return null;
  const saved = list.find((d) => d.deviceId === settings.audioDeviceId);
  if (saved) return saved;
  if (!videoDevice) return null;
  // The capture card audio shares a group (same USB device) with the video.
  const name = videoDevice.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
  return list.find((d) => d.groupId && d.groupId === videoDevice.groupId)
    || list.find((d) => name && d.label.includes(name))
    || list.find((d) => CAPTURE_HINT.test(d.label))
    || (['fake', 'disconnect', 'crash', 'close', 'hold'].includes(appInfo.selftest) ? list[0] : null)
    || null;
}

function fillSelect(select, items, selected) {
  select.replaceChildren();
  for (const [value, label, disabled] of items) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    o.disabled = !!disabled;
    select.append(o);
  }
  select.value = selected;
}

function showEmpty(title, text) {
  $('emptyTitle').textContent = t(title);
  $('emptyText').textContent = t(text);
  $('empty').classList.remove('hidden');
  reportPresence();
}

// Discord status: "OpenCapture" with the preset below; with storage connected, its image too.
let discordAvailable = true;
let imagesConnected = false;
let presenceSeq = 0;
async function reportPresence() {
  const seq = ++presenceSeq;
  const live = $('empty').classList.contains('hidden') && !!video.srcObject && !noSignal;
  let p = null;
  try { p = findPreset(settings.presetId); } catch {} // presets aren't loaded yet
  let image = '', smallImage = '';
  if (settings.discord && imagesConnected && p) {
    [image, smallImage] = await Promise.all([presetImageUrl(p), appIconUrl()]);
    if (seq !== presenceSeq) return; // a newer change arrived while uploading
  }
  const audio = (liveTrack(audioStream, 'audio') || {}).label || '';
  window.api.setPresence({ enabled: settings.discord, live, label: settings.presetLabel, game: settings.gameName, audio, image, smallImage })
    .then((ok) => { discordAvailable = ok; $('discordHint').classList.toggle('hidden', ok); })
    .catch(() => {});
}

// Preset image for Discord: its image or its icon with color, as a 256 px PNG.
const imageUrlCache = new Map();
async function presetImageUrl(p) {
  await presetsReady;
  const key = (p.icon && p.icon.image) || JSON.stringify(p.icon);
  if (imageUrlCache.has(key)) return imageUrlCache.get(key);
  try {
    const blob = await presetImagePng(p);
    const url = await window.api.uploadImage(new Uint8Array(await blob.arrayBuffer()));
    if (url) imageUrlCache.set(key, url);
    return url;
  } catch { return ''; }
}
async function presetImagePng(p) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  if (p.icon && p.icon.image) {
    const img = new Image();
    img.src = p.icon.image;
    await img.decode();
    ctx.drawImage(img, 0, 0, 256, 256);
  } else {
    ctx.fillStyle = (p.icon && p.icon.bg) || '#e5484d';
    ctx.fillRect(0, 0, 256, 256);
    await document.fonts.load('150px "Material Symbols Outlined"');
    ctx.fillStyle = '#fff';
    ctx.font = '150px "Material Symbols Outlined"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((p.icon && p.icon.symbol) || 'sports_esports', 128, 132);
  }
  return new Promise((r) => c.toBlob(r, 'image/png'));
}
let appIconPromise = null;
function appIconUrl() {
  if (!appIconPromise) {
    appIconPromise = fetch('assets/icon.png').then((r) => r.arrayBuffer())
      .then((b) => window.api.uploadImage(new Uint8Array(b)))
      .then((url) => { if (!url) appIconPromise = null; return url; })
      .catch(() => { appIconPromise = null; return ''; });
  }
  return appIconPromise;
}

async function refreshImagesStatus(st) {
  st = st || await window.api.imagesStatus();
  imagesConnected = st.connected;
  $('imagesStatus').textContent = st.connected
    ? t('Conectado a {host}. La imagen del preajuste sale en Discord.', { host: st.host })
    : t('Sin conectar: Discord muestra el ícono de OpenCapture.');
  $('imagesImport').classList.toggle('hidden', st.connected);
  $('imagesDisconnect').classList.toggle('hidden', !st.connected);
}
function setPresetLabel(label) {
  if (settings.presetLabel === label) return;
  settings.presetLabel = label;
  persist();
  reportPresence();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// While the capture card is busy, it retries on its own every few seconds.
let retryTimer = null;
function scheduleRetry() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => queue(async () => {
    if (!liveTrack(videoStream, 'video')) await restart();
  }), 4000);
}
function cancelRetry() { clearTimeout(retryTimer); retryTimer = null; }

function stopStream(stream) { if (stream) stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); }

async function openVideo(devices) {
  stopStream(videoStream);
  videoStream = null;
  video.srcObject = null;

  const taken = await window.api.devicesInUse();
  const device = pickVideo(devices.video, taken);
  const options = devices.video.map((d) => {
    const used = taken.includes(d.deviceId);
    return [d.deviceId, (d.label || t('Cámara')) + (used ? ' ' + t('(en uso en otra ventana)') : ''), used];
  });
  if (!device) options.unshift(['', t('Sin capturadora')]);
  fillSelect($('videoDevice'), options, device ? device.deviceId : '');
  if (!device) {
    window.api.claimDevice(null);
    if (taken.length || SLOT > 1) {
      showEmpty('No hay otra capturadora libre',
        'Conecta otra capturadora para esta ventana, o elige un dispositivo en Ajustes. Se conecta sola al detectarla.');
    } else {
      showEmpty('No se detecta la capturadora', 'Conecta la capturadora por USB y la consola por HDMI. Se reconecta sola.');
    }
    return null;
  }
  await window.api.claimDevice(device.deviceId);

  const [w, h] = settings.resolution.split('x').map(Number);
  const constraints = {
    video: {
      deviceId: { exact: device.deviceId },
      width: { ideal: w },
      height: { ideal: h },
      frameRate: { ideal: settings.fps },
    },
  };
  const busy = (err) => err.name === 'NotReadableError' || err.name === 'AbortError';
  try {
    // Windows takes a moment to release the capture card (when changing settings or when the console
    // sleeps and wakes up): it retries a few times before treating it as busy.
    for (let attempt = 0; ; attempt++) {
      try {
        videoStream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        if (!busy(err)) throw err;
        if (attempt === 3) {
          // Still busy: close OpenCapture leftovers and find which program has it.
          const diag = await window.api.diagnoseDevice();
          if (!diag.killed) { err.apps = diag.apps; throw err; }
          await sleep(800);
        } else if (attempt > 3) {
          throw err;
        } else {
          await sleep(600);
        }
      }
    }
  } catch (err) {
    window.api.claimDevice(null);
    if (busy(err)) {
      showEmpty('La capturadora está ocupada', err.apps && err.apps.length
        ? t('La está usando: {apps}. Ciérralo y la imagen vuelve sola.', { apps: err.apps.map((a) => t(a)).join(', ') })
        : 'Otra aplicación la está usando. Ciérrala y la imagen vuelve sola.');
    } else {
      showEmpty('No se pudo abrir la capturadora', err.message || err.name);
    }
    scheduleRetry();
    return null;
  }
  cancelRetry();

  const track = videoStream.getVideoTracks()[0];
  track.contentHint = 'motion';
  // The capture card disconnected or the console turned off: if recording, what was recorded is saved
  // and recording continues in a new file when the signal returns.
  track.onended = () => queue(async () => {
    if (recorder.recording) {
      resumeRec = true;
      toast('Se perdió la señal: la grabación se guardó hasta aquí. Se reanuda al volver.', 'videocam_off');
    } else if (clipsOrder || clips.recording === 'yes') {
      // Only if it was still recording: a recording the user stopped doesn't come back.
      const stopped = await window.api.openClipsStop(!!clipsOrder) === 'stopped';
      waitForClips(false);
      resumeClips = stopped;
      if (stopped) toast('Se perdió la señal: la grabación se guardó hasta aquí. Se reanuda al volver.', 'videocam_off');
      updateIndicators();
    }
    await restart();
  });
  video.srcObject = videoStream;
  $('empty').classList.add('hidden');
  updateSignalInfo(track);
  reportPresence();
  return device;
}

function updateSignalInfo(track) {
  const s = track.getSettings();
  const caps = track.getCapabilities ? track.getCapabilities() : {};
  const maxW = caps.width && caps.width.max, maxFps = caps.frameRate && caps.frameRate.max;
  for (const o of $('resolution').options) o.disabled = !!maxW && Number(o.value.split('x')[0]) > maxW;
  for (const o of $('fps').options) o.disabled = !!maxFps && Number(o.value) > Math.ceil(maxFps);
  let text = t('Señal actual: {w} x {h} a {fps} fps.', { w: s.width, h: s.height, fps: Math.round(s.frameRate || 0) });
  if (maxW) text += ' ' + t('Máximo de esta capturadora: {w} x {h} a {fps} fps.', { w: maxW, h: caps.height.max, fps: Math.round(maxFps) });
  $('signalInfo').textContent = text;
}

async function openAudio(devices, videoDevice) {
  stopStream(audioStream);
  audioStream = null;
  if (sourceNode) { sourceNode.disconnect(); sourceNode = null; }

  const device = pickAudio(devices.audio, videoDevice);
  const auto = settings.audioDeviceId === '' && device ? ` (${device.label})` : '';
  fillSelect($('audioDevice'), [
    ['', t('Automático') + auto],
    ...devices.audio.map((d) => [d.deviceId, d.label || t('Entrada de audio')]),
    ['none', t('Sin audio')],
  ], settings.audioDeviceId);
  if ($('audioDevice').selectedIndex < 0) $('audioDevice').value = '';
  if (!device || !videoDevice) return;

  try {
    audioStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: device.deviceId },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        sampleRate: { ideal: 48000 },
      },
    });
  } catch (err) {
    toast('No se pudo abrir el audio de la capturadora', 'volume_off', true);
    return;
  }

  if (!audioCtx) {
    audioCtx = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
    gainNode = audioCtx.createGain();
    gainNode.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  sourceNode = audioCtx.createMediaStreamSource(audioStream);
  sourceNode.connect(gainNode);
  // Meter separate from the volume: even when muted in the app, we know if the console sends sound.
  if (!analyser) { analyser = audioCtx.createAnalyser(); analyser.fftSize = 2048; }
  sourceNode.connect(analyser);
  applyVolume();
  reportPresence(); // estado.json carries the audio device for OpenClips
}

// ---------- Console off ----------
// With the console off or asleep, the capture card sends its own still "No Signal" picture.
// Two ways to recognize it (it only changes "live" in estado.json for OpenClips and the Discord status):
//  1. Known screen (src/assets/no-signal): black background with the label in the middle, still and
//     silent for 2 s. A black loading screen doesn't have that label, so it isn't mistaken for it.
//  2. Other capture cards: a completely still picture and digital silence for 20 s in a row.
// As soon as anything moves or makes a sound, it counts as signal again.
let analyser = null;
let noSignal = false;
const KNOWN_MS = 2000;
const GENERIC_MS = 20000;
const NO_SIGNAL_SCREENS = ['assets/no-signal/ugreen-25773.png'];
const signalCheck = { prev: null, since: 0 };
const probe = document.createElement('canvas');
probe.width = 64; probe.height = 36;
const probeCtx = probe.getContext('2d', { willReadFrequently: true });
// Crop of the center of the picture, where the label is, in more detail.
const center = document.createElement('canvas');
center.width = 96; center.height = 36;
const centerCtx = center.getContext('2d', { willReadFrequently: true });
const audioProbe = new Float32Array(2048);
const noSignalScreens = [];

function lumaOf(ctx, w, h) {
  const px = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) out[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  return out;
}
// Takes a picture (video or reference) and returns the overall and center luminance.
function readFrame(src, w, h) {
  probeCtx.drawImage(src, 0, 0, 64, 36);
  centerCtx.drawImage(src, w * 0.4, h * 0.42, w * 0.2, h * 0.18, 0, 0, 96, 36);
  return { luma: lumaOf(probeCtx, 64, 36), center: lumaOf(centerCtx, 96, 36) };
}
for (const url of NO_SIGNAL_SCREENS) {
  const img = new Image();
  img.onload = () => noSignalScreens.push(readFrame(img, img.naturalWidth, img.naturalHeight).center);
  img.src = url;
}

// Similarity between two pictures (correlation from -1 to 1). A flat picture resembles nothing.
function similarity(a, b) {
  let ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; }
  ma /= a.length; mb /= b.length;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    ab += x * y; aa += x * x; bb += y * y;
  }
  return aa < 1e-3 || bb < 1e-3 ? 0 : ab / Math.sqrt(aa * bb);
}
// Is it the known "No Signal" screen? Almost all black outside the center, and the same label.
function isKnownNoSignal(frame, screens = noSignalScreens) {
  let bright = 0, outside = 0;
  for (let y = 0; y < 36; y++) {
    for (let x = 0; x < 64; x++) {
      if (x >= 24 && x < 40 && y >= 14 && y < 23) continue; // label area
      outside++;
      if (frame.luma[y * 64 + x] > 30) bright++;
    }
  }
  if (bright / outside > 0.01) return false;
  return screens.some((ref) => similarity(frame.center, ref) > 0.8);
}

// Pure step (so it can be tested): takes the luminance, the audio peak, and whether it looks like the known screen.
function stepSignal(state, luma, peak, now, known = false) {
  let still = false;
  if (state.prev && state.prev.length === luma.length) {
    let sum = 0, max = 0;
    for (let i = 0; i < luma.length; i++) {
      const d = Math.abs(luma[i] - state.prev[i]);
      sum += d;
      if (d > max) max = d;
    }
    still = sum / luma.length < 0.4 && max < 6;
  }
  state.prev = luma;
  const silent = peak < 1e-4;
  if (!(still && silent)) { state.since = now; return false; }
  return now - state.since >= (known ? KNOWN_MS : GENERIC_MS);
}

function sampleSignal() {
  if (!video.videoWidth || !liveTrack(videoStream, 'video') || !$('empty').classList.contains('hidden')) {
    signalCheck.prev = null;
    signalCheck.since = performance.now();
    return setNoSignal(false);
  }
  const frame = readFrame(video, video.videoWidth, video.videoHeight);
  let peak = 0;
  if (analyser && liveTrack(audioStream, 'audio')) {
    analyser.getFloatTimeDomainData(audioProbe);
    for (let i = 0; i < audioProbe.length; i++) { const a = Math.abs(audioProbe[i]); if (a > peak) peak = a; }
  }
  setNoSignal(stepSignal(signalCheck, frame.luma, peak, performance.now(), isKnownNoSignal(frame)));
}
function setNoSignal(v) {
  if (v === noSignal) return;
  noSignal = v;
  reportPresence();
}
setInterval(sampleSignal, 500);

let resumeRec = false; // the recording stopped for lack of signal: it resumes when it returns
async function restart() {
  if (recorder.recording) await stopRecording();
  await recorder.stop();
  const devices = await listDevices();
  const device = await openVideo(devices);
  await openAudio(devices, device);
  await syncRecorder();
  if (resumeRec && liveTrack(videoStream, 'video')) {
    resumeRec = false;
    if (await startRecording(true)) toast('Volvió la señal: se sigue grabando en un archivo nuevo', 'radio_button_checked');
  }
  resumeWithClips();
}

// ---------- Volume ----------

function applyVolume() {
  const silent = settings.muted || settings.volume === 0;
  if (gainNode) gainNode.gain.value = silent || appInfo.selftest ? 0 : settings.volume / 100;
  $('volume').value = settings.volume;
  setIcon($('muteBtn'), silent ? 'volume_off' : settings.volume < 50 ? 'volume_down' : 'volume_up');
  $('muteBtn').classList.toggle('off', silent);
}

function setVolume(v) {
  settings.volume = Math.max(0, Math.min(100, Math.round(v)));
  if (settings.volume > 0) settings.muted = false;
  persist();
  applyVolume();
}

function toggleMute() {
  settings.muted = !settings.muted;
  persist();
  applyVolume();
}

// ---------- Recording, screenshots and clips (OpenClips) ----------
// OpenClips makes the recordings: if it is closed, it is opened. Without it, OpenCapture offers it.

let clips = { open: false, here: false, recording: 'no' }; // what OpenClips says about this window
let clipsOrder = null; // OpenClips was asked to record and hasn't said it is doing it yet
let resumeClips = false; // like resumeRec, for a recording OpenClips was making
const isRecording = () => recorder.recording || clips.recording === 'yes';

function waitForClips(on) {
  clearTimeout(clipsOrder);
  // OpenClips tries for about 10 s, and says so itself if it can't.
  clipsOrder = on ? setTimeout(() => { clipsOrder = null; updateIndicators(); }, 15000) : null;
  updateIndicators();
}

function showClips(state) {
  if (!state) return;
  if (state.recording === 'yes' && clipsOrder) offerFullscreen();
  if (state.recording !== 'yes') endWindowHint();
  clips = state;
  if (clips.recording === 'yes') { waitForClips(false); resumeClips = false; finishLookChange(); }
  updateIndicators();
  resumeWithClips();
  if (!isRecording() && lateOffer) { const v = lateOffer; lateOffer = ''; offerUpdate(v); }
}
window.api.onOpenClipsState(showClips);

// OpenClips copies the window at the size it has: in a small one the video comes out less sharp, with a bit of the
// title bar. Offered only while the notices float, because otherwise this one would end up in the video.
const WINDOW_HINT_KEY = 'oc-window-hint';
let windowHint = null;
const isFullscreen = () => innerWidth === screen.width && innerHeight === screen.height;
function offerFullscreen() {
  const banner = $('banner');
  if (isFullscreen() || localStorage.getItem(WINDOW_HINT_KEY) === 'off' || banner.ownerDocument === document || !banner.classList.contains('hidden')) return;
  showBanner({
    icon: 'fullscreen',
    title: t('Grabas en ventana'),
    text: t('El video sale menos nítido que en pantalla completa. Este aviso no sale en el video.'),
    actions: [
      { label: t('Pantalla completa'), primary: true, onClick: () => { endWindowHint(); window.api.setFullscreen(true); } },
      { label: t('No volver a avisar'), onClick: () => { endWindowHint(); localStorage.setItem(WINDOW_HINT_KEY, 'off'); } },
    ],
  });
  windowHint = setTimeout(endWindowHint, 12000);
}
function endWindowHint() {
  if (!windowHint) return;
  clearTimeout(windowHint);
  windowHint = null;
  hideBanner();
}

// The signal is back: waits for OpenClips to finish the previous file and to see this window again
// (it only looks at the one in front). If it was closed meanwhile, OpenCapture records.
function resumeWithClips() {
  if (!resumeClips || !liveTrack(videoStream, 'video')) return;
  if (clips.open && !(clips.here && clips.recording === 'no')) return;
  resumeClips = false;
  queue(beginRecording);
}

// The console is off or asleep: the capture card only sends its "No Signal" picture.
function noPicture() {
  toast('La consola no está mandando imagen. Enciéndela o despiértala e intenta de nuevo.', 'videocam_off', true);
}

async function beginRecording() {
  if (isRecording()) return;
  if (!liveTrack(videoStream, 'video')) return toast('No hay señal para grabar', 'videocam_off');
  waitForClips(true);
  let r = await window.api.openClipsRecord();
  if (r === 'closed') {
    toast('Abriendo OpenClips para grabar', 'open_in_new');
    if (await window.api.openClipsWake()) r = await window.api.openClipsRecord();
    if (r === 'ok') waitForClips(true); // the time it took to open doesn't count
  }
  if (r === 'ok') return; // no notice here: it would end up in the video, and OpenClips shows its own
  waitForClips(false);
  if (r === 'other') return toast('OpenClips está grabando otra ventana. Detén esa grabación primero.', 'error', true);
  if (r === 'other-saving') return toast('OpenClips está guardando otra grabación. Intenta de nuevo en un momento.', 'info');
  if (r === 'other-window') return toast('OpenClips todavía está en otra ventana de OpenCapture. Intenta de nuevo en un momento.', 'info');
  if (r === 'missing') return offerOpenClips();
  if (r === 'old') return toast('Actualiza OpenClips para grabar desde OpenCapture', 'info');
  toast(r === 'closed' ? 'OpenClips no se pudo abrir' : 'OpenClips no respondió. Intenta de nuevo.', 'error', true);
}

// OpenClips makes the recordings and the clips: without it, the way to get it.
// In the version of the Store it only says "coming soon": the rules don't allow giving out an app that isn't there.
const getOpenClips = () => window.api.openLink('https://github.com/SharkyCodeAndMore/OpenClips/releases/latest');
function offerOpenClips() {
  showBanner({
    icon: 'movie',
    title: t(appInfo.store ? 'Grabar llegará con OpenClips' : 'Para grabar necesitas OpenClips'),
    text: appInfo.store ? t('Es otra app gratuita del mismo autor. Próximamente en Microsoft Store.') : t('Es gratis y del mismo autor. Graba, guarda clips y ordena todo por juego.'),
    actions: appInfo.store ? [{ label: t('Entendido') }] : [{ label: t('Ver OpenClips en GitHub'), primary: true, onClick: getOpenClips }, { label: t('Ahora no') }],
  });
}

function updateIndicators() {
  // OpenClips records what the window shows, so the red mark would end up in the video.
  $('recPill').classList.toggle('hidden', !recorder.recording || clips.recording === 'yes');
}

// Turns the encoder on or off as needed (only while recording).
async function syncRecorder() {
  const vTrack = liveTrack(videoStream, 'video');
  const wanted = !!vTrack && recorder.recording;
  recorder.bufferSeconds = 0;
  if (wanted && !recorder.running) {
    await recorder.start({ videoTrack: vTrack, audioTrack: liveTrack(audioStream, 'audio'), quality: settings.quality });
  } else if (!wanted && recorder.running) {
    await recorder.stop();
  }
  updateIndicators();
}

recorder.onError = (err) => queue(async () => {
  toast(t('Falló el codificador de video: {msg}', { msg: err.message || err }), 'error', true);
  if (recorder.recording) await stopRecording();
  await recorder.stop();
  updateIndicators();
});

// OpenClips saves the clips: here we only ask for one. OpenClips shows its own notice,
// so an OpenCapture notice doesn't end up inside the next clip.
async function saveClip() {
  // Without signal, OpenClips has already gone back to the desktop and the clip would be of that.
  if (noSignal && !clips.here) return noPicture();
  const r = await window.api.openClipsSave();
  if (r === 'missing') {
    offerOpenClips();
  } else if (r === 'old') {
    toast('Actualiza OpenClips a la versión 0.4.0 o posterior para guardar clips desde OpenCapture. Mientras, usa la tecla de OpenClips.', 'info');
  } else if (r === 'closed') {
    // There is nothing to save yet: it keeps the last minutes only while it is open.
    toast(await window.api.openClipsWake() ? 'OpenClips estaba cerrada y ya se abrió. Los clips se guardan a partir de ahora.' : 'OpenClips no se pudo abrir', 'info');
  }
  return r;
}

async function refreshOpenClips() {
  const st = await window.api.openClipsStatus();
  const ver = st.version ? ' ' + t('(versión {v})', { v: st.version }) : '';
  $('openClipsStatus').textContent = !st.installed
    ? t('OpenClips no está instalada.')
    : !st.canSave ? t('Instalada{ver}. Actualízala a la 0.4.0 o posterior para guardar clips con C o F9; mientras, usa su propia tecla.', { ver })
    : st.running ? t('Instalada y abierta{ver}. Usa C, F9 o su propia tecla para guardar un clip.', { ver }) : t('Instalada{ver}, pero cerrada.', { ver });
  const theirs = st.installed && st.canRecord;
  $('recordWith').textContent = theirs ? t('OpenClips se encarga de todo: ahí eliges la calidad, el audio y la carpeta. Si está cerrada, se abre sola al grabar.')
    : st.installed ? t('Tu versión de OpenClips todavía no graba desde aquí: actualízala.')
    : appInfo.store ? t('Las grabaciones y los clips llegarán con OpenClips, otra app gratuita del mismo autor.')
    : t('Para grabar y guardar clips necesitas OpenClips. Es gratis y del mismo autor.');
  $('openClipsOpen').classList.toggle('hidden', !st.installed);
  $('openClipsGet').classList.toggle('hidden', st.installed);
  if (appInfo.store) {
    $('openClipsGet').disabled = true;
    $('openClipsGet').textContent = t('Próximamente en Microsoft Store');
  }
  return st;
}
refreshOpenClips();
$('openClipsOpen').onclick = async () => { await window.api.openClipsOpen(); setTimeout(refreshOpenClips, 2500); };
$('openClipsGet').onclick = getOpenClips;

const MIN_FREE_START = 2 * 2 ** 30; // don't start recording with less than 2 GB free
const MIN_FREE_KEEP = 400 * 2 ** 20; // stop before the disk fills up
let spaceTimer = null;

// OpenCapture's own recorder. No button or key leads here any more: only the tests, until OpenClips is in the Store.
async function startRecording(quiet = false) {
  if (!liveTrack(videoStream, 'video')) return toast('No hay señal para grabar', 'videocam_off');
  finishLookChange(); // src/appearance.js
  const free = await window.api.diskFree();
  if (free < MIN_FREE_START) {
    toast(t('Queda muy poco espacio en el disco ({gb} GB). Libera espacio para grabar.', { gb: (free / 2 ** 30).toFixed(1) }), 'error', true);
    return null;
  }
  if (!recorder.running) {
    await recorder.start({
      videoTrack: liveTrack(videoStream, 'video'),
      audioTrack: liveTrack(audioStream, 'audio'),
      quality: settings.quality,
    });
    recorder.bufferSeconds = 0;
  }
  const file = await recorder.startRecording(FOLDERS.recordings, `Grabación ${stamp()}${FILE_TAG}.mp4`);
  if (!file) return;
  recStartedAt = Date.now();
  const tick = () => {
    const s = Math.floor((Date.now() - recStartedAt) / 1000);
    const p = (n) => String(n).padStart(2, '0');
    $('recTime').textContent = (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + `${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
  };
  tick();
  recTimer = setInterval(tick, 500);
  clearInterval(spaceTimer);
  spaceTimer = setInterval(() => queue(async () => {
    if (!recorder.recording) return;
    if (await window.api.diskFree() < MIN_FREE_KEEP) {
      await stopRecording();
      toast('El disco está casi lleno: se detuvo la grabación y se guardó hasta aquí.', 'error', true);
    }
  }), 15000);
  updateIndicators();
  if (!quiet) toast('Grabando', 'radio_button_checked');
  return file;
}

// Couldn't write (disk full, drive disconnected...): stop and keep what was written.
recorder.onWriteError = (err) => queue(async () => {
  if (!recorder.recording) return;
  await stopRecording();
  const full = /ENOSPC|space/i.test(String(err && err.message));
  toast(full ? 'El disco se llenó: se detuvo la grabación y se guardó hasta donde alcanzó.'
    : 'No se pudo seguir escribiendo la grabación: se guardó hasta donde alcanzó.', 'error', true);
});

// The recording is now on disk (it becomes a regular MP4 when it ends).
const recEvents = [];
window.api.onRecFinished((r) => {
  recEvents.push(r);
  if (r.ok) toast(r.recovered ? t('Se recuperó una grabación que quedó a medias: {name}', { name: r.name }) : 'Grabación guardada', 'movie');
  else if (r.error === 'vacia') toast('La grabación se cortó antes de guardar el primer segundo: no quedó nada.', 'error', true);
  else if (r.error === 'espacio') toast('La grabación se guardó, pero falta espacio para terminar de prepararla. Libera espacio y vuelve a abrir OpenCapture.', 'error', true);
  else toast('La grabación se guardó, pero no se pudo terminar de preparar. Se reproduce en la mayoría de los programas.', 'error', true);
});

async function stopRecording() {
  clearInterval(recTimer);
  clearInterval(spaceTimer);
  const result = await recorder.stopRecording(); // the notice comes with rec-finished, once it's prepared
  await syncRecorder();
  return result;
}

const toggleRecording = () => queue(() => {
  resumeRec = false;
  if (recorder.recording) return stopRecording();
  if (clips.recording === 'saving') return;
  if (resumeClips) { resumeClips = false; return updateIndicators(); } // it was waiting for the signal
  if (clips.recording === 'yes' || clipsOrder) {
    const cancel = !!clipsOrder;
    waitForClips(false);
    return window.api.openClipsStop(cancel);
  }
  if (noSignal) return noPicture();
  return beginRecording();
});

// No button or key leads here any more: OpenClips takes the pictures. The tests use it.
async function screenshot() {
  if (!video.videoWidth) return toast('No hay imagen que capturar', 'videocam_off');
  let blob;
  if (colorView.active && colorView.render()) {
    // With color correction: saved as it looks (taken right after drawing).
    blob = await new Promise((r) => $('colorView').toBlob(r, 'image/png'));
  } else {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  }
  const data = new Uint8Array(await blob.arrayBuffer());
  const file = await window.api.saveFile(FOLDERS.shots, `Captura ${stamp()}${FILE_TAG}.png`, data);
  toast('Captura guardada', 'photo_camera');
  return file;
}

// ---------- Interface ----------

const panel = $('settings');
const colorPanel = $('colorPanel'); // on its own, at one side, so the game stays in sight
const help = $('help');
const toggle = (el, force) => el.classList.toggle('hidden', force === undefined ? undefined : !force);

let idleTimer = null;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const overBar = $('bar').matches(':hover');
    const open = !panel.classList.contains('hidden') || !colorPanel.classList.contains('hidden') || !help.classList.contains('hidden') || !gallery.classList.contains('hidden');
    if (!overBar && !open && $('empty').classList.contains('hidden')) document.body.classList.add('idle');
  }, 2500);
}
window.addEventListener('mousemove', wake);
window.addEventListener('mousedown', wake);

$('muteBtn').onclick = toggleMute;
$('volume').oninput = (e) => setVolume(Number(e.target.value));
$('helpBtn').onclick = () => toggle(help);
$('helpClose').onclick = () => toggle(help, false);
const about = $('about');
$('aboutOpen').onclick = () => {
  $('aboutOpenClips').classList.toggle('hidden', appInfo.store); // it opens GitHub, see refreshOpenClips
  $('aboutVersion').textContent = t('Versión {v}', { v: appInfo.version || '' });
  toggle(about, true);
};
$('aboutClose').onclick = () => toggle(about, false);
about.onclick = (e) => { if (e.target === about) toggle(about, false); };
$('aboutRepo').onclick = () => window.api.openLink('https://github.com/SharkyCodeAndMore/OpenCapture');
$('aboutIssues').onclick = () => window.api.openLink('https://github.com/SharkyCodeAndMore/OpenCapture/issues');
$('aboutLicense').onclick = () => window.api.openLink('https://github.com/SharkyCodeAndMore/OpenCapture/blob/main/LICENSE');
$('aboutOpenClips').onclick = () => window.api.openLink('https://github.com/SharkyCodeAndMore/OpenClips');
// The language is the same for every window; changing it reloads them.
$('language').value = langPref;
$('language').onchange = (e) => {
  const value = e.target.value;
  $('language').value = langPref;
  if (isRecording()) return toast('Detén la grabación antes de cambiar el idioma', 'error', true);
  const setPref = (v) => (v ? localStorage.setItem(LANG_KEY, v) : localStorage.removeItem(LANG_KEY));
  setPref(value);
  window.api.reloadAll().then((r) => {
    if (r !== 'recording') return;
    setPref(langPref);
    toast('Detén la grabación antes de cambiar el idioma', 'error', true);
  });
};
help.onclick = (e) => { if (e.target === help) toggle(help, false); };
$('colorBtn').onclick = () => { toggle(panel, false); toggle(colorPanel); };
$('colorClose').onclick = () => toggle(colorPanel, false);
panel.onclick = (e) => { if (e.target === panel) toggle(panel, false); };
$('settingsBtn').onclick = () => { toggle(colorPanel, false); toggle(panel); if (!panel.classList.contains('hidden')) refreshOpenClips(); };
// Settings are split into tabs; it opens in the one used last.
const TAB_KEY = 'oc-settings-tab';
function showTab(name) {
  const tabs = [...$('settingsTabs').querySelectorAll('button')];
  if (!tabs.some((b) => b.dataset.tab === name)) name = 'input';
  for (const b of tabs) b.classList.toggle('on', b.dataset.tab === name);
  for (const s of $('settingsBody').children) s.classList.toggle('hidden', s.dataset.tab !== name);
  $('settingsBody').scrollTop = 0;
  localStorage.setItem(TAB_KEY, name);
}
for (const b of $('settingsTabs').querySelectorAll('button')) b.onclick = () => { b.blur(); showTab(b.dataset.tab); };
showTab(localStorage.getItem(TAB_KEY));
$('settingsClose').onclick = () => toggle(panel, false);
$('fsBtn').onclick = () => window.api.toggleFullscreen();
$('newWinBtn').onclick = () => window.api.newWindow();
$('retryBtn').onclick = () => queue(restart);
video.ondblclick = () => window.api.toggleFullscreen();
video.onclick = () => toggle(colorPanel, false);

window.api.onFullscreen((on) => { setIcon($('fsBtn'), on ? 'fullscreen_exit' : 'fullscreen'); if (on) endWindowHint(); });

function bindSetting(id, key, parse, after) {
  $(id).value = String(settings[key]);
  $(id).onchange = (e) => {
    settings[key] = parse(e.target.value);
    persist();
    e.target.blur();
    after();
  };
}
bindSetting('videoDevice', 'videoDeviceId', String, () => queue(restart));
bindSetting('audioDevice', 'audioDeviceId', String, () => queue(restart));
bindSetting('resolution', 'resolution', String, () => queue(restart));
bindSetting('fps', 'fps', Number, () => queue(restart));

// ---------- Picture: color and light ----------

const signed = (v) => (v > 0 ? '+' : '') + v;
const SLIDERS = {
  lightSliders: [
    { key: 'exposure', label: t('Exposición'), min: -200, max: 200, step: 5, fmt: (v) => (v > 0 ? '+' : '') + (v / 100).toFixed(2) + ' EV' },
    { key: 'highlights', label: t('Altas luces'), min: -100, max: 100 },
    { key: 'midtones', label: t('Medios tonos'), min: -100, max: 100 },
    { key: 'shadows', label: t('Sombras'), min: -100, max: 100 },
    { key: 'contrast', label: t('Contraste'), min: -100, max: 100 },
  ],
  colorSliders: [
    { key: 'vibrance', label: t('Intensidad'), min: -100, max: 100 },
    { key: 'saturation', label: t('Saturación'), min: -100, max: 100 },
    { key: 'temperature', label: t('Temperatura'), min: -100, max: 100, fmt: (v) => (v ? signed(v) + ' ' + t(v > 0 ? 'cálida' : 'fría') : '0') },
    { key: 'tint', label: t('Matiz'), min: -100, max: 100, fmt: (v) => (v ? signed(v) + ' ' + t(v > 0 ? 'magenta' : 'verde') : '0') },
  ],
};

// User presets: name, color settings and icon (own image or symbol with color).
// Shared by all windows.
const PRESET_KEY = 'sv-color-presets';
const SYMBOLS = [
  'sports_esports', 'videogame_asset', 'stadia_controller', 'swords', 'star', 'favorite',
  'bolt', 'local_fire_department', 'rocket_launch', 'pets', 'castle', 'landscape',
  'nightlight', 'light_mode', 'palette', 'music_note', 'movie', 'tv',
];
const SWATCHES = ['#e5484d', '#f76b15', '#ffc53d', '#46a758', '#12a594', '#0090ff', '#6e56cf', '#d6409f', '#3a3a40'];
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let presets = [];
function loadPresets() {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESET_KEY) || '[]');
    // 0.4 stored { name: settings }: converted to the new list with a default icon.
    presets = Array.isArray(raw) ? raw : Object.entries(raw).map(([name, color], i) => ({
      id: newId() + i, name, color, icon: { symbol: SYMBOLS[0], bg: SWATCHES[i % SWATCHES.length] },
    }));
  } catch { presets = []; }
}
// Own pictures are files (src/presetimages.js). Here icon.file is the name of the file and icon.image
// the picture itself, which is only stored with the preset if the file couldn't be written.
const usedImages = (list) => (Array.isArray(list) ? list : []).map((p) => p && p.icon && p.icon.file).filter(Boolean);
function savePresets() {
  try {
    let before = [];
    try { before = usedImages(JSON.parse(localStorage.getItem(PRESET_KEY) || '[]')); } catch {}
    localStorage.setItem(PRESET_KEY, JSON.stringify(presets.map((p) => (p.icon && p.icon.file ? { ...p, icon: { ...p.icon, image: undefined } } : p))));
    const now = new Set(usedImages(presets));
    const unused = before.filter((f) => !now.has(f));
    if (unused.length) window.api.presetImagesRemove(unused).then(tidyImages).catch(() => {});
    return true;
  } catch {
    toast('No se pudo guardar: la imagen es demasiado grande', 'error', true);
    return false;
  }
}
// Order of the gallery, the same in every window: the last one used first, by name, or the person's own.
const ORDER_KEY = 'oc-preset-order';
const ORDERS = {
  used: (a, b) => (b.used || 0) - (a.used || 0),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  own: (a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9),
};
const presetOrder = () => (ORDERS[localStorage.getItem(ORDER_KEY)] ? localStorage.getItem(ORDER_KEY) : 'used');
function sortPresets() { presets.sort(ORDERS[presetOrder()]); }
// Writes the pictures that aren't files yet, and gives the others the name of their preset.
async function storeImages(list) {
  for (const p of list) {
    if (!p.icon) continue;
    try {
      if (p.icon.file) p.icon.file = await window.api.presetImageRename(p.icon.file, p.name);
      else if (p.icon.image) p.icon.file = await window.api.presetImageSave(p.name, p.icon.image);
    } catch (err) { console.error('Preset picture:', err.message); }
  }
}
// A picture that replaced another one starts as "Name (2)": when the first one is gone, it takes the plain name.
async function tidyImages() {
  const list = presets.filter((p) => p.icon && p.icon.file), before = usedImages(list).join('|');
  await storeImages(list);
  if (usedImages(list).join('|') !== before) savePresets();
}
async function readImages() {
  const missing = presets.filter((p) => p.icon && p.icon.file && !p.icon.image);
  if (!missing.length) return;
  const images = await window.api.presetImages(usedImages(missing));
  for (const p of missing) if (images[p.icon.file]) p.icon.image = images[p.icon.file];
}
const findPreset = (id) => presets.find((p) => p.id === id);
loadPresets();
// Up to 1.2 the pictures were inside the presets: the first window turns them into files.
const presetsReady = (async () => {
  await readImages();
  if (SLOT === 1) await tidyImages();
  if (SLOT !== 1 || !presets.some((p) => p.icon && p.icon.image && !p.icon.file)) return;
  await storeImages(presets.filter((p) => p.icon && p.icon.image && !p.icon.file));
  savePresets();
})().catch((err) => console.error('Preset pictures:', err.message));
// Older versions didn't store the game name: take it from the chosen preset.
if (!settings.gameName && findPreset(settings.presetId)) settings.gameName = findPreset(settings.presetId).name;

const sliderInputs = {};
for (const [container, list] of Object.entries(SLIDERS)) {
  for (const s of list) {
    const label = document.createElement('label');
    label.className = 'slider';
    label.append(s.label + ' ');
    const out = document.createElement('output');
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: s.min, max: s.max, step: s.step || 1 });
    input.title = t('Doble clic para regresar a cero');
    label.append(out, input);
    $(container).append(label);
    sliderInputs[s.key] = { input, out, fmt: s.fmt || signed };
    input.oninput = () => {
      settings.color[s.key] = Number(input.value);
      $('presetSelect').value = '';
      applyColor();
    };
    input.onchange = () => { leavePreset(); persist(); };
    input.ondblclick = () => { settings.color[s.key] = 0; applyColor(); leavePreset(); persist(); };
  }
}

const customLabel = () => (Object.keys(COLOR_NEUTRAL).every((k) => !settings.color[k]) ? 'Original' : 'Ajuste personalizado');

function applyColor() {
  const c = settings.color;
  for (const [key, s] of Object.entries(sliderInputs)) {
    s.input.value = c[key];
    s.out.textContent = s.fmt(c[key]);
  }
  $('colorRange').value = String(c.range);
  colorView.set(c);
}

// A control moved: it's no longer the chosen preset.
function leavePreset() {
  settings.presetId = '';
  $('presetSelect').value = '';
  $('presetDelete').disabled = true;
  setPresetLabel(customLabel());
}

function fillPresets(selected = settings.presetId || '') {
  const items = [['', t(presets.length ? 'Elegir preajuste' : 'Todavía no tienes preajustes')]];
  for (const p of presets) items.push([p.id, p.name]);
  fillSelect($('presetSelect'), items, findPreset(selected) ? selected : '');
  $('presetDelete').disabled = !findPreset(selected);
}

function applyPreset(p) {
  if (presets.includes(p)) {
    p.used = Math.max(Date.now(), ...presets.map((x) => (x.used || 0) + 1));
    sortPresets();
    savePresets();
  }
  settings.color = { ...COLOR_NEUTRAL, ...p.color };
  settings.presetId = p.id;
  settings.gameName = p.name;
  persist();
  applyColor();
  fillPresets(p.id);
  setPresetLabel(p.name);
}

$('colorRange').onchange = (e) => {
  settings.color.range = Number(e.target.value);
  e.target.blur();
  applyColor();
  leavePreset();
  persist();
};
$('presetSelect').onchange = (e) => {
  e.target.blur();
  const p = findPreset(e.target.value);
  if (p) applyPreset(p);
  else $('presetDelete').disabled = true;
};
// Saving from Settings: the same name updates the preset (keeping its icon).
$('presetSave').onclick = () => {
  const name = $('presetName').value.trim();
  if (!name) { $('presetName').focus(); return toast('Escribe un nombre para el preajuste', 'edit'); }
  let p = presets.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (p) p.color = { ...settings.color };
  else {
    p = { id: newId(), name, color: { ...settings.color }, icon: { symbol: SYMBOLS[presets.length % SYMBOLS.length], bg: SWATCHES[presets.length % SWATCHES.length] } };
    presets.push(p);
  }
  if (!savePresets()) return;
  $('presetName').value = '';
  $('presetName').blur();
  applyPreset(p);
  toast(`Preajuste "${p.name}" guardado`, 'save');
};
$('presetName').onkeydown = (e) => { if (e.key === 'Enter') $('presetSave').click(); };
$('presetDelete').onclick = () => {
  const p = findPreset($('presetSelect').value);
  if (p) confirmClick($('presetDelete'), () => deletePreset(p));
};
$('imageReset').onclick = () => {
  settings.color = { ...COLOR_NEUTRAL };
  settings.presetId = '';
  persist();
  fillPresets();
  applyColor();
  setPresetLabel('Original');
};

function deletePreset(p) {
  presets = presets.filter((x) => x !== p);
  savePresets();
  if (settings.presetId === p.id) { settings.presetId = ''; persist(); setPresetLabel(customLabel()); }
  fillPresets();
  renderGallery();
  toast(`Preajuste "${p.name}" borrado`, 'delete');
}

// Delete buttons: the first click asks for confirmation and the second deletes.
function confirmClick(btn, action) {
  if (btn.dataset.armed) {
    delete btn.dataset.armed;
    btn.classList.remove('armed');
    return action();
  }
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  if (btn.dataset.label === undefined) btn.dataset.label = btn.title;
  btn.title = t('Clic otra vez para borrar');
  toast('Clic otra vez para borrar', 'delete');
  setTimeout(() => { delete btn.dataset.armed; btn.classList.remove('armed'); btn.title = btn.dataset.label; }, 3000);
}

// ---------- Preset gallery ----------

const gallery = $('gallery');
let galleryIndex = 0;
const galleryOpen = () => !gallery.classList.contains('hidden');

function iconNode(icon, big) {
  const box = document.createElement('div');
  box.className = 'tile-art';
  if (icon && icon.image) {
    const img = document.createElement('img');
    img.src = icon.image;
    img.alt = '';
    img.draggable = false; // the whole tile is what moves
    box.append(img);
  } else {
    box.style.background = (icon && icon.bg) || SWATCHES[0];
    const sym = document.createElement('span');
    sym.className = 'material-symbols-outlined';
    sym.textContent = (icon && icon.symbol) || SYMBOLS[0];
    box.append(sym);
  }
  if (big) box.classList.add('big');
  return box;
}

// Moving a preset by hand turns on the person's own order.
function placePreset(p, to) {
  const rest = presets.filter((x) => x !== p);
  rest.splice(to, 0, p);
  presets = rest;
  presets.forEach((x, i) => { x.pos = i; });
  localStorage.setItem(ORDER_KEY, 'own');
  savePresets();
  galleryIndex = presets.indexOf(p);
  fillPresets();
  arrangeTiles();
}
$('galleryOrder').onchange = (e) => {
  const order = e.target.value;
  e.target.blur();
  localStorage.setItem(ORDER_KEY, order);
  if (order === 'own' && presets.some((p) => p.pos === undefined)) presets.forEach((p, i) => { p.pos = i; }); // starts from what is on screen
  sortPresets();
  savePresets();
  galleryIndex = Math.max(0, presets.findIndex((p) => p.id === settings.presetId));
  fillPresets();
  arrangeTiles();
};

// ----- Movement of the tiles -----
// `transform` belongs to the CSS (selected, neighbours). The code moves them with `translate` and `rotate`.
const SPRING = getComputedStyle(document.documentElement).getPropertyValue('--spring').trim();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiles = () => [...$('galleryRow').children];
const middle = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };

// Puts the tiles in the order of the list, each one gliding from where it is now to its new place.
function arrangeTiles() {
  const row = $('galleryRow'), all = tiles();
  if (all.length !== presets.length + 1 || presets.some((p) => !all.some((x) => x.preset === p))) return renderGallery();
  $('galleryOrder').value = presetOrder();
  const was = new Map(all.map((x) => [x, middle(x)]));
  for (const x of all) { x.getAnimations().forEach((a) => a.id === 'glide' && a.cancel()); x.style.translate = x.style.rotate = ''; }
  const add = all.find((x) => !x.preset);
  row.append(...presets.map((p) => all.find((x) => x.preset === p)), add);
  row.classList.add('still');
  const now = new Map(all.map((x) => [x, middle(x)]));
  row.classList.remove('still');
  if (!calm()) {
    for (const x of all) {
      const d = was.get(x) - now.get(x);
      if (Math.abs(d) < 1) continue;
      const lead = x.preset === presets[galleryIndex];
      x.animate({ translate: [`${d}px 0`, '0 0'], rotate: [`${lead ? Math.sign(-d) * 5 : 0}deg`, '0deg'], zIndex: lead ? [3, 3] : [0, 0] }, { duration: 620, easing: SPRING, id: 'glide' });
    }
  }
  selectTile(galleryIndex);
}

// Dragging: the tile goes with the pointer and leans with its speed; the others make room.
let drag = null;
function grabTile(e, tile) {
  if (e.button !== 0 || drag) return;
  drag = { tile, id: e.pointerId, x0: e.clientX, x: e.clientX, y0: e.clientY, y: e.clientY, on: false, lean: 0, last: e.clientX };
}
function dragMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.on || Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 7) return;
  const row = $('galleryRow');
  drag.on = true;
  drag.from = drag.to = presets.indexOf(drag.tile.preset);
  drag.scroll0 = row.scrollLeft;
  drag.step = drag.tile.offsetWidth + parseFloat(getComputedStyle(row).columnGap);
  try { drag.tile.setPointerCapture(drag.id); } catch {}
  selectTile(drag.from, true);
  row.classList.add('dragging');
  drag.tile.classList.add('held');
  requestAnimationFrame(dragFrame);
}
function dragFrame() {
  if (!drag || !drag.on) return;
  const row = $('galleryRow'), box = row.getBoundingClientRect(), edge = 90;
  const pull = drag.x < box.left + edge ? drag.x - box.left - edge : Math.max(0, drag.x - box.right + edge);
  if (pull) row.scrollLeft += Math.max(-edge, Math.min(edge, pull)) * 0.16;
  const dx = drag.x - drag.x0 + row.scrollLeft - drag.scroll0, dy = (drag.y - drag.y0) * 0.35;
  drag.lean += (Math.max(-14, Math.min(14, (drag.x - drag.last) * 0.9)) - drag.lean) * 0.18;
  drag.last = drag.x;
  drag.tile.style.translate = `${dx}px ${Math.max(-40, Math.min(40, dy))}px`;
  drag.tile.style.rotate = `${drag.lean.toFixed(2)}deg`;
  drag.to = Math.max(0, Math.min(presets.length - 1, drag.from + Math.round(dx / drag.step)));
  tiles().forEach((x, i) => {
    if (x === drag.tile || !x.preset) return;
    const side = i > drag.from && i <= drag.to ? -1 : i < drag.from && i >= drag.to ? 1 : 0;
    x.style.translate = side ? `${side * drag.step}px 0` : '';
  });
  requestAnimationFrame(dragFrame);
}
function dragEnd(keep) {
  const d = drag;
  drag = null;
  if (!d || !d.on) return;
  $('galleryRow').classList.remove('dragging');
  d.tile.classList.remove('held');
  justDragged = true; // the click that comes with letting go isn't one
  setTimeout(() => { justDragged = false; });
  if (keep && d.to !== d.from) placePreset(d.tile.preset, d.to);
  else arrangeTiles();
}
let justDragged = false;
window.addEventListener('pointermove', dragMove);
window.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) dragEnd(true); });
window.addEventListener('pointercancel', () => dragEnd(false));
window.addEventListener('blur', () => dragEnd(false));

// The tile under the pointer leans towards it, with a light on top.
function leanTile(e, tile) {
  if (drag || calm()) return;
  const r = tile.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  tile.style.setProperty('--ry', `${((x - 0.5) * 22).toFixed(1)}deg`);
  tile.style.setProperty('--rx', `${((0.5 - y) * 22).toFixed(1)}deg`);
  tile.style.setProperty('--mx', `${(x * 100).toFixed(0)}%`);
  tile.style.setProperty('--my', `${(y * 100).toFixed(0)}%`);
}

function renderGallery() {
  $('galleryOrder').value = presetOrder();
  const row = $('galleryRow');
  drag = null;
  row.classList.remove('dragging');
  row.textContent = '';
  for (const p of presets) {
    const tile = document.createElement('button');
    tile.className = 'tile';
    tile.preset = p;
    tile.append(iconNode(p.icon));
    if (p.id === settings.presetId) tile.classList.add('current');
    const at = () => presets.indexOf(p);
    tile.onpointerdown = (e) => grabTile(e, tile);
    tile.onpointermove = (e) => leanTile(e, tile);
    tile.onpointerleave = () => ['--rx', '--ry'].forEach((v) => tile.style.removeProperty(v));
    tile.onclick = () => { if (!justDragged && galleryOpen()) galleryIndex === at() ? choose(at()) : selectTile(at()); };
    tile.ondblclick = () => { if (!justDragged && galleryOpen()) choose(at()); };
    tile.oncontextmenu = (e) => { e.preventDefault(); selectTile(at()); openEditor(p); };
    row.append(tile);
  }
  const add = document.createElement('button');
  add.className = 'tile add';
  add.innerHTML = '<div class="tile-art"><span class="material-symbols-outlined">add</span></div>';
  add.onclick = () => openEditor(null);
  row.append(add);
  row.style.setProperty('--n', row.children.length);
  selectTile(Math.min(galleryIndex, presets.length), true);
}

function selectTile(i, quiet) {
  const all = tiles(), row = $('galleryRow'), was = galleryIndex;
  galleryIndex = Math.max(0, Math.min(i, all.length - 1));
  all.forEach((x, k) => {
    x.classList.toggle('selected', k === galleryIndex);
    x.style.setProperty('--push', Math.abs(k - galleryIndex) === 1 ? `${(k - galleryIndex) * 7}px` : '0px');
  });
  const p = presets[galleryIndex], title = $('galleryTitle'), name = p ? p.name : t('Nuevo preajuste');
  if (title.textContent !== name) {
    title.textContent = name;
    if (!quiet && !calm()) title.animate({ opacity: [0, 1], translate: [`${was <= galleryIndex ? 26 : -26}px 0`, '0 0'] }, { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }
  $('galleryEdit').disabled = !p;
  const tile = all[galleryIndex];
  tile.focus({ preventScroll: true });
  if (!drag) row.scrollTo({ left: tile.offsetLeft + tile.offsetWidth / 2 - row.clientWidth / 2, behavior: quiet || calm() ? 'auto' : 'smooth' });
}

// The mouse wheel goes through the presets, one per notch; the row follows. While dragging a tile it scrolls the row.
let wheelSum = 0, wheelLast = 0;
gallery.addEventListener('wheel', (e) => {
  if (!$('presetEditor').classList.contains('hidden') || e.ctrlKey) return;
  e.preventDefault();
  const d = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 33 : 1);
  if (drag) { if (drag.on) $('galleryRow').scrollLeft += d; return; }
  if (e.timeStamp - wheelLast > 250 || Math.sign(d) !== Math.sign(wheelSum)) wheelSum = 0;
  wheelLast = e.timeStamp;
  wheelSum += d;
  if (Math.abs(wheelSum) < 50) return; // touchpads send many small steps
  const to = Math.max(0, Math.min(presets.length, galleryIndex + Math.sign(wheelSum)));
  wheelSum = 0;
  if (to !== galleryIndex) selectTile(to);
}, { passive: false });

// The first time they are seen, the tiles come in one after another, from the selected one outwards.
function enterTiles() {
  if (calm()) return;
  tiles().forEach((x, i) => {
    const far = Math.min(8, Math.abs(i - galleryIndex));
    x.animate({ opacity: [0, 1], translate: [`${Math.sign(i - galleryIndex) * 60}px 90px`, '0 0'], rotate: [`${Math.sign(i - galleryIndex) * 9}deg`, '0deg'], scale: [0.6, 1] },
      { duration: 640, delay: far * 55, easing: SPRING, fill: 'backwards', id: 'enter' });
  });
}

function choose(i) {
  const p = presets[i];
  if (!p) return openEditor(null);
  const all = tiles();
  applyPreset(p);
  if (!calm()) {
    all.forEach((x, k) => x.animate(k === i ? { scale: [1, 1.7], opacity: [1, 0], zIndex: [4, 4] } : { translate: ['0 0', `${Math.sign(k - i) * 120}px 0`], opacity: [1, 0] },
      { duration: 340, easing: 'cubic-bezier(0.4, 0, 0.7, 1)', fill: 'forwards' }));
  }
  closeGallery();
  toast(p.name, 'palette');
}

function openGallery() {
  toggle(panel, false);
  toggle(colorPanel, false);
  toggle(help, false);
  const cur = presets.findIndex((p) => p.id === settings.presetId);
  galleryIndex = cur >= 0 ? cur : 0;
  gallery.classList.remove('hidden');
  document.body.classList.add('gallery-open');
  renderGallery();
  enterTiles();
  wake();
}
function closeGallery() {
  dragEnd(false);
  gallery.classList.add('hidden');
  document.body.classList.remove('gallery-open');
  closeEditor();
  wake();
}

function galleryKey(e) {
  if (!$('presetEditor').classList.contains('hidden')) {
    if (e.key === 'Escape') { e.preventDefault(); closeEditor(); }
    return;
  }
  if (e.target === $('galleryOrder') && e.key !== 'Escape') return; // the list uses the arrows
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const step = (n) => {
    if (!e.shiftKey) return selectTile(galleryIndex + n);
    const p = presets[galleryIndex], to = galleryIndex + n;
    if (p && to >= 0 && to < presets.length) placePreset(p, to);
  };
  const actions = {
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    Home: () => selectTile(0),
    End: () => selectTile(presets.length),
    Enter: () => choose(galleryIndex),
    ' ': () => choose(galleryIndex),
    e: () => presets[galleryIndex] && openEditor(presets[galleryIndex]),
    Escape: closeGallery,
    g: closeGallery,
  };
  if (actions[k]) { e.preventDefault(); if (!e.repeat || k.startsWith('Arrow')) actions[k](); }
}

$('galleryBtn').onclick = openGallery;
$('galleryClose').onclick = closeGallery;
$('galleryEdit').onclick = () => presets[galleryIndex] && openEditor(presets[galleryIndex]);
$('openGallery').onclick = openGallery;

// ---------- Name and icon editor ----------

let editing = null; // preset being edited (null = new)
let draftIcon = null;

function openEditor(p) {
  editing = p;
  draftIcon = p ? { ...p.icon } : { symbol: SYMBOLS[presets.length % SYMBOLS.length], bg: SWATCHES[presets.length % SWATCHES.length] };
  $('editorTitle').textContent = t(p ? 'Editar preajuste' : 'Nuevo preajuste');
  $('editorHint').textContent = t(p
    ? 'Para cambiar los colores de este preajuste, ajústalos en "Color y luz" y usa "Guardar colores actuales".'
    : 'Se guarda con el color y la luz que tienes ahora.');
  $('editorName').value = p ? p.name : '';
  $('editorDelete').classList.toggle('hidden', !p);
  $('editorUpdate').classList.toggle('hidden', !p);
  $('presetEditor').classList.remove('hidden');
  renderEditorIcon();
  setTimeout(() => $('editorName').focus(), 0);
}
function closeEditor() {
  $('presetEditor').classList.add('hidden');
  editing = null;
  if (galleryOpen()) selectTile(galleryIndex);
}

function renderEditorIcon() {
  $('editorPreview').replaceChildren(iconNode(draftIcon, true));
  const sym = $('editorSymbols');
  sym.textContent = '';
  for (const name of SYMBOLS) {
    const b = document.createElement('button');
    b.className = 'sym-btn' + (!draftIcon.image && draftIcon.symbol === name ? ' on' : '');
    b.innerHTML = `<span class="material-symbols-outlined">${name}</span>`;
    b.onclick = () => { draftIcon = { symbol: name, bg: draftIcon.bg || SWATCHES[0] }; renderEditorIcon(); };
    sym.append(b);
  }
  const sw = $('editorSwatches');
  sw.textContent = '';
  for (const c of SWATCHES) {
    const b = document.createElement('button');
    b.className = 'swatch' + (!draftIcon.image && draftIcon.bg === c ? ' on' : '');
    b.style.background = c;
    b.title = c;
    b.onclick = () => { draftIcon = { symbol: draftIcon.symbol || SYMBOLS[0], bg: c }; renderEditorIcon(); };
    sw.append(b);
  }
  $('editorClearImage').classList.toggle('hidden', !draftIcon.image);
}

// Own image: cropped to a centered square and scaled down to 512 px.
$('editorImage').onclick = () => $('editorFile').click();
$('editorFile').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const side = Math.min(bmp.width, bmp.height);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(512, side);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, c.width, c.height);
    bmp.close();
    draftIcon = { ...draftIcon, file: undefined, image: c.toDataURL('image/webp', 0.9) };
    renderEditorIcon();
  } catch {
    toast('No se pudo abrir esa imagen', 'error', true);
  }
};
$('editorClearImage').onclick = () => { delete draftIcon.image; delete draftIcon.file; renderEditorIcon(); };

let savingPreset = false;
$('editorSave').onclick = async () => {
  if (savingPreset) return;
  const name = $('editorName').value.trim();
  if (!name) { $('editorName').focus(); return toast('Escribe un nombre', 'edit'); }
  const clash = presets.find((x) => x !== editing && x.name.toLowerCase() === name.toLowerCase());
  if (clash) return toast('Ya tienes un preajuste con ese nombre', 'error', true);
  const target = editing, icon = draftIcon;
  savingPreset = true;
  await storeImages([{ name, icon }]).finally(() => { savingPreset = false; });
  let p = target && (findPreset(target.id) || target); // another window may have reloaded the list
  if (p) {
    p.name = name;
    p.icon = icon;
  } else {
    p = { id: newId(), name, color: { ...settings.color }, icon };
    presets.push(p);
  }
  sortPresets();
  if (!savePresets()) return;
  if (settings.presetId === p.id || !target) applyPreset(p);
  reportPresence();
  fillPresets();
  galleryIndex = presets.indexOf(p);
  closeEditor();
  if (galleryOpen()) renderGallery();
  toast(`Preajuste "${p.name}" guardado`, 'save');
};
$('editorUpdate').onclick = () => {
  if (!editing) return;
  editing.color = { ...settings.color };
  if (savePresets()) toast('Se guardaron los colores actuales en este preajuste', 'save');
};
$('editorDelete').onclick = () => {
  const p = editing;
  if (p) confirmClick($('editorDelete'), () => { closeEditor(); deletePreset(p); });
};
$('editorCancel').onclick = closeEditor;
$('editorName').onkeydown = (e) => { if (e.key === 'Enter') $('editorSave').click(); };

// If another window changes the presets, reload them here.
window.addEventListener('storage', (e) => {
  if (e.key !== PRESET_KEY) return;
  loadPresets();
  readImages().then(() => { if (galleryOpen()) renderGallery(); }, () => {});
  fillPresets();
  if (galleryOpen()) renderGallery();
});

// Compare: while held, the original signal shows.
function setCompare(on) {
  colorView.setBypass(on);
  $('origPill').classList.toggle('hidden', !on);
  $('compareBtn').classList.toggle('active', on);
}
$('compareBtn').onpointerdown = (e) => { e.preventDefault(); setCompare(true); };
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('compareBtn').addEventListener(ev, () => setCompare(false));
window.addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'v') setCompare(false); });
window.addEventListener('blur', () => setCompare(false));

if (!colorView.supported) {
  $('colorControls').classList.add('hidden');
  $('colorUnsupported').classList.remove('hidden');
}
// On launch, mark the preset that was chosen again (also when coming from 0.4, by name).
{
  const same = (p) => Object.keys(COLOR_NEUTRAL).every((k) => (p.color[k] || 0) === (settings.color[k] || 0));
  let p = findPreset(settings.presetId);
  if (!p) p = presets.find((x) => x.name === settings.presetLabel && same(x));
  settings.presetId = p ? p.id : '';
  if (!p && !['Original', 'Ajuste personalizado'].includes(settings.presetLabel)) settings.presetLabel = customLabel();
  fillPresets();
}
applyColor();

$('imagesImport').onclick = async () => {
  const st = await window.api.imagesImport();
  if (st.error) toast(st.error, 'error', true);
  else if (st.connected && !st.canceled) toast('Conexión de imágenes guardada. Ya puedes borrar el archivo.', 'check');
  await refreshImagesStatus(st);
  reportPresence();
};
$('imagesDisconnect').onclick = () => confirmClick($('imagesDisconnect'), async () => {
  await refreshImagesStatus(await window.api.imagesDisconnect());
  imageUrlCache.clear();
  appIconPromise = null;
  reportPresence();
});
refreshImagesStatus().then(reportPresence);

// ---------- Updates ----------
// Notice with buttons, bottom right. It stays until the user picks an option.
function showBanner({ icon, title, text, actions }) {
  $('bannerIcon').textContent = icon;
  $('bannerTitle').textContent = title;
  $('bannerText').textContent = text || '';
  $('bannerActions').replaceChildren(...actions.map((a) => {
    const b = document.createElement('button');
    b.className = a.primary ? 'primary-btn' : 'text-btn';
    b.textContent = a.label;
    b.onclick = () => { if (a.keep !== true) hideBanner(); if (a.onClick) a.onClick(); };
    return b;
  }));
  $('banner').classList.remove('hidden');
}
function hideBanner() { $('banner').classList.add('hidden'); }

async function installUpdate() {
  if (isRecording()) return toast('Detén la grabación antes de actualizar', 'error', true);
  const r = await window.api.updateInstall();
  if (r === 'recording') toast('Detén la grabación en todas las ventanas antes de actualizar', 'error', true);
  else if (r === 'ok') showBanner({ icon: 'restart_alt', title: t('Actualizando...'), text: t('OpenCapture se cierra y se vuelve a abrir sola.'), actions: [] });
}
let lateOffer = '';
function offerUpdate(version) {
  if (clips.recording === 'yes') { lateOffer = version; return; } // it would end up in the video
  showBanner({
    icon: 'restart_alt',
    title: t('OpenCapture {v} está lista', { v: version }),
    text: t('La app se cierra y se vuelve a abrir sola, ya actualizada. Si prefieres, se instala cuando la cierres.'),
    actions: [
      { label: t('Actualizar ahora'), primary: true, onClick: installUpdate, keep: true },
      { label: t('Novedades'), onClick: () => window.api.openLink(`https://github.com/SharkyCodeAndMore/OpenCapture/releases/tag/v${version}`), keep: true },
      { label: t('Después') },
    ],
  });
}
window.api.onUpdateBlocked(() => toast('Detén la grabación en todas las ventanas antes de actualizar', 'error', true));

let updateToastShown = false;
let rejectedShown = '';
function showUpdate(u) {
  const v = appInfo.version ? t('Versión {v}.', { v: appInfo.version }) + ' ' : '';
  const text = {
    store: t('Microsoft Store la mantiene actualizada.'),
    dev: t('Las actualizaciones solo funcionan en la app instalada.'),
    idle: t('Busca versiones nuevas al abrir la app.'),
    checking: t('Buscando actualizaciones...'),
    none: t('Tienes la versión más reciente.'),
    downloading: t('Descargando la versión {v} ({p} %)...', { v: u.version, p: u.percent || 0 }),
    ready: t('La versión {v} está lista. Se instala al cerrar OpenCapture.', { v: u.version }),
    error: t('No se pudo buscar actualizaciones. Revisa tu conexión a internet.'),
    rejected: t('La versión {v} no se instaló: no se pudo comprobar que sea auténtica.', { v: u.version }),
  }[u.state] || '';
  $('updateStatus').textContent = v + text;
  $('updateInstall').classList.toggle('hidden', u.state !== 'ready');
  $('updateCheck').classList.toggle('hidden', ['ready', 'dev', 'store'].includes(u.state));
  if (u.state === 'ready' && !updateToastShown) {
    updateToastShown = true;
    offerUpdate(u.version);
  }
  if (u.state === 'rejected' && rejectedShown !== u.version) {
    rejectedShown = u.version;
    showBanner({
      icon: 'error',
      title: t('No se instaló la actualización {v}', { v: u.version }),
      text: t('No se pudo comprobar que sea auténtica. Tu versión actual sigue funcionando.'),
      actions: [{ label: t('Entendido'), primary: true }],
    });
  }
}
window.api.onUpdate(showUpdate);
$('updateCheck').onclick = async () => showUpdate(await window.api.updateCheck());
$('updateInstall').onclick = installUpdate;
// First launch after updating.
window.api.justUpdated().then((u) => {
  if (!u) return;
  showBanner({
    icon: 'check',
    title: t('OpenCapture se actualizó a la versión {v}', { v: u.to }),
    text: t('Antes tenías la {v}.', { v: u.from }),
    actions: [
      { label: t('Ver novedades'), primary: true, onClick: () => window.api.openLink(`https://github.com/SharkyCodeAndMore/OpenCapture/releases/tag/v${u.to}`) },
      { label: t('Cerrar') },
    ],
  });
});

// ---------- Preset backup ----------
const HEX = /^#[0-9a-f]{6}$/i;
function cleanPreset(p) {
  if (!p || typeof p.name !== 'string' || !p.name.trim()) return null;
  const color = {};
  for (const k of Object.keys(COLOR_NEUTRAL)) {
    const v = Number(p.color && p.color[k]);
    if (Number.isFinite(v)) color[k] = Math.max(-100, Math.min(100, v));
  }
  const i = p.icon || {};
  const icon = typeof i.image === 'string' && /^data:image\/(webp|png|jpeg);base64,/.test(i.image)
    ? { image: i.image }
    : { symbol: SYMBOLS.includes(i.symbol) ? i.symbol : SYMBOLS[0], bg: HEX.test(i.bg) ? i.bg : SWATCHES[0] };
  const place = {}; // so an imported preset goes back to where it was
  for (const k of ['used', 'pos']) if (Number.isFinite(p[k]) && p[k] >= 0 && p[k] <= Date.now() + 60000) place[k] = p[k];
  return { id: typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id) ? p.id : newId(), name: p.name.trim().slice(0, 40), color, icon, ...place };
}
$('presetsExport').onclick = async () => {
  if (!presets.length) return toast('Todavía no tienes preajustes', 'info');
  // The backup carries the pictures inside, so it is a single file and older versions can read it.
  const all = presets.map((p) => (p.icon && p.icon.file ? { ...p, icon: { ...p.icon, file: undefined } } : p));
  const json = JSON.stringify({ app: 'OpenCapture', kind: 'presets', version: 1, presets: all }, null, 1);
  const file = await window.api.exportPresets(json);
  if (file) toast(t('{n} preajustes exportados', { n: presets.length }), 'download');
};
$('presetsImport').onclick = async () => {
  const r = await window.api.importPresets();
  if (!r) return;
  if (r.error) return toast(r.error, 'error', true);
  let list;
  try {
    const data = JSON.parse(r.text);
    list = Array.isArray(data) ? data : data.presets;
    if (!Array.isArray(list)) throw new Error();
  } catch { return toast('El archivo no es de preajustes de OpenCapture', 'error', true); }
  const clean = list.map(cleanPreset).filter(Boolean);
  if (!clean.length) return toast('El archivo no tiene preajustes', 'error', true);
  await storeImages(clean);
  const before = presets.map((p) => ({ ...p }));
  let added = 0, updated = 0;
  for (const p of clean) {
    const i = presets.findIndex((x) => x.id === p.id);
    if (i >= 0) { presets[i] = p; updated++; } else { presets.push(p); added++; }
  }
  sortPresets();
  if (!savePresets()) { presets = before; return; }
  fillPresets();
  if (galleryOpen()) renderGallery();
  const parts = [];
  if (added) parts.push(t('{n} nuevos', { n: added }));
  if (updated) parts.push(t('{n} actualizados', { n: updated }));
  toast(t('Preajustes importados: {list}', { list: parts.join(', ') }), 'upload');
};

$('presetsFolder').onclick = () => window.api.openFolder(FOLDERS.presets);

// Tutorial for setting up the image storage.
const tutorial = $('tutorial');
$('imagesTutorial').onclick = () => toggle(tutorial, true);
$('tutorialClose').onclick = () => toggle(tutorial, false);
tutorial.onclick = (e) => { if (e.target === tutorial) toggle(tutorial, false); };
$('tutorialCopy').onclick = async () => {
  await navigator.clipboard.writeText($('tutorialPrompt').textContent);
  toast('Texto copiado. Pégalo en tu asistente.', 'content_copy');
};
$('tutorialGuide').onclick = () => window.api.openLink('https://github.com/SharkyCodeAndMore/OpenCapture/blob/main/tools/discord-images-worker/README.md');

$('discord').checked = settings.discord;
$('discord').onchange = (e) => { e.target.blur(); settings.discord = e.target.checked; persist(); reportPresence(); };

window.addEventListener('keydown', (e) => {
  // Shortcuts don't fire while typing a preset name.
  if (e.target.tagName === 'INPUT' && e.target.type === 'text') {
    if (e.key === 'Escape') {
      if (!$('presetEditor').classList.contains('hidden')) closeEditor();
      else e.target.blur();
    }
    return;
  }
  if (galleryOpen()) return galleryKey(e);
  if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    if (!e.repeat) setCompare(true);
    return;
  }
  if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    if (!e.repeat) window.api.newWindow();
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.target.tagName === 'SELECT' && e.key !== 'Escape') return;
  if (e.target.type === 'range' && e.target.id !== 'volume' && e.key.startsWith('Arrow')) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const actions = {
    f: () => window.api.toggleFullscreen(),
    F11: () => window.api.toggleFullscreen(),
    Escape: () => {
      if (!about.classList.contains('hidden')) toggle(about, false);
      else if (!tutorial.classList.contains('hidden')) toggle(tutorial, false);
      else if (!help.classList.contains('hidden')) toggle(help, false);
      else if (!panel.classList.contains('hidden')) toggle(panel, false);
      else if (!colorPanel.classList.contains('hidden')) toggle(colorPanel, false);
      else window.api.setFullscreen(false);
    },
    m: toggleMute,
    ArrowUp: () => setVolume(settings.volume + 5),
    ArrowDown: () => setVolume(settings.volume - 5),
    c: () => saveClip(),
    F9: () => saveClip(),
    r: toggleRecording,
    g: openGallery,
    a: () => $('settingsBtn').onclick(),
    l: () => $('colorBtn').onclick(),
    h: () => toggle(help),
    '?': () => toggle(help),
  };
  const action = actions[key];
  if (!action) return;
  e.preventDefault();
  if (e.repeat && key !== 'ArrowUp' && key !== 'ArrowDown') return;
  action();
});

// Another window released its capture card: if this window has no signal, try to take it.
window.api.onDevicesChanged(() => queue(async () => {
  if (!liveTrack(videoStream, 'video')) await restart();
}));

navigator.mediaDevices.addEventListener('devicechange', () => queue(async () => {
  if (!liveTrack(videoStream, 'video')) await restart();
}));

// A capture card that keeps dropping (bad cable, adapter or port) makes the whole PC stutter, and nothing
// says why. Three drops in a minute show a notice, at most once every ten minutes. Only the card leaving the
// USB counts: losing the signal is normal when the console sleeps.
let drops = [], dropNotice = -Infinity, cardThere = false;
function cardDropped() {
  const now = performance.now();
  drops = [...drops.filter((d) => now - d < 60000), now];
  if (drops.length < 3 || now - dropNotice < 600000 || !$('banner').classList.contains('hidden')) return;
  if (clips.recording === 'yes' && $('banner').ownerDocument === document) return; // it would end up in the video
  dropNotice = now;
  showBanner({
    icon: 'link_off',
    title: t('La capturadora se está desconectando'),
    text: t('Se desconectó varias veces en un minuto, y eso puede trabar toda la PC. Revisa el cable y el adaptador USB, o prueba otro puerto.'),
    actions: [{ label: t('Entendido'), primary: true }],
  });
}
async function watchCard() {
  const there = (await navigator.mediaDevices.enumerateDevices()).some((d) => d.kind === 'videoinput' && CAPTURE_HINT.test(d.label));
  if (cardThere && !there) cardDropped();
  cardThere = there;
}
navigator.mediaDevices.addEventListener('devicechange', watchCard);
watchCard();

window.addEventListener('beforeunload', () => { stopStream(videoStream); stopStream(audioStream); });

// ---------- Startup ----------

// README screenshots: each screen over a game picture, without toasts.
async function readmeShots() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const games = await window.api.selftestShotGames();
  if (!games.length) return window.api.selftestDone({ ok: false, error: 'SV_SHOTS is missing' });
  const img = document.createElement('img');
  img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:0';
  document.body.prepend(img);
  video.style.visibility = 'hidden';
  $('colorView').style.visibility = 'hidden';
  const COLORS = [{ vibrance: 15 }, { highlights: -12, midtones: -20, shadows: 8, vibrance: 15 }, { shadows: 30 }];
  presets = [];
  for (const [i, g] of games.entries()) {
    img.src = g.image;
    await img.decode();
    const [x, y, size] = g.crop;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').drawImage(img, x, y, size, size, 0, 0, 256, 256);
    presets.push({ id: 'g' + i, name: g.name, color: COLORS[i % COLORS.length], icon: { image: c.toDataURL('image/webp', 0.9) } });
  }
  savePresets();
  // Shows a game (they repeat if there are fewer than three) with its preset chosen.
  const inOrder = [...presets];
  const play = async (i) => {
    img.src = games[i % games.length].image;
    await img.decode();
    applyPreset(inOrder[i % games.length]);
  };
  const shot = async (name) => {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    await wait(500);
    await window.api.selftestShot(name);
  };

  await play(0);
  await shot('main');
  openGallery();
  await shot('gallery');
  openEditor({ id: 'sample', name: 'Night', color: {}, icon: { symbol: 'nightlight', bg: '#6e56cf' } });
  await shot('editor');
  closeGallery();
  toggle(help, true);
  await shot('shortcuts');
  toggle(help, false);
  $('aboutOpen').click();
  await shot('about');
  toggle(about, false);
  await play(1);
  toggle(colorPanel, true);
  await shot('color');
  toggle(colorPanel, false);
  toggle(panel, true);
  showTab('look');
  await shot('settings');
  toggle(panel, false);
  await play(2);
  offerUpdate('1.0.0');
  await shot('update');
  hideBanner();
  window.api.selftestDone({ ok: true });
}

async function selftest() {
  if (appInfo.selftest === 'hold') return; // the window stays open, to be driven from outside
  if (appInfo.selftest === 'shots') return readmeShots();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const result = { ok: false };
  settings.color = { ...COLOR_NEUTRAL };
  applyColor();
  try {
    await wait(6000);
    // With SV_SELFTEST=busy the capture card starts busy in another program: measures how long it takes to recover on its own.
    if (appInfo.selftest === 'busy') {
      result.busyMessage = $('emptyTitle').textContent + ' | ' + $('emptyText').textContent;
      const t0 = Date.now();
      while (!liveTrack(videoStream, 'video') && Date.now() - t0 < 25000) await wait(250);
      result.recoveredAfterMs = liveTrack(videoStream, 'video') ? Date.now() - t0 : null;
      await wait(3000);
    }
    const vt = liveTrack(videoStream, 'video'), at = liveTrack(audioStream, 'audio');
    result.video = vt ? { label: vt.label, ...vt.getSettings() } : null;
    result.audio = at ? { label: at.label, ...at.getSettings() } : null;
    result.empty = $('empty').classList.contains('hidden') ? null : $('emptyTitle').textContent + ' | ' + $('emptyText').textContent;
    result.devices = (await navigator.mediaDevices.enumerateDevices()).map((d) => d.kind + ': ' + d.label);
    result.encoder = { video: recorder.vInfo, audio: recorder.aInfo, buffered: recorder.bufferedSeconds() };
    result.openClips = await window.api.openClipsStatus();
    // Console off: the known screen is recognized in 2 s; a black screen or one with another label
    // needs 20 s still and silent; with music or movement it never counts.
    const runSignal = (makeLuma, peak, known, until = 5000) => {
      const st = { prev: null, since: 0 };
      let out = false;
      for (let t = 0; t <= until; t += 500) out = stepSignal(st, makeLuma(t), peak, t, known);
      return out;
    };
    const flat = () => new Float32Array(2304).fill(40);
    const grain = (t) => new Float32Array(2304).map((_, i) => 12 + ((i * 7 + t / 500) % 5));
    const loadImg = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const ref = await loadImg('assets/no-signal/ugreen-25773.png');
    const refFrame = readFrame(ref, ref.naturalWidth, ref.naturalHeight);
    // Black screen with a different white label ("Cargando...", Spanish for "Loading...").
    const other = document.createElement('canvas');
    other.width = 1920; other.height = 1080;
    const octx = other.getContext('2d');
    octx.fillStyle = '#000'; octx.fillRect(0, 0, 1920, 1080);
    octx.fillStyle = '#fff'; octx.font = '64px sans-serif'; octx.fillText('Cargando...', 820, 560);
    const otherFrame = readFrame(other, 1920, 1080);
    const black = document.createElement('canvas');
    black.width = 1920; black.height = 1080;
    black.getContext('2d').fillRect(0, 0, 1920, 1080);
    const blackFrame = readFrame(black, 1920, 1080);
    result.noSignalLogic = {
      knownScreenRecognized: isKnownNoSignal(refFrame, [refFrame.center]) && noSignalScreens.length > 0 && isKnownNoSignal(refFrame),
      blackScreenIsKnown: isKnownNoSignal(blackFrame),
      loadingTextIsKnown: isKnownNoSignal(otherFrame),
      gameFrameIsKnown: isKnownNoSignal(readFrame(video, video.videoWidth, video.videoHeight)),
      knownAfter2s: runSignal(flat, 0, true, 2000),
      unknownAfter5s: runSignal(flat, 0, false, 5000),
      unknownAfter20s: runSignal(flat, 0, false, 20000),
      knownWithMusic: runSignal(flat, 0.05, true, 5000),
      darkGrain: runSignal(grain, 0, false, 30000),
    };
    await wait(5000);
    result.noSignalOnFakeCamera = noSignal;
    await startRecording();
    await wait(appInfo.selftestSeconds * 1000);
    if (appInfo.selftest === 'disconnect') {
      // Simulates the capture card disconnecting mid-recording.
      const t = liveTrack(videoStream, 'video');
      t.dispatchEvent(new Event('ended'));
      await wait(500);
      await busy;
      result.resumed = recorder.recording;
      await wait(3000);
    }
    if (appInfo.selftest === 'close') {
      window.close(); // closes the window mid-recording: the recording must still be finished
      await wait(60000);
    }
    if (appInfo.selftest === 'crash') {
      await wait(3000);
      window.api.selftestCrash(); // kills the app suddenly, mid-recording
      await wait(60000);
    }
    result.recording = await stopRecording();
    const t0 = Date.now();
    while (Date.now() - t0 < 15000 && recEvents.filter((r) => !r.recovered).length < (appInfo.selftest === 'disconnect' ? 2 : 1)) await wait(200);
    await wait(appInfo.selftest === 'fake' ? 4000 : 0); // gives time to recover what was left from a previous test
    result.recEvents = recEvents.map((r) => ({ name: r.name, ok: r.ok, recovered: r.recovered, seconds: r.seconds, error: r.error }));
    result.screenshot = await screenshot();

    // Color correction: measures the average luminance and that of the brightest points, before and after.
    const measure = (source) => {
      const c = document.createElement('canvas');
      c.width = 160; c.height = 90;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, c.width, c.height);
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      const lum = [];
      for (let i = 0; i < px.length; i += 4) lum.push(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
      lum.sort((a, b) => a - b);
      return { mean: Math.round(lum.reduce((a, b) => a + b, 0) / lum.length), top: Math.round(lum[Math.floor(lum.length * 0.99)]) };
    };
    const tryColor = (p) => {
      settings.color = { ...COLOR_NEUTRAL, ...p };
      applyColor();
      colorView.render();
      return { active: colorView.active, ...measure($('colorView')) };
    };
    result.color = {
      webgl2: colorView.supported,
      original: measure(video),
      midtonesMinus50: tryColor({ midtones: -50 }),
      exposureMinus1: tryColor({ exposure: -100 }),
      rangeFullToLimited: tryColor({ range: 2 }),
    };
    setCompare(true);
    result.color.bypassWhileComparing = !colorView.active;
    setCompare(false);
    settings.color = { ...COLOR_NEUTRAL, midtones: -40, vibrance: 30 };
    applyColor();
    result.color.shot = await screenshot();
    result.ok = true;
  } catch (err) {
    result.error = String(err && err.stack || err);
  }
  if (appInfo.selftest === 'about') { $('aboutOpen').click(); await wait(300); }
  if (appInfo.selftest === 'banner') offerUpdate('0.8.1');
  if (appInfo.selftest === 'updated') { openGallery(); result.updatedBanner = !$('banner').classList.contains('hidden') && $('bannerTitle').textContent; }
  if (['gallery', 'editor', 'tutorial'].includes(appInfo.selftest)) {
    // Gallery with sample presets (one with an icon and one with a generated image).
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#2b6cff'); grad.addColorStop(1, '#00c2a8');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    presets = [
      { id: 'a', name: 'Nintendo Switch', color: { midtones: -30 }, icon: { symbol: 'sports_esports', bg: '#e5484d' } },
      { id: 'b', name: 'Zelda de noche', color: { vibrance: 30 }, icon: { image: c.toDataURL('image/webp', 0.9) } },
      { id: 'c', name: 'Retro', color: { contrast: 20 }, icon: { symbol: 'videogame_asset', bg: '#6e56cf' } },
    ];
    savePresets();
    settings.presetId = 'a';
    openGallery();
    selectTile(1);
    if (appInfo.selftest === 'editor') openEditor(presets[0]);
    if (appInfo.selftest === 'tutorial') { closeGallery(); toggle(tutorial, true); }
    result.galleryTiles = $('galleryRow').children.length;
    // The backup keeps presets as they are and rejects odd data.
    result.backupRoundTrip = presets.every((p) => JSON.stringify(cleanPreset(JSON.parse(JSON.stringify(p)))) === JSON.stringify(p));
    result.backupRejects = [cleanPreset({}), cleanPreset({ name: 'x', icon: { image: 'javascript:alert(1)' } }).icon.symbol];
    // Image that would be sent to Discord for a preset with an icon from the list.
    const png = await presetImagePng(presets[0]);
    result.discordPng = await window.api.saveFile(FOLDERS.shots, 'discord-preajuste.png', new Uint8Array(await png.arrayBuffer()));
  } else if (!['about', 'banner', 'updated'].includes(appInfo.selftest)) {
    const tab = new URLSearchParams(location.search).get('tab');
    toggle(tab ? panel : colorPanel, true);
    if (tab) showTab(tab);
  }
  // Language: untranslated texts and Spanish leftovers (accents) in English.
  result.lang = I18N.getLang();
  result.i18nMissing = [...I18N.missing];
  if (result.lang === 'en') {
    const leftovers = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const s = walker.currentNode.nodeValue.trim();
      if (/[áéíóúñ¿¡]/i.test(s) && !walker.currentNode.parentElement.closest('[data-i18n-skip], .material-symbols-outlined')) leftovers.add(s.slice(0, 80));
    }
    result.i18nLeftovers = [...leftovers];
  }
  wake();
  await wait(1200);
  window.api.selftestDone(result);
}

(async () => {
  appInfo = await appInfoReady;
  window.api.updateStatus().then(showUpdate);
  window.api.openClipsState().then(showClips);
  if (appInfo.name !== 'OpenCapture') document.title = document.title.replace('OpenCapture', appInfo.name); // the test app
  await presetsReady;
  applyVolume();
  if (!appInfo.selftest) openGallery();
  wake();
  await queue(restart);
  if (appInfo.selftest) selftest();
})();
