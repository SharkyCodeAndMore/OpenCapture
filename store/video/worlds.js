// The made-up games of the trailer and the screenshots, in 3D. Everything is modelled here with code:
// nothing comes from a real game. Each world has at(t, shot): it poses everything for the second t, always the same.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const W = 1920, H = 1080;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
export const smooth = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
export const pop = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2);
export const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI, sin = Math.sin, cos = Math.cos;

// ---------- Modelling ----------
const mats = new Map();
const mat = (color, o = {}) => { const k = color + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o })); return mats.get(k); };
const glow = (color, power = 2) => mat(color, { emissive: color, emissiveIntensity: power });
const put = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; return o; };
const box = (w, h, d, m, ...p) => put(new THREE.BoxGeometry(w, h, d), m, ...p);
const cone = (r, h, n, m, ...p) => put(new THREE.ConeGeometry(r, h, n), m, ...p);
const tube = (r1, r2, h, n, m, ...p) => put(new THREE.CylinderGeometry(r1, r2, h, n), m, ...p);
const ball = (r, m, ...p) => put(new THREE.IcosahedronGeometry(r, 2), m, ...p);
const group = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
const bent = (w, h, d, r) => { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, PI / 2); s.absarc(-a, b, r, PI / 2, PI); s.absarc(-a, -b, r, PI, PI * 1.5); s.absarc(a, -b, r, PI * 1.5, PI * 2); const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.02, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -d / 2 + 0.01); return g; };
const soft = (w, h, d, r, m, ...p) => put(bent(w, h, d, r), m, ...p);
// Joins a model into one mesh with its colors, so hundreds of copies cost little.
function bake(model) {
  model.updateMatrixWorld(true);
  const pos = [], nor = [], col = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld), q = g.attributes, c = o.material.color;
    pos.push(...q.position.array); nor.push(...q.normal.array);
    for (let i = 0; i < q.position.count; i++) col.push(c.r, c.g, c.b);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true });
function copies(geo, n, m = painted, shadow = true) { const o = new THREE.InstancedMesh(geo, m, n); o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = shadow; return o; }
const D = new THREE.Object3D();
const place = (o, i, x, y, z, s = 1, rx = 0, ry = 0, rz = 0) => { D.position.set(x, y, z); D.rotation.set(rx, ry, rz); typeof s === 'number' ? D.scale.setScalar(s) : D.scale.set(...s); D.updateMatrix(); o.setMatrixAt(i, D.matrix); o.instanceMatrix.needsUpdate = true; };

function sky(...stops) { // colors from the bottom to the top
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { c: { value: stops.map(([, c]) => new THREE.Color(c)) }, p: { value: stops.map(([p]) => p) } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 c[${stops.length}]; uniform float p[${stops.length}]; void main() { float h = normalize(d).y; vec3 q = c[0]; for (int i = 1; i < ${stops.length}; i++) q = mix(q, c[i], smoothstep(p[i - 1], p[i], h)); gl_FragColor = vec4(q, 1.); }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 24), m); o.renderOrder = -10; o.frustumCulled = false; return o;
}
const disc = (r, color, x, y, z) => { const o = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ color, fog: false })); o.position.set(x, y, z); return o; };
function stars(n, seed, size = 2.4) { const r = random(seed), p = []; for (let i = 0; i < n; i++) { const a = r() * PI * 2, h = r() * 1.4 - 0.25; const v = V(cos(a), h, sin(a)).normalize().multiplyScalar(700); p.push(v.x, v.y, v.z); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size, sizeAttenuation: false, fog: false })); }
function light(scene, { sun = '#fff', power = 3, from = [6, 10, 6], top = '#fff', low = '#888', fill = 1.4, reach = 16 }) {
  scene.add(new THREE.HemisphereLight(top, low, fill));
  const s = new THREE.DirectionalLight(sun, power); s.castShadow = true; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.03;
  Object.assign(s.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 }); s.shadow.camera.updateProjectionMatrix();
  scene.add(s, s.target);
  return (p) => { s.target.position.copy(p); s.position.set(p.x + from[0] * 3, p.y + from[1] * 3, p.z + from[2] * 3); };
}
// Little cubes that fly out: `list` is [second, position, color, how many, force].
function sparks(scene, max = 400) {
  const o = copies(new THREE.BoxGeometry(1, 1, 1), max, new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#fff', emissiveIntensity: 0 }), false), col = new THREE.Color();
  scene.add(o);
  return (t, list, life = 0.7, fall = 9) => {
    let n = 0;
    list.forEach(([t0, p, color, many = 12, force = 4, size = 0.12], q) => {
      const a = t - t0; if (a < 0 || a > life) return;
      const r = random(q * 97 + Math.round(t0 * 100));
      for (let i = 0; i < many && n < max; i++) { const y = r() * 1.6 - 0.4, h = r() * PI * 2, f = force * (0.5 + r() * 0.7); place(o, n, p.x + cos(h) * f * a, p.y + y * f * a - fall * a * a / 2, p.z + sin(h) * f * a, size * (0.6 + r()) * (1 - a / life), a * 8, h, a * 6); o.setColorAt(n++, col.set(color)); }
    });
    for (let i = n; i < max; i++) place(o, i, 0, -999, 0, 0);
    if (o.instanceColor) o.instanceColor.needsUpdate = true;
  };
}

// ---------- The fox ----------
const FUR = '#f28a30', DEEP = '#d96c1e', CREAM = '#fff0d8', NIGHT = '#33202e', BLUE = '#3f8fe0';
export function fox() {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), tail = [], legs = [], ears = [], scarf = [];
  body.add(soft(0.62, 0.56, 1.1, 0.14, FUR), soft(0.46, 0.3, 1.0, 0.1, CREAM, 0, -0.2, 0.09));
  head.add(soft(0.82, 0.68, 0.66, 0.16, FUR), soft(0.42, 0.28, 0.36, 0.1, CREAM, 0, -0.16, 0.44), soft(0.15, 0.11, 0.1, 0.04, NIGHT, 0, -0.06, 0.64), soft(0.2, 0.26, 0.05, 0.06, CREAM, -0.3, -0.16, 0.33), soft(0.2, 0.26, 0.05, 0.06, CREAM, 0.3, -0.16, 0.33));
  const eyes = [-0.21, 0.21].map((x) => { const e = group(soft(0.12, 0.2, 0.04, 0.05, NIGHT), box(0.04, 0.05, 0.05, glow('#ffffff', 0.6), 0.02, 0.05, 0.01)); e.position.set(x, 0.07, 0.335); head.add(e); return e; });
  for (const x of [-0.27, 0.27]) { const e = group(cone(0.21, 0.46, 4, FUR, 0, 0.2, 0, 0, PI / 4), cone(0.12, 0.3, 4, NIGHT, 0, 0.17, 0.075, 0, PI / 4), cone(0.1, 0.2, 4, NIGHT, 0, 0.34, 0, 0, PI / 4)); e.position.set(x, 0.3, -0.05); head.add(e); ears.push(e); }
  head.position.set(0, 0.52, 0.62);
  for (const [x, z] of [[-0.19, 0.38], [0.19, 0.38], [-0.19, -0.38], [0.19, -0.38]]) { const l = group(soft(0.19, 0.36, 0.2, 0.06, FUR, 0, -0.15, 0), soft(0.2, 0.16, 0.24, 0.05, NIGHT, 0, -0.36, 0.02)); l.position.set(x, -0.2, z); body.add(l); legs.push(l); }
  let at = body;
  for (let i = 0; i < 4; i++) { const s = [0.26, 0.36, 0.38, 0.26][i], p = new THREE.Group(); p.position.set(0, i ? 0 : 0.1, i ? -0.24 : -0.5); p.add(soft(s, s, 0.34, 0.09, i === 3 ? CREAM : i === 2 ? FUR : DEEP, 0, 0, -0.14)); at.add(p); tail.push(p); at = p; }
  body.add(soft(0.72, 0.2, 0.5, 0.09, BLUE, 0, 0.27, 0.46, 0.35));
  at = new THREE.Group(); at.position.set(-0.2, 0.32, 0.26); body.add(at);
  for (let i = 0; i < 5; i++) { const p = new THREE.Group(); p.position.z = i ? -0.24 : 0; p.add(box(0.24 + i * 0.015, 0.05, 0.27, i % 2 ? '#3078c4' : BLUE, 0, 0, -0.12)); at.add(p); scarf.push(p); at = p; }
  body.add(head); body.position.y = 0.66; g.add(body);
  // mode: run, air, ride (standing sideways on something) or sit
  g.pose = (t, mode = 'run', fast = 1) => {
    const p = t * 15 * fast, run = mode === 'run', air = mode === 'air';
    legs.forEach((l, i) => { l.rotation.x = run ? sin(p + (i < 2 ? 0 : 2.4) + (i % 2) * 0.5) * 0.95 : air ? (i < 2 ? -0.9 : 0.9) + sin(t * 9 + i) * 0.1 : mode === 'ride' ? (i < 2 ? -0.22 : 0.22) : sin(t * 2) * 0.02; l.position.y = -0.2; });
    body.position.y = 0.66 + (run ? Math.abs(sin(p)) * 0.13 : mode === 'ride' ? -0.06 + sin(t * 7) * 0.02 : sin(t * 3) * 0.015);
    body.rotation.x = run ? sin(p + 0.7) * 0.11 : air ? -0.22 : 0;
    head.rotation.x = run ? -sin(p + 0.7) * 0.1 : air ? 0.12 : sin(t * 1.7) * 0.03;
    head.rotation.z = run || air ? 0 : sin(t * 1.3) * 0.05;
    tail.forEach((q, i) => { q.rotation.x = (i ? 0.12 : 0.35) + sin(p * 0.5 - i * 0.7) * (run ? 0.16 : 0.1); q.rotation.y = sin(t * 5 - i * 0.6) * 0.14; });
    ears.forEach((e, i) => { e.rotation.z = (i ? -1 : 1) * 0.12; e.rotation.x = run ? -0.2 + sin(p + 1) * 0.14 : air ? -0.35 : 0; });
    scarf.forEach((q, i) => { q.rotation.x = (i ? 0 : 0.12) + sin(t * 13 - i * 1.05) * (0.22 + i * 0.04) * (mode === 'sit' ? 0.35 : 1); q.rotation.y = (i ? 0 : 0.25) + sin(t * 8 - i * 0.8) * 0.12; });
    const blink = t % 2.7 < 0.12 ? 0.1 : 1; eyes.forEach((e) => { e.scale.y = blink; });
  };
  return g;
}

