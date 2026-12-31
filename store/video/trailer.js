// The trailer for the Store: flat 2D, drawn only with code. frame(t, lang) draws the second t.
// Nothing here comes from a real game or console: the games, the console and the controller are made up.
const W = 1920, H = 1080, LENGTH = 30;
const TEXT = {
  es: { a: ['Tu consola, en tu PC'], b: ['Abre', 'y juega'], bs: 'La imagen aparece sola', c: ['Un preajuste', 'para cada', 'juego'], cs: 'Con tu propia imagen', d: ['Color y luz', 'a tu gusto'], e: ['Graba con', 'una tecla'], f: ['Elige', 'tu tema'], g: 'Gratis y de código abierto', n: 'Necesitas una capturadora de video USB', games: ['Bosque', 'Carretera', 'Órbita', 'Castillo'], gal: 'Elige un preajuste', before: 'Antes', after: 'Después', saved: 'Grabación guardada', themes: ['Nogal', 'Papel', 'Arcade', 'Cenote'] },
  en: { a: ['Your console, on your PC'], b: ['Open it', 'and play'], bs: 'The picture shows up by itself', c: ['A preset', 'for each', 'game'], cs: 'With your own picture', d: ['Color and', 'light, your', 'way'], e: ['Record with', 'one key'], f: ['Pick', 'your theme'], g: 'Free and open source', n: 'Requires a USB video capture card', games: ['Woods', 'Highway', 'Orbit', 'Castle'], gal: 'Choose a preset', before: 'Before', after: 'After', saved: 'Recording saved', themes: ['Walnut', 'Paper', 'Arcade', 'Cenote'] },
  fr: { a: ['Votre console, sur votre PC'], b: ['Ouvrez', 'et jouez'], bs: 'L\'image apparaît toute seule', c: ['Un préréglage', 'pour chaque', 'jeu'], cs: 'Avec votre propre image', d: ['Couleur et', 'lumière à', 'votre goût'], e: ['Enregistrez', 'avec une', 'touche'], f: ['Choisissez', 'votre thème'], g: 'Gratuit et open source', n: 'Nécessite une carte d\'acquisition vidéo USB', games: ['Forêt', 'Route', 'Orbite', 'Château'], gal: 'Choisir un préréglage', before: 'Avant', after: 'Après', saved: 'Enregistrement sauvegardé', themes: ['Noyer', 'Papier', 'Arcade', 'Cénote'] },
};
// The real colors of the themes (src/themes).
const DARK = { bg: '#101113', surface: '#191b1e', text: '#f4f5f5', muted: '#9a9fa5', line: '#2b2e32', accent: '#e5484d', on: '#fff' };
const THEMES = [
  { bg: '#2d3325', surface: '#353c2c', text: '#f6efdf', muted: '#b9b89c', line: '#4a523c', accent: '#f2b04c', on: '#2a1a08' },
  { bg: '#e4e8e9', surface: '#f8fafa', text: '#15191b', muted: '#59646a', line: '#c5cdd0', accent: '#c8321e', on: '#fff' },
  { bg: '#17245c', surface: '#1d2d70', text: '#fff6d8', muted: '#aab6ea', line: '#33458f', accent: '#ff5136', on: '#1c0602' },
  { bg: '#053b41', surface: '#0a4c51', text: '#eefaf3', muted: '#92c2bd', line: '#1c6165', accent: '#7ff0cd', on: '#04302c' },
];
const INK = '#141414', PAPER = '#f4f1ea';
const SCENES = [[0, PAPER], [4.6, '#ffc53d'], [8.8, '#6e56cf'], [13.6, '#0d8577'], [17.8, '#d93d42'], [22.2, '#2d3325'], [26.4, '#0b0b0b']];
const WIN = { x: 720, y: 204, w: 1100, h: 619 };

