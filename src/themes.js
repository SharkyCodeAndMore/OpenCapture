// Themes shared by OpenRack, OpenCapture and OpenClips.
// The format is defined in OpenRack's docs/themes.md: a .opentheme is a zip with theme.json and pictures.
// A theme is only data. Everything is checked every time it is read, and a file that breaks a rule is skipped.
// Nothing is unpacked to disk, and all reading is asynchronous so it never gets in the way of a recording.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const inflateRaw = promisify(zlib.inflateRaw);

const OFFICIAL = ['vitrina', 'nogal', 'papel', 'arcade', 'cenote', 'cartucho']; // reserved ids
const FORMAT = 1;
const EXT = '.opentheme';
const SLOTS = ['background', 'character', 'notice'];
const MAX_FILE = 32 * 2 ** 20;
const MAX_IMAGE = 16 * 2 ** 20;
const MAX_JSON = 64 * 2 ** 10;
const MAX_ENTRIES = 32;
const MAX_THEMES = 200;
const MAX_SIDE = 4096;
const MAX_PICKED_FILE = 64 * 2 ** 20; // a picture that is about to be made smaller
const MAX_PICKED_SIDE = 16384;

// code: 'invalid', 'newer' (made for a later format), 'official' (reserved id) or 'io' (the disk).
class Bad extends Error {
  constructor(code) { super(code); this.code = code; }
}
const invalid = () => new Bad('invalid');

// ---------- Rules ----------

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isColor = (v) => typeof v === 'string' && /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);
const within = (v, min, max) => typeof v === 'number' && v >= min && v <= max;
const isText = (v, max) => typeof v === 'string' && [...v].length <= max && !/[\u0000-\u001f\u007f-\u009f]/.test(v);
const isId = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v) && !/^(?:con|prn|aux|nul|(?:com|lpt)[0-9])$/.test(v);
const isPicture = (v, folder) => typeof v === 'string' && v.startsWith(folder)
  && /^[a-z0-9_-]{1,64}\.(?:png|jpg|jpeg|webp)$/.test(v.slice(folder.length));
const isEntry = (name) => name === 'theme.json' || name === 'images/' || isPicture(name, 'images/');
// An optional key: checked only when it is there.
const opt = (obj, key, ok) => obj[key] === undefined || obj[key] === null || ok(obj[key]);

const COLORS = ['background', 'surface', 'raised', 'hover', 'text', 'muted', 'line', 'accent', 'onAccent'];

// Pictures with their defaults filled in, or null if something breaks a rule.
function cleanImages(images, folder) {
  if (images === undefined) return {};
  if (!isObject(images)) return null;
  const out = {};
  for (const slot of SLOTS) {
    const v = images[slot];
    if (v === undefined || v === null) continue;
    if (!isObject(v) || !isPicture(v.file, folder)) return null;
    if (slot === 'background') {
      const { dim = 0.6, blur = 0 } = v;
      if (!within(dim, 0, 1) || !within(blur, 0, 40)) return null;
      out[slot] = { file: v.file, dim, blur };
    } else if (slot === 'character') {
      const { side = 'right', size = 0.8, opacity = 1 } = v;
      if (!['left', 'right'].includes(side) || !within(size, 0.3, 1) || !within(opacity, 0.1, 1)) return null;
      out[slot] = { file: v.file, side, size, opacity };
    } else out[slot] = { file: v.file };
  }
  return out;
}

// The keys of OpenRack are not used here, but a theme that breaks them is not a good theme in any app.
function goodApps(apps) {
  if (apps === undefined) return true;
  if (!isObject(apps)) return false;
  return opt(apps, 'openrack', (r) => isObject(r)
    && ['top', 'front', 'frontInk', 'edge', 'spine', 'shadow', 'glow'].every((k) => opt(r, k, isColor))
    && opt(r, 'caseRadius', (v) => within(v, 0, 16))
    && opt(r, 'coverFilter', (f) => isObject(f)
      && Object.entries({ grayscale: [0, 1], contrast: [0, 3], sepia: [0, 1], hueRotate: [-360, 360], saturate: [0, 4], brightness: [0, 2] })
        .every(([k, [min, max]]) => f[k] === undefined || within(f[k], min, max))));
}

function parseJson(bytes) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw invalid(); } // also drops the byte order mark
  try { return JSON.parse(text); } catch { throw invalid(); }
}

