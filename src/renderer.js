const $ = (id) => document.getElementById(id);

const DEFAULTS = {
  videoDeviceId: '',
  audioDeviceId: '', // '' = automático, 'none' = sin audio
  resolution: '1920x1080',
  fps: 60,
  volume: 100,
  muted: false,
  bufferEnabled: true,
  bufferSeconds: 30,
  quality: 1,
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

let settings = { ...DEFAULTS };
// Cada ventana (1, 2, 3...) guarda sus propios ajustes y usa su propia capturadora.
const SLOT = Number(new URLSearchParams(location.search).get('slot')) || 1;
const SETTINGS_KEY = SLOT === 1 ? 'sv-settings' : `sv-settings-${SLOT}`;
const FILE_TAG = SLOT === 1 ? '' : ` (ventana ${SLOT})`;
if (SLOT > 1) document.title = `OpenCapture ${SLOT}`;
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch {}
const persist = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

const CAPTURE_HINT = /ugreen|capture|hdmi|usb video|usb3|cam link|elgato|avermedia|game/i;
const FOLDERS = { clips: 'Clips', recordings: 'Grabaciones', shots: 'Capturas' };

const video = $('video');
const recorder = new Recorder();
let appInfo = { outputRoot: '', selftest: '' };
let videoStream = null;
let audioStream = null;
let audioCtx = null;
let gainNode = null;
let sourceNode = null;
let recStartedAt = 0;
let recTimer = null;
let busy = Promise.resolve();

// ---------- Utilidades ----------

function toast(text, icon = 'info', isError = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  const i = document.createElement('span');
  i.className = 'material-symbols-outlined';
  i.textContent = icon;
  const t = document.createElement('span');
  t.textContent = text;
  el.append(i, t);
  $('toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, isError ? 5000 : 2400);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

function setIcon(btn, name) { btn.querySelector('.material-symbols-outlined').textContent = name; }

// Encola operaciones que tocan los dispositivos para que no se pisen.
function queue(fn) {
  busy = busy.then(fn).catch((err) => { console.error(err); toast(err.message || String(err), 'error', true); });
  return busy;
}

const liveTrack = (stream, kind) => {
  const t = stream && (kind === 'video' ? stream.getVideoTracks() : stream.getAudioTracks())[0];
  return t && t.readyState === 'live' ? t : null;
};

// ---------- Dispositivos ----------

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

// Elige una capturadora que no esté usando otra ventana.
function pickVideo(list, taken) {
  const free = list.filter((d) => !taken.includes(d.deviceId));
  const found = free.find((d) => d.deviceId === settings.videoDeviceId)
    || free.find((d) => CAPTURE_HINT.test(d.label));
  if (found || SLOT > 1) return found || null; // las ventanas extra no toman la webcam por su cuenta
  return free.find((d) => !/virtual/i.test(d.label)) || free[0] || null;
}

function pickAudio(list, videoDevice) {
  if (settings.audioDeviceId === 'none') return null;
  const saved = list.find((d) => d.deviceId === settings.audioDeviceId);
  if (saved) return saved;
  if (!videoDevice) return null;
  // El audio de la capturadora comparte grupo (mismo aparato USB) con el video.
  const name = videoDevice.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
  return list.find((d) => d.groupId && d.groupId === videoDevice.groupId)
    || list.find((d) => name && d.label.includes(name))
    || list.find((d) => CAPTURE_HINT.test(d.label))
    || (appInfo.selftest === 'fake' ? list[0] : null)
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
  $('emptyTitle').textContent = title;
  $('emptyText').textContent = text;
  $('empty').classList.remove('hidden');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Mientras la capturadora esté ocupada se vuelve a intentar sola cada pocos segundos.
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
    return [d.deviceId, (d.label || 'Cámara') + (used ? ' (en uso en otra ventana)' : ''), used];
  });
  if (!device) options.unshift(['', 'Sin capturadora']);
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
    // Windows tarda un momento en soltar la capturadora (al cambiar ajustes o cuando la consola
    // se duerme y despierta): antes de darla por ocupada se reintenta unas veces.
    for (let attempt = 0; ; attempt++) {
      try {
        videoStream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        if (!busy(err)) throw err;
        if (attempt === 3) {
          // Sigue ocupada: se cierran restos de OpenCapture y se busca qué programa la tiene.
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
      const who = err.apps && err.apps.length ? `La está usando: ${err.apps.join(', ')}. Ciérralo` : 'Otra aplicación la está usando. Ciérrala';
      showEmpty('La capturadora está ocupada', `${who} y la imagen vuelve sola.`);
    } else {
      showEmpty('No se pudo abrir la capturadora', err.message || err.name);
    }
    scheduleRetry();
    return null;
  }
  cancelRetry();

  const track = videoStream.getVideoTracks()[0];
  track.contentHint = 'motion';
  track.onended = () => queue(restart);
  video.srcObject = videoStream;
  $('empty').classList.add('hidden');
  updateSignalInfo(track);
  return device;
}

function updateSignalInfo(track) {
  const s = track.getSettings();
  const caps = track.getCapabilities ? track.getCapabilities() : {};
  const maxW = caps.width && caps.width.max, maxFps = caps.frameRate && caps.frameRate.max;
  for (const o of $('resolution').options) o.disabled = !!maxW && Number(o.value.split('x')[0]) > maxW;
  for (const o of $('fps').options) o.disabled = !!maxFps && Number(o.value) > Math.ceil(maxFps);
  let text = `Señal actual: ${s.width} x ${s.height} a ${Math.round(s.frameRate || 0)} fps.`;
  if (maxW) text += ` Máximo de esta capturadora: ${maxW} x ${caps.height.max} a ${Math.round(maxFps)} fps.`;
  $('signalInfo').textContent = text;
}

async function openAudio(devices, videoDevice) {
  stopStream(audioStream);
  audioStream = null;
  if (sourceNode) { sourceNode.disconnect(); sourceNode = null; }

  const device = pickAudio(devices.audio, videoDevice);
  const auto = settings.audioDeviceId === '' && device ? ` (${device.label})` : '';
  fillSelect($('audioDevice'), [
    ['', 'Automático' + auto],
    ...devices.audio.map((d) => [d.deviceId, d.label || 'Entrada de audio']),
    ['none', 'Sin audio'],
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
  applyVolume();
}

async function restart() {
  if (recorder.recording) await stopRecording();
  await recorder.stop();
  const devices = await listDevices();
  const device = await openVideo(devices);
  await openAudio(devices, device);
  await syncRecorder();
}

// ---------- Volumen ----------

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

// ---------- Búfer, clips, grabación y capturas ----------

function updateIndicators() {
  const bufOn = settings.bufferEnabled && recorder.running;
  $('bufPill').classList.toggle('hidden', !bufOn);
  const s = settings.bufferSeconds;
  $('bufLabel').textContent = s >= 60 ? `${s / 60} min` : `${s} s`;
  $('clipBtn').classList.toggle('off', !bufOn);
  $('recBtn').classList.toggle('active', recorder.recording);
  setIcon($('recBtn'), recorder.recording ? 'stop_circle' : 'radio_button_checked');
  $('recPill').classList.toggle('hidden', !recorder.recording);
  $('bufferEnabled').checked = settings.bufferEnabled;

  const v = recorder.vInfo;
  $('encInfo').textContent = recorder.running && v
    ? `Codificando ${v.width} x ${v.height} a ${v.fps} fps, ${Math.round(v.bitrate / 1e6)} Mbps (${v.hardware ? 'tarjeta gráfica' : 'automático'}).`
    : 'El codificador está apagado mientras no haya búfer ni grabación.';
}

// Enciende o apaga el codificador según haga falta (búfer activo o grabando).
async function syncRecorder() {
  const vTrack = liveTrack(videoStream, 'video');
  const wanted = !!vTrack && (settings.bufferEnabled || recorder.recording);
  recorder.bufferSeconds = settings.bufferEnabled ? settings.bufferSeconds : 0;
  if (wanted && !recorder.running) {
    await recorder.start({ videoTrack: vTrack, audioTrack: liveTrack(audioStream, 'audio'), quality: settings.quality });
  } else if (!wanted && recorder.running) {
    await recorder.stop();
  }
  updateIndicators();
}

recorder.onError = (err) => queue(async () => {
  toast('Falló el codificador de video: ' + (err.message || err), 'error', true);
  if (recorder.recording) await stopRecording();
  await recorder.stop();
  updateIndicators();
});

async function saveClip() {
  if (!settings.bufferEnabled) return toast('El búfer de repetición está apagado (B para activarlo)', 'history_toggle_off');
  const clip = recorder.saveClip();
  if (!clip) return toast('Todavía no hay video en el búfer', 'hourglass_empty');
  const file = await window.api.saveFile(FOLDERS.clips, `Clip ${stamp()}${FILE_TAG}.mp4`, clip.data);
  toast(`Clip guardado (${Math.round(clip.seconds)} s)`, 'movie');
  return file;
}

async function startRecording() {
  if (!liveTrack(videoStream, 'video')) return toast('No hay señal para grabar', 'videocam_off');
  if (!recorder.running) {
    await recorder.start({
      videoTrack: liveTrack(videoStream, 'video'),
      audioTrack: liveTrack(audioStream, 'audio'),
      quality: settings.quality,
    });
    recorder.bufferSeconds = settings.bufferEnabled ? settings.bufferSeconds : 0;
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
  updateIndicators();
  toast('Grabando', 'radio_button_checked');
}

async function stopRecording() {
  clearInterval(recTimer);
  const result = await recorder.stopRecording();
  if (result) {
    if (result.ok) toast('Grabación guardada', 'movie');
    else toast('La grabación no se pudo guardar completa', 'error', true);
  }
  await syncRecorder();
  return result;
}

const toggleRecording = () => queue(() => (recorder.recording ? stopRecording() : startRecording()));

async function screenshot() {
  if (!video.videoWidth) return toast('No hay imagen que capturar', 'videocam_off');
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.filter = imageFilter();
  ctx.drawImage(video, 0, 0);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const data = new Uint8Array(await blob.arrayBuffer());
  const file = await window.api.saveFile(FOLDERS.shots, `Captura ${stamp()}${FILE_TAG}.png`, data);
  toast('Captura guardada', 'photo_camera');
  return file;
}

function toggleBuffer() {
  settings.bufferEnabled = !settings.bufferEnabled;
  persist();
  queue(syncRecorder);
  toast(settings.bufferEnabled ? 'Búfer de repetición activado' : 'Búfer de repetición desactivado',
    settings.bufferEnabled ? 'history' : 'history_toggle_off');
}

// ---------- Interfaz ----------

const panel = $('settings');
const help = $('help');
const toggle = (el, force) => el.classList.toggle('hidden', force === undefined ? undefined : !force);

let idleTimer = null;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const overBar = $('bar').matches(':hover');
    const open = !panel.classList.contains('hidden') || !help.classList.contains('hidden');
    if (!overBar && !open && $('empty').classList.contains('hidden')) document.body.classList.add('idle');
  }, 2500);
}
window.addEventListener('mousemove', wake);
window.addEventListener('mousedown', wake);

$('muteBtn').onclick = toggleMute;
$('volume').oninput = (e) => setVolume(Number(e.target.value));
$('shotBtn').onclick = () => queue(screenshot);
$('clipBtn').onclick = () => queue(saveClip);
$('recBtn').onclick = toggleRecording;
$('folderBtn').onclick = () => window.api.openFolder();
$('openRoot').onclick = () => window.api.openFolder();
$('helpBtn').onclick = () => toggle(help);
$('helpClose').onclick = () => toggle(help, false);
help.onclick = (e) => { if (e.target === help) toggle(help, false); };
$('settingsBtn').onclick = () => toggle(panel);
$('settingsClose').onclick = () => toggle(panel, false);
$('fsBtn').onclick = () => window.api.toggleFullscreen();
$('newWinBtn').onclick = () => window.api.newWindow();
$('retryBtn').onclick = () => queue(restart);
video.ondblclick = () => window.api.toggleFullscreen();
video.onclick = () => toggle(panel, false);

window.api.onFullscreen((on) => setIcon($('fsBtn'), on ? 'fullscreen_exit' : 'fullscreen'));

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
bindSetting('bufferSeconds', 'bufferSeconds', Number, () => queue(syncRecorder));
bindSetting('quality', 'quality', Number, () => queue(async () => {
  if (recorder.recording) return toast('La nueva calidad se aplica al terminar la grabación', 'info');
  await recorder.stop();
  await syncRecorder();
}));
$('bufferEnabled').onchange = (e) => { e.target.blur(); toggleBuffer(); };

// Ajustes de imagen (brillo, contraste, saturación)
const IMAGE_KEYS = ['brightness', 'contrast', 'saturation'];
function imageFilter() {
  if (IMAGE_KEYS.every((k) => settings[k] === 100)) return 'none';
  return `brightness(${settings.brightness}%) contrast(${settings.contrast}%) saturate(${settings.saturation}%)`;
}
function applyImage() {
  video.style.filter = imageFilter();
  for (const k of IMAGE_KEYS) {
    $(k).value = settings[k];
    $(k + 'Val').textContent = settings[k] + ' %';
  }
}
for (const k of IMAGE_KEYS) {
  $(k).oninput = (e) => { settings[k] = Number(e.target.value); persist(); applyImage(); };
}
$('imageReset').onclick = () => {
  for (const k of IMAGE_KEYS) settings[k] = 100;
  persist();
  applyImage();
};
applyImage();

window.addEventListener('keydown', (e) => {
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
      if (!help.classList.contains('hidden')) toggle(help, false);
      else if (!panel.classList.contains('hidden')) toggle(panel, false);
      else window.api.setFullscreen(false);
    },
    m: toggleMute,
    ArrowUp: () => setVolume(settings.volume + 5),
    ArrowDown: () => setVolume(settings.volume - 5),
    s: () => queue(screenshot),
    F12: () => queue(screenshot),
    c: () => queue(saveClip),
    F9: () => queue(saveClip),
    r: toggleRecording,
    b: toggleBuffer,
    o: () => window.api.openFolder(),
    a: () => toggle(panel),
    h: () => toggle(help),
    '?': () => toggle(help),
  };
  const action = actions[key];
  if (!action) return;
  e.preventDefault();
  if (e.repeat && key !== 'ArrowUp' && key !== 'ArrowDown') return;
  action();
});

// Otra ventana soltó su capturadora: si esta ventana no tiene señal, intenta tomarla.
window.api.onDevicesChanged(() => queue(async () => {
  if (!liveTrack(videoStream, 'video')) await restart();
}));

navigator.mediaDevices.addEventListener('devicechange', () => queue(async () => {
  if (!liveTrack(videoStream, 'video')) await restart();
}));

window.addEventListener('beforeunload', () => { stopStream(videoStream); stopStream(audioStream); });

// ---------- Arranque ----------

async function selftest() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const result = { ok: false };
  try {
    await wait(6000);
    // Con SV_SELFTEST=busy la capturadora empieza ocupada por otro programa: se mide cuánto tarda en recuperarse sola.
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
    result.clip = await saveClip();
    await startRecording();
    await wait(4000);
    result.recording = await stopRecording();
    result.screenshot = await screenshot();
    result.ok = true;
  } catch (err) {
    result.error = String(err && err.stack || err);
  }
  toggle(panel, true);
  wake();
  await wait(1200);
  window.api.selftestDone(result);
}

(async () => {
  appInfo = await window.api.info();
  $('rootPath').textContent = appInfo.outputRoot;
  applyVolume();
  wake();
  await queue(restart);
  if (appInfo.selftest) selftest();
})();
