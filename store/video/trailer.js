// The trailer for the Store, cut to the beat of its music (music.js, 120 beats a minute: one every half second).
// The games are ours (worlds.js); the gallery, the bar and the color panel are the real app, filmed by film-ui.js,
// and the colors change with the app's own color engine (src/color.js).
import { studio, clamp, mix, smooth, pop, random, W, H, THREE } from './worlds.js';

export const LENGTH = 40;
const TEXT = {
  es: { a1: 'Tu *consola*', a2: 'en tu *PC*', b: ['*Mira*', '*Escucha*', '*Juega*'], c: 'Un *preajuste* para cada juego', d: '*Color* y luz a tu gusto', e: 'Dos *consolas* a la vez', es: 'Cada una con su capturadora', h: 'Tus *amigos* ven qué juegas', hs: 'En tu estado, con el nombre del preajuste', who: ['Amigos', 'En línea', 'Jugando OpenCapture', '¡Quiero jugar!', 'Zorro'], f: 'Elige tu *tema*', g: 'Gratis y de código abierto', n: 'Necesitas una capturadora de video USB', before: 'Antes', after: 'Después', games: ['Bosque Violeta', 'Neón 88', 'Pico Nevado', 'Órbita'] },
  en: { a1: 'Your *console*', a2: 'on your *PC*', b: ['*Watch*', '*Listen*', '*Play*'], c: 'A *preset* for each game', d: '*Color* and light, your way', e: 'Two *consoles* at once', es: 'Each with its own capture card', h: 'Your *friends* see what you play', hs: 'In your status, with the name of the preset', who: ['Friends', 'Online', 'Playing OpenCapture', 'I want to play!', 'Foxy'], f: 'Pick your *theme*', g: 'Free and open source', n: 'Requires a USB video capture card', before: 'Before', after: 'After', games: ['Violet Woods', 'Neon 88', 'Snowy Peak', 'Orbit'] },
  fr: { a1: 'Votre *console*', a2: 'sur votre *PC*', b: ['*Regardez*', '*Écoutez*', '*Jouez*'], c: 'Un *préréglage* par jeu', d: '*Couleur* et lumière à votre goût', e: 'Deux *consoles* à la fois', es: 'Chacune avec sa carte d’acquisition', h: 'Vos *amis* voient votre jeu', hs: 'Dans votre statut, avec le nom du préréglage', who: ['Amis', 'En ligne', 'Joue à OpenCapture', 'Je veux jouer !', 'Renard'], f: 'Choisissez votre *thème*', g: 'Gratuit et open source', n: 'Nécessite une carte d’acquisition vidéo USB', before: 'Avant', after: 'Après', games: ['Bois Violet', 'Néon 88', 'Pic Enneigé', 'Orbite'] },
};
export const THEMES = [['nogal', { es: 'Nogal', en: 'Walnut', fr: 'Noyer' }], ['papel', { es: 'Papel', en: 'Paper', fr: 'Papier' }], ['arcade', { es: 'Arcade', en: 'Arcade', fr: 'Arcade' }], ['cenote', { es: 'Cenote', en: 'Cenote', fr: 'Cénote' }], ['cartucho', { es: 'Cartucho', en: 'Cartridge', fr: 'Cartouche' }]];
const HOT = '#ffc53d', INK = '#170f2c', RED = '#ff4d52';

const cv = document.getElementById('v'), c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
const canvas = (w = W, h = H) => { const o = document.createElement('canvas'); o.width = w; o.height = h; return o; };
const st = studio(canvas()), A = canvas(), B = canvas(), a2d = A.getContext('2d'), b2d = B.getContext('2d');
let T = TEXT.es, lang = 'es';

// ---------- Pictures of the app ----------
const films = new Map();
async function film(name) { if (!films.has(name)) { const i = new Image(); i.src = `out/ui/${name}.webp`; await i.decode(); films.set(name, i); if (films.size > 24) films.delete(films.keys().next().value); } return films.get(name); }
const num = (n) => String(n).padStart(3, '0');

