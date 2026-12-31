// The screenshots of the README and of the Store: the real app, over the made-up games of the trailer.
// Run: npm run captures   (makes the games and their covers first)
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..'), made = path.join(__dirname, 'video/out'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NAMES = { es: ['Bosque Violeta', 'Neón 88', 'Pico Nevado', 'Órbita'], en: ['Violet Woods', 'Neon 88', 'Snowy Peak', 'Orbit'], fr: ['Bois Violet', 'Néon 88', 'Pic Enneigé', 'Orbite'] };
const render = (...args) => { const r = spawnSync(require('electron'), [path.join(__dirname, 'video/render.js'), ...args], { cwd: root, stdio: 'inherit' }); if (r.status) throw new Error('render.js failed'); };

async function shots(lang, port, { store, list, scale, type, to }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-shots-'));
  const app = spawn(require('electron'), ['.', `--remote-debugging-port=${port}`], { cwd: root, stdio: 'ignore', env: { ...process.env, SV_SELFTEST: 'hold', SV_LANG: lang, SV_CLIPS: dir, SV_OUT: path.join(dir, 'out'), SV_THEMES: path.join(dir, 'themes'), TEMP: dir, TMP: dir, ...(store ? { SV_STORE: '1' } : {}) } });
  try {
    let url;
    for (let i = 0; i < 150 && !url; i++) { await sleep(200); try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.includes('index.html'))?.webSocketDebuggerUrl; } catch {} }
    const ws = new WebSocket(url), waiting = new Map();
    let id = 0;
    ws.onmessage = (m) => { const r = JSON.parse(m.data); waiting.get(r.id)?.(r); waiting.delete(r.id); };
    await new Promise((r) => { ws.onopen = r; });
    const cmd = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const page = async (expression) => { const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
    await sleep(2500);
    await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: scale, mobile: false });
    const icons = [0, 1, 2, 3].map((i) => 'data:image/webp;base64,' + fs.readFileSync(path.join(made, `covers/${lang}-${i}.webp`)).toString('base64'));
    await page(`(() => {
      const css = document.createElement('style'); css.textContent = 'video, #colorView, #empty, #status, #toasts { display: none !important; } #game { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; }'; document.head.append(css);
      const g = document.createElement('img'); g.id = 'game'; document.body.prepend(g);
      window.play = async (name) => { g.src = name; await g.decode(); };
      // The bar floats in its own window (src/hud.js): here it comes back to this one.
      window.showBar = () => { document.body.append($('bar'), $('banner')); document.body.classList.remove('idle'); clearTimeout(idleTimer); };
      hideBanner(); presets = ${JSON.stringify(NAMES[lang])}.map((name, i) => ({ id: 'p' + i, name, color: {}, icon: { image: ${JSON.stringify(icons)}[i] }, used: 100 - i })); settings.presetId = 'p0'; fillPresets();
    })()`);
    const LOOKS = {
      main: ['woods', 'showBar()'], snow: ['snow', 'showBar()'], gallery: ['woods', 'openGallery(); selectTile(1, true)'],
      editor: ['woods', "openGallery(); openEditor({ id: 'sample', name: presets[3].name, color: {}, icon: { ...presets[3].icon } })"],
      color: ['snow', "Object.assign(settings.color, { exposure: 10, shadows: 12, contrast: 18, vibrance: 34, saturation: 12 }); applyColor(); settings.presetId = 'p2'; fillPresets('p2'); toggle(colorPanel, true)"],
      settings: ['neon', "toggle(panel, true); showTab('look')"],
      themes: ['orbit', "await loadThemes(); applyLook(JSON.parse(JSON.stringify(lookVars(look.themes.find((x) => x.id.includes('arcade')))))); settings.presetId = 'p3'; openGallery(); selectTile(3, true)"],
      update: ['orbit', "showBar(); offerUpdate('1.4.0'); showBar()"],
    };
    for (const [file, name] of list) {
      const [game, code] = LOOKS[name];
      await page(`(async () => { closeGallery(); toggle(panel, false); toggle(colorPanel, false); hideBanner(); applyLook(JSON.parse(JSON.stringify(lookVars(null)))); await play('data:image/png;base64,${fs.readFileSync(path.join(made, `games/${game}.png`)).toString('base64')}'); ${code}; })()`);
      await sleep(700);
      await page("document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }); 0"); await sleep(120);
      const r = await cmd('Page.captureScreenshot', { format: type, ...(type === 'jpeg' ? { quality: 88 } : {}) });
      fs.mkdirSync(to, { recursive: true });
      fs.writeFileSync(path.join(to, file + (type === 'jpeg' ? '.jpg' : '.png')), Buffer.from(r.result.data, 'base64'));
    }
    ws.close();
  } finally { app.kill(); await sleep(800); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {} }
}

(async () => {
  render('games', path.join(made, 'games'));
  render('covers');
  const list = [['1-main', 'main'], ['2-presets', 'gallery'], ['3-color', 'color'], ['4-settings', 'settings'], ['5-themes', 'themes'], ['6-play', 'snow']];
  await Promise.all([
    ...['es', 'en', 'fr'].map((l, i) => shots(l, 9411 + i, { store: true, list, scale: 1.5, type: 'png', to: path.join(__dirname, 'screenshots', l) })),
    shots('en', 9414, { list: ['main', 'gallery', 'editor', 'color', 'settings', 'update'].map((n) => [n, n]), scale: 1, type: 'jpeg', to: path.join(root, 'docs/screenshots') }),
  ]);
})().catch((err) => { console.error(err); process.exit(1); });
