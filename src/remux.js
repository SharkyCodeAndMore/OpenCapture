// Convierte una grabación en MP4 fragmentado en un MP4 normal.
//
// Mientras se graba, el archivo es un MP4 fragmentado: cada segundo queda completo en disco,
// así que si la app o la PC se apagan de golpe, lo grabado hasta ese momento se conserva.
// Muchos editores (por ejemplo DaVinci Resolve) prefieren un MP4 normal, así que al terminar
// se reescribe con el índice completo. Corre en un hilo aparte para no trabar la app.
//
// Si el archivo quedó cortado, se usa hasta el último fragmento completo.

const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const { Muxer, StreamTarget } = require('mp4-muxer');

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let done = 0;
  while (done < len) {
    const n = fs.readSync(fd, buf, done, len - done, pos + done);
    if (n === 0) break;
    done += n;
  }
  return done === len ? buf : buf.subarray(0, done);
}

// Recorre las cajas (boxes) de un búfer: [{ type, start, end, body }] donde body es el inicio del contenido.
function boxes(buf, start = 0, end = buf.length) {
  const out = [];
  let p = start;
  while (p + 8 <= end) {
    let size = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    let header = 8;
    if (size === 1) {
      if (p + 16 > end) break;
      size = Number(buf.readBigUInt64BE(p + 8));
      header = 16;
    } else if (size === 0) {
      size = end - p;
    }
    if (size < header || p + size > end) break;
    out.push({ type, start: p, end: p + size, body: p + header });
    p += size;
  }
  return out;
}
const child = (buf, box, type) => boxes(buf, box.body, box.end).find((b) => b.type === type);
const children = (buf, box, type) => boxes(buf, box.body, box.end).filter((b) => b.type === type);

// Cajas de primer nivel del archivo, leyendo solo sus encabezados.
function topLevel(fd, fileSize) {
  const list = [];
  let p = 0;
  while (p + 8 <= fileSize) {
    const h = readAt(fd, p, 16);
    if (h.length < 8) break;
    let size = h.readUInt32BE(0);
    const type = h.toString('latin1', 4, 8);
    let header = 8;
    if (size === 1) {
      if (h.length < 16) break;
      size = Number(h.readBigUInt64BE(8));
      header = 16;
    } else if (size === 0) {
      size = fileSize - p;
    }
    if (size < header || p + size > fileSize) break; // caja cortada: aquí termina lo utilizable
    list.push({ type, start: p, size, header });
    p += size;
  }
  return list;
}

function parseMoov(buf) {
  const moov = { start: 0, end: buf.length, body: 8 };
  const tracks = new Map();
  for (const trak of children(buf, moov, 'trak')) {
    const tkhd = child(buf, trak, 'tkhd');
    const mdia = child(buf, trak, 'mdia');
    if (!tkhd || !mdia) continue;
    const tv = buf[tkhd.body];
    const id = buf.readUInt32BE(tkhd.body + (tv === 1 ? 20 : 12));
    const mdhd = child(buf, mdia, 'mdhd');
    const hdlr = child(buf, mdia, 'hdlr');
    const mv = buf[mdhd.body];
    const timescale = buf.readUInt32BE(mdhd.body + (mv === 1 ? 20 : 12));
    const handler = buf.toString('latin1', hdlr.body + 8, hdlr.body + 12);
    tracks.set(id, { id, timescale, kind: handler === 'vide' ? 'video' : handler === 'soun' ? 'audio' : '', dur: 0, size: 0, flags: 0 });
  }
  const mvex = child(buf, moov, 'mvex');
  if (mvex) {
    for (const trex of children(buf, mvex, 'trex')) {
      const t = tracks.get(buf.readUInt32BE(trex.body + 4));
      if (!t) continue;
      t.dur = buf.readUInt32BE(trex.body + 12);
      t.size = buf.readUInt32BE(trex.body + 16);
      t.flags = buf.readUInt32BE(trex.body + 20);
    }
  }
  return tracks;
}

