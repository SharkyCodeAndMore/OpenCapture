// Checks the pictures of the presets as files (src/presetimages.js): first the files alone, then in the app.
// Run: npm run test:presets
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { PresetImages, baseName } = require('../src/presetimages');

const PORT = 9379;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-presets-'));
const OUT = path.join(DIR, 'out', 'Preajustes');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, check, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await check(); if (v) return v; await sleep(60); }
  throw new Error('Timed out: ' + what);
}
let failed = false;
const step = async (name, fn) => {
  try { await fn(); console.log('ok   ' + name); } catch (err) { failed = true; console.log('FAIL ' + name + '\n     ' + err.message); }
};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function launch() {
  const app = spawn(require('electron'), ['.', `--remote-debugging-port=${PORT}`], {
    cwd: path.join(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, SV_SELFTEST: 'hold', SV_LANG: 'en', SV_CLIPS: DIR, SV_OUT: path.join(DIR, 'out'), SV_THEMES: path.join(DIR, 'themes'), TEMP: DIR, TMP: DIR },
  });
  app.gone = new Promise((r) => app.once('exit', r));
  return app;
}
async function open() {
  const url = (await until('the window', async () => {
    try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page' && p.url.includes('index.html')); } catch { return null; }
  }, 30000)).webSocketDebuggerUrl;
  const ws = new WebSocket(url), waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => { const r = JSON.parse(m.data); if (waiting.has(r.id)) { waiting.get(r.id)(r); waiting.delete(r.id); } };
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const page = async (expression) => {
    const r = await new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
    if (!r.result || r.result.exceptionDetails) throw new Error(r.result?.exceptionDetails?.exception?.description || 'error in the window');
    return r.result.result.value;
  };
  await until('the presets', () => page("typeof presetsReady !== 'undefined' && document.readyState === 'complete' && presetsReady.then(() => true)").catch(() => false));
  return page;
}