let c;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, d) => clamp((t - a) / d);
const out = (x) => 1 - (1 - x) ** 4;
const io = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const back = (x) => { const k = 1.5; return x <= 0 ? 0 : 1 + (k + 1) * (x - 1) ** 3 + k * (x - 1) ** 2; };
const mix = (a, b, k) => a + (b - a) * k;
const at = (alpha, fn) => { if (alpha <= 0) return; c.save(); c.globalAlpha *= clamp(alpha); fn(); c.restore(); };
const box = (x, y, w, h, r, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const dot = (x, y, r, color) => { if (r <= 0) return; c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const poly = (pts, color) => { c.fillStyle = color; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const clip = (x, y, w, h, r, fn) => { c.save(); c.beginPath(); c.roundRect(x, y, w, h, r); c.clip(); fn(); c.restore(); };
const pop = (x, y, k, fn) => { if (k <= 0) return; c.save(); c.translate(x, y); c.scale(k, k); fn(); c.restore(); };
function write(s, x, y, size, color, { w = 700, align = 'left' } = {}) { c.font = `${w} ${size}px Montserrat`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = color; c.fillText(s, x, y); }
function icon(name, x, y, size, color) { c.font = `${size}px Icons`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(name, x, y); }
// Lines of text that rise from behind an edge, one after another.
function lines(list, x, y, size, color, t, opts = {}) {
  list.forEach((s, i) => {
    const k = out(seg(t, i * 0.09, 0.7)), top = y + i * size * 1.12;
    if (k <= 0) return;
    c.save(); c.beginPath(); c.rect(0, top - size, W, size * 1.28); c.clip();
    write(s, x, top + (1 - k) * size * 1.3, size, color, { w: 800, ...opts }); c.restore();
  });
}

// ---------- The made-up games, on a 1600 x 900 screen ----------

function hero(x, y, s, run, air) {
  const step = Math.sin(run) * 9;
  c.save(); c.translate(x, y); c.scale(s, s);
  box(-17, -20 - (air ? 6 : 0), 13, 24 + (air ? 0 : step), 6, '#23304d'); box(5, -20 - (air ? 2 : 0), 13, 24 - (air ? 0 : step), 6, '#23304d');
  poly([[-22, -58], [-62 - step, -66 + step], [-56 - step, -46 + step], [-20, -46]], '#ffc53d'); // scarf
  box(-28, -96, 56, 82, 26, '#e5484d'); box(-26, -62, 52, 14, 7, '#ffc53d');
  box(-4, -88, 32, 22, 11, '#fff'); dot(12, -77, 5, '#23304d'); dot(22, -77, 5, '#23304d');
  c.restore();
}
function woods(t) {
  c.fillStyle = '#8fd3f4'; c.fillRect(0, 0, 1600, 900);
  dot(1260, 210, 88, '#fff3c4');
  const loop = (speed, gap, fn) => { const off = (t * speed) % gap, base = Math.floor((t * speed) / gap); for (let i = -1; i < 1600 / gap + 2; i++) fn(i * gap - off, base + i); };
  loop(26, 620, (x, n) => { const y = 170 + ((n * 97) % 90); box(x, y, 220, 52, 26, '#fff'); box(x + 46, y - 34, 110, 70, 35, '#fff'); });
  loop(50, 560, (x, n) => poly([[x - 120, 720], [x + 200, 360 + ((n * 53) % 70)], [x + 520, 720]], '#6cb7c9'));
  loop(110, 420, (x) => poly([[x - 90, 740], [x + 160, 500], [x + 410, 740]], '#4d9e8a'));
  loop(230, 300, (x, n) => { const h = 210 + ((n * 71) % 80); box(x + 62, 740 - 80, 26, 90, 6, '#7a4a2b'); poly([[x, 690], [x + 75, 740 - h], [x + 150, 690]], '#2f7d5b'); poly([[x + 14, 610], [x + 75, 740 - h - 60], [x + 136, 610]], '#3b946c'); });
  c.fillStyle = '#57b35f'; c.fillRect(0, 740, 1600, 26); c.fillStyle = '#8a5a35'; c.fillRect(0, 766, 1600, 140);
  loop(420, 160, (x, n) => box(x, 806 + ((n * 37) % 40), 58, 16, 8, '#74492a'));
  const cycle = 840, u = ((t * 420) % cycle) / cycle, crate = 520 + (1 - u) * cycle - 280;
  for (const x of [crate - cycle, crate, crate + cycle]) { box(x, 660, 84, 84, 10, '#c98a4b'); box(x + 12, 672, 60, 60, 6, '#dba564'); }
  const j = clamp((u - 0.52) / 0.44), air = j > 0 && j < 1, y = 742 - Math.sin(j * Math.PI) * 210;
  for (const x of [crate, crate + cycle]) for (let i = 0; i < 3; i++) { const cx = x + 42 + (i - 1) * 86, cy = 500 - (i === 1 ? 38 : 0); if (cx > 545) { dot(cx, cy, 24, '#e39a16'); c.save(); c.translate(cx, cy); c.scale(Math.abs(Math.cos(t * 4 + i)) * 0.7 + 0.3, 1); dot(0, 0, 19, '#ffd257'); c.restore(); } }
  hero(500, y, 1.25, t * 15, air);
}
function highway(t) {
  c.fillStyle = '#2b1a55'; c.fillRect(0, 0, 1600, 900); dot(800, 420, 210, '#ff7a59');
  for (let i = 0; i < 5; i++) { c.fillStyle = '#2b1a55'; c.fillRect(560, 400 + i * 34 - 60, 480, 6 + i * 3); }
  for (let i = 0; i < 9; i++) box(i * 190 - 40, 470 - 60 - ((i * 73) % 130), 120, 300, 0, '#3f2878');
  c.fillStyle = '#1c1138'; c.fillRect(0, 480, 1600, 420); poly([[720, 480], [880, 480], [1700, 900], [-100, 900]], '#4a3a7c');
  for (let i = 0; i < 9; i++) { const z = ((i / 9 + t * 0.7) % 1) ** 2.4, y = 480 + z * 420; box(800 - 9 * z * 1.6 - 1, y, 18 * z * 1.6 + 2, 60 * z + 2, 3, '#ffd257'); }
  const x = 800 + Math.sin(t * 1.3) * 150; box(x - 130, 610, 260, 86, 26, '#12a594'); box(x - 92, 560, 184, 70, 28, '#7ff0cd'); box(x - 118, 680, 54, 50, 14, '#120a26'); box(x + 64, 680, 54, 50, 14, '#120a26'); box(x - 114, 634, 48, 20, 8, '#ff5136'); box(x + 66, 634, 48, 20, 8, '#ff5136');
}
function orbit(t) {
  c.fillStyle = '#0b1b3a'; c.fillRect(0, 0, 1600, 900);
  for (let i = 0; i < 46; i++) dot((((i * 397) % 1700) - t * (30 + (i % 4) * 26) % 1700 + 3400) % 1700 - 50, (i * 211) % 900, 2 + (i % 4), '#c7d6ff');
  dot(1190, 420, 210, '#f2b04c'); c.save(); c.translate(1190, 420); c.rotate(-0.35); c.scale(1, 0.24); c.lineWidth = 38; c.strokeStyle = '#f6efdf'; c.beginPath(); c.arc(0, 0, 320, 0.12, Math.PI - 0.12); c.stroke(); c.restore();
  const y = 470 + Math.sin(t * 2) * 60; poly([[330, y - 26], [330 - 70 - Math.sin(t * 30) * 16, y], [330, y + 26]], '#ff7a59'); poly([[320, y - 60], [560, y], [320, y + 60]], '#eef2ff'); poly([[320, y - 60], [270, y - 110], [400, y - 40]], '#e5484d'); poly([[320, y + 60], [270, y + 110], [400, y + 40]], '#e5484d'); dot(430, y, 19, '#3b82f6');
}
function castle(t) {
  c.fillStyle = '#f7b267'; c.fillRect(0, 0, 1600, 900); dot(800, 380, 250, '#ffe3a6'); poly([[-60, 760], [420, 470], [800, 760]], '#d9754f'); poly([[760, 760], [1240, 430], [1700, 760]], '#d9754f');
  box(560, 420, 480, 380, 0, '#5b2a45'); for (const x of [500, 960]) { box(x, 330, 140, 470, 0, '#722f52'); poly([[x - 22, 330], [x + 70, 190], [x + 162, 330]], '#e5484d'); box(x + 48, 420, 44, 70, 22, '#ffd257'); }
  box(730, 600, 140, 200, 70, '#2c1425'); c.fillStyle = '#4a7a4c'; c.fillRect(0, 780, 1600, 120);
  for (const x of [570, 1030]) { const f = Math.sin(t * 5 + x) * 8; poly([[x, 190], [x, 120], [x + 74, 140 + f], [x, 162]], '#ffd257'); }
}
const GAMES = [woods, highway, orbit, castle];
// Draws a game inside a rectangle, cropping what doesn't fit.
function game(fn, x, y, w, h, t, filter) {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); const k = Math.max(w / 1600, h / 900); c.translate(x + w / 2, y + h / 2); c.scale(k, k); c.translate(-800, -450); fn(t); c.restore();
  if (filter) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.globalCompositeOperation = 'saturation'; c.fillStyle = `rgba(128,128,128,${filter})`; c.fillRect(x, y, w, h); c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgba(120,125,130,${filter * 0.42})`; c.fillRect(x, y, w, h); c.restore(); }
}

// ---------- The app ----------

function bar(k, th, rec) {
  const list = ['volume_up', 'photo_camera', 'radio_button_checked', 'grid_view', 'folder_open', 'settings', 'fullscreen'], w = 620, x = WIN.x + (WIN.w - w) / 2, y = WIN.y + WIN.h - 92 + (1 - k) * 120;
  box(x, y, w, 68, 20, th.bg);
  list.forEach((n, i) => { const cx = x + 46 + i * ((w - 92) / 6); if (rec && i === 2) dot(cx, y + 34, 17, '#ff4b4f'); else icon(n, cx, y + 35, 34, th.text); });
}
function buttons(color) { // minimize, maximize and close, as in Windows
  const y = WIN.y - 23, x = WIN.x + WIN.w - 18; c.strokeStyle = color; c.lineWidth = 2.5; c.lineCap = 'round'; c.beginPath();
  c.moveTo(x - 7, y - 7); c.lineTo(x + 7, y + 7); c.moveTo(x + 7, y - 7); c.lineTo(x - 7, y + 7); c.roundRect(x - 57, y - 7, 14, 14, 2); c.moveTo(x - 107, y); c.lineTo(x - 93, y); c.stroke();
  write('OpenCapture', WIN.x + 6, y + 7, 20, color, { w: 600 });
}
function appWindow(content) {
  box(WIN.x - 12, WIN.y - 46, WIN.w + 24, WIN.h + 58, 22, INK);
  buttons('#cfcfcf');
  clip(WIN.x, WIN.y, WIN.w, WIN.h, 12, content);
}
function monitor(x, y, k, screen) { pop(x, y, k, () => { box(-46, 200, 92, 80, 0, '#2a2a2a'); box(-130, 270, 260, 22, 11, '#2a2a2a'); box(-330, -200, 660, 400, 26, INK); clip(-308, -178, 616, 346.5, 10, screen); }); }
function logo(x, y, s, k) {
  pop(x, y, s, () => {
    box(-160, -160, 320, 320, 70, '#0b0b0b'); c.strokeStyle = '#fff'; c.lineWidth = 24; c.lineCap = c.lineJoin = 'round';
    const d = 92 + (1 - k) * 60, l = 52;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.moveTo(a * (d - l), b * d); c.lineTo(a * d, b * d); c.lineTo(a * d, b * (d - l)); c.stroke(); }
    dot(0, 0, 49 * clamp(k * 1.2), '#fff');
  });
}

// ---------- Scenes ----------

const caption = (list, color, t, sub) => {
  const y = 540 - (list.length - 1) * 42 + (sub ? -14 : 14);
  lines(list, 100, y, list.some((s) => s.length > 12) ? 70 : 78, color, t);
  if (sub) at(out(seg(t, 0.45, 0.6)), () => write(sub, 102, y + (list.length - 1) * 80 + 84, 32, color, { w: 500 }));
};
const DRAW = [
  (t, T, g) => {
    lines(T.a, W / 2, 230, 92, INK, t - 0.25, { align: 'center' });
    const y = 620, a = back(seg(t, 0.5, 0.6)), b = back(seg(t, 0.8, 0.6)), m = back(seg(t, 1.1, 0.6)), l1 = io(seg(t, 1.5, 0.5)), l2 = io(seg(t, 1.9, 0.5));
    c.lineCap = 'round'; c.lineWidth = 14; c.strokeStyle = '#b9b3a6';
    const cable = (x1, x2, k) => { if (k <= 0) return; c.beginPath(); for (let i = 0; i <= 40 * k; i++) { const u = i / 40; c.lineTo(mix(x1, x2, u), y + Math.sin(u * Math.PI) * 46); } c.stroke(); };
    cable(560, 800, l1); cable(960, 1200, l2);
    for (let i = 0; i < 3; i++) for (const [x1, x2] of [[560, 800], [960, 1200]]) if (t > 2.4) { const u = (t * 1.1 + i / 3) % 1; dot(mix(x1, x2, u), y + Math.sin(u * Math.PI) * 46, 11, '#e5484d'); }
    pop(370, y, a, () => { box(-190, -112, 380, 224, 50, '#5a6472'); box(-118, -88, 236, 176, 14, INK); clip(-108, -78, 216, 156, 8, () => game(woods, -108, -78, 216, 156, g)); dot(-154, -30, 21, '#2b323c'); box(-163, 26, 18, 48, 5, '#2b323c'); box(-178, 41, 48, 18, 5, '#2b323c'); dot(154, 40, 21, '#2b323c'); for (const [p, q] of [[0, -18], [0, 18], [-18, 0], [18, 0]]) dot(154 + p, -38 + q, 8, '#ffc53d'); });
    pop(880, y, b, () => { box(-92, -52, 184, 104, 24, INK); dot(-52, 0, 9, t > 2.4 ? '#46d17a' : '#555'); box(-24, -7, 84, 14, 7, '#3a3a3a'); });
    monitor(1520, y - 10, m, () => { c.fillStyle = '#1d1f22'; c.fillRect(-308, -178, 616, 347); const on = io(seg(t, 2.6, 0.45)); if (on > 0) { c.save(); c.beginPath(); c.arc(0, -5, on * 370, 0, 7); c.clip(); game(woods, -308, -178, 616, 347, g); c.restore(); } });
  },
  (t, T, g) => { caption(T.b, INK, t - 0.35, T.bs); appWindow(() => { game(woods, WIN.x, WIN.y, WIN.w, WIN.h, g); bar(out(seg(t, 1.3, 0.6)) * (1 - io(seg(t, 3.5, 0.5))), DARK); }); },
  (t, T, g) => {
    caption(T.c, '#fff', t - 0.35, T.cs);
    const chosen = t < 1.7 ? 0 : t < 2.5 ? 1 : 2, go = io(seg(t, 3.5, 0.6));
    appWindow(() => {
      c.fillStyle = DARK.bg; c.fillRect(WIN.x, WIN.y, WIN.w, WIN.h); write(T.gal, WIN.x + 50, WIN.y + 82, 32, DARK.text);
      GAMES.forEach((fn, i) => {
        const k = back(seg(t, 0.55 + i * 0.1, 0.55)), sel = i === chosen ? out(seg(t, [0.9, 1.7, 2.5][chosen], 0.25)) : 0, s = 222, x = WIN.x + 50 + i * 259 + s / 2, y = WIN.y + 290;
        pop(x, y, k * (1 + sel * 0.07), () => { if (sel) box(-s / 2 - 9, -s / 2 - 9, s + 18, s + 18, 36, `rgba(255,255,255,${sel})`); clip(-s / 2, -s / 2, s, s, 28, () => game(fn, -s / 2, -s / 2, s, s, g)); write(T.games[i], 0, s / 2 + 54, 27, sel ? DARK.text : DARK.muted, { align: 'center', w: 600 }); });
      });
      if (go > 0) { const s = 222, x = WIN.x + 50 + 2 * 259, y = WIN.y + 290 - s / 2; const r = [mix(x, WIN.x, go), mix(y, WIN.y, go), mix(s, WIN.w, go), mix(s, WIN.h, go)]; clip(...r, mix(28, 0, go), () => game(orbit, ...r, g)); }
    });
  },
  (t, T, g) => {
    caption(T.d, '#fff', t - 0.35);
    const k = t < 1 ? 0 : t < 2.2 ? io(seg(t, 1, 1.1)) * 0.78 : 0.78 - io(seg(t, 2.4, 0.9)) * 0.28, x = WIN.x + WIN.w * k;
    appWindow(() => {
      game(castle, WIN.x, WIN.y, WIN.w, WIN.h, g, 0.75);
      if (k > 0) { c.save(); c.beginPath(); c.rect(WIN.x, WIN.y, WIN.w * k, WIN.h); c.clip(); game(castle, WIN.x, WIN.y, WIN.w, WIN.h, g); c.restore(); box(x - 4, WIN.y, 8, WIN.h, 0, '#fff'); dot(x, WIN.y + WIN.h / 2, 34, '#fff'); poly([[x - 20, WIN.y + WIN.h / 2], [x - 8, WIN.y + WIN.h / 2 - 11], [x - 8, WIN.y + WIN.h / 2 + 11]], INK); poly([[x + 20, WIN.y + WIN.h / 2], [x + 8, WIN.y + WIN.h / 2 - 11], [x + 8, WIN.y + WIN.h / 2 + 11]], INK); }
      const tag = (s, px, a) => at(a, () => { c.font = '700 26px Montserrat'; const w = c.measureText(s).width + 44; box(px - (px > WIN.x + 500 ? w : 0), WIN.y + 24, w, 50, 25, DARK.bg); write(s, px - (px > WIN.x + 500 ? w : 0) + 22, WIN.y + 58, 26, '#fff'); });
      tag(T.after, WIN.x + 24, seg(t, 1.3, 0.3)); tag(T.before, WIN.x + WIN.w - 24, seg(t, 0.6, 0.3));
    });
  },
  (t, T, g) => {
    caption(T.e, '#fff', t - 0.35);
    const hit = 1.35, end = 3.25, rec = t > hit && t < end, press = Math.max(1 - Math.abs(t - hit) / 0.13, 1 - Math.abs(t - end) / 0.13, 0);
    appWindow(() => {
      game(highway, WIN.x, WIN.y, WIN.w, WIN.h, g); bar(1, DARK, rec);
      if (rec) { const s = Math.floor((t - hit) * 9); box(WIN.x + 26, WIN.y + 26, 190, 58, 29, DARK.bg); if (Math.sin((t - hit) * 9) > -0.4) dot(WIN.x + 58, WIN.y + 55, 11, '#ff4b4f'); write('0:' + String(s).padStart(2, '0'), WIN.x + 84, WIN.y + 66, 30, '#fff'); }
      const k = back(seg(t, end + 0.12, 0.45)); pop(WIN.x + WIN.w / 2, WIN.y + 58, k, () => { c.font = '600 28px Montserrat'; const w = c.measureText(T.saved).width + 104; box(-w / 2, -32, w, 64, 32, DARK.bg); icon('check', -w / 2 + 40, 1, 34, '#46d17a'); write(T.saved, -w / 2 + 68, 10, 28, '#fff', { w: 600 }); });
    });
    pop(WIN.x + 6, WIN.y + WIN.h + 2, back(seg(t, 0.75, 0.5)), () => { box(-78, -70, 156, 156, 30, '#b8b2a4'); box(-78, -84 + press * 13, 156, 152, 30, PAPER); write('R', 0, 20 + press * 13, 86, INK, { align: 'center', w: 800 }); });
  },
  (t, T, g) => {
    const n = clamp(Math.floor((t - 0.5) / 0.85), 0, 3), local = t - 0.5 - n * 0.85, k = n ? io(seg(local, 0, 0.45)) : 1;
    const layer = (i) => {
      const th = THEMES[i]; c.fillStyle = th.bg; c.fillRect(0, 0, W, H); caption(T.f, th.text, t - 0.35, undefined); at(seg(t, 0.8, 0.3), () => write(T.themes[i], 102, 690, 36, th.accent, { w: 700 }));
      box(WIN.x - 12, WIN.y - 46, WIN.w + 24, WIN.h + 58, 22, th.line);
      buttons(th.muted);
      clip(WIN.x, WIN.y, WIN.w, WIN.h, 12, () => {
        c.fillStyle = th.surface; c.fillRect(WIN.x, WIN.y, WIN.w, WIN.h); write(T.gal, WIN.x + 50, WIN.y + 82, 32, th.text);
        GAMES.forEach((fn, j) => { const s = 222, x = WIN.x + 50 + j * 259, y = WIN.y + 150; if (j === 1) box(x - 9, y - 9, s + 18, s + 18, 36, th.accent); clip(x, y, s, s, 28, () => game(fn, x, y, s, s, g)); write(T.games[j], x + s / 2, y + s + 52, 27, j === 1 ? th.text : th.muted, { align: 'center', w: 600 }); });
        box(WIN.x + 50, WIN.y + WIN.h - 108, 190, 62, 18, th.accent); icon('check', WIN.x + 145, WIN.y + WIN.h - 76, 38, th.on); box(WIN.x + 262, WIN.y + WIN.h - 108, 62, 62, 18, th.bg); icon('settings', WIN.x + 293, WIN.y + WIN.h - 76, 34, th.text); box(WIN.x + 346, WIN.y + WIN.h - 108, 62, 62, 18, th.bg); icon('palette', WIN.x + 377, WIN.y + WIN.h - 76, 34, th.text);
      });
    };
    if (k < 1) layer(n - 1);
    c.save(); if (k < 1) { c.beginPath(); c.arc(WIN.x + 377, WIN.y + WIN.h - 76, k * 1700, 0, 7); c.clip(); } layer(n); c.restore();
  },
  (t, T) => {
    const k = back(seg(t, 0.25, 0.7)), up = io(seg(t, 0.9, 0.6));
    dot(W / 2, 540 - up * 150, 210 * k, '#fff'); logo(W / 2, 540 - up * 150, k * 0.82, out(seg(t, 0.5, 0.7)));
    lines(['OpenCapture'], W / 2, 742, 116, '#fff', t - 1.15, { align: 'center' });
    at(out(seg(t, 1.6, 0.6)), () => write(T.g, W / 2, 822, 42, '#ffc53d', { align: 'center', w: 600 }));
    at(out(seg(t, 1.9, 0.6)), () => write(T.n, W / 2, 900, 29, '#a8a8a8', { align: 'center', w: 500 }));
  },
];

function frame(t, lang = 'es') {
  c = c || document.querySelector('canvas').getContext('2d');
  c.reset(); c.fillStyle = SCENES[0][1]; c.fillRect(0, 0, W, H);
  let n = SCENES.findLastIndex(([s]) => t >= s);
  const local = t - SCENES[n][0], k = n ? io(seg(local, 0, 0.55)) : 1;
  const draw = (i) => { c.save(); c.fillStyle = SCENES[i][1]; c.fillRect(0, 0, W, H); DRAW[i](t - SCENES[i][0], TEXT[lang], t); c.restore(); };
  if (k < 1) draw(n - 1);
  c.save(); if (k < 1) { c.beginPath(); c.arc(n === 1 ? 1520 : WIN.x + WIN.w / 2, n === 1 ? 605 : 540, k * 1900, 0, 7); c.clip(); }
  draw(n); c.restore();
}