// ---------- 1. Woods: the fox runs at dusk ----------
const pine = () => group(tube(0.13, 0.2, 0.9, 6, '#4a2b33', 0, 0.45, 0), cone(1.15, 1.5, 7, '#1f5a5a', 0, 1.35, 0), cone(0.92, 1.35, 7, '#27706a', 0, 2.15, 0, 0, 0.4), cone(0.66, 1.2, 7, '#32877a', 0, 2.95, 0, 0, 0.9));
function woods() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 1600), r = random(5), LONG = 36, N = 5, SPEED = 9;
  scene.fog = new THREE.Fog('#b1507e', 26, 170);
  const dome = sky([-0.2, '#ff9a76'], [0.02, '#f5798a'], [0.16, '#a94a86'], [0.42, '#4b2f73'], [0.8, '#221a4a']), far = new THREE.Group(), night = stars(500, 3);
  far.add(dome, night, disc(62, '#ffe6b0', 120, 118, -560), disc(74, '#ffb48f', 120, 118, -564)); far.children[3].material.transparent = true; far.children[3].material.opacity = 0.28;
  const shine = light(scene, { sun: '#ffd0a0', power: 3.4, from: [4, 7, 5], top: '#c9b2ff', low: '#6a3a5a', fill: 1.9 });
  scene.add(far);
  // Height of the path: a gap, a brick platform and a slime to bounce on.
  const JUMPS = [[10.6, 16, 0, 0, 2.3], [20.4, 23.2, 0, 1.9, 1.5], [27.6, 30.4, 1.9, 0, 0.9], [31.2, 33.4, 0, 0.55, 1.5], [33.4, 36.6, 0.55, 0, 1.9]];
  const path = (x) => { const u = ((x % LONG) + LONG) % LONG; for (const [a, b, h0, h1, up] of JUMPS) { const q = u < a && b > LONG ? u + LONG : u; if (q >= a && q <= b) { const k = (q - a) / (b - a); return [mix(h0, h1, k) + 4 * up * k * (1 - k), true]; } } return [u > 23.2 && u < 27.6 ? 1.9 : 0, false]; };
  const land = new THREE.Group(), trees = copies(bake(pine()), 460), tufts = copies(bake(group(cone(0.05, 0.5, 3, '#8ad08a', 0, 0.2, 0, 0.2), cone(0.05, 0.42, 3, '#6fc07a', 0.1, 0.18, 0, 0, 0, -0.35), cone(0.05, 0.38, 3, '#6fc07a', -0.1, 0.16, 0.04, 0, 0, 0.35))), 900, painted, false);
  const flowers = copies(bake(group(tube(0.02, 0.02, 0.35, 4, '#4f9a62', 0, 0.17, 0), put(new THREE.OctahedronGeometry(0.11), '#ffd0e0', 0, 0.38, 0))), 260, painted, false);
  let nt = 0, ng = 0, nf = 0;
  const gems = [], slimes = [];
  for (let c = -1; c < N; c++) {
    const X = c * LONG;
    for (const [a, b] of [[-0.6, 12], [14.9, 35.4]]) {
      const w = b - a, m = X + (a + b) / 2;
      land.add(box(w, 0.5, 13, '#57b36a', m, -0.25, -1.5), box(w - 0.3, 0.16, 12.8, '#7fd07c', m, 0.0, -1.5), box(w - 0.5, 3.6, 12.4, '#7a4650', m, -2.2, -1.5), box(w - 2.6, 3.2, 10.6, '#5c3346', m, -5.2, -1.5), box(w - 6, 3, 8, '#472a40', m, -8, -1.5));
      for (let i = 0; i < w * 0.9; i++) land.add(box(0.5 + r() * 0.8, 0.3 + r() * 0.3, 0.3, r() < 0.5 ? '#945a5c' : '#683a49', X + a + 0.6 + r() * (w - 1.4), -0.9 - r() * 2.5, 4.72));
      for (let i = 0; i < w * 0.8; i++) { const z = r() < 0.75 ? -3 - r() * 4.6 : 3.4 + r() * 1.2; place(trees, nt++, X + a + 1 + r() * (w - 2), 0, z, z > 0 ? 0.3 + r() * 0.15 : 0.75 + r() * 0.75, 0, r() * 6); }
      for (let i = 0; i < w * 4; i++) { const z = r() * 11.5 - 7; if (Math.abs(z) > 0.9) place(tufts, ng++, X + a + 0.4 + r() * (w - 0.8), 0.05, z, 0.8 + r() * 0.9, 0, r() * 6); }
      for (let i = 0; i < w * 1.1; i++) { const z = r() * 10 - 6; if (Math.abs(z) > 1.1) place(flowers, nf++, X + a + 0.5 + r() * (w - 1), 0.05, z, 0.8 + r() * 0.6, 0, r() * 6); }
    }
    for (let i = 0; i < 4; i++) land.add(soft(1.12, 0.8, 2.4, 0.08, i % 2 ? '#c77f5a' : '#b56a4e', X + 23.3 + i * 1.18, 1.5, 0), box(1.12, 0.14, 2.42, '#eab27a', X + 23.3 + i * 1.18, 1.86, 0));
    for (const [a, n, s] of [[2.5, 4, 1.5], [11.4, 4, 1.1], [23.6, 4, 1.15], [17, 2, 1.4]]) for (let i = 0; i < n; i++) { const x = X + a + i * s; gems.push({ x, y: path(x)[0] + 0.85 }); }
    slimes.push(X + 33.4);
  }
  trees.count = nt; tufts.count = ng; flowers.count = nf;
  scene.add(land, trees, tufts, flowers);
  // Hills and mountains, that hardly move
  const hills = new THREE.Group(); for (const [n, z, h, color, y] of [[26, -48, 17, '#6b2f63', -18], [20, -95, 38, '#5a2a63', -26], [16, -165, 74, '#7d3a70', -34]]) for (let i = 0; i < n; i++) hills.add(cone(h * (0.75 + r() * 0.5), h * (1.1 + r() * 0.7), 5, color, (i - n / 2) * h * 0.95 + r() * 6, y + h * 0.3, z - r() * 14, 0, r() * 6));
  hills.children.forEach((o) => { o.castShadow = o.receiveShadow = false; }); scene.add(hills);
  const gem = new THREE.OctahedronGeometry(0.3), gemM = new THREE.MeshStandardMaterial({ color: '#7ff5e0', emissive: '#2fd8c4', emissiveIntensity: 1.1, roughness: 0.15, flatShading: true }), jewels = copies(gem, gems.length, gemM); scene.add(jewels);
  const goo = slimes.map((x) => { const s = group(put(new THREE.SphereGeometry(0.62, 18, 12, 0, PI * 2, 0, PI / 2), new THREE.MeshStandardMaterial({ color: '#a05ce0', roughness: 0.25 })), soft(0.13, 0.24, 0.06, 0.05, NIGHT, -0.18, 0.3, 0.52), soft(0.13, 0.24, 0.06, 0.05, NIGHT, 0.18, 0.3, 0.52)); s.position.set(x, 0, 0); s.rotation.y = -0.7; scene.add(s); return s; });
  const flies = copies(new THREE.SphereGeometry(0.05, 6, 5), 90, glow('#ffe9a0', 3), false); scene.add(flies);
  const hero = fox(), spray = sparks(scene); hero.rotation.y = PI / 2; scene.add(hero);
  const events = [...gems.map((g) => [g.x / SPEED, V(g.x, g.y, 0), '#8ffbe8', 9, 3.4, 0.11]), ...slimes.map((x) => [x / SPEED, V(x, 0.4, 0), '#b77af0', 18, 5, 0.17])];
  for (let c = -1; c < N; c++) for (const x of [16, 23.2, 30.4, 36.6]) events.push([(c * LONG + x) / SPEED, V(c * LONG + x, path(x)[0] + 0.1, 0), '#d8e8b0', 10, 2.4, 0.12]);
  const SHOTS = {
    side: (x, y, k) => [[x + mix(3.2, 4.6, k), 2.1 + y * 0.35, mix(8.6, 7.4, k)], [x + 1.7, 1.25 + y * 0.45, 0], 40],
    chase: (x, y, k) => [[x - mix(4.4, 3.6, k), 2.0 + y * 0.6, mix(1.8, 0.9, k)], [x + 4.2, 1.0 + y * 0.5, -0.2], 52],
    front: (x, y, k) => [[x + mix(5.4, 4.4, k), 0.75 + y * 0.3, mix(3.2, 2.4, k)], [x - 0.4, 0.95 + y * 0.55, -0.4], 40],
    wide: (x, y, k) => [[x + mix(-9, 3, k), mix(2.4, 5.2, k), mix(12, 17, k)], [x + 2.5, 2.7, -4], 42],
    under: (x, y, k) => [[x + mix(3.9, 3.1, k), 4.1, 13.2], [x + 0.2, 4.0, 0], 40], // the fox at the bottom, with room for a title over it
    flat: (x) => [[x + 1.6, 2.9, 13.2], [x + 2.2, 2.3, 0], 36],
  };
  return { scene, cam, bloom: 0.16, at(t, { shot = 'side', from = 0, k = 0 } = {}) {
    const s = from + t, x = s * SPEED, [y, air] = path(x);
    hero.position.set(x, y, 0); hero.pose(s, air ? 'air' : 'run'); hero.rotation.z = air ? clamp((path(x + 0.3)[0] - y) * 0.7, -0.5, 0.45) : 0;
    gems.forEach((g, i) => place(jewels, i, g.x, g.y + sin(s * 3 + i) * 0.06, 0, x > g.x - 0.15 ? 0 : 1, 0, s * 3 + i * 0.4));
    goo.forEach((o, i) => { const a = s - slimes[i] / SPEED, w = a > 0 ? Math.exp(-a * 5) * cos(a * 22) * 0.6 : sin(s * 6) * 0.08; o.scale.set(1 + w * 0.5, 1 - w, 1 + w * 0.5); });
    for (let i = 0; i < 90; i++) { const q = i * 1.77; place(flies, i, x - 12 + ((i * 7.3) % 30), 0.6 + ((i * 0.37) % 3) + sin(s * 1.2 + q) * 0.4, -6 + ((i * 1.13) % 9) + cos(s + q) * 0.5, 0.5 + 0.5 * sin(s * 4 + q)); }
    spray(s, events); shine(V(x + 2, 0, 0));
    const [p, a, fov] = SHOTS[shot](x, y, k); cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(...p); cam.lookAt(...a); far.position.copy(cam.position); hills.position.x = x * 0.86;
    return { gems: gems.filter((g) => g.x > 0 && x > g.x).length };
  } };
}