// Only what this app uses comes out, already checked.
function cleanTheme(json) {
  if (!isObject(json) || !Number.isInteger(json.format) || json.format < FORMAT) throw invalid();
  if (json.format > FORMAT) throw new Bad('newer');
  const { id, name, author = '', version = '', scheme, colors } = json;
  const images = cleanImages(json.images, 'images/');
  const ok = isId(id)
    && isObject(name) && Object.values(name).every((n) => isText(n, 40)) && typeof name.en === 'string' && name.en.trim() !== ''
    && isText(author, 80) && isText(version, 20)
    && ['dark', 'light'].includes(scheme)
    && isObject(colors) && COLORS.every((c) => isColor(colors[c]))
    && images !== null && goodApps(json.apps);
  if (!ok) throw invalid();
  return { id, name: { ...name }, author, version, scheme, colors: Object.fromEntries(COLORS.map((c) => [c, colors[c].toLowerCase()])), images };
}

// ---------- Pictures ----------

// Type and size of a PNG, JPEG or WebP, from its header. null if it is none of them.
function pictureInfo(b) {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a && b.toString('latin1', 12, 16) === 'IHDR') {
    return { ext: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X') return { ext: 'webp', width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    if (kind === 'VP8L' && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { ext: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a) return { ext: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    for (let p = 2; p + 9 <= b.length;) {
      if (b[p] !== 0xff) return null;
      const m = b[p + 1];
      if (m === 0xff) { p++; continue; }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { ext: 'jpg', width: b.readUInt16BE(p + 7), height: b.readUInt16BE(p + 5) };
      if (m === 0xda || m === 0xd9) return null;
      p += 2 + b.readUInt16BE(p + 2);
    }
  }
  return null;
}
function goodPicture(bytes, side = MAX_SIDE) {
  const i = pictureInfo(bytes);
  return i && i.width >= 1 && i.height >= 1 && i.width <= side && i.height <= side ? i : null;
}

// ---------- Zip ----------

// Reads the list of files of a zip and checks every one of them. Contents are only read when asked for.
function openZip(buf) {
  if (buf.length > MAX_FILE || buf.length < 22) throw invalid();
  let end = -1;
  for (let p = buf.length - 22; p >= Math.max(0, buf.length - 22 - 0xffff); p--) {
    if (buf.readUInt32LE(p) === 0x06054b50 && p + 22 + buf.readUInt16LE(p + 20) === buf.length) { end = p; break; }
  }
  if (end < 0) throw invalid();
  const count = buf.readUInt16LE(end + 10);
  const size = buf.readUInt32LE(end + 12), start = buf.readUInt32LE(end + 16);
  // One disk only. A file this small never needs zip64.
  if (buf.readUInt16LE(end + 4) || buf.readUInt16LE(end + 6) || buf.readUInt16LE(end + 8) !== count) throw invalid();
  if (count < 1 || count > MAX_ENTRIES || start + size > end) throw invalid();
  const entries = new Map();
  let p = start;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || buf.readUInt32LE(p) !== 0x02014b50) throw invalid();
    const nameLen = buf.readUInt16LE(p + 28);
    const next = p + 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    if (next > end) throw invalid();
    const name = buf.toString('latin1', p + 46, p + 46 + nameLen); // the exact bytes: anything that is not plain ASCII fails the rules
    const e = {
      method: buf.readUInt16LE(p + 10), crc: buf.readUInt32LE(p + 16),
      packed: buf.readUInt32LE(p + 20), size: buf.readUInt32LE(p + 24), offset: buf.readUInt32LE(p + 42),
    };
    const encrypted = buf.readUInt16LE(p + 8) & 0x2041;
    const mode = buf[p + 5] === 3 ? (buf.readUInt32LE(p + 38) >>> 16) & 0xf000 : 0; // written on Unix
    const link = mode === 0xa000;
    if (!isEntry(name) || entries.has(name) || encrypted || link || ![0, 8].includes(e.method) || e.size > MAX_IMAGE) throw invalid();
    entries.set(name, e);
    p = next;
  }
  return { buf, entries };
}

// Unpacks one entry, stopping at the limit whatever size the zip says it has.
async function readEntry(zip, name, max) {
  const e = zip.entries.get(name), { buf } = zip;
  if (!e || e.size > max || e.offset + 30 > buf.length || buf.readUInt32LE(e.offset) !== 0x04034b50) throw invalid();
  const from = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
  if (from + e.packed > buf.length) throw invalid();
  const raw = buf.subarray(from, from + e.packed);
  let out = raw;
  if (e.method === 8) {
    try { out = await inflateRaw(raw, { maxOutputLength: max }); } catch { throw invalid(); }
  }
  if (out.length !== e.size || zlib.crc32(out) !== e.crc) throw invalid();
  return out;
}