(async () => {
  await step('the files alone', async () => {
    const trashed = [];
    const p = new PresetImages(path.join(DIR, 'alone'), async (f) => { trashed.push(path.basename(f)); fs.unlinkSync(f); });
    assert.strictEqual(await p.save('Zelda: Link?', PNG), 'Zelda- Link-.png');
    assert.strictEqual(await p.save('Zelda: Link?', PNG), 'Zelda- Link- (2).png');
    assert.strictEqual(await p.rename('Zelda- Link- (2).png', 'Zelda: Link?'), 'Zelda- Link- (2).png');
    assert.strictEqual(await p.rename('Zelda- Link- (2).png', 'Metroid'), 'Metroid.png');
    assert.strictEqual(await p.save('Solo', PNG), 'Solo.png');
    assert.strictEqual(await p.save('Solo', PNG), 'Solo (2).png');
    fs.unlinkSync(path.join(DIR, 'alone', 'Solo.png'));
    assert.strictEqual(await p.rename('Solo (2).png', 'Solo'), 'Solo.png'); // the plain name is free again
    fs.unlinkSync(path.join(DIR, 'alone', 'Solo.png'));
    assert.strictEqual(await p.rename('Metroid.png', 'METROID'), 'METROID.png');
    assert.deepStrictEqual(await p.read(['METROID.png', 'gone.png', '../x.png']), { 'METROID.png': PNG });
    fs.writeFileSync(path.join(DIR, 'alone', 'fake.png'), 'not a picture');
    assert.deepStrictEqual(await p.read(['fake.png']), {});
    fs.writeFileSync(path.join(DIR, 'outside.png'), 'x');
    await p.remove(['../outside.png', 'METROID.png']);
    assert.deepStrictEqual(trashed, ['METROID.png']);
    for (const bad of ['data:text/html;base64,AAAA', 'data:image/png;base64,AAAA', null]) await assert.rejects(p.save('x', bad));
    await assert.rejects(p.rename('../outside.png', 'x'));
    assert.deepStrictEqual(['CON', ' ', 'a...'].map(baseName), ['_CON', '_', 'a']);
  });
  let app = launch();
  try {
    let page = await open();
    const stored = () => page("JSON.parse(localStorage.getItem(PRESET_KEY))");
    const files = () => { try { return fs.readdirSync(OUT).sort(); } catch { return []; } };
    await step('pictures of older versions become files, and look the same', async () => {
      await page(`localStorage.setItem(PRESET_KEY, JSON.stringify([
        { id: 'a', name: 'Old one', color: { vibrance: 10 }, icon: { image: '${PNG}' } },
        { id: 'b', name: 'Symbol', color: {}, icon: { symbol: 'star', bg: '#e5484d' } }])); 0`);
      await sleep(1500); // Chromium writes localStorage to disk
      await page('location.reload(); 0').catch(() => {});
      await sleep(1000);
      page = await open();
      await until('the file', () => files().length === 1);
      assert.deepStrictEqual(files(), ['Old one.png']);
      const list = await until('stored', async () => { const s = await stored(); return s[0].icon.file && s; });
      assert.deepStrictEqual(list[0], { id: 'a', name: 'Old one', color: { vibrance: 10 }, icon: { file: 'Old one.png' } });
      assert.deepStrictEqual(list[1].icon, { symbol: 'star', bg: '#e5484d' });
      assert.strictEqual(await page('presets[0].icon.image'), PNG);
    });
    await step('a new picture is saved at 512 px, with the name of the preset', async () => {
      await page(`(async () => {
        openGallery(); openEditor(null);
        const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#08f'; g.fillRect(0, 0, 1200, 800);
        const blob = await new Promise((r) => c.toBlob(r));
        await $('editorFile').onchange({ target: { files: [new File([blob], 'x.png')], value: '' } });
        $('editorName').value = 'New one'; await $('editorSave').onclick();
      })()`);
      assert.deepStrictEqual(files(), ['New one.webp', 'Old one.png']);
      assert.strictEqual(await page("(async () => { const i = new Image(); i.src = presets[0].icon.image; await i.decode(); return i.width + 'x' + i.height; })()"), '512x512');
      assert.strictEqual((await stored())[0].icon.image, undefined);
      assert.strictEqual(await page("$('galleryRow').children[0].querySelector('img').naturalWidth"), 512);
    });
    await step('renaming the preset renames its file', async () => {
      await page("(async () => { openEditor(presets[0]); $('editorName').value = 'Better name'; await $('editorSave').onclick(); })()");
      assert.deepStrictEqual(files(), ['Better name.webp', 'Old one.png']);
      assert.strictEqual((await stored())[0].icon.file, 'Better name.webp');
    });
    await step('the last preset used goes first, and stays there', async () => {
      const use = (name) => page(`openGallery(); choose(presets.findIndex((p) => p.name === '${name}')); openGallery(); 0`);
      await use('Symbol');
      assert.deepStrictEqual((await stored()).map((p) => p.name), ['Symbol', 'Better name', 'Old one']);
      assert.strictEqual(await page("$('galleryRow').children[0].querySelectorAll('img').length + $('galleryRow').children[1].querySelectorAll('img').length"), 1);
      assert.strictEqual(await page('galleryIndex'), 0);
      await use('Old one'); await use('Better name');
      assert.deepStrictEqual((await stored()).map((p) => p.name), ['Better name', 'Old one', 'Symbol']);
      assert.deepStrictEqual(files(), ['Better name.webp', 'Old one.png']);
    });
    await step('by name, by hand and back, and an imported preset returns to its place', async () => {
      const now = async () => (await stored()).map((p) => p.name).join();
      const order = (v) => page(`$('galleryOrder').value = '${v}'; $('galleryOrder').onchange({ target: $('galleryOrder') }); 0`);
      const key = (k) => page(`galleryKey(new KeyboardEvent('keydown', { key: '${k}', shiftKey: true })); 0`);
      await page("placePreset(presets[2], 0); 0");
      assert.strictEqual(await now(), 'Symbol,Better name,Old one');
      assert.strictEqual(await page("$('galleryOrder').value"), 'own');
      await key('ArrowRight');
      assert.strictEqual(await now(), 'Better name,Symbol,Old one');
      await page("applyPreset(presets[2]); 0"); // using one doesn't move it
      assert.strictEqual(await now(), 'Better name,Symbol,Old one');
      await page("(async () => { const s = cleanPreset(JSON.parse(JSON.stringify(presets[1]))); presets.splice(1, 1); presets.push(s); sortPresets(); savePresets(); })()");
      assert.strictEqual(await now(), 'Better name,Symbol,Old one');
      await page("openGallery(); $('galleryRow').children[2].getAnimations().length");
      await sleep(900);
      await page(`(async () => {
        const row = $('galleryRow').children, x = middle(row[2]), to = middle(row[0]) - 10, tile = row[2];
        const send = (type, at) => tile.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: at, clientY: 300 }));
        send('pointerdown', x);
        for (let i = 1; i <= 8; i++) { send('pointermove', x + (to - x) * i / 8); await new Promise((r) => setTimeout(r, 30)); }
        await new Promise((r) => setTimeout(r, 150));
        send('pointerup', to); tile.click();
      })()`);
      assert.strictEqual(await page('galleryOpen()'), true); // letting go isn't a click
      assert.strictEqual(await page("[...$('galleryRow').children].map((x) => x.preset ? x.preset.name : '+').join()"), 'Old one,Better name,Symbol,+');
      assert.strictEqual(await now(), 'Old one,Better name,Symbol');
      await order('name');
      assert.strictEqual(await now(), 'Better name,Old one,Symbol');
      await order('own');
      assert.strictEqual(await now(), 'Old one,Better name,Symbol');
      await order('used');
      assert.strictEqual(await now(), 'Old one,Better name,Symbol'); // Old one was the last one used
      await page("applyPreset(findPreset(presets.find((p) => p.name === 'Better name').id)); renderGallery(); 0");
      assert.strictEqual(await now(), 'Better name,Old one,Symbol');
    });
    await step('the wheel goes through the tiles, the row is centred and the name stays clear', async () => {
      await page("openGallery(); selectTile(0, true); document.getAnimations().forEach((a) => a.finish()); 0");
      const at = () => page('galleryIndex');
      const wheel = (d) => page(`$('galleryRow').dispatchEvent(new WheelEvent('wheel', { deltaY: ${d}, bubbles: true, cancelable: true })); 0`);
      assert.strictEqual(await page("document.querySelector('.gallery-foot [data-i18n-key]').textContent"), 'Wheel');
      await wheel(-100); assert.strictEqual(await at(), 0);
      await wheel(100); assert.strictEqual(await at(), 1);
      await wheel(20); assert.strictEqual(await at(), 1);
      await wheel(40); assert.strictEqual(await at(), 2);
      await wheel(-100); assert.strictEqual(await at(), 1);
      await page("openEditor(presets[0]); 0"); await wheel(100); assert.strictEqual(await at(), 1);
      await page("closeEditor(); selectTile(0, true); document.getAnimations().forEach((a) => a.finish()); 0");
      const [gap, name, middle] = await page("(() => { const b = (e) => e.getBoundingClientRect(), s = b(tiles()[0]), row = $('galleryRow'); return [row.scrollWidth - row.clientWidth, s.top - 8 - b($('galleryTitle')).bottom, tiles().reduce((n, x) => n + x.offsetLeft + x.offsetWidth / 2, 0) / tiles().length - row.clientWidth / 2]; })()");
      assert.ok(name >= 0, 'name covered by ' + -name);
      if (gap <= 0) assert.ok(Math.abs(middle) < 2, 'off centre by ' + middle);
      await page('closeGallery(); 0');
    });
    await step('the backup carries the pictures, and reading it back turns them into files', async () => {
      const r = await page(`(async () => {
        const all = presets.map((p) => (p.icon && p.icon.file ? { ...p, icon: { ...p.icon, file: undefined } } : p));
        const clean = JSON.parse(JSON.stringify(all)).map(cleanPreset);
        await storeImages(clean);
        return clean.map((p) => [!!p.icon.image, p.icon.file || '']);
      })()`);
      assert.deepStrictEqual(r, [[true, 'Better name (2).webp'], [true, 'Old one (2).png'], [false, '']]);
      for (const f of ['Old one (2).png', 'Better name (2).webp']) fs.unlinkSync(path.join(OUT, f));
    });
    await step('choosing an icon or deleting the preset puts its file in the Recycle Bin', async () => {
      await page("(async () => { openEditor(presets[1]); $('editorClearImage').onclick(); await $('editorSave').onclick(); })()");
      await until('the first', () => files().join() === 'Better name.webp');
      await page('deletePreset(presets[0]); 0');
      await until('the second', () => files().length === 0);
    });
    await step('after closing, the picture comes from the file, also if the person changed it', async () => {
      await page(`(async () => { presets[0].icon = { image: '${PNG}' }; await storeImages(presets); savePresets(); })()`);
      assert.deepStrictEqual(files(), ['Old one.png']);
      await page('location.reload(); 0').catch(() => {});
      await sleep(1000);
      page = await open();
      assert.strictEqual(await page('presets[0].icon.image'), PNG);
      fs.unlinkSync(path.join(OUT, 'Old one.png'));
      await page('location.reload(); 0').catch(() => {});
      await sleep(1000);
      page = await open();
      assert.strictEqual(await page('presets[0].icon.image'), undefined); // no picture: the icon shows instead
      assert.strictEqual(await page("openGallery(), $('galleryRow').children[0].querySelectorAll('.material-symbols-outlined').length"), 1);
      assert.strictEqual((await stored())[0].icon.file, 'Old one.png'); // and it comes back if the file does
    });
  } catch (err) { failed = true; console.log('FAIL ' + err.message); }
  app.kill();
  await Promise.race([app.gone, sleep(5000)]);
  await sleep(500);
  try { fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
  process.exit(failed ? 1 : 0);
})();