// ---------- 2. Neon: a race at night ----------
function neon() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, W / H, 0.1, 1600), r = random(9), SPEED = 62, LONG = 160;
  scene.fog = new THREE.Fog('#4a1566', 60, 330);
  const far = new THREE.Group(); far.add(sky([-0.1, '#ff5d8f'], [0.05, '#c23a9a'], [0.2, '#5a1f86'], [0.5, '#1d1147'], [0.9, '#0b0824']), stars(700, 8, 2.2));
  const sun = new THREE.Mesh(new THREE.CircleGeometry(120, 80), new THREE.ShaderMaterial({ transparent: true, fog: false, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main() { float h = u.y, s = fract(h * 13.); if (h < .56 && s < mix(.62, .1, h / .56)) discard; gl_FragColor = vec4(mix(vec3(1., .18, .42), vec3(1.25, .85, .32), h), 1.); }' })); sun.position.set(0, 92, -640); far.add(sun); scene.add(far);
  const shine = light(scene, { sun: '#ff9ad0', power: 1.8, from: [-3, 6, -6], top: '#8a6aff', low: '#ff4a9a', fill: 1.5, reach: 14 });
  const road = new THREE.Group(); road.add(box(17, 0.2, 700, mat('#1c1636', { roughness: 0.5 }), 0, -0.1, -250));
  for (const x of [-8.3, 8.3]) road.add(box(0.28, 0.24, 700, glow('#35e6ff', 2.2), x, 0.05, -250));
  scene.add(road);
  const dashes = copies(new THREE.BoxGeometry(0.3, 0.04, 5), 120, glow('#ffd257', 1.4), false); scene.add(dashes);
  // Hills drawn with lines, the same every LONG so they can repeat
  const hill = new THREE.Group(), bump = (x, z) => { const a = (z / LONG) * PI * 2, d = clamp((Math.abs(x) - 13) / 34); return d * d * (17 + 9 * sin(a * 3 + x * 0.2) + 7 * sin(a * 7 + x * 0.55) + 5 * cos(a * 11 - x)); };
  for (const side of [-1, 1]) {
    const g = new THREE.PlaneGeometry(84, LONG * 3, 14, 96); g.rotateX(-PI / 2); g.translate(side * 53, 0, -LONG); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, bump(p.getX(i), p.getZ(i)) - 0.15); g.computeVertexNormals();
    const lines = [], at = (i, j) => { const q = j * 15 + i; return [p.getX(q), p.getY(q) + 0.06, p.getZ(q)]; }; for (let j = 0; j <= 96; j++) for (let i = 0; i <= 14; i++) { if (i < 14) lines.push(...at(i, j), ...at(i + 1, j)); if (j < 96) lines.push(...at(i, j), ...at(i, j + 1)); }
    const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); hill.add(new THREE.Mesh(g, mat('#1a0f3a')), new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#ff4fd0' })));
  }
  scene.add(hill);
  const arch = (color) => { const m = glow(color, 2.6); return group(box(0.4, 9, 0.4, m, -10, 4.5, 0), box(0.4, 9, 0.4, m, 10, 4.5, 0), box(20.4, 0.4, 0.4, m, 0, 9, 0), box(0.2, 7.6, 0.2, m, -9.2, 3.8, 0), box(0.2, 7.6, 0.2, m, 9.2, 3.8, 0)); };
  const arches = ['#ff4fd0', '#35e6ff', '#ffd257', '#8f6bff'].map((c) => { const a = arch(c); scene.add(a); return a; });
  const leaf = []; for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2; leaf.push(box(0.5, 0.08, 2.4, '#1fae9a', sin(a) * 1.1, 6.3, cos(a) * 1.1, 0.4, a)); }
  const palms = copies(bake(group(tube(0.14, 0.26, 6.3, 6, '#5a2f6a', 0, 3.15, 0), ...leaf)), 36); scene.add(palms);
  const car = (paint, trim) => { const g = group(soft(2.1, 0.42, 4.2, 0.16, mat(paint, { roughness: 0.25, metalness: 0.3 }), 0, 0.55, 0), soft(1.9, 0.3, 1.7, 0.12, mat(paint, { roughness: 0.25, metalness: 0.3 }), 0, 0.82, -0.9), soft(1.7, 0.46, 1.2, 0.14, '#191430', 0, 0.95, 0.2), box(2.0, 0.09, 0.1, glow(trim, 4), 0, 0.68, 2.12), box(2.2, 0.08, 0.5, paint, 0, 1.36, 1.85), box(0.1, 0.5, 0.3, '#191430', -0.8, 1.1, 1.85), box(0.1, 0.5, 0.3, '#191430', 0.8, 1.1, 1.85), box(2.1, 0.06, 3.9, glow(trim, 1.6), 0, 0.27, 0)); g.wheels = []; for (const x of [-1, 1]) for (const z of [-1.35, 1.35]) { const w = group(tube(0.42, 0.42, 0.36, 14, '#120e22', 0, 0, 0, 0, 0, PI / 2), tube(0.22, 0.22, 0.4, 6, glow(trim, 1.4), 0, 0, 0, 0, 0, PI / 2)); w.position.set(x, 0.42, z); g.add(w); g.wheels.push(w); } return g; };
  const mine = car('#ff5a36', '#ff3b6b'), pilot = fox(); pilot.scale.setScalar(0.72); pilot.position.set(0, 0.62, 0.25); pilot.rotation.y = PI; mine.add(pilot);
  const rivals = [['#2bd4c0', '#35e6ff', -6.3, 24.7], ['#8f6bff', '#c9a8ff', 6.3, 55.7]].map(([a, b, x, z]) => { const c = car(a, b); c.x = x; c.z0 = z; scene.add(c); return c; });
  const streaks = copies(new THREE.BoxGeometry(0.05, 0.05, 7), 70, glow('#bff4ff', 1.6), false), spray = sparks(scene, 260); scene.add(mine, streaks);
  const lamp = new THREE.PointLight('#ff5aa0', 14, 12); scene.add(lamp);
  return { scene, cam, bloom: 0.5, at(t, { shot = 'chase', from = 0, k = 0, drop = 0 } = {}) {
    const s = from + t, run = s * SPEED, x = sin(s * 1.5) * 2.3, turn = cos(s * 1.5) * 0.8;
    mine.position.set(x, sin(s * 31) * 0.015, 0); mine.rotation.set(0, -turn * 0.13, turn * 0.05); pilot.pose(s, 'sit'); mine.wheels.forEach((w) => { w.rotation.x = -run; });
    for (let i = 0; i < 120; i++) place(dashes, i, i % 2 ? 2.8 : -2.8, 0.02, 30 - ((Math.floor(i / 2) * 12 - run) % 720 + 720) % 720 * 1);
    hill.position.z = run % LONG;
    arches.forEach((a, i) => { a.position.z = 24 - (((i * 60 - run) % 240) + 240) % 240; });
    for (let i = 0; i < 36; i++) { const side = i % 2 ? 1 : -1; place(palms, i, side * (12 + (i % 3)), 0, 24 - (((Math.floor(i / 2) * 18 - run) % 324) + 324) % 324, 1 + (i % 4) * 0.1, 0, i * 1.7); }
    rivals.forEach((c, i) => { const z = -84 + ((s * 13 + c.z0) % 110); c.position.set(c.x + sin(s * 1.1 + i * 2) * 0.3, 0, z); c.rotation.y = -cos(s * 1.1 + i * 2) * 0.02; // they keep to their own lanes, so nobody touches
      c.wheels.forEach((w) => { w.rotation.x = -run; }); });
    for (let i = 0; i < 70; i++) { const a = i * 2.4, d = 9 + (i % 5) * 2.4; place(streaks, i, cos(a) * d, 1 + Math.abs(sin(a)) * d * 0.8, 14 - (((i * 23 - run * 1.6) % 190) + 190) % 190); }
    const ev = []; for (let i = -8; i <= 0; i++) { const q = Math.floor(s * 16) / 16 + i / 16; ev.push([q, V(x + (i % 2 ? -0.9 : 0.9), 0.35, 2.2 + (s - q) * 14), i % 3 ? '#ffb03a' : '#ff5a9a', 3, 2.2, 0.1]); } spray(s, ev, 0.45, 5);
    lamp.position.set(x, 1, 4); shine(V(x, 0, -2));
    const q = { chase: [[x * 0.55, mix(2.7, 2.1, k), mix(8.6, 6.4, k)], [x * 0.9, 1.35, -6], 62], low: [[x + mix(3.7, 2.6, k), 0.7, mix(4.6, 3.4, k)], [x - 0.8, 1.05, -3.4], 58], front: [[x - mix(4.6, 3.2, k), 1.0, -mix(6.4, 4.4, k)], [x, 1.0, 0.4], 48] }[shot];
    cam.fov = q[2]; cam.updateProjectionMatrix(); cam.position.set(...q[0]); cam.position.x += sin(s * 47) * 0.012; cam.position.y += sin(s * 53) * 0.012; cam.lookAt(q[1][0], q[1][1] - drop, q[1][2]); cam.rotateZ(turn * 0.05); far.position.set(cam.position.x, 0, cam.position.z);
    return { speed: Math.round(284 + sin(s * 2.1) * 14 + k * 22) };
  } };
}