async function readTheme(buf) {
  const zip = openZip(buf);
  const theme = cleanTheme(parseJson(await readEntry(zip, 'theme.json', MAX_JSON)));
  if (!Object.values(theme.images).every((i) => zip.entries.has(i.file))) throw invalid();
  return { theme, zip };
}

// ---------- The shared folder ----------

async function readLimited(file, max, bad = invalid) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch { throw new Bad('io'); }
  try {
    const st = await fh.stat();
    if (!st.isFile() || st.size > max) throw bad();
    const buf = await fh.readFile();
    if (buf.length > max) throw bad();
    return buf;
  } finally { await fh.close(); }
}

class ThemeStore {
  constructor(dir, officialDir) {
    this.dir = dir;
    this.officialDir = officialDir;
    this.cache = new Map(); // file name -> { key, theme }: a file that did not change is not read again
    this.writing = Promise.resolve();
  }

  // Written aside and renamed, so another app never reads half a file.
  async _write(name, bytes) {
    const file = path.join(this.dir, name);
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(tmp, bytes);
      await fs.promises.rename(tmp, file);
    } catch {
      await fs.promises.unlink(tmp).catch(() => {});
      throw new Bad('io');
    }
  }
  // One change at a time.
  _queue(fn) {
    const run = this.writing.then(fn);
    this.writing = run.catch(() => {});
    return run;
  }

  // The theme files with date and size, in order.
  async _files() {
    let names = [];
    try { names = await fs.promises.readdir(this.dir); } catch { return []; }
    names = names.filter((n) => n.endsWith(EXT)).sort().slice(0, MAX_THEMES);
    const out = await Promise.all(names.map(async (name) => {
      try {
        const st = await fs.promises.stat(path.join(this.dir, name));
        return st.isFile() ? { name, key: `${st.mtimeMs}:${st.size}` } : null;
      } catch { return null; }
    }));
    return out.filter(Boolean);
  }

  // Changes whenever something in the folder does.
  async state() {
    const files = await this._files();
    for (const name of ['active.json', 'mine.json']) {
      try {
        const st = await fs.promises.stat(path.join(this.dir, name));
        files.push({ name, key: `${st.mtimeMs}:${st.size}` });
      } catch {}
    }
    return files.map((f) => `${f.name}|${f.key}`).join('\n');
  }

  async official() {
    if (!this._official) {
      this._official = await Promise.all(OFFICIAL.map(async (id) => (await readTheme(await fs.promises.readFile(path.join(this.officialDir, id + EXT)))).theme));
    }
    return this._official;
  }

  async installed() {
    const files = await this._files();
    const cache = new Map();
    const themes = [];
    for (const { name, key } of files) {
      const id = name.slice(0, -EXT.length);
      const old = this.cache.get(name);
      let theme = old && old.key === key ? old.theme : undefined;
      if (theme === undefined) {
        theme = null;
        if (isId(id) && !OFFICIAL.includes(id)) {
          try {
            const read = (await readTheme(await readLimited(path.join(this.dir, name), MAX_FILE))).theme;
            if (read.id === id) theme = { ...read, key };
          } catch {}
        }
      }
      cache.set(name, { key, theme });
      if (theme) themes.push(theme);
    }
    this.cache = cache;
    return themes;
  }

  // The theme that the apps share, or null when they don't share one (or the file is damaged).
  // `sharing` says whether the file exists, which is the switch itself.
  async active() {
    const file = path.join(this.dir, 'active.json');
    try { await fs.promises.access(file); } catch { return { sharing: false, id: null }; }
    try {
      const v = parseJson(await readLimited(file, 4096));
      return { sharing: true, id: isObject(v) && isId(v.id) ? v.id : null };
    } catch { return { sharing: true, id: null }; }
  }
  share(id) {
    return this._queue(async () => {
      if (id !== null) {
        if (!isId(id)) throw invalid();
        return this._write('active.json', JSON.stringify({ format: FORMAT, id }));
      }
      try { await fs.promises.unlink(path.join(this.dir, 'active.json')); }
      catch (err) { if (err.code !== 'ENOENT') throw new Bad('io'); }
    });
  }

  async install(file) {
    const buf = await readLimited(file, MAX_FILE);
    const { theme } = await readTheme(buf);
    if (OFFICIAL.includes(theme.id)) throw new Bad('official');
    await this._queue(() => this._write(theme.id + EXT, buf));
    return theme;
  }

  async themePicture(id, slot) {
    if (!isId(id) || !SLOTS.includes(slot)) throw invalid();
    const dir = OFFICIAL.includes(id) ? this.officialDir : this.dir;
    const { theme, zip } = await readTheme(await readLimited(path.join(dir, id + EXT), MAX_FILE));
    if (theme.id !== id || !theme.images[slot]) throw invalid();
    const bytes = await readEntry(zip, theme.images[slot].file, MAX_IMAGE);
    if (!goodPicture(bytes)) throw invalid();
    return bytes;
  }

  // ---------- The person's own pictures: mine.json and mine/ ----------

  async _mineFile() {
    let raw = null;
    try { raw = parseJson(await readLimited(path.join(this.dir, 'mine.json'), MAX_JSON)); } catch {}
    if (!isObject(raw)) return { raw: {}, images: {} };
    if (Number.isInteger(raw.format) && raw.format > FORMAT) return { raw, images: {}, newer: true };
    const images = cleanImages(raw.images, 'mine/');
    return images ? { raw, images } : { raw: {}, images: {} };
  }
  async mine() { return (await this._mineFile()).images; }

  async minePicture(slot) {
    const { images } = await this._mineFile();
    if (!SLOTS.includes(slot) || !images[slot]) throw invalid();
    const bytes = await readLimited(path.join(this.dir, images[slot].file), MAX_IMAGE);
    if (!goodPicture(bytes)) throw invalid();
    return bytes;
  }

  // Changes one picture and leaves the rest of mine.json as it is, also what this app doesn't know.
  _saveMine(slot, conf, read) {
    const { raw, images, newer } = read;
    if (newer) throw new Bad('newer');
    const next = { ...(isObject(raw.images) ? raw.images : {}) };
    if (conf) next[slot] = conf; else delete next[slot];
    if (!cleanImages(next, 'mine/')) throw invalid();
    return this._write('mine.json', JSON.stringify({ ...raw, format: FORMAT, images: next })).then(async () => {
      const old = images[slot] && images[slot].file;
      const used = Object.values(cleanImages(next, 'mine/')).map((i) => i.file);
      if (old && !used.includes(old)) await fs.promises.unlink(path.join(this.dir, old)).catch(() => {});
    });
  }
  // Saves a picture (already made smaller) with a new name each time, so nobody reads half of it.
  savePicture(slot, bytes) {
    return this._queue(async () => {
      const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const info = SLOTS.includes(slot) && buf.length <= MAX_IMAGE && goodPicture(buf);
      if (!info) throw invalid();
      const read = await this._mineFile();
      if (read.newer) throw new Bad('newer');
      const file = `mine/${slot}-${Date.now()}.${info.ext}`;
      const defaults = cleanImages({ [slot]: { file } }, 'mine/')[slot];
      await this._write(file, buf);
      const before = read.raw.images && isObject(read.raw.images[slot]) ? read.raw.images[slot] : {};
      await this._saveMine(slot, { ...defaults, ...before, file }, read);
    });
  }
  // Changes how a picture is shown.
  adjustPicture(slot, changes) {
    return this._queue(async () => {
      const read = await this._mineFile();
      if (!read.images[slot] || !isObject(changes)) throw invalid();
      const conf = { ...read.raw.images[slot], ...changes, file: read.images[slot].file };
      await this._saveMine(slot, conf, read);
    });
  }
  removePicture(slot) {
    return this._queue(async () => {
      if (!SLOTS.includes(slot)) throw invalid();
      await this._saveMine(slot, null, await this._mineFile());
    });
  }

  // Reads the picture the person picked, to be made smaller by the window. The file is never changed.
  static async pick(file) {
    const buf = await readLimited(file, MAX_PICKED_FILE);
    if (!goodPicture(buf, MAX_PICKED_SIDE)) throw invalid();
    return buf;
  }

  // Tells when any app changes the folder. Only dates and sizes are looked at.
  watch(onChange, every = 1500) {
    let last = null;
    const look = async () => {
      const now = await this.state().catch(() => last);
      if (last !== null && now !== last) onChange();
      last = now;
      this.timer = setTimeout(look, every);
      this.timer.unref();
    };
    look();
  }
}

function sharedFolder() {
  if (process.platform === 'win32') return process.env.APPDATA ? path.join(process.env.APPDATA, 'OpenThemes') : null;
  return process.env.HOME ? path.join(process.env.HOME, '.local', 'share', 'openthemes') : null;
}

module.exports = { ThemeStore, sharedFolder, OFFICIAL, SLOTS, readTheme, goodPicture };
