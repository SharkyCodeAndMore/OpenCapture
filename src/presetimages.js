// The person's own pictures for the presets, as normal files: <videos>\OpenCapture\Preajustes\<preset name>.webp
// Presets only keep the file name. Whatever arrives from the window is checked here before touching the disk.
const fs = require('fs');
const path = require('path');
const { goodPicture } = require('./themes');

const MAX = 16 * 2 ** 20;
const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };

// Name for the file: without what Windows doesn't allow in names.
function baseName(name) {
  const s = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim().slice(0, 60).replace(/[. ]+$/, '');
  return !s || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? '_' + s : s;
}
const isFile = (f) => typeof f === 'string' && f.length <= 120 && path.basename(f) === f && !/[<>:"/\\|?*\x00-\x1f]/.test(f) && /^[^.].*\.(webp|png|jpe?g)$/i.test(f);

class PresetImages {
  constructor(dir, trash) { this.dir = dir; this.trash = trash; }

  free(base, ext) {
    let file = `${base}.${ext}`;
    for (let n = 2; fs.existsSync(path.join(this.dir, file)); n++) file = `${base} (${n}).${ext}`;
    return file;
  }

  // Pictures by file name. The ones that are missing or aren't pictures are left out.
  async read(files) {
    const out = {};
    for (const f of new Set(Array.isArray(files) ? files.filter(isFile) : [])) {
      try {
        if ((await fs.promises.stat(path.join(this.dir, f))).size > MAX) continue;
        const bytes = await fs.promises.readFile(path.join(this.dir, f));
        const info = goodPicture(bytes);
        if (info) out[f] = `data:${MIME[info.ext]};base64,${bytes.toString('base64')}`;
      } catch {}
    }
    return out;
  }

  // Saves a picture and returns the name of its file.
  async save(name, image) {
    const m = /^data:image\/(?:webp|png|jpeg);base64,([a-z0-9+/=]+)$/i.exec(String(image));
    const bytes = m && Buffer.from(m[1], 'base64');
    const info = bytes && bytes.length <= MAX && goodPicture(bytes);
    if (!info) throw new Error('not a picture');
    await fs.promises.mkdir(this.dir, { recursive: true });
    const file = this.free(baseName(name), info.ext);
    await fs.promises.writeFile(path.join(this.dir, file), bytes, { flag: 'wx' });
    return file;
  }

  // The file follows the name of its preset. Returns the name it ends up with.
  async rename(file, name) {
    if (!isFile(file)) throw new Error('bad name');
    const ext = path.extname(file), base = baseName(name);
    const now = file.slice(0, -ext.length);
    if (now === base) return file;
    const numbered = now.startsWith(base) && /^ \(\d+\)$/.test(now.slice(base.length));
    if (numbered && fs.existsSync(path.join(this.dir, base + ext))) return file; // another preset has the plain name
    const from = path.join(this.dir, file);
    if (!fs.existsSync(from)) return file;
    const next = now.toLowerCase() === base.toLowerCase() ? base + ext : this.free(base, ext.slice(1));
    await fs.promises.rename(from, path.join(this.dir, next));
    return next;
  }

  // Pictures no preset uses any more go to the Recycle Bin.
  async remove(files) {
    for (const f of Array.isArray(files) ? files.filter(isFile) : []) {
      const full = path.join(this.dir, f);
      if (fs.existsSync(full)) await this.trash(full).catch(() => {});
    }
  }
}

module.exports = { PresetImages, baseName };