// ---------- Letters ----------
const font = (size, w = 900) => { c.font = `${w} ${size}px Montserrat`; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.lineJoin = 'round'; };
// The words jump in one after another. `left` is the time until they go away.
function title(text, t, left, x, y, size, { gap = 0.07, wide = W - 160 } = {}) {
  const words = text.split(' ').reduce((a, w) => { const on = a.open || w.includes('*'); a.list.push([w.replaceAll('*', ''), on]); a.open = on && (w.match(/\*/g) || []).length % 2 === 1 ? !a.open : a.open && !w.endsWith('*'); return a; }, { list: [], open: false }).list;
  c.save(); font(size); c.letterSpacing = `${-size * 0.02}px`;
  const sp = size * 0.25, ws = words.map(([w]) => c.measureText(w).width), all = ws.reduce((a, q) => a + q, 0) + sp * (words.length - 1), fit = Math.min(1, wide / all), out = smooth(left / 0.2);
  c.translate(x, y); c.scale(fit, fit); let at = -all / 2;
  words.forEach(([w, hot], i) => {
    const k = clamp((t - i * gap) / 0.42), e = pop(k);
    if (k > 0) {
      c.save(); c.globalAlpha = clamp(k * 4) * out; c.translate(at + ws[i] / 2, (1 - e) * size * 0.95 - (1 - out) * size * 0.25); c.rotate((1 - e) * (i % 2 ? 0.16 : -0.16)); c.scale(0.7 + 0.3 * e, 0.7 + 0.3 * e); c.translate(-ws[i] / 2, 0);
      c.strokeStyle = c.fillStyle = INK; c.lineWidth = size * 0.2; c.shadowColor = 'rgba(10,4,30,.5)'; c.shadowBlur = size * 0.24; c.shadowOffsetY = size * 0.1; c.strokeText(w, 0, size * 0.085); c.shadowColor = 'transparent'; c.strokeText(w, 0, 0);
      c.fillStyle = hot ? HOT : '#fff'; c.fillText(w, 0, 0); c.restore();
    }
    at += ws[i] + sp;
  });
  c.restore();
}
function line(text, t, left, x, y, size, color = '#fff') { const k = smooth(t / 0.35) * smooth(left / 0.2); if (k <= 0) return; c.save(); c.globalAlpha = k; font(size, 700); c.textAlign = 'center'; c.fillStyle = color; c.shadowColor = 'rgba(10,4,30,.9)'; c.shadowBlur = size * 0.5; c.shadowOffsetY = 2; for (let i = 0; i < 2; i++) c.fillText(text, x, y + (1 - smooth(t / 0.35)) * 26); c.restore(); }
const low = (a = 0.55) => { const g = c.createLinearGradient(0, H * 0.58, 0, H); g.addColorStop(0, 'rgba(20,8,40,0)'); g.addColorStop(1, `rgba(20,8,40,${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H); };
const shade = (a) => { c.fillStyle = `rgba(16,8,34,${a})`; c.fillRect(0, 0, W, H); };
function burst(x, y, t, r = 300, n = 16) { if (t < 0 || t > 0.6) return; const k = t / 0.6, e = 1 - (1 - k) ** 3; c.save(); c.translate(x, y); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.2, d = r * (0.6 + 0.5 * ((i * 7) % 5) / 4) * e, s = 22 * (1 - k) * (1 + (i % 3) * 0.4); c.save(); c.translate(Math.cos(a) * d, Math.sin(a) * d); c.rotate(a); c.fillStyle = [HOT, '#fff', RED, '#7ff5e0'][i % 4]; c.beginPath(); c.roundRect(-s, -s / 3, s * 2, s / 1.5, s / 3); c.fill(); c.restore(); } c.restore(); }

// ---------- What each game shows on top, like any game ----------
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
function hud(g, name, d, s) {
  g.save(); g.textBaseline = 'middle'; g.lineJoin = 'round';
  const put = (text, x, y, size, color, align = 'left') => { g.font = `italic 900 ${size}px Montserrat`; g.textAlign = align; g.lineWidth = size * 0.16; g.strokeStyle = INK; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); };
  if (name === 'woods') {
    for (let i = 0; i < 3; i++) for (const [o, col] of [[8, INK], [0, i < 2 || s % 1 < 2 ? '#ff5a6a' : '#5a3a5a']]) HEART.forEach((r, y) => [...r].forEach((q, x) => { if (q === '#') { g.fillStyle = col; g.fillRect(64 + i * 86 + x * 10 - o / 2, 56 + y * 10 - o / 2, 10 + o, 10 + o); } }));
    g.save(); g.translate(W - 230, 86); g.scale(1, 1.25); g.rotate(Math.PI / 4); g.fillStyle = INK; g.fillRect(-29, -29, 58, 58); g.fillStyle = '#4fe0cc'; g.fillRect(-23, -23, 46, 46); g.fillStyle = '#b9fff2'; g.fillRect(-23, -23, 23, 23); g.restore(); put(String(20 + d.gems), W - 170, 90, 68, '#fff');
  } else if (name === 'neon') { put(String(d.speed), W - 220, H - 150, 130, '#fff', 'right'); put('KM/H', W - 205, H - 122, 46, '#35e6ff'); put('1', 80, 110, 120, HOT); put('/8', 160, 128, 56, '#fff'); for (let i = 0; i < 14; i++) { g.fillStyle = i < 9 + 3 * Math.sin(s * 5) ? (i > 9 ? '#ff4d7a' : '#35e6ff') : 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(W - 520 + i * 30, H - 60); g.lineTo(W - 500 + i * 30, H - 60); g.lineTo(W - 492 + i * 30, H - 86); g.lineTo(W - 512 + i * 30, H - 86); g.fill(); } }
  else if (name === 'orbit') { put(String(d.score).padStart(7, '0'), W - 70, 90, 68, '#fff', 'right'); g.fillStyle = INK; g.beginPath(); g.roundRect(64, 62, 392, 46, 14); g.fill(); g.fillStyle = '#7ff5e0'; g.beginPath(); g.roundRect(72, 70, 292, 30, 8); g.fill(); }
  else if (name === 'snow') { put((41.2 + s).toFixed(2), W - 70, 90, 72, '#fff', 'right'); const k = d.fly ? pop(clamp(d.spin * 5)) : d.land >= 0 ? 1 - smooth((d.land - 0.7) / 0.4) : 0; if (k > 0) { g.save(); g.translate(W / 2, 200); g.scale(k, k); put(d.fly ? Math.round(d.spin * 360 / 10) * 10 + '°' : '360°  +500', 0, 0, 128, d.fly ? '#fff' : HOT, 'center'); g.restore(); } }
  g.restore();
}
// Draws a game on a 2D canvas. `punch` is the time since the cut: the picture lands with a small bump.
function game(g, name, t, o = {}, punch = 9) {
  const w = st.get(name), d = w.at(t, o) || {}, z = 1 + 0.07 * Math.exp(-punch * 11);
  g.drawImage(st.draw(w), W / 2 - W * z / 2, H / 2 - H * z / 2, W * z, H * z); if (!o.bare) hud(g, name, d, (o.from || 0) + t); return d;
}

// ---------- The app's own color engine, on our games ----------
const grade = () => { const src = canvas(); Object.assign(src, { videoWidth: W, videoHeight: H, requestVideoFrameCallback() {} }); const v = new window.ColorView(src, canvas()); return (from, p) => { src.getContext('2d').drawImage(from, 0, 0); v.set(p); return Object.keys(p).some((k) => p[k]) ? v.canvas : src; }; };
const dull = grade(), fixed = grade();
export const LOOK = (k) => ({ range: 0, exposure: Math.round(10 * k) * 1, contrast: Math.round(46 * k), vibrance: Math.round(48 * k), saturation: Math.round(40 * k) });
export const lookAt = (t) => smooth(clamp((t - 0.9) / 1.3)); // how far the sliders have moved, `t` seconds into that scene

// ---------- The floating windows ----------
function windowOn(win, name, content) { // `content` draws the 1920 x 1080 inside
  const g = win.canvas.getContext('2d'); g.clearRect(0, 0, 1920, 1130); g.save(); g.beginPath(); g.roundRect(0, 0, 1920, 1130, 20); g.clip(); g.fillStyle = '#202022'; g.fillRect(0, 0, 1920, 50);
  g.font = '500 23px "Segoe UI"'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#e8e8e8'; g.fillText('OpenCapture', 60, 26); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.beginPath(); g.arc(32, 25, 5, 0, 7); g.fill(); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.moveTo(32 + a * 5, 25 + b * 11); g.lineTo(32 + a * 11, 25 + b * 11); g.lineTo(32 + a * 11, 25 + b * 5); g.stroke(); }
  g.lineWidth = 2; g.strokeStyle = '#d8d8d8'; g.beginPath(); g.moveTo(1772, 25); g.lineTo(1788, 25); g.rect(1822, 17, 15, 15); g.moveTo(1872, 17); g.lineTo(1888, 33); g.moveTo(1888, 17); g.lineTo(1872, 33); g.stroke();
  g.translate(0, 50); content(g); g.restore(); win.face.tex.needsUpdate = true;
}
// A list of friends of our own: it is no particular app.
const PETS = [['Zorro', '#f28a30', '#fff0d8'], ['Luna', '#8d93b8', '#eceffa'], ['Coco', '#b9774a', '#f6dcc0'], ['Menta', '#46b98a', '#d8f7e6']];
function pet(g, i, x, y, r) {
  const [, fur, face] = PETS[i], q = r / 60, dark = '#33202e'; g.save(); g.translate(x, y); g.fillStyle = ['#4b2f73', '#2b3a6b', '#5a3a4a', '#1d5a52'][i]; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.clip(); g.scale(q, q); const b = (px, py, w, h, c, k) => { g.fillStyle = c; g.beginPath(); g.roundRect(px, py, w, h, k); g.fill(); }, tri = (c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([a, d], n) => (n ? g.lineTo(a, d) : g.moveTo(a, d))); g.fill(); };
  if (i < 2) for (const s of [-1, 1]) { tri(fur, [s * 36, -10], [s * 32, -50], [s * 6, -22]); tri(dark, [s * 30, -18], [s * 29, -40], [s * 14, -22]); } else if (i === 2) for (const s of [-1, 1]) { g.fillStyle = fur; g.beginPath(); g.arc(s * 28, -26, 13, 0, 7); g.fill(); } else for (const s of [-1, 1]) { g.fillStyle = fur; g.beginPath(); g.arc(s * 20, -24, 15, 0, 7); g.fill(); }
  b(-38, -26, 76, 62, fur, 18); b(-20, 6, 40, 26, face, 11); b(-6, 6, 12, 9, dark, 4); for (const s of [-1, 1]) b(s * 21 - 5, i === 3 ? -32 : -12, 10, 17, dark, 5); g.restore();
}
function friends(win, t) { // t: seconds of its scene
  const g = win.canvas.getContext('2d'); g.clearRect(0, 0, 1920, 1130); g.save(); g.translate(460, 40); g.shadowColor = 'rgba(8,2,24,.55)'; g.shadowBlur = 60; g.shadowOffsetY = 22; g.fillStyle = '#2a1d45'; g.beginPath(); g.roundRect(0, 0, 1000, 1010, 54); g.fill(); g.shadowColor = 'transparent';
  const say = (s, x, y, size, color, w = 700) => { g.font = `${w} ${size}px Montserrat`; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = color; g.fillText(s, x, y); }; say(T.who[0], 60, 106, 58, '#fff', 900);
  const on = smooth((t - 1) / 0.3), second = t >= 2.5, hop = (a) => 1 + 0.06 * Math.exp(-a * 7) * Math.cos(a * 20) * (a > 0 ? 1 : 0), tall = mix(150, 330, on);
  g.save(); g.translate(500, 150 + tall / 2); g.scale(hop(t - 1) * hop(t - 2.5), hop(t - 1) * hop(t - 2.5)); g.translate(-500, -tall / 2); g.fillStyle = '#43306b'; g.beginPath(); g.roundRect(36, 0, 928, tall, 40); g.fill(); if (on > 0) { g.globalAlpha = on; g.lineWidth = 6; g.strokeStyle = HOT; g.stroke(); g.globalAlpha = 1; }
  pet(g, 0, 124, 76, 58); g.fillStyle = '#4fe08a'; g.beginPath(); g.arc(166, 116, 17, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = '#43306b'; g.stroke(); say(T.who[4], 216, 70, 46, '#fff', 800); g.globalAlpha = 1 - on; say(T.who[1], 216, 118, 34, '#b8a8dc', 600); g.globalAlpha = on; say(T.who[2], 216, 118, 34, HOT);
  if (on > 0) { g.save(); g.translate(72, 164); g.fillStyle = '#0b0b0b'; g.beginPath(); g.roundRect(0, 0, 132, 132, 30); g.fill(); g.translate(66, 66); g.strokeStyle = '#fff'; g.lineWidth = 10; g.lineCap = g.lineJoin = 'round'; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.moveTo(a * 17, b * 38); g.lineTo(a * 38, b * 38); g.lineTo(a * 38, b * 17); g.stroke(); } g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill(); g.restore(); const k = second ? pop((t - 2.5) / 0.35) : 1; g.save(); g.beginPath(); g.rect(230, 164, 720, 80); g.clip(); say(T.games[second ? 1 : 0], 240, 164 + 58 + (1 - k) * 70, 52, '#fff', 800); g.restore(); say('0:' + String(12 + Math.floor(t * 2)).padStart(2, '0'), 240, 280, 34, '#b8a8dc', 600); }
  g.restore();
  for (let i = 1; i < 4; i++) { const y = 150 + tall + 40 + (i - 1) * 158, k = pop((t - 0.15 - i * 0.1) / 0.4); if (y > 900) continue; g.save(); g.globalAlpha = clamp(k); g.translate((1 - k) * 200, 0); pet(g, i, 124, y + 62, 54); g.fillStyle = '#4fe08a'; g.beginPath(); g.arc(162, y + 98, 15, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = '#2a1d45'; g.stroke(); say(PETS[i][0], 216, y + 56, 42, '#e6dcfa', 700); say(T.who[1], 216, y + 100, 31, '#a596cc', 600); g.restore(); }
  const b = pop((t - 1.75) / 0.4); if (b > 0) { g.save(); g.font = '800 42px Montserrat'; const w = g.measureText(T.who[3]).width + 72; g.translate(470, 150 + tall + 104); g.scale(b, b); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, -50, w, 92, 34); g.fill(); g.beginPath(); g.moveTo(6, 4); g.lineTo(-30, 26); g.lineTo(40, 34); g.fill(); say(T.who[3], 36, 11, 42, INK, 800); g.restore(); }
  g.restore(); win.face.tex.needsUpdate = true;
}
function stage(list, eye, aim, back) {
  const s = st.get('stage'), g = s.backC.getContext('2d'); g.save(); g.filter = 'blur(9px) saturate(1.15) brightness(.8)'; g.drawImage(back, -16, -9, 512, 288); g.restore(); s.back.tex.needsUpdate = true;
  s.wins.forEach((w, i) => { const p = list[i]; w.visible = !!p; if (p) { w.position.set(...p.at); w.rotation.set(...(p.turn || [0, 0, 0])); w.scale.setScalar(p.size || 1); w.children[0].material.opacity = p.shadow ?? 0.6; } });
  s.cam.position.set(...eye); s.cam.lookAt(...aim); s.cam.updateMatrixWorld(); const dir = new THREE.Vector3(); s.cam.getWorldDirection(dir); s.back.position.copy(s.cam.position).addScaledVector(dir, 40); s.back.quaternion.copy(s.cam.quaternion); const h = 2 * 40 * Math.tan(17 * Math.PI / 180); s.back.scale.set(h * 16 / 9, h, 1);
  c.drawImage(st.draw(s), 0, 0);
}
const FULL = 1.8 / Math.tan(17 * Math.PI / 180), MID = -25 / 1130 * 6.4 * 1130 / 1920; // where the camera sees only the inside of a window

// ---------- The scenes: [seconds, draw(t, seconds left)] ----------
const SCENES = [
  [6, async (t, left) => {
    game(a2d, 'woods', t, { shot: 'flat', from: 3 });
    const d = st.get('desk'); d.at(t, A, smooth((t - 3.75) / 0.3)); c.drawImage(st.draw(d), 0, 0);
    if (t > 5.74) { c.save(); c.globalAlpha = smooth((t - 5.74) / 0.1); c.drawImage(A, 0, 0); c.restore(); }
    low(0.5 * (1 - smooth((t - 4.9) / 0.4))); title(T.a1, t - 0.5, 2.5 - t, W / 2, 960, 170); title(T.a2, t - 4, 5.35 - t, W / 2, 960, 170);
  }],
  [2, async (t, left) => { t < 1 ? game(c, 'woods', t, { shot: 'chase', from: 4.0, k: t }, t) : game(c, 'woods', t, { shot: 'front', from: 3.85, k: t - 1 }, t - 1); low(); title(T.b[0], t - 0.02, 9, W / 2, 965, 210); burst(W / 2, 900, t, 700, 22); }],
  [2, async (t) => { t < 1 ? game(c, 'neon', t, { shot: 'chase', from: 1.1, k: t, drop: 1.5 }, t) : game(c, 'neon', t, { shot: 'front', from: 1.3, k: t - 1, drop: 1.1 }, t - 1); low(); const k = pop((t - 0.1) / 0.4), b = await film('bar/' + num(clamp(Math.floor((t - 0.4) * 60), 0, 59))); c.drawImage(b, 0, (1 - k) * 260); title(T.b[1], t - 0.02, 9, W / 2, 865, 200); }],
  [2, async (t) => { const s = st.get('snow'); t < 1 ? game(c, 'snow', t, { shot: 'chase', from: s.ramp - 1.05, k: t }, t) : game(c, 'snow', t, { shot: 'side', from: s.ramp - 1.05, k: t - 1 }, t - 1); low(); title(T.b[2], t - 0.02, 9, W / 2, 965, 210); }],
  [5, async (t, left) => {
    const go = smooth((t - 4.45) / 0.5), e = pop(t / 0.55), ui = await film(`${lang}/gallery/${num(Math.min(299, Math.floor(t * 60)))}`);
    game(a2d, 'orbit', t - 4.5, { shot: 'chase', from: 1, k: clamp((t - 4.5) / 1.5) }); if (t < 4.4) { game(b2d, 'woods', t, { shot: 'wide', from: 12, k: t / 5, bare: true }); }
    const s = st.get('stage'); windowOn(s.wins[0], '', (g) => { g.drawImage(t < 4.4 ? B : A, 0, 0); g.drawImage(ui, 0, 0); });
    const k = t / 4.5, a = mix(-0.34, 0.2, smooth(k * 0.6 + 0.2)) * (1 - go), r = mix(mix(8.9, 8.1, k), FULL, go);
    stage([{ at: [0, (1 - e) * -5, 0], turn: [mix(-0.06, 0, go), 0, (1 - e) * 0.14], shadow: 0.6 * (1 - go) }], [Math.sin(a) * r, mix(mix(0.5, -0.1, k), MID, go), Math.cos(a) * r], [0, mix(-0.42, MID, go), 0], t < 4.4 ? B : A);
    low(0.6 * (1 - go)); title(T.c, t - 0.35, 4.55 - t, W / 2, 1010, 118);
  }],
  [1, async (t) => { game(c, 'orbit', t + 0.5, { shot: 'chase', from: 1, k: (t + 0.5) / 1.5 }); }],
  [4, async (t, left) => {
    game(a2d, 'woods', t, { shot: 'wide', from: 9.2, k: t / 4 }); const flat = dull(A, { range: 2, saturation: -42, contrast: -38, exposure: -6 }), k = lookAt(t), good = fixed(flat, k ? LOOK(k) : {}); c.drawImage(good, 0, 0);
    const wipe = t < 2.5 ? 0 : t < 3.05 ? smooth((t - 2.5) / 0.55) * 0.54 : 0.54 - smooth((t - 3.15) / 0.6) * 0.54; // before and after
    if (wipe > 0.001) { const x = W * wipe; c.save(); c.beginPath(); c.rect(0, 0, x, H); c.clip(); c.drawImage(flat, 0, 0); c.restore(); c.fillStyle = '#fff'; c.fillRect(x - 4, 0, 8, H); c.beginPath(); c.arc(x, H / 2, 36, 0, 7); c.fill(); c.fillStyle = INK; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(x + q * 22, H / 2); c.lineTo(x + q * 8, H / 2 - 12); c.lineTo(x + q * 8, H / 2 + 12); c.fill(); }
      const tag = (s, px, al) => { c.save(); font(38, 800); const w = c.measureText(s).width + 56; c.fillStyle = INK; c.beginPath(); c.roundRect(al ? px : px - w, 180, w, 70, 35); c.fill(); c.fillStyle = '#fff'; c.fillText(s, (al ? px : px - w) + 28, 228); c.restore(); }; if (wipe > 0.2) { tag(T.before, x - 30, 0); tag(T.after, x + 30, 1); } }
    low(); const p = await film(`${lang}/color/${num(clamp(Math.floor(t * 60), 0, 149))}`), e = pop((t - 0.15) / 0.45) * smooth((left - 0.02) / 0.22); c.drawImage(p, (1 - e) * 560, 0);
    title(T.d, t - 0.3, left, 705, 985, 104, { wide: 1280 });
  }],
  [3, async (t, left) => {
    game(a2d, 'neon', t, { shot: 'chase', from: 6, k: t / 3 }); game(b2d, 'snow', t, { shot: 'chase', from: 7.2, k: t / 3 }); const s = st.get('stage'); windowOn(s.wins[0], '', (g) => g.drawImage(A, 0, 0)); windowOn(s.wins[1], '', (g) => g.drawImage(B, 0, 0));
    const fall = (q) => { const f = clamp(q / 0.32), l = q - 0.32; return (1 - f * f) * 5 + (l > 0 ? 0.22 * Math.exp(-l * 7) * Math.sin(l * 22) : 0); }, k = t / 3, r = mix(9.6, 8.9, k), a = mix(-0.16, 0.16, smooth(k));
    stage([{ at: [-2.05, 0.35 + fall(t - 0.05), -0.4], turn: [0, 0.27, -0.02], size: 0.66 }, { at: [2.05, 0.22 + fall(t - 0.55), 0.1], turn: [0, -0.27, 0.02], size: 0.66 }], [Math.sin(a) * r, 0.6, Math.cos(a) * r], [0, -0.25, 0], t < 1.5 ? A : A);
    low(0.6); title(T.e, t - 0.7, left, W / 2, 950, 124); line(T.es, t - 1.15, left, W / 2, 1022, 44);
  }],
  [4, async (t, left) => {
    const second = t >= 2.5; second ? game(a2d, 'neon', t - 2.5, { shot: 'chase', from: 1.1, k: (t - 2.5) / 1.5 }, t - 2.5) : game(a2d, 'woods', t, { shot: 'side', from: 9.1, k: t / 2.5 }); const s = st.get('stage'); windowOn(s.wins[0], '', (g) => g.drawImage(A, 0, 0)); friends(s.wins[1], t);
    const a = pop(t / 0.5), b = pop((t - 0.2) / 0.5), k = t / 4, r = mix(9.3, 8.6, k), y = mix(-0.15, 0.15, smooth(k));
    stage([{ at: [-1.5 - (1 - a) * 7, 0.42, -0.5], turn: [0, 0.2, (1 - a) * 0.2], size: 0.84 }, { at: [2.35 + (1 - b) * 7, 0.36, 0.5], turn: [0, -0.16, (1 - b) * -0.2], size: 0.86, shadow: 0 }], [Math.sin(y) * r, 0.5, Math.cos(y) * r], [0, -0.3, 0], A);
    low(0.65); title(T.h, t - 0.4, left, W / 2, 972, 118); line(T.hs, t - 1.4, left, W / 2, 1040, 44);
  }],
  [5, async (t, left) => {
    const n = clamp(Math.floor(t), 0, 4), l = t - n, ui = await film(`${lang}/theme/${n}`), old = n ? await film(`${lang}/theme/${n - 1}`) : null, k = n ? smooth(l / 0.32) : 1; game(a2d, 'orbit', t, { shot: 'side', from: 4, k: t / 5, bare: true });
    const s = st.get('stage'); windowOn(s.wins[0], '', (g) => { g.drawImage(A, 0, 0); if (k < 1) g.drawImage(old, 0, 0); g.save(); g.beginPath(); g.arc(960, 540, k * 1150, 0, 7); g.clip(); if (k < 1) g.drawImage(A, 0, 0); g.drawImage(ui, 0, 0); g.restore(); });
    const b = 1 + 0.05 * Math.exp(-l * 7) * Math.cos(l * 18), side = n % 2 ? 1 : -1, sway = mix(-side, side, smooth(l / 0.45)) * (n ? 1 : 1), a = 0.2 * (n ? sway : side * smooth(l / 0.5)), r = 8.4, e = n ? 1 : pop(t / 0.45);
    stage([{ at: [0, (1 - e) * 4, 0], turn: [-0.04, 0, 0], size: b }], [Math.sin(a) * r, 0.35, Math.cos(a) * r], [0, -0.42, 0], A);
    burst(W / 2, 440, n ? l : 9, 1050, 30); low(0.6); title(T.f, t - 0.2, left, W / 2, 965, 124); c.save(); line(THEMES[n][1][lang], n ? 0.18 + l : t - 0.5, left, W / 2, 1036, 48, HOT); c.restore();
  }],
  [6, async (t) => {
    // The woods are 20 s long: starting later than 13 s, the ground would end under the fox.
    game(c, 'woods', t * 0.8, { shot: 'under', from: 10.42, k: t / 6, bare: true }); { const a = smooth(t / 0.5), g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgba(20,8,40,${0.62 * a})`); g.addColorStop(0.68, `rgba(20,8,40,${0.6 * a})`); g.addColorStop(0.82, `rgba(20,8,40,${0.12 * a})`); g.addColorStop(1, 'rgba(20,8,40,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    const k = pop((t - 0.05) / 0.5), y = mix(470, 235, smooth((t - 0.75) / 0.45)), lens = smooth((t - 0.3) / 0.4); burst(W / 2, y, t - 0.3, 620, 24);
    c.save(); c.translate(W / 2, y); c.scale(k * 1.05, k * 1.05); c.rotate((1 - k) * -0.5); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 60; c.shadowOffsetY = 24; c.fillStyle = '#0b0b0b'; c.beginPath(); c.roundRect(-160, -160, 320, 320, 72); c.fill(); c.shadowColor = 'transparent'; c.strokeStyle = '#fff'; c.lineWidth = 24; c.lineCap = c.lineJoin = 'round';
    const q = 92 + (1 - lens) * 46, m = 52, beat = 1 + 0.12 * Math.exp(-((t + 1e-6) % 0.5) * 9) * (t > 1 && t < 4.5 ? 1 : 0); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.moveTo(a * (q - m), b * q); c.lineTo(a * q, b * q); c.lineTo(a * q, b * (q - m)); c.stroke(); } c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 49 * lens * beat, 0, 7); c.fill(); c.restore();
    title('OpenCapture', t - 1, 9, W / 2, 585, 220, { gap: 0 }); line(T.g, t - 1.5, 9, W / 2, 690, 62, HOT); line(T.n, t - 2, 9, W / 2, 768, 38);
  }],
];
const STARTS = SCENES.reduce((a, [s]) => [...a, a.at(-1) + s], [0]);
const HARD = new Set([5]); // this one goes on from the scene before, without a cut

