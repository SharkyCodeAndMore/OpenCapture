// Films the real app, one frame at a time, for the trailer: the gallery with its animations, the color panel,
// the bar and the themes. The pictures have a transparent background, so the games go behind.
// Run: node store/video/film-ui.js [es en fr]   (first: npx electron store/video/render.js covers)
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '../..'), out = path.join(__dirname, 'out/ui'), langs = process.argv.slice(2).length ? process.argv.slice(2) : ['es', 'en', 'fr'];
const NAMES = { es: ['Bosque Violeta', 'Neón 88', 'Pico Nevado', 'Órbita'], en: ['Violet Woods', 'Neon 88', 'Snowy Peak', 'Orbit'], fr: ['Bois Violet', 'Néon 88', 'Pic Enneigé', 'Orbite'] };
const THEMES = ['nogal', 'papel', 'arcade', 'cenote', 'cartucho'], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (6 * x - 15) + 10); };

async function film(lang, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-film-'));
  const app = spawn(require('electron'), ['.', `--remote-debugging-port=${port}`], { cwd: root, stdio: 'ignore', env: { ...process.env, SV_SELFTEST: 'hold', SV_LANG: lang, SV_CLIPS: dir, SV_OUT: path.join(dir, 'out'), SV_THEMES: path.join(dir, 'themes'), TEMP: dir, TMP: dir } });
  try {
    let url;
    for (let i = 0; i < 150 && !url; i++) { await sleep(200); try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.includes('index.html'))?.webSocketDebuggerUrl; } catch {} }
    const ws = new WebSocket(url), waiting = new Map();
    let id = 0;
    ws.onmessage = (m) => { const r = JSON.parse(m.data); waiting.get(r.id)?.(r); waiting.delete(r.id); };
    await new Promise((r) => { ws.onopen = r; });
    const cmd = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const page = async (expression) => { const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
    const snap = async (name) => { const r = await cmd('Page.captureScreenshot', { format: 'webp', quality: 92 }), file = path.join(out, name + '.webp'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
    await sleep(2500);
    await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
    await cmd('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const icons = [0, 1, 2, 3].map((i) => 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, `out/covers/${lang}-${i}.webp`)).toString('base64'));
    await page(`(() => {
      const css = document.createElement('style'); css.textContent = 'html, body { background: transparent !important; } video, #colorView, #empty, .empty, #status, #toasts, #banner { display: none !important; } ::-webkit-scrollbar { display: none; }'; document.head.append(css);
      hideBanner(); presets = ${JSON.stringify(NAMES[lang])}.map((name, i) => ({ id: 'p' + i, name, color: {}, icon: { image: ${JSON.stringify(icons)}[i] }, used: 100 - i })); settings.presetId = 'p0';
      // Every animation waits for us: film() moves them all one frame.
      const seen = new Map(); window.film = (ms) => { for (const a of document.getAnimations()) { if (!seen.has(a)) { a.pause(); a.currentTime = 0; seen.set(a, 0); continue; } const at = seen.get(a) + ms, end = a.effect.getComputedTiming().endTime; seen.set(a, at); if (at >= end) a.finish(); else a.currentTime = at; } };
    })()`);
    // The gallery: it opens, goes through the four games on the beat, and the last one is chosen.
    const acts = { 0: 'openGallery()', 90: 'selectTile(1)', 150: 'selectTile(2)', 210: 'selectTile(3)', 270: 'choose(3)' };
    for (let i = 0; i < 300; i++) { await page(`${acts[i] ? acts[i] + ';' : ''} film(${1000 / 60}); 0`); await snap(`${lang}/gallery/${String(i).padStart(3, '0')}`); }
    await page('document.getAnimations().forEach((a) => a.finish()); 0');
    // The gallery with each theme
    for (const [i, theme] of THEMES.entries()) { await page(`(async () => { await loadThemes(); applyLook(JSON.parse(JSON.stringify(lookVars(findTheme('${theme}') || look.themes.find((x) => x.id.includes('${theme}')))))); settings.presetId = 'p0'; openGallery(); selectTile(${i % 4}, true); film(0); document.getAnimations().forEach((a) => a.finish()); })()`); await sleep(250); await snap(`${lang}/theme/${i}`); }
    await page("applyLook(JSON.parse(JSON.stringify(lookVars(null)))); closeGallery(); document.getAnimations().forEach((a) => a.finish()); 0");
    // The color panel: the sliders move together (the same values as LOOK in trailer.js)
    await page("document.body.append($('bar')); $('bar').style.display = 'none'; toggle(colorPanel, true); $('presetSelect').value = ''; 0"); await sleep(200);
    for (let i = 0; i < 150; i++) { const k = smooth((i / 60 - 0.9) / 1.3), v = { exposure: Math.round(10 * k), contrast: Math.round(46 * k), vibrance: Math.round(48 * k), saturation: Math.round(40 * k) }; await page(`Object.assign(settings.color, ${JSON.stringify(v)}); applyColor(); document.getAnimations().forEach((a) => a.finish()); 0`); await snap(`${lang}/color/${String(i).padStart(3, '0')}`); }
    if (lang === langs[0]) { // The bar, with the volume going up
      await page("toggle(colorPanel, false); $('bar').style.display = ''; document.body.append($('bar')); document.body.classList.remove('idle'); $('bar').style.zoom = 1.25; $('bar').style.opacity = 1; $('bar').style.transform = 'translateX(-50%)'; $('bar').style.transition = 'none'; 0"); await sleep(400);
      for (let i = 0; i < 60; i++) { await page(`document.body.append($('bar')); document.body.classList.remove('idle'); setVolume(${Math.round(20 + 80 * smooth(i / 59))}); 0`); await snap(`bar/${String(i).padStart(3, '0')}`); }
    }
    ws.close();
  } finally { app.kill(); await sleep(800); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {} }
  console.log(lang, 'filmed');
}
Promise.all(langs.map((l, i) => film(l, 9401 + i))).catch((err) => { console.error(err); process.exit(1); });