// Lista de muestras de un fragmento (moof) con su posición en el archivo.
function parseMoof(buf, moofPos, tracks, fileSize, out) {
  const moof = { start: 0, end: buf.length, body: 8 };
  for (const traf of children(buf, moof, 'traf')) {
    const tfhd = child(buf, traf, 'tfhd');
    if (!tfhd) continue;
    const flags = buf.readUInt32BE(tfhd.body) & 0xffffff;
    let p = tfhd.body + 4;
    const t = tracks.get(buf.readUInt32BE(p)); p += 4;
    if (!t || !t.kind) continue;
    let base = moofPos;
    if (flags & 0x1) { base = Number(buf.readBigUInt64BE(p)); p += 8; }
    if (flags & 0x2) p += 4;
    let defDur = t.dur, defSize = t.size, defFlags = t.flags;
    if (flags & 0x8) { defDur = buf.readUInt32BE(p); p += 4; }
    if (flags & 0x10) { defSize = buf.readUInt32BE(p); p += 4; }
    if (flags & 0x20) { defFlags = buf.readUInt32BE(p); p += 4; }

    let time = 0;
    const tfdt = child(buf, traf, 'tfdt');
    if (tfdt) time = buf[tfdt.body] === 1 ? Number(buf.readBigUInt64BE(tfdt.body + 4)) : buf.readUInt32BE(tfdt.body + 4);

    let offset = base;
    for (const trun of children(buf, traf, 'trun')) {
      const version = buf[trun.body];
      const tf = buf.readUInt32BE(trun.body) & 0xffffff;
      let q = trun.body + 4;
      const count = buf.readUInt32BE(q); q += 4;
      if (tf & 0x1) { offset = base + buf.readInt32BE(q); q += 4; }
      let firstFlags = null;
      if (tf & 0x4) { firstFlags = buf.readUInt32BE(q); q += 4; }
      for (let i = 0; i < count; i++) {
        const dur = tf & 0x100 ? buf.readUInt32BE((q += 4) - 4) : defDur;
        const size = tf & 0x200 ? buf.readUInt32BE((q += 4) - 4) : defSize;
        let sflags = tf & 0x400 ? buf.readUInt32BE((q += 4) - 4) : defFlags;
        if (i === 0 && firstFlags !== null) sflags = firstFlags;
        let cto = 0;
        if (tf & 0x800) { cto = version === 1 ? buf.readInt32BE(q) : buf.readUInt32BE(q); q += 4; }
        if (offset + size > fileSize) return false; // datos cortados
        out.push({
          kind: t.kind,
          off: offset,
          size,
          ts: ((time + cto) / t.timescale) * 1e6,
          dur: (dur / t.timescale) * 1e6,
          key: !(sflags & 0x10000),
        });
        offset += size;
        time += dur;
      }
    }
  }
  return true;
}

function b64(s) { return s ? new Uint8Array(Buffer.from(s, 'base64')) : undefined; }

function convert({ src, dst, meta }) {
  const fd = fs.openSync(src, 'r');
  let out = null;
  try {
    const fileSize = fs.fstatSync(fd).size;
    const top = topLevel(fd, fileSize);
    const moovBox = top.find((b) => b.type === 'moov');
    if (!moovBox) { const e = new Error('vacia'); throw e; }
    const tracks = parseMoov(readAt(fd, moovBox.start, moovBox.size));

    const samples = [];
    for (const b of top) {
      if (b.type !== 'moof') continue;
      if (!parseMoof(readAt(fd, b.start, b.size), b.start, tracks, fileSize, samples)) break;
    }
    const video = samples.filter((s) => s.kind === 'video');
    const audio = meta.audio ? samples.filter((s) => s.kind === 'audio') : [];
    const firstKey = video.findIndex((s) => s.key);
    if (firstKey < 0) throw new Error('La grabación no tiene video utilizable');
    video.splice(0, firstKey);

    out = fs.openSync(dst, 'w');
    const target = new StreamTarget({
      chunked: true,
      chunkSize: 8 * 2 ** 20,
      onData: (data, position) => { fs.writeSync(out, data, 0, data.byteLength, position); },
    });
    const opts = {
      target,
      fastStart: false,
      firstTimestampBehavior: 'cross-track-offset',
      video: { codec: 'avc', width: meta.video.width, height: meta.video.height, frameRate: meta.video.fps },
    };
    if (meta.audio && audio.length) {
      opts.audio = { codec: meta.audio.codec, sampleRate: meta.audio.sampleRate, numberOfChannels: meta.audio.numberOfChannels };
    }
    const muxer = new Muxer(opts);
    const vConfig = { codec: meta.video.codec, codedWidth: meta.video.width, codedHeight: meta.video.height, description: b64(meta.video.description) };
    const aConfig = meta.audio && {
      codec: meta.audio.decoderCodec,
      sampleRate: meta.audio.sampleRate,
      numberOfChannels: meta.audio.numberOfChannels,
      description: b64(meta.audio.description),
    };

    const total = video.length + audio.length;
    let vi = 0, ai = 0, done = 0, lastReport = 0, audioStarted = false;
    const withAudio = !!opts.audio;
    while (vi < video.length || (withAudio && ai < audio.length)) {
      const takeVideo = vi < video.length && (!withAudio || ai >= audio.length || video[vi].ts <= audio[ai].ts);
      const s = takeVideo ? video[vi] : audio[ai];
      const data = new Uint8Array(readAt(fd, s.off, s.size));
      if (takeVideo) {
        muxer.addVideoChunkRaw(data, s.key ? 'key' : 'delta', s.ts, s.dur, vi === 0 ? { decoderConfig: vConfig } : undefined);
        vi++;
      } else {
        if (s.ts >= video[0].ts) {
          muxer.addAudioChunkRaw(data, 'key', s.ts, s.dur, audioStarted ? undefined : { decoderConfig: aConfig });
          audioStarted = true;
        }
        ai++;
      }
      done++;
      if (parentPort && done - lastReport > total / 50) { lastReport = done; parentPort.postMessage({ progress: done / total }); }
    }
    muxer.finalize();
    fs.fsyncSync(out);
    const last = video[video.length - 1];
    return { ok: true, seconds: (last.ts + last.dur - video[0].ts) / 1e6, samples: total };
  } finally {
    fs.closeSync(fd);
    if (out !== null) fs.closeSync(out);
  }
}

if (parentPort && workerData) {
  try {
    parentPort.postMessage({ result: convert(workerData) });
  } catch (err) {
    parentPort.postMessage({ result: { ok: false, error: String((err && err.message) || err) } });
  }
}

module.exports = { convert };
