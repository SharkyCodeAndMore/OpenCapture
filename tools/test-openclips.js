// Checks the record button against a pretend OpenClips (see docs/openclips.md). Run: npm run test:openclips
// The pretend one only writes down the orders it gets; this script plays its part by writing estado.json.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 9377;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-clips-'));
const file = (name) => path.join(DIR, name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.writeFileSync(file('OpenClips.exe'), ''); // never run: tests run orders.js in its place
fs.writeFileSync(file('orders.js'), `
const fs = require('fs'), path = require('path');
fs.appendFileSync(path.join(__dirname, 'orders.txt'), process.argv[2] + '\\n');
const code = path.join(__dirname, 'code.txt'), wakes = path.join(__dirname, 'wakes.txt');
if (process.argv[2] === '--open' && fs.existsSync(wakes)) { fs.writeFileSync(path.join(__dirname, 'estado.json'), fs.readFileSync(wakes)); fs.writeFileSync(code, '0'); }
process.exit(Number(fs.readFileSync(code, 'utf8')));
`);
const install = (extra) => fs.writeFileSync(file('app.json'), JSON.stringify({ app: 'OpenClips', version: '0.9.2', exe: file('OpenClips.exe'), ...extra }));
const answer = (code) => fs.writeFileSync(file('code.txt'), String(code));
const say = (hwnd, recording, pid = process.pid) => fs.writeFileSync(file('estado.json'), JSON.stringify({ app: 'OpenClips', pid, hwnd, recording, paused: false }));
const orders = () => { try { return fs.readFileSync(file('orders.txt'), 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
const forget = () => fs.rmSync(file('orders.txt'), { force: true });

async function until(what, check, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await check();
    if (last) return last;
    await sleep(60);
  }
  throw new Error('Timed out: ' + what);
}

// Runs code in one of the windows, through the DevTools port.
function connect(url) {
  const ws = new WebSocket(url);
  const waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => { const r = JSON.parse(m.data); if (waiting.has(r.id)) { waiting.get(r.id)(r); waiting.delete(r.id); } };
  const run = (expression) => new Promise((resolve, reject) => {
    waiting.set(++id, (r) => (r.result && r.result.exceptionDetails ? reject(new Error(r.result.exceptionDetails.exception?.description || 'error in the window')) : resolve(r.result?.result?.value)));
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  return new Promise((resolve, reject) => { ws.onopen = () => resolve(run); ws.onerror = reject; });
}

const LOOK = `({
  on: isRecording(), waiting: !isRecording() && (!!clipsOrder || resumeClips), disabled: clips.recording === 'saving',
  pill: !$('recPill').classList.contains('hidden'), encoder: recorder.running, own: recorder.recording,
  toasts: [...$('toasts').querySelectorAll('.toast:not(.out)')].map((e) => e.lastChild.textContent),
})`;
const KEY = "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true })); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' })); 0";

(async () => {
  install({ grabar: true });
  answer(0);
  const app = spawn(require('electron'), ['.', `--remote-debugging-port=${PORT}`], {
    cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, SV_SELFTEST: 'hold', SV_WINDOWS: '2', SV_LANG: 'en', SV_CLIPS: DIR, SV_OUT: file('out'), SV_THEMES: file('themes') },
  });
  let log = '';
  app.stdout.on('data', (d) => { log += d; });
  app.stderr.on('data', (d) => { log += d; });
  let failed = false;
  const step = async (name, fn) => {
    try { forget(); await fn(); console.log('ok   ' + name); } catch (err) { failed = true; console.log('FAIL ' + name + '\n     ' + err.message); }
  };
  try {
    const pages = await until('two windows', async () => {
      try {
        const l = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page' && p.url.includes('index.html'));
        return l.length === 2 && l;
      } catch { return null; }
    }, 30000);
    const page = (slot) => pages.find((p) => p.url.includes('slot=' + slot)).webSocketDebuggerUrl;
    const one = await connect(page(1)), two = await connect(page(2));
    await until('the picture', () => one("typeof videoStream !== 'undefined' && !!liveTrack(videoStream, 'video')"), 20000);
    const status = () => JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'opencapture-selftest', 'estado.json'), 'utf8')).windows;
    const [A, B] = (await until('both windows in estado.json', () => status().length === 2 && status())).map((w) => w.hwnd);
    const look = () => one(LOOK);
    const press = () => one('toggleRecording(); 0');
    const is = (what, want) => until(what, async () => { const l = await look(); return Object.keys(want).every((k) => l[k] === want[k]) && l; });
    const clear = () => one("$('toasts').querySelectorAll('.toast').forEach((e) => e.remove()); 0");
    const said = (text) => until('notice: ' + text, async () => (await look()).toasts.some((x) => x.includes(text)));
    const lose = () => one("liveTrack(videoStream, 'video').dispatchEvent(new Event('ended')); 0");
    const idle = async () => { say(A, 'no'); await is('idle', { on: false, waiting: false, own: false }); await clear(); };
    await idle();

    await step('the button starts and stops OpenClips, without the own encoder, the red mark or notices', async () => {
      await press();
      await is('waiting', { waiting: true, on: false });
      await until('--grabar', () => orders().includes('--grabar'));
      say(A, 'yes');
      const l = await is('on', { on: true, waiting: false, pill: false, encoder: false, own: false });
      assert.deepStrictEqual(l.toasts, []);
      await press();
      await until('--detener', () => orders().length === 2);
      say(A, 'saving');
      await is('disabled', { disabled: true, on: false });
      say(A, 'no');
      await is('idle', { disabled: false, on: false });
      assert.deepStrictEqual(orders(), ['--grabar', '--detener']);
    });
    await step('recording in a window offers full screen, once per recording, and not after "Don\'t show again"', async () => {
      const hint = () => one("$('banner').classList.contains('hidden') ? '' : $('bannerTitle').textContent");
      const record = async () => { await press(); await is('waiting', { waiting: true }); say(A, 'yes'); await is('on', { on: true }); };
      const stop = async () => { say(A, 'saving'); await is('off', { on: false }); await idle(); await is('ready', { disabled: false }); };
      const click = (n) => one(`$('bannerActions').children[${n}].click(); 0`);
      await one("localStorage.removeItem('oc-window-hint'); 0"); // the profile of the tests is kept between runs
      await until('the bar to float', () => one("$('banner').ownerDocument !== document"));
      await record();
      assert.strictEqual(await hint(), 'Recording in a window');
      await stop();
      assert.strictEqual(await hint(), '', 'it goes away when the recording ends');
      await record(); await click(0);
      await until('full screen', () => one('isFullscreen()'));
      assert.strictEqual(await hint(), '');
      await stop(); await record();
      assert.strictEqual(await hint(), '', 'not in full screen');
      await stop(); await one('window.api.setFullscreen(false)');
      await until('the window', () => one('!isFullscreen()'));
      await record(); await click(1); await stop(); await record();
      assert.strictEqual(await hint(), '', 'not again');
      await stop();
    });
    await step('the R key does the same', async () => {
      await one(KEY);
      await until('--grabar', () => orders().includes('--grabar'));
      say(A, 'yes'); await is('on', { on: true });
      await one(KEY);
      await until('--detener', () => orders().includes('--detener'));
      await idle();
    });
    await step('a second press cancels an order that has not started', async () => {
      await press(); await until('--grabar', () => orders().length === 1);
      await press(); await until('--detener', () => orders().length === 2);
      await is('idle', { waiting: false, on: false });
    });
    await step('it follows a recording started and ended with the OpenClips key, only in its window', async () => {
      say(A, 'yes');
      await is('on', { on: true, pill: false });
      assert.strictEqual((await two(LOOK)).on, false);
      say(A, 'no');
      await is('off', { on: false });
      assert.deepStrictEqual(orders(), []);
    });
    await step('a half-written file keeps the last state', async () => {
      say(A, 'yes'); await is('on', { on: true });
      fs.writeFileSync(file('estado.json'), '{ "app": "OpenCl'); await sleep(1300);
      assert.strictEqual((await look()).on, true);
      await idle();
    });
    await step('the file of a process that is gone is ignored', async () => {
      say(A, 'yes', 999999); await sleep(1300);
      assert.strictEqual((await look()).on, false);
      await idle();
    });
    await step('another window being recorded: no order, and a notice', async () => {
      say(4242, 'yes');
      await press(); await said('recording another window');
      await is('idle', { waiting: false, own: false });
      assert.deepStrictEqual(orders(), []);
      await idle();
    });
    await step('it waits until OpenClips reaches this window', async () => {
      say(B, 'no'); await press(); await sleep(900);
      assert.deepStrictEqual(orders(), []);
      say(A, 'no'); await until('--grabar', () => orders().length === 1);
      say(A, 'yes'); await is('on', { on: true }); await idle();
    });
    await step('signal lost: stops, and records again when it is back and the file is saved', async () => {
      say(A, 'yes'); await is('on', { on: true });
      await lose();
      await until('--detener', () => orders().includes('--detener'));
      await said('Signal lost');
      say(A, 'saving'); await sleep(2500);
      assert.deepStrictEqual(orders(), ['--detener']);
      say(A, 'no');
      await until('--grabar', () => orders().length === 2 && orders()[1] === '--grabar', 15000);
      say(A, 'yes'); await is('on', { on: true }); await idle();
    });
    await step('signal lost while OpenClips looks elsewhere: it waits for this window', async () => {
      say(A, 'yes'); await is('on', { on: true });
      await lose(); await until('--detener', () => orders().length === 1);
      say(0, 'no'); await sleep(3000);
      assert.deepStrictEqual(orders(), ['--detener']);
      assert.strictEqual((await look()).waiting, true);
      say(A, 'no'); await until('--grabar', () => orders().length === 2);
      say(A, 'yes'); await is('on', { on: true }); await idle();
    });
    await step('signal lost after the user stopped: it does not record again', async () => {
      say(A, 'yes'); await is('on', { on: true });
      say(A, 'no'); await lose(); await sleep(3500);
      assert.deepStrictEqual(orders(), []);
      // ...nor when stopping while it waits for the signal.
      say(A, 'yes'); await is('on', { on: true });
      await lose(); await until('--detener', () => orders().length === 1);
      say(0, 'no'); await is('waiting', { waiting: true });
      await press(); await is('idle', { waiting: false });
      say(A, 'no'); await sleep(1500);
      assert.deepStrictEqual(orders(), ['--detener']);
    });
    await step('language and updates ask to stop first; the update notice waits', async () => {
      say(A, 'yes'); await is('on', { on: true });
      assert.strictEqual(await two('window.api.reloadAll()'), 'recording');
      await one('installUpdate()'); await said('Stop recording before updating');
      await one("offerUpdate('9.9.9'); 0");
      assert.strictEqual(await one("$('banner').classList.contains('hidden')"), true);
      say(A, 'no');
      await until('the update notice', () => one("!$('banner').classList.contains('hidden')"));
      await one('hideBanner()'); await idle();
    });

    const none = async (notice) => { await press(); await said(notice); await is('nothing recording', { own: false, on: false, encoder: false, waiting: false }); await clear(); };
    await step('closed: the button and the clip key open it, and it is the one recording', async () => {
      const closed = () => { fs.rmSync(file('estado.json'), { force: true }); answer(3); };
      fs.writeFileSync(file('wakes.txt'), JSON.stringify({ app: 'OpenClips', pid: process.pid, hwnd: A, recording: 'no', paused: false }));
      closed(); await press(); await said('Opening OpenClips');
      await until('the order again', () => orders().length === 3);
      assert.deepStrictEqual(orders(), ['--grabar', '--open', '--grabar']);
      await is('waiting', { waiting: true, own: false, encoder: false });
      say(A, 'yes'); await is('on', { on: true, own: false }); await idle();
      fs.rmSync(file('wakes.txt'));
    });
    await step('closed (code 3) and it doesn\'t open: it says so', async () => {
      fs.rmSync(file('estado.json')); answer(3);
      await none("couldn't be opened");
    });
    await step('closed, with a file left over that still says "yes"', async () => {
      say(A, 'yes'); await is('on', { on: true }); answer(3);
      await press(); await is('forgotten', { on: false }); await none("couldn't be opened"); answer(0); await idle();
    });
    await step('console without signal: says so and sends no orders', async () => {
      say(0, 'no'); forget(); await until('the desktop', async () => !(await one('clips.here')));
      for (const go of ['toggleRecording(); 0', 'saveClip(); 0']) {
        await one(`$('toasts').replaceChildren(); noSignal = true; ${go}`);
        await said("isn't sending a picture");
      }
      await one('noSignal = false; 0');
      assert.deepStrictEqual(orders(), []);
    });
    await step('older version: gets no orders', async () => {
      install({}); fs.rmSync(file('estado.json'));
      await none('Update OpenClips');
      assert.deepStrictEqual(orders(), []);
    });
    await step('not installed: the record and clip keys offer it, and nothing records', async () => {
      fs.rmSync(file('app.json'));
      for (const go of ['toggleRecording(); 0', 'saveClip(); 0']) {
        await one(go);
        await until('the offer', () => one("!$('banner').classList.contains('hidden') && $('bannerTitle').textContent === 'You need OpenClips to record'"));
        await one('hideBanner()');
      }
      await is('nothing recording', { own: false, on: false, encoder: false, waiting: false });
      await one('refreshOpenClips()');
      assert.strictEqual(await one("$('openClipsGet').classList.contains('hidden')"), false);
    });
    await step('no text without a translation', async () => {
      install({ grabar: true }); await one('refreshOpenClips()');
      assert.deepStrictEqual(await one("[...I18N.missing].filter((x) => x !== 'OpenClips')"), []);
      if (process.env.SV_KEEP) console.log('     ' + await one("$('recordWith').textContent"));
    });
    await step('closing the window stops its recording', async () => {
      say(A, 'yes'); await is('on', { on: true });
      one('window.close()').catch(() => {});
      await until('--detener', () => orders().includes('--detener'));
    });
    await step('closing the app stops the recording of the last window', async () => {
      say(B, 'yes'); await until('on', async () => (await two(LOOK)).on);
      two('window.close()').catch(() => {});
      await until('--detener', () => orders().includes('--detener'));
      await until('the app to close', () => app.exitCode !== null, 15000);
    });
    await step('OpenCapture recorded nothing itself', async () => assert.strictEqual(fs.existsSync(path.join(file('out'), 'Grabaciones')) && fs.readdirSync(path.join(file('out'), 'Grabaciones')).some((f) => f.endsWith('.mp4')), false));
  } catch (err) {
    failed = true;
    console.log('FAIL ' + (err.stack || err) + '\n' + log.slice(-2000));
  }
  if (app.exitCode === null) app.kill();
  await sleep(500);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch {}
  process.exit(failed ? 1 : 0);
})();
