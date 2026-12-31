// Checks that the controls and notices float in their own window and stay out of recordings of the app's window
// (src/hud.js). Windows only; the recording part needs FFmpeg 8 or later in the PATH. Run: npm run test:hud
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const PORT = 9378;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-hud-'));
const file = (name) => path.join(DIR, name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, check, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await check(); if (v) return v; await sleep(60); }
  throw new Error('Timed out: ' + what);
}
function connect(url) {
  const ws = new WebSocket(url), waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => { const r = JSON.parse(m.data); if (waiting.has(r.id)) { waiting.get(r.id)(r); waiting.delete(r.id); } };
  const send = (method, params) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (!r.result || r.result.exceptionDetails) throw new Error(r.result?.exceptionDetails?.exception?.description || 'error in the window');
    return r.result.result.value;
  };
  return new Promise((ok, no) => { ws.onopen = () => ok({ send, run }); ws.onerror = no; });
}

// A picture of a window, taken the way OpenClips does. Returns the color of a point, from 0 to 1 on each side.
function grab(hwnd, name) {
  const out = file(name + '.png');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', `gfxcapture=hwnd=${hwnd}:capture_cursor=0,hwdownload,format=bgra,format=rgb24`, '-frames:v', '1', out], { timeout: 15000 });
  if (r.status !== 0) throw new Error('FFmpeg: ' + String(r.stderr || r.error));
  const raw = (x, y) => [...spawnSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `crop=6:6:iw*${x}:ih*${y},scale=1:1:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { timeout: 15000 }).stdout];
  return raw;
}

(async () => {
  if (process.platform !== 'win32') return console.log('Skipped: only on Windows.');
  const app = spawn(require('electron'), ['.', `--remote-debugging-port=${PORT}`], {
    cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, SV_SELFTEST: 'hold', SV_LANG: 'en', SV_CLIPS: DIR, SV_OUT: file('out'), SV_THEMES: file('themes'), TEMP: DIR, TMP: DIR },
  });
  let log = '';
  app.stdout.on('data', (d) => { log += d; });
  app.stderr.on('data', (d) => { log += d; });
  let failed = false;
  const step = async (name, fn) => {
    try { await fn(); console.log('ok   ' + name); } catch (err) { failed = true; console.log('FAIL ' + name + '\n     ' + err.message); }
  };
  try {
    const list = async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page'); } catch { return []; } };
    const main = await connect((await until('the window', async () => (await list()).find((p) => p.url.includes('index.html')), 30000)).webSocketDebuggerUrl);
    const page = main.run;
    await until('the picture', () => page("typeof videoStream !== 'undefined' && !!liveTrack(videoStream, 'video')"), 20000);
    const hwnd = (await until('estado.json', () => { try { return JSON.parse(fs.readFileSync(file('opencapture-selftest/estado.json'), 'utf8')).windows; } catch { return null; } }))[0].hwnd;
    const where = (id) => page(`document.getElementById('${id}') ? 'window' : hudDoc && hudDoc.getElementById('${id}') ? 'floating' : 'lost'`);
    const seen = () => page("hudDoc ? hudDoc.visibilityState : 'none'");
    const middle = () => page("(() => { const r = $('bar').getBoundingClientRect(); return [(r.left + 128) / innerWidth, (r.top + 4) / innerHeight]; })()");

    await step('the bar and the notices float over the picture', async () => {
      await page('wake(); 0');
      await until('floating', async () => (await where('bar')) === 'floating');
      assert.strictEqual(await where('toasts'), 'floating');
      assert.strictEqual(await where('banner'), 'floating');
      await until('visible', async () => (await seen()) === 'visible');
      const [a, b] = await page("[innerWidth + 'x' + innerHeight, hudDoc.defaultView.innerWidth + 'x' + hudDoc.defaultView.innerHeight]");
      assert.strictEqual(a, b);
      assert.strictEqual(await page("getComputedStyle.call(hudDoc.defaultView, $('bar')).display"), 'flex');
    });
    await step('the console keeps being drawn under them', async () => {
      const count = () => page("new Promise((ok) => { let n = 0; const go = () => { n++; requestAnimationFrame(go); }; requestAnimationFrame(go); setTimeout(() => ok([n, document.visibilityState]), 1000); })");
      await page('wake(); 0');
      const [n, state] = await count();
      assert.strictEqual(state, 'visible');
      assert(n > 50, n + ' pictures in a second');
    });
    await step('the buttons work', async () => {
      const muted = await page('settings.muted');
      await page("$('muteBtn').click()");
      assert.strictEqual(await page('settings.muted'), !muted);
      await page("$('muteBtn').click(); $('volume').value = 40; $('volume').oninput({ target: $('volume') }); 0");
      assert.strictEqual(await page('settings.volume'), 40);
    });
    await step('a capture card that keeps disconnecting gets a notice, and a single time does not', async () => {
      const shown = () => page("!$('banner').classList.contains('hidden') && $('bannerTitle').textContent");
      for (let i = 0; i < 3; i++) { // the console slept and woke up: the capture card is still there
        await page("liveTrack(videoStream, 'video').dispatchEvent(new Event('ended')); 0"); await sleep(300);
        await until('the picture again', () => page("!!liveTrack(videoStream, 'video')"));
      }
      assert.strictEqual(await shown(), false);
      await page(`(async () => {
        window.plugged = true;
        navigator.mediaDevices.enumerateDevices = async () => (window.plugged ? [{ kind: 'videoinput', label: 'UGREEN 25773 (345f:2131)', deviceId: 'x', groupId: 'x' }] : []);
        await watchCard();
      })()`);
      const drop = async () => {
        for (const on of [false, true]) { await page(`window.plugged = ${on}; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); 0`); await sleep(150); }
        await sleep(900);
      };
      await drop(); await drop();
      assert.strictEqual(await shown(), false);
      await drop();
      assert.strictEqual(await shown(), 'The capture card keeps disconnecting');
      await page("$('bannerActions').firstChild.click(); 0");
      await drop(); await drop(); await drop();
      assert.strictEqual(await shown(), false); // it doesn't insist
      await page('delete navigator.mediaDevices.enumerateDevices; 0');
    });
    if (spawnSync('ffmpeg', ['-version']).status === 0) {
      await step('a recording of the window has neither the bar nor the notices', async () => {
        await page("clearTimeout(idleTimer); wake(); toast('A notice'); showBanner({ icon: 'info', title: 'Title', text: 'Text', actions: [] }); 0");
        const keep = setInterval(() => page("wake(); if ($('toasts').childElementCount < 1) toast('A notice'); 0").catch(() => {}), 500);
        await sleep(700);
        const [x, y] = await middle();
        const fx = (await page('innerWidth')), fy = (await page('innerHeight'));
        const shot = grab(hwnd, 'floating');
        const clean = shot(x, y);
        clearInterval(keep);
        await page("hideBanner(); $('settingsBtn').click(); 0"); // with Settings open they are part of the window: the test can tell
        await until('back', async () => (await where('bar')) === 'window');
        await sleep(500);
        const dirty = grab(hwnd, 'docked')(x, y);
        await page("$('settingsClose').click(); 0");
        assert(dirty.every((c) => c < 45), `the bar should be seen with Settings open: ${dirty} (${fx}x${fy})`);
        assert(clean.some((c) => c > 90), `the bar was recorded: ${clean}`);
      });
    } else console.log('skip the recording: there is no FFmpeg');
    await step('opening a menu brings them back under it, and closing it floats them again', async () => {
      for (const [open, close] of [["$('settingsBtn').click()", "$('settingsClose').click()"], ["$('helpBtn').click()", "$('helpClose').click()"], ['openGallery()', 'closeGallery()']]) {
        await page(open + '; 0');
        await until('back: ' + open, async () => (await where('bar')) === 'window' && (await seen()) === 'hidden');
        assert.strictEqual(await page("[...document.querySelectorAll('#toasts, #banner, #bar, #settings')].map((e) => e.id).join()"), 'toasts,banner,bar,settings');
        await page(close + '; 0');
        await until('floating: ' + close, async () => (await where('bar')) === 'floating' && (await seen()) === 'visible');
      }
    });
    await step('with nothing to show, the floating window hides', async () => {
      await until('hidden', async () => (await page("document.body.classList.contains('idle')")) && (await seen()) === 'hidden', 12000);
      await page("toast('A notice'); 0");
      await until('a notice shows it', async () => (await seen()) === 'visible');
      await until('hidden again', async () => (await seen()) === 'hidden', 9000);
    });
    await step('it follows the window in full screen and back', async () => {
      const same = () => page("wake(), innerWidth === hudDoc.defaultView.innerWidth && innerHeight === hudDoc.defaultView.innerHeight");
      const before = await page('innerWidth');
      await page('window.api.setFullscreen(true)');
      await until('full screen', async () => (await page('innerWidth')) > before && (await same()), 6000);
      await page('window.api.setFullscreen(false)');
      await until('back', async () => (await page('innerWidth')) === before && (await same()), 6000);
    });
    await step('a theme and its colors reach the floating bar', async () => {
      await page("document.documentElement.style.setProperty('--surface', 'rgb(1, 2, 3)'); wake(); 0");
      await until('the color', () => page("hudDoc.defaultView.getComputedStyle($('bar')).backgroundColor === 'rgb(1, 2, 3)'"));
    });
    await step('reloading the window leaves a single set of controls', async () => {
      await page('location.reload(); 0').catch(() => {});
      await sleep(2500);
      await until('floating', () => page("typeof hudDoc !== 'undefined' && !!hudDoc && !!hudDoc.getElementById('bar')").catch(() => false), 15000);
      assert.strictEqual((await list()).length, 2);
    });
  } catch (err) { failed = true; console.log('FAIL ' + err.message + '\n' + log.slice(-1500)); }
  app.kill();
  await sleep(500);
  if (process.env.KEEP) console.log(DIR); else fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(failed ? 1 : 0);
})();