export async function frame(t, l = 'es') {
  lang = l; T = TEXT[l]; const n = Math.min(SCENES.length - 1, STARTS.findLastIndex((s) => s <= t + 1e-6)), s = t - STARTS[n];
  c.reset(); c.imageSmoothingQuality = 'high'; await SCENES[n][1](s, SCENES[n][0] - s);
  if (n && s < 0.13 && !HARD.has(n)) { c.fillStyle = `rgba(255,250,235,${(n === 1 ? 0.75 : 0.3) * (1 - s / 0.13) ** 1.5})`; c.fillRect(0, 0, W, H); } // the flash of each cut
  const dark = Math.max(1 - t / 0.35, (t - LENGTH + 0.6) / 0.55); if (dark > 0) { c.fillStyle = `rgba(8,4,18,${clamp(dark)})`; c.fillRect(0, 0, W, H); }
}
// The covers of the presets: each game with its name, like a box.
function cover(i, l) {
  const [name, t, o] = [['woods', 0, { shot: 'front', from: 2.02, k: 0.2 }], ['neon', 0, { shot: 'low', from: 2.05, k: 0.2 }], ['snow', 0, { shot: 'low', from: 2.1, k: 0.9 }], ['orbit', 0.3, { shot: 'chase', from: 1.9, k: 0.8 }]][i], g = canvas(512, 512), q = g.getContext('2d'); q.imageSmoothingQuality = 'high';
  const w = st.get(name); w.at(t, o); const z = 700 / H, x = [0.47, 0.5, 0.5, 0.52][i]; q.drawImage(st.draw(w), 256 - W * z * x, -40, W * z, 700); const sh = q.createLinearGradient(0, 270, 0, 512); sh.addColorStop(0, 'rgba(20,8,40,0)'); sh.addColorStop(1, 'rgba(20,8,40,.75)'); q.fillStyle = sh; q.fillRect(0, 0, 512, 512);
  const words = TEXT[l].games[i].toUpperCase().split(' '); q.textAlign = 'center'; q.lineJoin = 'round'; words.forEach((s, k) => { let z = 92; do q.font = `italic 900 ${z -= 2}px Montserrat`; while (q.measureText(s).width > 440); const y = 478 - (words.length - 1 - k) * 78; q.strokeStyle = INK; q.lineWidth = 18; q.strokeText(s, 256, y + 5); q.strokeText(s, 256, y); q.fillStyle = k ? HOT : '#fff'; q.fillText(s, 256, y); });
  return g.toDataURL('image/webp', 0.92).split(',')[1];
}
// Two pictures for the Store: the one that is seen before pressing play, and the wide one without letters.
const poster = (words) => {
  c.reset(); c.imageSmoothingQuality = 'high'; game(c, 'woods', 0, { shot: 'front', from: 5.32, k: 0.2, bare: true });
  if (words) { low(); title('OpenCapture', 9, 9, W / 2, 985, 220, { gap: 0 }); }
  return cv.toDataURL('image/png').split(',')[1];
};
// One game alone, for the screenshots.
const still = (name, t, o) => { c.reset(); game(c, name, t, o); return cv.toDataURL('image/png').split(',')[1]; };
await Promise.all([document.fonts.load('40px Icons'), ...['900', '800', '700', 'italic 900'].map((w) => document.fonts.load(w + ' 40px Montserrat'))]);
Object.assign(window, { frame, cover, still, poster, LENGTH, LOOK, lookAt, THEMES, TEXT, ok: true, async shot(t, l, type = 'jpeg', q = 0.95) { await frame(t, l); return cv.toDataURL('image/' + type, q).split(',')[1]; } });