// ---------- 3. Orbit: among asteroids ----------
function orbit() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 1600), r = random(21), SPEED = 30, BOOM = 1;
  const far = new THREE.Group(); far.add(sky([-1, '#1a1050'], [-0.3, '#13235e'], [0.1, '#0c3a6b'], [0.45, '#0d1c4d'], [1, '#090b26']), stars(1600, 4, 2.6)); scene.add(far); scene.fog = new THREE.Fog('#0f2a5c', 90, 260);
  const shine = light(scene, { sun: '#ffe2b8', power: 3.6, from: [7, 5, 4], top: '#5f8dff', low: '#4a2a8a', fill: 1.3, reach: 12 });
  const rock = (seed) => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, q = random(seed), memo = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join(); if (!memo.has(k)) memo.set(k, 0.75 + q() * 0.45); const s = memo.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); } g.computeVertexNormals(); return g; };
  const planet = new THREE.Group(), globe = new THREE.IcosahedronGeometry(70, 5), gp = globe.attributes.position, gc = [], c1 = new THREE.Color(); for (let i = 0; i < gp.count; i += 3) { const y = (gp.getY(i) + gp.getY(i + 1) + gp.getY(i + 2)) / 3 / 70, w = sin(y * 11 + sin(gp.getX(i) * 0.05) * 0.5); c1.set(w > 0.45 ? '#ffd98a' : w > -0.2 ? '#f7a55a' : '#e8784a'); for (let j = 0; j < 3; j++) gc.push(c1.r, c1.g, c1.b); } globe.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  const pm = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, fog: false }); planet.add(new THREE.Mesh(globe, pm)); [[92, 112, '#f8e6c0'], [115, 124, '#c99a8a'], [127, 142, '#e8cfae']].forEach(([a, b, c]) => { const o = new THREE.Mesh(new THREE.RingGeometry(a, b, 96), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, fog: false, roughness: 1 })); o.rotation.x = PI / 2; planet.add(o); }); planet.position.set(105, 34, -330); planet.rotation.set(0.42, 0, -0.34); far.add(planet);
  const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(17, 2), mat('#9fb8e8', { fog: false })); moon.position.set(-150, 62, -300); far.add(moon);
  const N = 90, rocks = [1, 2, 3].map((i) => { const o = copies(rock(i), N / 3, mat(['#8d7aa8', '#6f7fb0', '#a87d8d'][i - 1])); scene.add(o); return o; });
  const spots = Array.from({ length: N }, () => { const a = r() * PI * 2, d = 7 + r() * 26; return { x: cos(a) * d, y: sin(a) * d * 0.7, z: r() * 200, s: 0.5 + r() * 2.3, w: r() * 2 - 1 }; });
  const hull = mat('#f3f5ff', { roughness: 0.35 }), red = mat('#ff5a4a', { roughness: 0.4 }), ship = group(cone(0.62, 2.6, 8, hull, 0, 0, -1.7, -PI / 2), tube(0.62, 0.8, 2.2, 8, hull, 0, 0, 0.7, -PI / 2), tube(0.8, 0.6, 0.6, 8, '#3a4470', 0, 0, 2.05, -PI / 2), box(5.2, 0.12, 1.3, red, 0, -0.1, 1), box(3.6, 0.13, 0.5, hull, 0, -0.09, 0.4), box(0.12, 1.2, 1, red, 0, 0.8, 1.3, -0.3));
  for (const x of [-2.6, 2.6]) ship.add(tube(0.16, 0.16, 1.9, 6, '#3a4470', x, -0.08, 0.7, PI / 2), box(0.1, 0.1, 0.3, glow('#7ff5ff', 3), x, -0.08, -0.3));
  const pilot = fox(); pilot.scale.setScalar(0.58); pilot.position.set(0, 0.12, 0.2); pilot.rotation.y = PI; ship.add(pilot, put(new THREE.SphereGeometry(0.86, 20, 14, 0, PI * 2, 0, PI * 0.55), new THREE.MeshStandardMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.22, roughness: 0.05 }), 0, 0.42, 0.05));
  const flame = group(cone(0.5, 2.6, 8, glow('#ffb03a', 4), 0, 0, 1.3, PI / 2), cone(0.28, 1.8, 8, glow('#fff0b0', 5), 0, 0, 0.9, PI / 2)); flame.position.z = 2.3; flame.children.forEach((o) => { o.castShadow = false; }); ship.add(flame);
  const shots = copies(new THREE.BoxGeometry(0.12, 0.12, 2.2), 24, glow('#7ff5ff', 5), false), dust = copies(new THREE.BoxGeometry(0.05, 0.05, 1.4), 160, glow('#cfe4ff', 0.9), false), big = put(rock(8), '#a87d8d'), spray = sparks(scene, 400), flash = new THREE.PointLight('#ffb060', 0, 60);
  scene.add(ship, shots, dust, big, flash);
  return { scene, cam, bloom: 0.42, boom: BOOM, at(t, { shot = 'chase', from = 0, k = 0 } = {}) {
    const s = from + t, run = s * SPEED, x = sin(s * 1.35) * 2.4, y = sin(s * 1.9) * 1.1, roll = -cos(s * 1.35) * 0.5; ship.position.set(x, y, 0); ship.rotation.set(-cos(s * 1.9) * 0.12, roll * 0.35, roll); pilot.pose(s, 'sit'); flame.scale.set(1, 1, 0.85 + sin(s * 60) * 0.2);
    spots.forEach((o, i) => place(rocks[i % 3], Math.floor(i / 3), o.x, o.y, 20 - (((o.z - run) % 200) + 200) % 200, o.s, s * o.w, s * o.w * 0.7, i));
    for (let i = 0; i < 160; i++) place(dust, i, ((i * 7.7) % 40) - 20, ((i * 5.3) % 24) - 12, 12 - (((i * 3.1 - run * 1.4) % 120) + 120) % 120);
    const hit = V(-1.2, 1.4, -26), a = t - BOOM; big.visible = a < 0; big.position.set(hit.x, hit.y, hit.z - (BOOM - t) * 9); big.scale.setScalar(3.4); big.rotation.set(s * 0.6, s * 0.4, 0);
    for (let i = 0; i < 24; i++) { const q = t - Math.floor(i / 2) * 0.12 + 0.05, z = -q * 85; q > 0 && z > -30 && Math.floor(i / 2) * 0.12 < BOOM - 0.2 ? place(shots, i, mix(x + (i % 2 ? 2.6 : -2.6), hit.x, clamp(-z / 26)), mix(y, hit.y, clamp(-z / 26)), z) : place(shots, i, 0, -999, 0, 0); }
    spray(t, [[BOOM, hit, '#ffb03a', 130, 15, 0.7], [BOOM, hit, '#fff0b0', 70, 9, 0.6], [BOOM + 0.04, hit, '#a87d8d', 110, 20, 0.9]], 1.3, 0); flash.position.copy(hit); flash.intensity = a > 0 ? 9000 * Math.exp(-a * 5) : 0; shine(V(x, y, 0));
    const shake = a > 0 ? Math.exp(-a * 5) * 0.22 : 0, q = { chase: [[x * 0.5 + mix(1.4, -0.6, k), y * 0.5 + mix(2.6, 2.0, k), mix(9.5, 7.6, k)], [x * 0.7, y * 0.7 + 0.7, -9], 54], side: [[x + mix(6.4, 5, k), y + 1.3, -mix(3.8, 2.4, k)], [x, y + 0.2, 0.3], 46] }[shot];
    cam.fov = q[2]; cam.updateProjectionMatrix(); cam.position.set(q[0][0] + sin(s * 71) * shake, q[0][1] + sin(s * 83) * shake, q[0][2]); cam.lookAt(...q[1]); cam.rotateZ(roll * 0.12); far.position.copy(cam.position);
    return { score: 12400 + Math.floor(s * 7) * 50 + (a > 0 ? 2500 : 0) };
  } };
}

