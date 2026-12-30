// Checks src/themes.js against the rules of the theme format. Run: npm test
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { ThemeStore, OFFICIAL, readTheme, goodPicture } = require('../src/themes');

const GOOD = {
  format: 1, id: 'luna', name: { en: 'Moon' }, scheme: 'dark',
  colors: { background: '#101113', surface: '#191b1e', raised: '#1b1d20', hover: '#282b2f', text: '#F4F5F5', muted: '#9a9fa5', line: '#2b2e3280', accent: '#f4f5f5', onAccent: '#101113' },
};
const theme = (change = {}) => ({ ...structuredClone(GOOD), ...change });

// Writes a zip. Every entry can lie about itself, to try the checks.
function zip(entries, comment = '') {
  const parts = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'latin1');
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(typeof e.data === 'string' ? e.data : JSON.stringify(e.data));
    const method = e.method ?? 8;
    const packed = method === 8 ? zlib.deflateRawSync(data) : data;
    const size = e.size ?? data.length, crc = e.crc ?? zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(e.flags || 0, 6); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(e.unix ? 0x0314 : 20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(e.flags || 0, 8); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(((e.unix || 0) << 16) >>> 0, 38); c.writeUInt32LE(offset, 42);
    parts.push(local, name, packed); central.push(c, name);
    offset += 30 + name.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...parts, dir, end, Buffer.from(comment)]);
}
const pack = (json, ...more) => zip([{ name: 'theme.json', data: json }, ...more]);
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
const read = (buf) => readTheme(buf).then((r) => r.theme);
const refuses = (buf, code, what) => assert.rejects(readTheme(buf), (e) => e.code === code, what);
const temps = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-themes-')); temps.push(d); return d; };
const official = path.join(__dirname, '..', 'src', 'themes');

