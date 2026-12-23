// Motor de grabación: codificador H.264 + AAC que escribe la grabación a disco.
// Se graba en MP4 fragmentado: cada segundo queda completo en el archivo, así que un corte
// de luz o un cierre de golpe no lo arruinan. Al terminar, la app lo convierte a MP4 normal.
// (El búfer en memoria y saveClip quedan de antes; los clips ahora los hace OpenClips.)
(() => {
  const { Muxer, ArrayBufferTarget, StreamTarget } = Mp4Muxer;

  const MAX_BUFFER_BYTES = 1.5 * 2 ** 30; // tope de memoria del búfer
  const KEYFRAME_INTERVAL_US = 2e6;

  // Nivel H.264 suficiente para la señal (hasta 4K a 120 fps).
  function avcCodec(w, h, fps) {
    const mbps = Math.ceil(w / 16) * Math.ceil(h / 16) * fps;
    let level = '3C'; // 6.0
    if (mbps <= 522240) level = '2A'; // 4.2: 1080p60
    else if (mbps <= 983040) level = '33'; // 5.1: 4K30 / 1440p60
    else if (mbps <= 2073600) level = '34'; // 5.2: 4K60
    return 'avc1.6400' + level;
  }

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  class Recorder {
    constructor() {
      this.running = false;
      this.gen = 0;
      this.bufferSeconds = 30;
      this.onError = () => {};
      this.onWriteError = () => {};
      this._reset();
    }

    _reset() {
      this.video = [];
      this.audio = [];
      this.bytes = 0;
      this.vConfig = null;
      this.aConfig = null;
      this.vInfo = null;
      this.aInfo = null;
      this.vOff = null;
      this.aOff = null;
      this.forceKey = false;
      this.venc = null;
      this.aenc = null;
      this.clones = [];
      this.readers = [];
    }

    get recording() { return !!this.rec; }

    bufferedSeconds() {
      const v = this.video;
      return v.length ? (v[v.length - 1].ts - v[0].ts) / 1e6 : 0;
    }

    async start({ videoTrack, audioTrack, quality = 1 }) {
      if (this.running) return;
      const s = videoTrack.getSettings();
      const width = s.width, height = s.height;
      const fps = Math.round(s.frameRate || 60);
      const bitrate = Math.min(80e6, Math.round(width * height * fps * 0.1 * quality));

      const base = {
        codec: avcCodec(width, height, fps),
        width, height, bitrate,
        framerate: fps,
        latencyMode: 'realtime',
        avc: { format: 'avc' },
      };
      let config = null;
      for (const hw of ['prefer-hardware', 'no-preference']) {
        const candidate = { ...base, hardwareAcceleration: hw };
        try {
          const res = await VideoEncoder.isConfigSupported(candidate);
          if (res.supported) { config = candidate; break; }
        } catch {}
      }
      if (!config) throw new Error(`Este equipo no puede codificar ${width}x${height} a ${fps} fps`);

      this._reset();
      this.running = true;
      const gen = ++this.gen;
      this.vInfo = { width, height, fps, bitrate, hardware: config.hardwareAcceleration === 'prefer-hardware' };

      const fail = (err) => {
        if (gen !== this.gen) return;
        console.error('Codificador:', err);
        this.onError(err);
      };

      this.venc = new VideoEncoder({
        output: (chunk, meta) => {
          if (gen !== this.gen) return;
          if (meta && meta.decoderConfig) this.vConfig = meta.decoderConfig;
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const entry = {
            key: chunk.type === 'key',
            ts: chunk.timestamp + this.vOff,
            dur: chunk.duration || 1e6 / fps,
            data,
          };
          this.video.push(entry);
          this.bytes += data.byteLength;
          this._recVideo(entry);
          this._prune();
        },
        error: fail,
      });
      this.venc.configure(config);

      const vClone = videoTrack.clone();
      this.clones.push(vClone);
      this._videoLoop(gen, vClone).catch(fail);

      if (audioTrack && audioTrack.readyState === 'live') {
        const aClone = audioTrack.clone();
        this.clones.push(aClone);
        this._audioLoop(gen, aClone, fail).catch(fail);
      }
    }

    async _videoLoop(gen, track) {
      const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 3 }).readable.getReader();
      this.readers.push(reader);
      let lastKey = -Infinity;
      while (gen === this.gen) {
        const { value: frame, done } = await reader.read();
        if (done) break;
        if (gen !== this.gen || this.venc.state !== 'configured') { frame.close(); break; }
        if (this.vOff === null) this.vOff = performance.now() * 1000 - frame.timestamp;
        // Si el codificador se atrasa se descarta el cuadro para no acumular retraso.
        if (this.venc.encodeQueueSize > 6) { frame.close(); continue; }
        const keyFrame = this.forceKey || frame.timestamp - lastKey >= KEYFRAME_INTERVAL_US;
        if (keyFrame) { lastKey = frame.timestamp; this.forceKey = false; }
        this.venc.encode(frame, { keyFrame });
        frame.close();
      }
    }

    async _audioLoop(gen, track, fail) {
      const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
      this.readers.push(reader);
      while (gen === this.gen) {
        const { value: data, done } = await reader.read();
        if (done) break;
        if (gen !== this.gen) { data.close(); break; }
        if (!this.aenc) {
          const sampleRate = data.sampleRate;
          const numberOfChannels = Math.min(2, data.numberOfChannels);
          let codec = 'opus', config = { codec: 'opus', sampleRate, numberOfChannels, bitrate: 160000 };
          try {
            const aac = { codec: 'mp4a.40.2', sampleRate, numberOfChannels, bitrate: 192000 };
            if ((await AudioEncoder.isConfigSupported(aac)).supported) { codec = 'aac'; config = aac; }
          } catch {}
          if (gen !== this.gen) { data.close(); break; }
          this.aOff = performance.now() * 1000 - data.timestamp;
          this.aenc = new AudioEncoder({
            output: (chunk, meta) => {
              if (gen !== this.gen) return;
              if (meta && meta.decoderConfig) this.aConfig = meta.decoderConfig;
              const bytes = new Uint8Array(chunk.byteLength);
              chunk.copyTo(bytes);
              const entry = { ts: chunk.timestamp + this.aOff, dur: chunk.duration || 0, data: bytes };
              this.audio.push(entry);
              this.bytes += bytes.byteLength;
              this._recAudio(entry);
            },
            error: fail,
          });
          this.aenc.configure(config);
          this.aInfo = { codec, sampleRate, numberOfChannels };
        }
        if (this.aenc.state === 'configured') this.aenc.encode(data);
        data.close();
      }
    }

    // Descarta lo que ya quedó fuera de la ventana del búfer (siempre en límites de cuadro clave).
    _prune() {
      const v = this.video;
      if (v.length < 2) return;
      const limit = v[v.length - 1].ts - this.bufferSeconds * 1e6;
      let cut = 0;
      for (let i = 1; i < v.length && v[i].ts <= limit; i++) if (v[i].key) cut = i;
      if (this.bytes > MAX_BUFFER_BYTES) {
        for (let i = cut + 1; i < v.length; i++) if (v[i].key) { cut = i; break; }
      }
      if (cut === 0) return;
      for (let i = 0; i < cut; i++) this.bytes -= v[i].data.byteLength;
      v.splice(0, cut);
      const a = this.audio;
      let ac = 0;
      while (ac < a.length && a[ac].ts < v[0].ts) { this.bytes -= a[ac].data.byteLength; ac++; }
      if (ac) a.splice(0, ac);
    }

    _muxerOptions(target, fastStart) {
      const opts = {
        target,
        fastStart,
        firstTimestampBehavior: 'cross-track-offset',
        video: { codec: 'avc', width: this.vInfo.width, height: this.vInfo.height, frameRate: this.vInfo.fps },
      };
      if (this.aInfo && this.aConfig) {
        opts.audio = {
          codec: this.aInfo.codec,
          sampleRate: this.aInfo.sampleRate,
          numberOfChannels: this.aInfo.numberOfChannels,
        };
      }
      return opts;
    }

    // Devuelve el contenido del búfer como MP4 listo para guardar.
    saveClip() {
      if (!this.running) return null;
      const first = this.video.findIndex((c) => c.key);
      if (first < 0 || !this.vConfig) return null;
      const v = this.video.slice(first);
      const start = v[0].ts;
      const muxer = new Muxer(this._muxerOptions(new ArrayBufferTarget(), 'in-memory'));
      const withAudio = !!(this.aInfo && this.aConfig);
      const a = withAudio ? this.audio.filter((c) => c.ts >= start) : [];

      let vi = 0, ai = 0;
      while (vi < v.length || (withAudio && ai < a.length)) {
        const takeVideo = vi < v.length && (!withAudio || ai >= a.length || v[vi].ts <= a[ai].ts);
        if (takeVideo) {
          const c = v[vi];
          muxer.addVideoChunkRaw(c.data, c.key ? 'key' : 'delta', c.ts - start, c.dur,
            vi === 0 ? { decoderConfig: this.vConfig } : undefined);
          vi++;
        } else {
          const c = a[ai];
          muxer.addAudioChunkRaw(c.data, 'key', c.ts - start, c.dur,
            ai === 0 ? { decoderConfig: this.aConfig } : undefined);
          ai++;
        }
      }
      muxer.finalize();
      const seconds = (v[v.length - 1].ts - start) / 1e6;
      return { data: new Uint8Array(muxer.target.buffer), seconds };
    }

    async startRecording(folder, name) {
      if (this.rec || !this.running) return null;
      // Da un momento a que el audio se configure para que la pista quede incluida.
      for (let i = 0; i < 30 && this.clones.length > 1 && !this.aConfig; i++) await wait(50);
      if (!this.running) return null;
      const { id, file } = await window.api.recOpen(folder, name);
      this.rec = { id, file, muxer: null, last: Promise.resolve(), startTs: 0, audioStarted: false, error: null };
      this.forceKey = true;
      return file;
    }

    _recVideo(e) {
      const r = this.rec;
      if (!r) return;
      let first = false;
      if (!r.muxer) {
        if (!e.key || !this.vConfig) return;
        r.startTs = e.ts;
        r.withAudio = !!(this.aInfo && this.aConfig);
        // Sin agrupar en bloques: cada fragmento (1 s) se manda a disco en cuanto está listo.
        const target = new StreamTarget({
          onData: (data, position) => {
            if (r.error) return; // después de un error ya no se escribe más
            const p = window.api.recWrite(r.id, data, position).catch((err) => {
              if (r.error) return;
              r.error = err;
              this.onWriteError(err);
            });
            r.last = Promise.all([r.last, p]);
          },
        });
        r.muxer = new Muxer({ ...this._muxerOptions(target, 'fragmented'), minFragmentDuration: 1 });
        first = true;
        // Lo necesario para convertir o recuperar la grabación después (ver src/remux.js).
        const b64 = (d) => {
          if (!d) return '';
          const u = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
          let s = '';
          for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
          return btoa(s);
        };
        window.api.recMeta(r.id, {
          video: {
            codec: this.vConfig.codec, width: this.vInfo.width, height: this.vInfo.height, fps: this.vInfo.fps,
            description: b64(this.vConfig.description),
          },
          audio: r.withAudio ? {
            codec: this.aInfo.codec, decoderCodec: this.aConfig.codec,
            sampleRate: this.aInfo.sampleRate, numberOfChannels: this.aInfo.numberOfChannels,
            description: b64(this.aConfig.description),
          } : null,
        }).catch(() => {});
      }
      r.muxer.addVideoChunkRaw(e.data, e.key ? 'key' : 'delta', e.ts - r.startTs, e.dur,
        first ? { decoderConfig: this.vConfig } : undefined);
    }

    _recAudio(e) {
      const r = this.rec;
      if (!r || !r.muxer || !r.withAudio || e.ts < r.startTs) return;
      r.muxer.addAudioChunkRaw(e.data, 'key', e.ts - r.startTs, e.dur,
        r.audioStarted ? undefined : { decoderConfig: this.aConfig });
      r.audioStarted = true;
    }

    async stopRecording() {
      const r = this.rec;
      if (!r) return null;
      this.rec = null;
      let ok = false;
      try {
        if (r.muxer) {
          try { r.muxer.finalize(); } catch {}
          await r.last;
          ok = !r.error;
        }
      } finally {
        await window.api.recClose(r.id);
      }
      return { file: r.file, ok, error: r.error };
    }

    async stop() {
      if (this.rec) await this.stopRecording();
      if (!this.running) return;
      this.running = false;
      this.gen++;
      for (const reader of this.readers) reader.cancel().catch(() => {});
      for (const track of this.clones) track.stop();
      for (const enc of [this.venc, this.aenc]) {
        if (enc && enc.state !== 'closed') { try { enc.close(); } catch {} }
      }
      this._reset();
    }
  }

  window.Recorder = Recorder;
})();