// ---------- 4. Snow: down the mountain ----------
function snow() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(48, W / H, 0.1, 1600), r = random(31), SPEED = 19, LONG = 500, RAMP = 62;
  scene.fog = new THREE.Fog('#bfe3f7', 45, 260);
  const far = new THREE.Group(); far.add(sky([-0.2, '#ffe3cf'], [0.03, '#ffd3cf'], [0.18, '#a9dcf5'], [0.55, '#4aa3e0'], [1, '#2b74c0']), disc(34, '#fff8dc', -150, 120, -560)); scene.add(far);
  const shine = light(scene, { sun: '#fff0d8', power: 3.3, from: [-6, 6, 3], top: '#bfe6ff', low: '#a9b6ea', fill: 1.8, reach: 18 });
  const line = (z) => sin(z * 0.055) * 7, ground = (x, z) => z * 0.3 + sin(x * 0.21 + z * 0.06) * 0.7 + sin(z * 0.13) * 0.5 + Math.max(0, Math.abs(x - line(z)) - 9) ** 1.35 * 0.16; // z goes from 0 to minus: downhill
  const g = new THREE.PlaneGeometry(120, LONG, 90, 330); g.rotateX(-PI / 2); g.translate(0, 0, -LONG / 2 + 40); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)) + (r() - 0.5) * 0.16); g.computeVertexNormals(); const hill = new THREE.Mesh(g, mat('#f4faff', { roughness: 0.75 })); hill.receiveShadow = true; scene.add(hill);
  const tree = bake(group(tube(0.16, 0.22, 0.9, 6, '#6a4436', 0, 0.45, 0), cone(1.2, 1.5, 7, '#2a7a72', 0, 1.35, 0), cone(1.0, 0.8, 7, '#ffffff', 0, 1.86, 0), cone(0.95, 1.35, 7, '#338a7e', 0, 2.2, 0, 0, 0.4), cone(0.74, 0.7, 7, '#ffffff', 0, 2.7, 0, 0, 0.4), cone(0.66, 1.2, 7, '#3f9c8c', 0, 3.0, 0, 0, 0.9), cone(0.5, 0.75, 7, '#ffffff', 0, 3.4, 0, 0, 0.9)));
  const trees = copies(tree, 520); for (let i = 0; i < 520; i++) { const z = 30 - r() * 460, side = r() < 0.5 ? -1 : 1, x = line(z) + side * (8 + r() ** 1.5 * 38); place(trees, i, x, ground(x, z) - 0.2, z, 0.9 + r() * 1.1, 0, r() * 6); } scene.add(trees);
  for (let i = 0; i < 24; i++) { const x = (i - 12) * 46, h = 70 + r() * 90; const a = cone(h * 0.7, h, 5, mat('#8fb6e0', { fog: false }), x, -40, -430 - r() * 70, 0, r() * 6), b = cone(h * 0.29, h * 0.42, 5, mat('#ffffff', { fog: false }), x, -40 + h * 0.297, a.position.z, 0, a.rotation.y); a.castShadow = b.castShadow = false; far.add(a, b); }
  const flags = []; for (let i = 0; i < 40; i++) { const z = -12 - i * 11, side = i % 2 ? 1 : -1, x = line(z) + side * 3.6, y = ground(x, z), color = i % 2 ? '#ff5a4a' : '#3f8fe0', f = group(tube(0.05, 0.05, 2.1, 6, '#ffffff', 0, 1.05, 0), box(0.95, 0.6, 0.05, color, side * 0.5, 1.75, 0)); f.position.set(x, y, z); scene.add(f); flags.push(f); }
  const jumps = [0, 1, 2, 3].map((i) => RAMP + i * 95), rampAt = (d) => jumps.find((j) => d >= j && d < j + 25);
  for (const j of jumps) { const z = -j, x = line(z), q = group(box(4.4, 0.5, 4.6, '#ffffff', 0, 0.35, 1.4, 0.3), box(4.6, 0.14, 0.5, glow('#ff8a3a', 0.6), 0, 1.12, -0.75, 0.3)); q.position.set(x, ground(x, z) - 0.1, z); scene.add(q); }
  const rider = new THREE.Group(), hero = fox(), board = group(soft(0.62, 2.5, 0.09, 0.3, '#ff4f6d', 0, 0.06, 0, PI / 2), soft(0.4, 1.4, 0.1, 0.15, '#ffd257', 0, 0.065, 0, PI / 2)); hero.position.y = 0.1; rider.add(hero, board); scene.add(rider);
  const cloud = copies(new THREE.IcosahedronGeometry(1, 0), 300, mat('#ffffff', { emissive: '#cfe8ff', emissiveIntensity: 0.4 }), false), flakes = copies(new THREE.IcosahedronGeometry(0.035, 0), 320, glow('#ffffff', 0.5), false); scene.add(cloud, flakes);
  const where = (s) => { const d = s * SPEED, z = -d, x = line(z), j = rampAt(d), u = j === undefined ? -1 : (d - j) / 25, base = ground(x, z); if (u < 0) return { x, y: base, z, u }; const y0 = ground(line(-j), -j) + 1.1, y1 = ground(line(-j - 25), -j - 25); return { x, y: mix(y0, y1, u) + 4 * 2.7 * u * (1 - u), z, u }; };
  return { scene, cam, bloom: 0.1, ramp: RAMP / SPEED, at(t, { shot = 'chase', from = 0, k = 0 } = {}) {
    const s = from + t, a = where(s), b = where(s + 0.05), turn = Math.atan2(-(b.x - a.x), -(b.z - a.z)), lean = -cos(a.z * 0.055) * 0.35, fly = a.u >= 0;
    rider.position.set(a.x, a.y, a.z); rider.rotation.set(0, 0, 0); rider.rotateY(turn + PI); rider.rotateX(fly ? mix(-0.45, 0.35, a.u) : 0.29); if (fly) rider.rotateY(smooth(a.u) * PI * 2); rider.rotateZ(fly ? sin(a.u * PI) * 0.5 : -lean); hero.pose(s, 'ride'); hero.rotation.y = 0;
    for (let i = 0; i < 300; i++) { const q = Math.floor(s * 110) / 110 - i / 110, age = s - q, w = where(q), rr = random(Math.round(q * 110) + 9), h = rr(); if (w.u >= 0 || q < 0 || age > 1.1) { place(cloud, i, 0, -999, 0, 0); continue; } const land = jumps.some((j) => { const e = (j + 25) / SPEED; return q > e && q < e + 0.14; }) ? 1.5 : 1; if (w.z > a.z + 3.2) { place(cloud, i, 0, -999, 0, 0); continue; } place(cloud, i, w.x + (rr() - 0.5 + Math.sign(lean) * 0.9) * (0.4 + age * 3.4 * land), w.y + 0.1 + (h * 3.2 * land) * age - 3.6 * age * age, w.z + (rr() - 0.5) * 0.9, (0.09 + rr() * 0.17) * land * (1 - age / 1.1), q * 9, h * 6); }
    for (let i = 0; i < 320; i++) place(flakes, i, a.x - 14 + ((i * 7.3 + sin(s + i) * 0.6 + 40) % 28), a.y + 11 - ((i * 3.7 + s * 2.4) % 14), a.z - 24 + ((i * 5.9 + s * 6) % 36), 1);
    shine(V(a.x, a.y, a.z - 5)); const m = where(s - 0.12), gy = Math.max(ground(a.x, a.z), a.y - 2);
    const q = { chase: [[m.x * 0.9 + 1.2, gy + mix(3.2, 2.5, k), a.z + mix(7.6, 6, k)], [a.x, mix(gy, a.y, 0.6) + 0.5, a.z - 5], 52], side: [[a.x + mix(7, 5.4, k), gy + mix(1.5, 0.7, k), a.z - mix(5.5, 4, k)], [a.x, a.y + 0.8, a.z], 46], low: [[a.x - 2.6, ground(a.x - 2.6, a.z - 5) + 0.7, a.z - mix(6, 5, k)], [a.x, a.y + 0.9, a.z], 50] }[shot];
    cam.fov = q[2]; cam.updateProjectionMatrix(); cam.position.set(...q[0]); cam.position.y = Math.max(cam.position.y, ground(cam.position.x, cam.position.z) + 0.6); cam.lookAt(...q[1]); far.position.copy(cam.position); far.position.y -= 20;
    return { fly, spin: fly ? a.u : 0, land: jumps.reduce((n, j) => { const e = s - (j + 25) / SPEED; return e > 0 && e < 1.2 ? e : n; }, -1) };
  } };
}