const tests = {
  async 'the official themes follow the format'() {
    const all = await new ThemeStore(temp(), official).official();
    assert.deepStrictEqual(all.map((x) => x.id), OFFICIAL);
  },
  async 'reads a good theme'() {
    const x = await read(pack(GOOD));
    assert.deepStrictEqual([x.id, x.colors.text, x.colors.line], ['luna', '#f4f5f5', '#2b2e3280']);
    await read(pack('\ufeff' + JSON.stringify(GOOD)));
    await read(pack(theme({ sounds: { open: 'a' }, apps: { opencapture: { later: 1 }, other: 5 } })));
    await read(pack(GOOD, { name: 'images/', data: '', method: 0 }, { name: 'images/a_1.webp', data: 'x', method: 0 }));
    await read(zip([{ name: 'theme.json', data: GOOD }], 'a comment'));
  },
  async 'refuses what breaks the rules'() {
    const colors = (k, v) => theme({ colors: { ...GOOD.colors, [k]: v } });
    const bad = [
      ...['red', '#1011', '#10111g', '#101113;}', 'rgb(0,0,0)', '#ñ01113', '', null, 5].map((v) => colors('background', v)),
      colors('onAccent', undefined), theme({ colors: [] }), theme({ colors: undefined }),
      ...['../luna', 'Luna', 'con', 'com1', 'lpt0', '', '-a', 'a'.repeat(41), 'a b', 'luna\n', 7, null].map((id) => theme({ id })),
      ...['blue', 'Dark', undefined, 1].map((scheme) => theme({ scheme })),
      ...[0, -1, '1', 1.5, null, undefined].map((format) => theme({ format })),
      ...[{ es: 'Luna' }, { en: '  ' }, { en: 'a\nb' }, { en: 'x'.repeat(41) }, { en: 'Moon', es: 5 }, 'Moon', undefined, []].map((name) => theme({ name })),
      theme({ author: 'x'.repeat(81) }), theme({ author: 5 }), theme({ version: 'x'.repeat(21) }),
      theme({ apps: { openrack: { top: 'url(x)' } } }), theme({ apps: { openrack: { caseRadius: 900 } } }), theme({ apps: { openrack: { coverFilter: { brightness: 99 } } } }), theme({ apps: 5 }),
      theme({ images: 5 }), theme({ images: { background: { file: 'images/no.png' } } }), theme({ images: { background: { file: '../a.png' } } }), theme({ images: { background: { file: 'theme.json' } } }),
      [], null, 5, '{', '', Buffer.from([0x7b, 0xff, 0x7d]),
      JSON.stringify(GOOD) + ' '.repeat(70000),
    ];
    for (const b of bad) await refuses(pack(Buffer.isBuffer(b) || typeof b === 'string' ? b : JSON.stringify(b)), 'invalid', JSON.stringify(b)?.slice(0, 200));
    for (const [slot, v] of [['background', { dim: 7 }], ['background', { blur: -1 }], ['background', { blur: '4' }], ['character', { size: 9 }], ['character', { size: 0.1 }], ['character', { side: 'up' }], ['character', { opacity: 0 }]]) {
      await refuses(pack(theme({ images: { [slot]: { file: 'images/a.png', ...v } } }), { name: 'images/a.png', data: png(8, 8) }), 'invalid', JSON.stringify(v));
    }
    await refuses(pack(theme({ format: 2 })), 'newer');
  },
  async 'refuses strange zips'() {
    const good = { name: 'theme.json', data: GOOD };
    for (const n of ['../evil.png', 'images/../evil.png', 'images/a/b.png', '/theme.png', 'images\\a.png', 'C:/a.png', 'images/a.exe', 'images/a.svg', 'style.css', 'images/.png', 'images/A.png', 'images/a.png ', 'images/\xf1.png', 'images/' + 'a'.repeat(65) + '.png']) {
      await refuses(zip([good, { name: n, data: 'x' }]), 'invalid', n);
    }
    await refuses(zip([{ name: 'other.json', data: GOOD }]), 'invalid');
    await refuses(zip([good, good]), 'invalid', 'same name twice');
    await refuses(zip([{ ...good, flags: 1 }]), 'invalid', 'encrypted');
    await refuses(zip([{ ...good, unix: 0xa1ff }]), 'invalid', 'link');
    await refuses(zip([{ ...good, method: 12 }]), 'invalid', 'another compression');
    await refuses(zip([{ ...good, crc: 1 }]), 'invalid', 'damaged contents');
    await refuses(zip([{ ...good, size: 10 }]), 'invalid', 'lies about the size');
    await refuses(zip([{ name: 'theme.json', data: Buffer.alloc(8 * 2 ** 20, 32), size: 100 }]), 'invalid', 'bomb');
    await refuses(zip([good, { name: 'images/a.png', data: 'x', size: 17 * 2 ** 20 }]), 'invalid', 'large entry');
    await refuses(zip([good, ...Array.from({ length: 32 }, (_, i) => ({ name: `images/${i}.png`, data: 'x' }))]), 'invalid', 'many entries');
    const whole = pack(GOOD);
    for (const b of [Buffer.from('not a zip'), Buffer.alloc(0), Buffer.alloc(5000), whole.subarray(0, whole.length >> 1), Buffer.concat([whole, Buffer.from('tail')]), Buffer.alloc(33 * 2 ** 20)]) await refuses(b, 'invalid');
    // Any single damaged byte gives a clean error or a good theme, never anything else.
    for (let i = 0; i < whole.length; i++) {
      const b = Buffer.from(whole);
      b[i] ^= 0xff;
      await readTheme(b).then((r) => assert.strictEqual(r.theme.id, 'luna'), (e) => assert.strictEqual(e.code, 'invalid', `byte ${i}: ${e.stack}`));
    }
  },
  async 'recognizes real pictures'() {
    assert.deepStrictEqual(goodPicture(png(800, 600)), { ext: 'png', width: 800, height: 600 });
    const jpg = Buffer.from('ffd8ffe000104a46494600010100000100010000ffc00011080258032003012200021101031101', 'hex');
    assert.deepStrictEqual(goodPicture(jpg), { ext: 'jpg', width: 800, height: 600 });
    const webp = Buffer.alloc(30);
    webp.write('RIFF', 0, 'latin1'); webp.write('WEBPVP8X', 8, 'latin1'); webp.writeUIntLE(799, 24, 3); webp.writeUIntLE(599, 27, 3);
    assert.deepStrictEqual(goodPicture(webp), { ext: 'webp', width: 800, height: 600 });
    for (const b of [Buffer.from('MZ not a picture at all, sorry'), Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), Buffer.from('GIF89a\x01\0\x01\0'), png(30000, 30000), png(0, 5), png(5, 4097), Buffer.alloc(0), jpg.subarray(0, 20)]) assert.strictEqual(goodPicture(b), null);
  },
  async 'installs, skips what is wrong and shares'() {
    const from = temp(), dir = path.join(temp(), 'new');
    const s = new ThemeStore(dir, official);
    assert.deepStrictEqual([await s.installed(), await s.active(), await s.mine()], [[], { sharing: false, id: null }, {}]);
    const f = path.join(from, 'whatever name.zip');
    fs.writeFileSync(f, pack(GOOD));
    await s.install(f);
    fs.writeFileSync(path.join(dir, 'rota.opentheme'), 'x');
    fs.copyFileSync(f, path.join(dir, 'otra.opentheme')); // not named as its id
    fs.mkdirSync(path.join(dir, 'carpeta.opentheme'));
    const fake = pack(theme({ id: 'nogal' }));
    fs.writeFileSync(path.join(dir, 'nogal.opentheme'), fake);
    assert.deepStrictEqual((await s.installed()).map((x) => x.id), ['luna']);
    fs.writeFileSync(f, fake);
    await assert.rejects(s.install(f), { code: 'official' });
    fs.writeFileSync(f, pack(theme({ format: 9 })));
    await assert.rejects(s.install(f), { code: 'newer' });
    fs.writeFileSync(f, 'x');
    await assert.rejects(s.install(f), { code: 'invalid' });
    await assert.rejects(s.install(path.join(from, 'gone.opentheme')), { code: 'io' });

    await s.share('luna');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'active.json'))), { format: 1, id: 'luna' });
    await assert.rejects(s.share('../x'), { code: 'invalid' });
    for (const t of ['', '{', '[]', '{"id":"../x"}', '{"id":5}', 'x'.repeat(9999)]) {
      fs.writeFileSync(path.join(dir, 'active.json'), t);
      assert.deepStrictEqual(await s.active(), { sharing: true, id: null }, t.slice(0, 20));
      assert.strictEqual(fs.readFileSync(path.join(dir, 'active.json'), 'utf8'), t); // left as it is
    }
    await s.share(null); await s.share(null);
    assert.deepStrictEqual(await s.active(), { sharing: false, id: null });
    assert(!fs.readdirSync(dir).some((n) => n.endsWith('.tmp')));
  },
  async 'reads the pictures of a theme'() {
    const dir = temp(), s = new ThemeStore(dir, official);
    const put = (data) => fs.writeFileSync(path.join(dir, 'luna.opentheme'), pack(theme({ images: { background: { file: 'images/a.png', dim: 0.3 }, character: { file: 'images/a.png', side: 'left' } } }), { name: 'images/a.png', data }));
    put(png(800, 600));
    const [x] = await s.installed();
    assert.deepStrictEqual(x.images, { background: { file: 'images/a.png', dim: 0.3, blur: 0 }, character: { file: 'images/a.png', side: 'left', size: 0.8, opacity: 1 } });
    assert.deepStrictEqual(await s.themePicture('luna', 'background'), png(800, 600));
    for (const [id, slot] of [['luna', 'notice'], ['../luna', 'background'], ['nogal', 'background'], ['luna', '__proto__'], ['gone', 'background']]) await assert.rejects(s.themePicture(id, slot));
    put(Buffer.from('MZ not a picture')); // the theme stays, without that picture
    assert.strictEqual((await s.installed()).length, 1);
    await assert.rejects(s.themePicture('luna', 'background'), { code: 'invalid' });
  },
  async 'keeps the pictures of the person'() {
    const dir = temp(), s = new ThemeStore(dir, official);
    const files = () => fs.readdirSync(path.join(dir, 'mine'));
    const json = () => JSON.parse(fs.readFileSync(path.join(dir, 'mine.json')));
    await s.savePicture('background', png(100, 50));
    const one = (await s.mine()).background.file;
    await s.adjustPicture('background', { dim: 0.2 });
    await new Promise((r) => setTimeout(r, 5));
    await s.savePicture('background', png(200, 50));
    const two = (await s.mine()).background;
    assert(two.file !== one && two.dim === 0.2 && files().length === 1);
    assert.deepStrictEqual(await s.minePicture('background'), png(200, 50));
    // What this app does not know stays, and so do the other pictures.
    fs.writeFileSync(path.join(dir, 'mine.json'), JSON.stringify({ ...json(), later: 1, images: { ...json().images, sticker: { file: 'x' } } }));
    await s.savePicture('notice', png(9, 9));
    assert(json().later === 1 && json().images.sticker && json().images.background.dim === 0.2 && json().images.notice);
    await s.removePicture('background');
    assert(!(await s.mine()).background && json().images.notice && files().length === 1);
    await assert.rejects(s.savePicture('../x', png(5, 5))); await assert.rejects(s.savePicture('background', Buffer.from('text')));
    await assert.rejects(s.adjustPicture('background', { dim: 0.5 })); await assert.rejects(s.adjustPicture('notice', { file: '../x' }).then(async () => { assert((await s.mine()).notice.file.startsWith('mine/')); throw new Error('kept'); }), /kept/);
    for (const t of ['{', '[]', '5', '{"format":1,"images":{"background":{"file":"C:/x.png"}}}', '{"format":1,"images":{"background":{"file":"mine/../../x.png"}}}', '{"format":1,"images":{"background":{"file":"mine/a.png","dim":9}}}']) {
      fs.writeFileSync(path.join(dir, 'mine.json'), t);
      assert.deepStrictEqual(await s.mine(), {}, t);
    }
    await s.savePicture('character', png(5, 5)); // works again after being damaged
    assert((await s.mine()).character);
    fs.writeFileSync(path.join(dir, 'mine.json'), '{"format":2,"images":{}}');
    await assert.rejects(s.savePicture('character', png(5, 5)), { code: 'newer' }); // a later app's file is not overwritten
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); console.log('ok   ' + name); } catch (err) { failed++; console.log(`FAIL ${name}\n${err.stack}`); }
  }
  for (const d of temps) fs.rmSync(d, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
