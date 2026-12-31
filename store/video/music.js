// The music and the sounds of the trailer, made with code: nothing is taken from anywhere.
// 120 beats a minute, and the cuts of trailer.js fall on the beats. window.render() gives a WAV in base64.
const LONG = 40, RATE = 48000, BEAT = 0.5;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[58, 62, 65, 69], [60, 64, 67, 71], [57, 60, 64, 69], [53, 57, 60, 65]]; // B flat, C, A minor, F
const ROOTS = [34, 36, 33, 29];
//        the melody: [beat inside eight bars, note, beats]
const LEAD = [[0, 77, 0.75], [0.75, 77, 0.25], [1, 76, 0.5], [1.5, 72, 1], [2.5, 69, 0.5], [3, 72, 1], [4, 76, 0.75], [4.75, 79, 0.75], [5.5, 76, 0.5], [6, 72, 1], [7, 74, 0.5], [7.5, 76, 0.5], [8, 77, 0.75], [8.75, 76, 0.75], [9.5, 72, 0.5], [10, 69, 1], [11, 72, 0.5], [11.5, 76, 0.5], [12, 77, 0.5], [12.5, 79, 0.5], [13, 81, 1.5], [14.5, 79, 0.5], [15, 77, 0.5], [15.5, 76, 0.5]];