// ---------- 5. The desk: console, capture card and monitor ----------
function desk() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, W / H, 0.02, 100);
  scene.background = new THREE.Color('#171029'); scene.fog = new THREE.Fog('#171029', 9, 26);
  const shine = light(scene, { sun: '#ffcf9a', power: 2.3, from: [-4, 7, 5], top: '#9a8af0', low: '#4a2a58', fill: 1.5, reach: 7 });
  const lampL = new THREE.PointLight('#ffb46a', 26, 9), glowL = new THREE.PointLight('#c77dff', 0, 9), back = new THREE.PointLight('#5a7dff', 22, 14); lampL.position.set(-3.5, 2.2, -0.2); glowL.position.set(1.7, 1.6, 0.9); back.position.set(3.8, 3, -1.8); scene.add(lampL, glowL, back);
  scene.add(soft(9.4, 0.24, 4.2, 0.1, mat('#8a5236', { roughness: 0.55 }), 0, -0.12, 0), box(30, 14, 0.3, '#2c2050', 0, 2, -3.2), soft(5.4, 0.03, 2.1, 0.14, '#3c2f66', 1.2, 0.012, 0.75));
  for (let i = 0; i < 9; i++) scene.add(box(9.36, 0.004, 0.02, '#74432c', 0, 0.002, -1.9 + i * 0.47));
  scene.children.forEach((o) => { if (o.geometry && o.geometry.type === 'ExtrudeGeometry') { const b = o.geometry; b.computeBoundingBox(); } });
  // The console, in its dock: our own design
  const con = new THREE.Group(), gray = '#4d5878', dark = '#242a40', screens = [];
  const glass = (w, h, z) => { const tex = new THREE.CanvasTexture(document.createElement('canvas')); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); m.position.z = z; screens.push(m); return m; };
  con.add(soft(1.78, 0.86, 0.13, 0.2, '#efe6da', 0, -0.03, 0), soft(1.14, 0.69, 0.02, 0.05, '#1a1d2b', 0, 0.02, 0.066), box(0.24, 0.022, 0.02, '#c9bdb0', -0.7, -0.33, 0.07), box(0.24, 0.022, 0.02, '#c9bdb0', -0.7, -0.28, 0.07), tube(0.075, 0.085, 0.07, 18, dark, -0.72, 0.17, 0.08, PI / 2), tube(0.075, 0.085, 0.07, 18, dark, 0.72, -0.16, 0.08, PI / 2), box(0.17, 0.05, 0.03, dark, -0.72, -0.12, 0.07), box(0.05, 0.17, 0.03, dark, -0.72, -0.12, 0.07));
  for (const [a, b] of [[0, 0.075], [0, -0.075], [0.075, 0], [-0.075, 0]]) con.add(tube(0.032, 0.032, 0.04, 14, ['#ff7a4a', '#35c7b8', '#ffd257', '#8f6bff'][Math.round((a + 2 * b) / 0.075 + 2) % 4], 0.72 + a, 0.17 + b, 0.07, PI / 2));
  const small = glass(1.04, 0.585, 0.078); small.position.y = 0.02; con.add(small); con.position.set(-2.35, 0.62, 0.35); con.rotation.set(-0.1, 0.3, 0);
  const dock = group(soft(1.5, 0.42, 0.42, 0.09, gray, 0, 0.21, 0), soft(1.24, 0.1, 0.18, 0.03, '#171a28', 0, 0.42, 0), box(0.05, 0.05, 0.02, glow('#7ff5a0', 2.4), 0.6, 0.12, 0.22)); dock.position.set(-2.35, 0, 0.3); dock.rotation.y = 0.3; scene.add(con, dock);
  const card = group(soft(0.62, 0.2, 0.4, 0.06, '#20222c', 0, 0.12, 0), soft(0.5, 0.02, 0.28, 0.008, '#3a3e50', 0, 0.225, 0)), led = box(0.34, 0.035, 0.02, new THREE.MeshStandardMaterial({ color: '#e5484d', emissive: '#e5484d', emissiveIntensity: 0.2 }), 0, 0.12, 0.21); card.add(led); card.position.set(-0.75, 0, 0.62); card.rotation.y = 0.12; scene.add(card);
  // The monitor
  const mon = group(soft(3.36, 1.98, 0.12, 0.07, '#15161f', 0, 0, -0.03), soft(0.5, 1, 0.12, 0.04, '#2a2d3c', 0, -1.05, -0.2), soft(1.5, 0.07, 0.8, 0.03, '#2a2d3c', 0, -1.44, -0.1)), large = glass(3.2, 1.8, 0.045); mon.add(large); mon.position.set(1.75, 1.5, -0.75); mon.rotation.y = -0.16; scene.add(mon);
  // Cables, with a light that runs along them
  const cable = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))); scene.add(put(new THREE.TubeGeometry(c, 60, 0.032, 8), mat('#12131c', { flatShading: false }))); return c; };
  const c1 = cable([[-1.7, 0.1, 0.15], [-1.45, 0.05, 0.0], [-1.25, 0.05, 0.45], [-1.05, 0.11, 0.66]]), c2 = cable([[-0.45, 0.11, 0.58], [-0.15, 0.05, 0.5], [0.0, 0.04, 0.15], [-0.25, 0.06, -0.15], [-0.42, 0.2, -0.36]]), c3 = cable([[-0.3, 0.3, -1.5], [0.0, 0.06, -1.25], [0.8, 0.05, -1.2], [1.6, 0.4, -1.05]]), pulses = copies(new THREE.SphereGeometry(0.045, 12, 8), 40, glow('#7ff5e0', 3), false); scene.add(pulses);
  // The PC: its fans light up when the signal gets there
  const pc = group(soft(1.02, 1.96, 1.5, 0.07, '#23263a', 0, 1.0, 0), soft(0.88, 1.82, 0.04, 0.05, '#12131d', 0, 1.0, 0.76), box(0.1, 0.045, 0.03, '#7ff5e0', 0.28, 0.2, 0.785), box(0.1, 0.045, 0.03, '#4a4f6b', 0.12, 0.2, 0.785)), fans = [];
  const led3 = ['#ff5a9a', '#8f6bff', '#35e6ff'].map((c) => new THREE.MeshStandardMaterial({ color: '#2b2f48', emissive: c, emissiveIntensity: 0.1, roughness: 0.4 }));
  [1.56, 1.05, 0.54].forEach((y, i) => { const f = new THREE.Group(); f.add(put(new THREE.TorusGeometry(0.215, 0.022, 10, 40), led3[i])); const blades = new THREE.Group(); for (let k = 0; k < 7; k++) { const b = box(0.075, 0.15, 0.012, '#5a5f80', 0, 0.115, 0, 0, 0.5); blades.add(group(b)); blades.children[k].rotation.z = (k / 7) * PI * 2; } f.add(blades, tube(0.05, 0.05, 0.03, 16, '#2f3350', 0, 0, 0.01, PI / 2)); f.position.set(0, y, 0.79); f.blades = blades; pc.add(f); fans.push(f); });
  const power = put(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), led3[2], -0.28, 0.2, 0.785, PI / 2); pc.add(power); pc.position.set(-0.68, 0, -1.15); pc.rotation.y = 0.08; const pcL = new THREE.PointLight('#a77dff', 0, 5); pcL.position.set(-0.6, 1.1, 0.1); scene.add(pc, pcL);
  // Things on the desk
  const keys = new THREE.Group(); keys.add(soft(1.9, 0.09, 0.66, 0.04, '#2a2d44', 0, 0.045, 0)); for (let y = 0; y < 4; y++) for (let x = 0; x < 13; x++) keys.add(soft(0.115, 0.06, 0.115, 0.02, x === 0 && !y ? '#ff7a4a' : (x * 7 + y * 3) % 11 === 0 ? '#35c7b8' : '#e9e4f5', -0.84 + x * 0.14, 0.11, -0.22 + y * 0.145)); keys.position.set(1.35, 0.02, 0.95); keys.rotation.y = -0.1;
  const pot = group(tube(0.24, 0.18, 0.38, 8, '#ff7a4a', 0, 0.19, 0)); for (let i = 0; i < 11; i++) { const a = i * 2.4; pot.add(put(new THREE.ConeGeometry(0.075, 0.75 + (i % 3) * 0.16, 4), i % 2 ? '#3f9c78' : '#56b98a', sin(a) * 0.14, 0.68, cos(a) * 0.14, cos(a) * 0.42, 0, -sin(a) * 0.42)); } pot.position.set(-3.75, 0, -0.75);
  const lampO = group(tube(0.3, 0.34, 0.07, 18, '#ffd257', 0, 0.04, 0), tube(0.03, 0.03, 1.5, 8, '#ffd257', 0, 0.78, 0), tube(0.16, 0.36, 0.4, 14, new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb46a', emissiveIntensity: 1.5 }), 0, 1.6, 0)); lampO.position.set(-3.3, 0, -1.15);
  const mug = group(tube(0.17, 0.15, 0.34, 16, '#fff0d8', 0, 0.17, 0), put(new THREE.TorusGeometry(0.1, 0.03, 8, 16), '#fff0d8', 0.2, 0.18, 0)); mug.position.set(-3.55, 0, 0.9);
  const toy = fox(); toy.scale.setScalar(0.42); toy.position.set(3.0, 0.01, 0.35); toy.rotation.y = -0.5;
  scene.add(keys, pot, lampO, mug, toy);
  for (const [x, y, w, h, c] of [[-1.7, 3.0, 1.0, 1.3, '#ff7a4a'], [-0.4, 3.25, 0.8, 0.8, '#35c7b8'], [4.3, 2.9, 1, 1.4, '#ffd257']]) scene.add(box(w + 0.12, h + 0.12, 0.06, '#f5ecff', x, y, -3), box(w, h, 0.07, c, x, y, -2.99), cone(w * 0.28, h * 0.45, 3, '#2c2050', x, y - 0.05, -2.93));
  const beads = new THREE.CatmullRomCurve3([V(-6, 3.9, -2.9), V(-3, 3.45, -2.85), V(0, 4.0, -2.9), V(3, 3.5, -2.85), V(6, 4, -2.9)]); for (let i = 0; i < 26; i++) { const q = beads.getPoint(i / 25); scene.add(ball(0.06, glow(['#ffd257', '#ff7ab0', '#7ff5e0'][i % 3], 2.6), q.x, q.y, q.z)); }
  const eye = V(0, 0, 0), aim = V(0, 0, 0);
  const KEYS = [[0, [-2.2, 0.82, 1.55], [-2.33, 0.66, 0.3]], [1.6, [-2.75, 1.05, 2.5], [-2.0, 0.6, 0.3]], [2.55, [-0.75, 0.95, 2.9], [-0.7, 0.55, 0.1]], [3.35, [-0.35, 1.35, 4.1], [-0.25, 0.95, -0.5]], [4.7, [0.25, 1.8, 5.4], [1.05, 1.32, -0.6]]];
  return { scene, cam, bloom: 0.3, screens, DIVE: 5, at(t, canvas, on) {
    [small, large].forEach((m, i) => { const tex = m.material.map; if (tex.image !== canvas) { tex.dispose(); tex.image = canvas; } tex.needsUpdate = true; m.material.color.setScalar(i ? on : 1.05); });
    const led01 = smooth((t - 2.5) / 0.3); led.material.emissiveIntensity = 0.2 + led01 * (3 + sin(t * 12)); led.material.emissive.set(led01 > 0.5 ? '#ff5a5f' : '#e5484d'); glowL.intensity = on * 26;
    for (let i = 0; i < 40; i++) { const n = i < 13 ? 0 : i < 26 ? 1 : 2, j = [i, i - 13, i - 26][n], h = [(t - 1.7) / 0.7, (t - 2.45) / 0.6, (t - 3.25) / 0.5][n] - j * 0.045, q = [c1, c2, c3][n].getPoint(clamp(h)); place(pulses, i, q.x, q.y + 0.01, q.z, h > 0 && h < 1 ? 1 - (j / 14) * 0.75 : 0); }
    const up = smooth((t - 3.0) / 0.3); led3.forEach((m, i) => { m.emissiveIntensity = 0.03 + smooth((t - 3.0 - (2 - i) * 0.08) / 0.22) * (2.6 + sin(t * 4 + i) * 0.4); }); fans.forEach((f, i) => { const a = Math.max(0, t - 3); f.blades.rotation.z = -(a < 1 ? a * a * 7 : a * 14 - 7) - i; }); pcL.intensity = up * 9;
    toy.pose(t, 'sit'); shine(V(0, 0, 0));
    let n = KEYS.findLastIndex(([s]) => t >= s); const a = KEYS[n], b = KEYS[Math.min(n + 1, KEYS.length - 1)], pre = KEYS[Math.max(0, n - 1)], nx = KEYS[Math.min(n + 2, KEYS.length - 1)], k = b === a ? 0 : (t - a[0]) / (b[0] - a[0]);
    const cr = (i) => new THREE.CatmullRomCurve3([pre, a, b, nx].map((q) => V(...q[i])).filter((q, j, l) => !j || q.distanceTo(l[j - 1]) > 1e-4)); const spline = (i, o) => { if (b === a) return o.set(...a[i]); const c = cr(i), m = c.points.length, st = pre === a ? 0 : 1; c.getPoint((st + smooth(k) * 0.35 + k * 0.65) / (m - 1), o); };
    spline(1, eye); spline(2, aim);
    const dive = clamp((t - 4.75) / 1.05) ** 1.7; // into the screen, until it fills the picture
    if (t > 4.7) { mon.updateMatrixWorld(); const face = V(0, 0, 0.045).applyMatrix4(mon.matrixWorld), out = V(0, 0, 1).transformDirection(mon.matrixWorld).multiplyScalar(0.9 / Math.tan((36 / 2) * PI / 180)).add(face); eye.lerp(out, smooth(dive)); aim.lerp(face, smooth(Math.min(1, dive * 1.5))); }
    cam.position.copy(eye); cam.lookAt(aim);
  } };
}

// ---------- 6. The stage: windows of the app floating in front of a blurred game ----------
function stage() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, W / H, 0.1, 100), plane = (canvas, w, h) => { const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })); o.tex = tex; return o; };
  const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), backC = mk(480, 270), back = plane(backC, 1, 1); back.material.depthWrite = false; back.renderOrder = -5; scene.add(back);
  const sh = mk(512, 320), q = sh.getContext('2d'); q.filter = 'blur(22px)'; q.fillStyle = '#000'; q.beginPath(); q.roundRect(56, 56, 400, 208, 16); q.fill();
  const wins = [0, 1, 2].map(() => { const c = mk(1920, 1130), g = new THREE.Group(), f = plane(c, 6.4, 6.4 * 1130 / 1920), s = plane(sh, 6.4 * 1.29, 6.4 * 1130 / 1920 * 1.55); s.position.set(0, -0.22, -0.05); s.material.opacity = 0.6; s.material.depthWrite = false; g.add(s, f); g.face = f; g.canvas = c; scene.add(g); f.renderOrder = 2; s.renderOrder = 1; return g; });
  return { scene, cam, bloom: 0, wins, backC, back };
}

export function studio(canvas, scale = 1) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(1); gl.setSize(W * scale, H * scale, false); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.05;
  const target = new THREE.WebGLRenderTarget(W * scale, H * scale, { type: THREE.HalfFloatType, samples: 8 }), fx = new EffectComposer(gl, target), pass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera()), bloom = new UnrealBloomPass(new THREE.Vector2(W * scale / 2, H * scale / 2), 0.3, 0.6, 0.85); fx.addPass(pass); fx.addPass(bloom); fx.addPass(new OutputPass());
  const made = {}, make = { woods, neon, orbit, snow, desk, stage };
  return { gl, get: (n) => (made[n] ||= make[n]()), draw(w) { pass.scene = w.scene; pass.camera = w.cam; bloom.enabled = w.bloom > 0; bloom.strength = w.bloom; fx.render(); return gl.domElement; } };
}
export { THREE };