async function make() {
  const ac = new OfflineAudioContext(2, LONG * RATE, RATE), G = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
  const squash = ac.createDynamicsCompressor(); Object.assign(squash.threshold, { value: -16 }); squash.ratio.value = 3.5; squash.attack.value = 0.004; squash.release.value = 0.14; squash.connect(ac.destination);
  const noise = ac.createBuffer(1, RATE * 2, RATE), nd = noise.getChannelData(0); let seed = 7; for (let i = 0; i < nd.length; i++) { seed = (seed * 16807) % 2147483647; nd[i] = (seed / 2147483647) * 2 - 1; }
  const hall = ac.createBuffer(2, RATE * 2.4, RATE); for (let ch = 0; ch < 2; ch++) { const d = hall.getChannelData(ch); for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = ((seed / 2147483647) * 2 - 1) * (1 - i / d.length) ** 3.2; } }
  const verb = ac.createConvolver(); verb.buffer = hall; verb.connect(G(0.34, squash));
  const echo = ac.createDelay(1); echo.delayTime.value = BEAT * 0.75; const again = G(0.36, echo); echo.connect(again); echo.connect(G(0.5, squash)); echo.connect(G(0.4, verb));
  // What is under the kick goes down with it
  const pump = G(1, squash), beats = [], music = ac.createBiquadFilter(); music.type = 'lowpass'; music.frequency.value = 20000; music.connect(G(2.1, pump));
  const drums = G(0.5, squash), fx = G(0.62, squash), fxWet = G(0.4, verb); fx.connect(fxWet);
  const env = (g, t, a, peak, d, end = 0.0001) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); };
  const osc = (type, f, t, len, to, detune = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(to); o.start(t); o.stop(t + len); return o; };
  const hiss = (t, len, to, rate = 1) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(t, (t * 0.37) % 1.5); s.stop(t + len); return s; };
  const filter = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const pan = (v, to) => { const p = ac.createStereoPanner(); p.pan.value = v; p.connect(to); return p; };

  // ----- Instruments -----
  const kick = (t, v = 1) => { const g = G(0, drums), o = osc('sine', 150, t, 0.4, g); o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.1); env(g, t, 0.002, v, 0.32); const k = G(0, filter('highpass', 2500, 0.7, drums)); env(k, t, 0.001, v * 0.3, 0.02); hiss(t, 0.05, k); beats.push(t); };
  const clap = (t, v = 0.5) => { for (const [d, w] of [[0, 0.5], [0.011, 0.6], [0.023, 1]]) { const g = G(0, filter('bandpass', 1500, 0.9, drums)); g.connect(G(0.25, verb)); env(g, t + d, 0.001, v * w, 0.15); hiss(t + d, 0.2, g); } const s = G(0, drums); env(s, t, 0.001, v * 0.35, 0.09); osc('triangle', 210, t, 0.12, s); };
  const hat = (t, v = 0.16, open) => { const g = G(0, filter('highpass', 8200, 0.7, pan(0.18, drums))); env(g, t, 0.001, v, open ? 0.17 : 0.035); hiss(t, 0.25, g, 1.3); };
  const crash = (t, v = 0.36) => { const g = G(0, filter('highpass', 4200, 0.4, drums)); g.connect(G(0.5, verb)); env(g, t, 0.002, v, 1.5); hiss(t, 1.7, g, 1.1); };
  const bass = (t, n, len, v = 0.42) => { const g = G(0, pump), f = filter('lowpass', 900, 5, g); f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(260, t + len); env(g, t, 0.004, v, len); osc('sawtooth', hz(n), t, len + 0.02, f); osc('square', hz(n), t, len + 0.02, G(0.4, f), -6); const s = G(0, pump); env(s, t, 0.004, v * 0.9, len); osc('sine', hz(n), t, len + 0.02, s); };
  const pad = (t, notes, len, v = 0.055, bright = 2600) => { for (const [i, n] of notes.entries()) { const g = G(0, music); g.connect(G(0.4, verb)); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.12); g.gain.setValueAtTime(v, t + len - 0.12); g.gain.linearRampToValueAtTime(0.0001, t + len + 0.1); const f = filter('lowpass', bright, 0.6, pan(i % 2 ? 0.45 : -0.45, g)); for (const d of [-9, 0, 8]) osc('sawtooth', hz(n), t, len + 0.12, f, d); } };
  const stab = (t, notes, v = 0.085) => { for (const [i, n] of notes.entries()) { const g = G(0, music), f = filter('lowpass', 3800, 1.4, pan((i - 1.5) * 0.3, g)); f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.2); env(g, t, 0.003, v, 0.21); g.connect(G(0.3, verb)); for (const d of [-7, 7]) osc('sawtooth', hz(n + 12), t, 0.25, f, d); } };
  const pluck = (t, n, v = 0.1, side = 0) => { const g = G(0, pan(side, music)), f = filter('lowpass', 4200, 2, g); f.frequency.setValueAtTime(4800, t); f.frequency.exponentialRampToValueAtTime(600, t + 0.16); env(g, t, 0.002, v, 0.2); g.connect(G(0.35, echo)); osc('square', hz(n), t, 0.24, f); osc('triangle', hz(n + 12), t, 0.24, G(0.5, f)); };
  const lead = (t, n, len, v = 0.13) => { const g = G(0, music), f = filter('lowpass', 5200, 0.8, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.setTargetAtTime(v * 0.7, t + 0.03, 0.08); g.gain.setTargetAtTime(0.0001, t + len * 0.92, 0.035); g.connect(G(0.3, echo)); g.connect(G(0.25, verb)); for (const [type, d, k] of [['square', -5, 0.6], ['sawtooth', 6, 0.55], ['triangle', 0, 0.8]]) { const o = osc(type, hz(n), t, len + 0.25, G(k, f), d), w = ac.createOscillator(); w.frequency.value = 5.6; w.connect(G(len > 0.4 ? 9 : 0, o.detune)); w.start(t + 0.16); w.stop(t + len + 0.25); } };
  const riser = (t, len, v = 0.22) => { const g = G(0, squash), f = filter('bandpass', 300, 1.6, g); f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7500, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + len - 0.02); g.gain.linearRampToValueAtTime(0.0001, t + len); hiss(t, len, f); const h = G(0, squash), o = osc('sawtooth', 110, t, len, filter('lowpass', 2400, 1, h)); o.frequency.exponentialRampToValueAtTime(880, t + len); h.gain.setValueAtTime(0.0001, t); h.gain.exponentialRampToValueAtTime(v * 0.32, t + len - 0.02); h.gain.linearRampToValueAtTime(0.0001, t + len); };

  // ----- Sounds -----
  const whoosh = (t, v = 0.4, len = 0.34) => { const g = G(0, fx), p = pan(-0.6, g), f = filter('bandpass', 500, 1.1, p); p.pan.linearRampToValueAtTime(0.6, t + len); f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(3600, t + len * 0.55); f.frequency.exponentialRampToValueAtTime(700, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + len * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + len); hiss(t, len, f); };
  const blip = (t, n = 72, v = 0.2) => { const g = G(0, fx), o = osc('sine', hz(n), t, 0.13, g); o.frequency.setValueAtTime(hz(n) * 0.6, t); o.frequency.exponentialRampToValueAtTime(hz(n), t + 0.04); env(g, t, 0.003, v, 0.11); };
  const chime = (t, n, v = 0.12) => { for (const [k, a] of [[1, 1], [2.01, 0.5], [3.98, 0.2]]) { const g = G(0, fx); env(g, t, 0.002, v * a, 0.5 / k + 0.1); osc('sine', hz(n) * k, t, 0.7, g); } };
  const boom = (t, v = 0.9) => { const g = G(0, fx), o = osc('sine', 120, t, 1.3, g); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.6); env(g, t, 0.003, v, 1.1); const h = G(0, fx), f = filter('lowpass', 3000, 0.6, h); f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(160, t + 1); env(h, t, 0.003, v * 0.6, 1.1); hiss(t, 1.3, f, 0.8); };
  const thud = (t, v = 0.6) => { const g = G(0, fx), o = osc('sine', 110, t, 0.25, g); o.frequency.exponentialRampToValueAtTime(48, t + 0.12); env(g, t, 0.002, v, 0.2); const k = G(0, filter('lowpass', 1400, 0.7, fx)); env(k, t, 0.001, v * 0.5, 0.07); hiss(t, 0.1, k); };
  const click = (t, v = 0.3) => { for (const [d, f0] of [[0, 2600], [0.045, 1700]]) { const g = G(0, filter('bandpass', f0, 3, fx)); env(g, t + d, 0.0008, v, 0.022); hiss(t + d, 0.04, g); } };
  const power = (t, v = 0.22) => { const g = G(0, fx); env(g, t, 0.05, v, 0.55); const o = osc('triangle', 220, t, 0.7, g); o.frequency.exponentialRampToValueAtTime(880, t + 0.22); chime(t + 0.12, 81, 0.13); chime(t + 0.24, 88, 0.13); };
  const zap = (t, v = 0.1) => { const g = G(0, fx), o = osc('square', 1900, t, 0.12, filter('lowpass', 4000, 1, g)); o.frequency.setValueAtTime(2100, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.1); env(g, t, 0.001, v, 0.1); };
  const engine = (t, len, v = 0.1) => { const g = G(0, fx), f = filter('lowpass', 900, 3, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.1); g.gain.setValueAtTime(v, t + len - 0.15); g.gain.linearRampToValueAtTime(0.0001, t + len); f.frequency.linearRampToValueAtTime(2200, t + len); for (const d of [0, 11]) { const o = osc('sawtooth', 88, t, len, f, d); o.frequency.setValueAtTime(82, t); o.frequency.linearRampToValueAtTime(150, t + len); } };
  const swish = (t, len, v = 0.16) => { const g = G(0, fx), f = filter('bandpass', 2600, 0.7, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.08); g.gain.linearRampToValueAtTime(0.0001, t + len); hiss(t, len, f, 0.9); };

  // ----- The song -----
  const chord = (t) => (Math.floor((t >= 34 ? t - 4 : t) / 2) + 1) % 4, arp = [0, 2, 1, 3, 2, 1, 3, 2];
  music.frequency.setValueAtTime(700, 0); music.frequency.exponentialRampToValueAtTime(2200, 3.7); music.frequency.exponentialRampToValueAtTime(9000, 5.8); music.frequency.setValueAtTime(18000, 6);
  music.frequency.setValueAtTime(18000, 17.95); music.frequency.setValueAtTime(420, 18); music.frequency.setValueAtTime(420, 18.9); music.frequency.exponentialRampToValueAtTime(16000, 20.2); // it opens as the colors come back
  for (let t = 0; t < 6; t += 2) pad(t, CHORDS[chord(t)].map((n) => n), 2, 0.075, 2400);
  for (let i = 0; i < 46; i++) { const t = i * 0.125, q = CHORDS[chord(t)]; pluck(t, q[arp[i % 8]] + 12, 0.035 + 0.06 * (t / 6), i % 2 ? 0.4 : -0.4); }
  for (const t of [4, 4.5, 5]) kick(t, 0.6); for (let i = 0; i < 6; i++) clap(5.25 + i * 0.0834, 0.12 + i * 0.05); riser(3.9, 2, 0.24);
  const groove = (from, to, { full = true, hats = true } = {}) => { for (let t = from; t < to - 1e-6; t += BEAT) { const n = Math.round(t / BEAT); kick(t); if (n % 2) clap(t, 0.46); if (hats) { hat(t + 0.25, 0.2, true); hat(t + 0.125, 0.09); hat(t + 0.375, 0.09); } const r = ROOTS[chord(t)]; for (const [d, o] of full ? [[0.125, 12], [0.25, 0], [0.375, 12]] : [[0.25, 12]]) bass(t + d, r + o, 0.13, 0.4); if (full) bass(t, r, 0.12, 0.3); } };
  const stabs = (from, to) => { for (let b = from; b < to; b += 2) for (const d of [0, 0.375, 0.75, 1.25, 1.625]) if (b + d < to) stab(b + d, CHORDS[chord(b)]); };
  const tune = (from, to, up = 0, shift = 0) => { for (let s = from; s < to; s += 8) for (const [b, n, len] of LEAD) { const t = s + b * BEAT; if (t < to) lead(t, n + up, Math.min(len * BEAT, to - t)); } };
  const plucks = (from, to, v) => { for (let i = 0, t = from; t < to - 1e-6; i++, t = from + i * 0.125) pluck(t, CHORDS[chord(t)][arp[i % 8]] + 12, v * (i % 4 === 0 ? 1.25 : 1), i % 2 ? 0.45 : -0.45); };
  // First part: Watch, Listen, Play
  crash(6); groove(6, 12); stabs(6, 12); for (let t = 6; t < 12; t += 2) pad(t, CHORDS[chord(t)], 2, 0.03, 5000); for (const [b, n, len] of LEAD) if (b < 12) lead(6 + b * BEAT, n, len * BEAT * 0.95);
  // The gallery: lighter, with room for the sounds of the tiles
  crash(12, 0.22); groove(12, 16.5, { full: false }); plucks(12, 16.5, 0.085); for (let t = 12; t < 16.5; t += 2) pad(t, CHORDS[chord(t)], Math.min(2, 16.5 - t), 0.035, 3600); riser(15.5, 2, 0.2); for (let i = 0; i < 8; i++) clap(16.5 + i * 0.125, 0.1 + i * 0.035);
  // Color: it is heard dull, and it opens little by little
  for (let t = 18; t < 22; t += 2) pad(t, CHORDS[chord(t)], 2, 0.075, 6000); plucks(18, 22, 0.1); for (const t of [18, 19]) kick(t, 0.5); groove(20, 21.5, { full: false }); riser(20.4, 1.6, 0.2); for (let i = 0; i < 8; i++) clap(21.5 + i * 0.0625, 0.1 + i * 0.04);
  // Last part
  crash(22); groove(22, 34); stabs(22, 34); for (let t = 22; t < 34; t += 2) pad(t, CHORDS[chord(t)], 2, 0.032, 5200); tune(22, 34); plucks(22, 34, 0.04); crash(29, 0.2);
  // The end
  crash(34, 0.45); groove(34, 38, { hats: true }); for (const [t, q] of [[34, 0], [36, 1]]) { pad(t, CHORDS[q], 2, 0.05, 6000); stab(t, CHORDS[q], 0.12); stab(t + 0.75, CHORDS[q]); stab(t + 1.5, CHORDS[q]); }
  for (const [t, n, l] of [[30, 77, 0.5], [30.5, 76, 0.25], [30.75, 77, 0.25], [31, 81, 0.75], [32, 79, 0.5], [32.5, 76, 0.25], [32.75, 79, 0.25], [33, 84, 0.9]]) lead(t + 4, n, l, 0.12);
  kick(38, 1); crash(38, 0.4); bass(38, 29, 1.2, 0.5); pad(38, [53, 57, 60, 65, 69], 1.7, 0.06, 7000); stab(38, [53, 57, 60, 65], 0.14); [77, 81, 84, 89].forEach((n, i) => pluck(38 + i * 0.125, n, 0.12, i % 2 ? 0.4 : -0.4));

  // ----- The sounds, at the seconds of trailer.js -----
  blip(0.52, 65); blip(0.6, 69); swish(1.75, 0.7, 0.1); for (let i = 0; i < 8; i++) chime(1.8 + i * 0.24, 77 + [0, 3, 5, 7, 10, 12, 15, 17][i], 0.035); for (const [i, n] of [65, 69, 72].entries()) blip(3.0 + i * 0.08, n, 0.16); swish(3.0, 0.8, 0.07); power(3.75); blip(4.02, 69); blip(4.09, 72); blip(4.16, 77); whoosh(5.1, 0.6, 0.95);
  boom(6, 0.7); for (const t of [7, 9, 11]) whoosh(t - 0.16, 0.32); for (const t of [8, 10, 12]) whoosh(t - 0.2, 0.5, 0.42); for (const [t, n] of [[6.25, 84], [6.39, 86], [6.53, 89], [7.2, 84], [7.34, 86], [7.47, 89], [7.6, 91]]) chime(t, n, 0.09);
  engine(8, 2, 0.1); for (let i = 0; i < 6; i++) click(8.5 + i * 0.13, 0.1); swish(10, 1.05, 0.15); whoosh(11.0, 0.35, 0.8);
  for (let i = 0; i < 5; i++) blip(12.08 + i * 0.055, 69 + i * 3, 0.14); for (const [t, n] of [[13.5, 74], [14.5, 77], [15.5, 81]]) { click(t, 0.34); blip(t, n, 0.2); } click(16.5, 0.45); chime(16.5, 89, 0.12); whoosh(16.5, 0.6, 0.5);
  for (let i = 0; i < 8; i++) zap(16.5 + i * 0.12, 0.07); boom(17.5, 1); whoosh(18.0, 0.3, 0.3); for (let i = 0; i < 10; i++) click(18.95 + i * 0.115, 0.09); whoosh(20.5, 0.34, 0.55); whoosh(21.15, 0.34, 0.6);
  whoosh(22.05, 0.4, 0.34); thud(22.38, 0.75); whoosh(22.55, 0.4, 0.34); thud(22.88, 0.75); whoosh(24.85, 0.4); whoosh(25.02, 0.4, 0.4); for (const [t, n] of [[25.25, 72], [25.35, 74], [25.45, 76]]) blip(t, n, 0.12); blip(26, 77, 0.24); chime(26.02, 89, 0.14); blip(26.77, 81, 0.24); blip(26.87, 86, 0.2); whoosh(27.4, 0.3, 0.25); chime(27.52, 93, 0.13); whoosh(28.85, 0.4); for (let i = 0; i < 5; i++) { if (i) whoosh(29 + i - 0.03, 0.34, 0.3); chime(29 + i + 0.02, [81, 84, 86, 88, 93][i], 0.13); }
  whoosh(33.8, 0.5, 0.4); thud(34.3, 0.8); chime(34.32, 93, 0.14); blip(35.05, 72, 0.22); chime(38, 96, 0.12);

  for (const t of beats) { pump.gain.setValueAtTime(0.32, t); pump.gain.linearRampToValueAtTime(1, t + 0.26); }
  return ac.startRendering();
}
async function render() {
  const a = await make(), l = a.getChannelData(0), r = a.getChannelData(1); let top = 0; for (let i = 0; i < l.length; i++) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i]));
  const d = new DataView(new ArrayBuffer(44 + l.length * 4)), w = (p, s) => [...s].forEach((q, i) => d.setUint8(p + i, q.charCodeAt(0))), k = 32000 / top;
  w(0, 'RIFF'); d.setUint32(4, 36 + l.length * 4, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, RATE, true); d.setUint32(28, RATE * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, l.length * 4, true);
  for (let i = 0; i < l.length; i++) { d.setInt16(44 + i * 4, l[i] * k, true); d.setInt16(46 + i * 4, r[i] * k, true); }
  const u = new Uint8Array(d.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
}
window.ok = true;
