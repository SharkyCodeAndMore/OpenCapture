// Appearance: the theme, the pictures behind the menus, and their controls in Settings.
// The files are read and checked by src/themes.js, in the main process.

const THEME_KEY = 'oc-theme'; // the theme of this app: '' is the look of OpenCapture
const LOOK_KEY = 'oc-look'; // colors of the last theme shown, to start with them right away
const PICTURES = {
  background: { title: 'Tu fondo', side: 2560 },
  character: { title: 'Tu personaje', side: 1600 },
  notice: { title: 'Tu imagen para avisos', side: 512 },
};
const THEME_ERRORS = {
  invalid: 'Ese archivo no es un tema válido',
  newer: 'Ese tema necesita una versión más nueva de OpenCapture',
  official: 'Ese tema ya viene incluido en OpenCapture',
  io: 'No se pudo guardar el tema',
};

const look = { themes: [], installed: new Set(), shared: { sharing: false, id: null }, mine: {}, own: localStorage.getItem(THEME_KEY) || '' };
const pictures = { background: {}, character: {}, notice: {} }; // slot -> { key, url, conf }
let choices = 0; // grows with every theme chosen here, to ignore what was read before it
let sharing = 0; // choices still being written to active.json
let adjusting = null; // slider being moved: { timer, slot, changes }

try { applyLook(JSON.parse(localStorage.getItem(LOOK_KEY) || 'null')); } catch {}

const findTheme = (id) => look.themes.find((x) => x.id === id) || null;
const themeName = (x) => x.name[I18N.getLang()] || x.name.en;
// While the apps share a theme, that one wins. The one chosen here is kept for later.
const currentTheme = () => (look.shared.sharing && findTheme(look.shared.id)) || findTheme(look.own);

async function loadThemes() {
  const before = choices;
  const r = await window.api.themes();
  if (!r.value) return;
  look.themes = [...r.value.official, ...r.value.installed];
  look.installed = new Set(r.value.installed.map((x) => x.id));
  if (before === choices && !sharing) look.shared = r.value.shared;
  if (!adjusting) look.mine = r.value.mine; // what is being changed here is newer
}

// `from` is where the new theme opens ({ x, y }). Without a click here (another app or window changed it),
// it opens from the center.
async function showLook(from = null) {
  const theme = currentTheme();
  const vars = JSON.stringify(lookVars(theme));
  if (vars !== shownVars) {
    const first = shownVars === undefined;
    shownVars = vars;
    localStorage.setItem(LOOK_KEY, vars);
    changeLook(() => { applyLook(JSON.parse(vars)); markTheme(); }, first, from);
  }
  await Promise.all(Object.keys(PICTURES).map((slot) => showPicture(slot, theme)));
  placeCharacter();
}

// Runs a change of colors with its animation. While recording, or with the animations of Windows
// turned off, it just changes. A new change ends the one before at once, so it never stays halfway.
let shownVars; // the colors on screen, as text
let lookChange = null; // { view, apply } while one is going on
function changeLook(apply, plain, from) {
  finishLookChange();
  if (plain || isRecording() || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  const root = document.documentElement;
  const { x, y } = from || { x: innerWidth / 2, y: innerHeight / 2 };
  root.style.setProperty('--cx', x + 'px');
  root.style.setProperty('--cy', y + 'px');
  root.classList.add('look-changing');
  const change = { apply };
  lookChange = change;
  change.view = document.startViewTransition(() => applyChange(change));
  const end = () => { if (lookChange === change) finishLookChange(); };
  change.view.ready.catch(() => {});
  change.view.finished.then(end, end);
}
function applyChange(change) {
  const { apply } = change;
  change.apply = null;
  if (apply) apply();
}
// Goes to the end right away, also if the colors had not changed yet.
function finishLookChange() {
  const change = lookChange;
  if (!change) return;
  lookChange = null;
  applyChange(change);
  change.view.skipTransition();
  document.documentElement.classList.remove('look-changing');
}

// While the animation runs, the engine gives every click to the page and none to the buttons.
// So a press ends it, and its click goes to what is under the pointer.
let pressedInChange = false;
window.addEventListener('pointerdown', () => {
  pressedInChange = !!lookChange;
  finishLookChange();
}, true);
window.addEventListener('click', (e) => {
  if (!pressedInChange || !e.isTrusted || e.detail === 0) return;
  pressedInChange = false;
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (e.target !== document.documentElement || !under || under === e.target) return;
  e.stopPropagation();
  under.closest('button, select, input')?.focus({ preventScroll: true });
  under.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, detail: 1, view: window }));
}, true);

// The person's picture wins over the one of the theme. It is only read again when it is another one.
async function showPicture(slot, theme) {
  const own = look.mine[slot];
  const conf = own || (theme && theme.images[slot]) || null;
  const key = !conf ? '' : own ? own.file : `${theme.id}|${theme.key || ''}|${conf.file}`;
  const pic = pictures[slot];
  pic.conf = conf;
  if (pic.key !== key) {
    pic.key = key;
    let url = '';
    if (conf) {
      const r = await window.api.themePicture(own ? null : theme.id, slot);
      if (pic.key !== key) return;
      if (r.value) {
        const blob = new Blob([r.value]);
        // A damaged picture is left out; the rest of the look stays. (An <img> would show the good part of it.)
        try {
          const whole = await createImageBitmap(blob);
          pic.ratio = whole.width / whole.height;
          whole.close();
          url = URL.createObjectURL(blob);
        } catch {}
        if (pic.key !== key) { if (url) URL.revokeObjectURL(url); return; }
      }
    }
    if (pic.url) URL.revokeObjectURL(pic.url);
    pic.url = url;
    const where = { background: '.scene-bg', character: '.scene-char', notice: '.notice-pic, .slot-thumb' }[slot];
    for (const img of [document, hudDoc].flatMap((d) => (d ? [...d.querySelectorAll(where)] : []))) {
      if (url) img.src = url; else img.removeAttribute('src');
    }
  }
  drawPicture(slot);
}

function drawPicture(slot) {
  const { url } = pictures[slot];
  const conf = (url && pictures[slot].conf) || {};
  const root = document.documentElement.style;
  if (slot === 'background') {
    document.body.classList.toggle('has-bg', !!url);
    root.setProperty('--pic-dim', conf.dim ?? 0.6);
    root.setProperty('--pic-blur', conf.blur ?? 0);
  } else if (slot === 'character') {
    root.setProperty('--pic-opacity', conf.opacity ?? 1);
    placeCharacter();
  } else {
    window.noticePicture = url || '';
    document.body.classList.toggle('has-notice', !!url);
  }
}

// Its height comes from its size, and the menus leave it that width. In a narrow window it is left out.
function placeCharacter() {
  const { url, conf, ratio } = pictures.character;
  const left = !!conf && conf.side === 'left';
  const covered = !left && !colorPanel.classList.contains('hidden') ? colorPanel.offsetWidth : 0; // it is on the right
  const wide = innerWidth - covered;
  const shown = !!url && wide >= 860;
  const measure = (w, h) => {
    let height = h * conf.size, width = height * ratio;
    if (width > w * 0.34) { width = w * 0.34; height = width / ratio; }
    return [Math.round(width), Math.round(height)];
  };
  const place = (img, [w, h], away) => Object.assign(img.style, {
    width: w + 'px', height: h + 'px', left: left ? '0' : 'auto', right: left ? 'auto' : away + 'px',
  });
  const room = shown ? measure(wide, innerHeight) : [0, 0];
  for (const img of document.querySelectorAll('.empty .scene-char, .gallery .scene-char')) {
    img.classList.toggle('hidden', !shown);
    if (shown) place(img, room, covered);
  }
  const small = $('lookPreview').querySelector('.scene-char');
  if (url) {
    const box = $('lookPreview');
    const size = measure(box.clientWidth || 302, box.clientHeight || 170);
    place(small, size, 0);
    $('lookPreview').querySelector('.look-tiles').style.padding = left ? `0 0 0 ${size[0]}px` : `0 ${size[0]}px 0 0`;
  } else $('lookPreview').querySelector('.look-tiles').style.padding = '';
  const root = document.documentElement.style;
  root.setProperty('--room-l', (left ? room[0] : 0) + 'px');
  root.setProperty('--room-r', (left || !shown ? 0 : room[0] + covered) + 'px');
  document.body.classList.toggle('has-char', shown);
}

// Which screens cover the console: only those can have pictures.
const waiting = $('empty');
new MutationObserver(() => document.body.classList.toggle('waiting', !waiting.classList.contains('hidden')))
  .observe(waiting, { attributes: true, attributeFilter: ['class'] });
document.body.classList.toggle('waiting', !waiting.classList.contains('hidden'));
new MutationObserver(() => { if (pictures.character.url) placeCharacter(); }).observe(colorPanel, { attributes: true, attributeFilter: ['class'] });
window.addEventListener('resize', () => { if (pictures.character.url) placeCharacter(); });

// ---------- Settings ----------

// The buttons are only made again when the list changes: a click that is halfway must not lose its button.
function markTheme() {
  const now = currentTheme();
  for (const b of $('themeGrid').children) {
    b.setAttribute('aria-pressed', String(b.dataset.theme === (now ? now.id : '')));
    // The look of OpenCapture is not a theme file, so the other apps could not follow it.
    b.disabled = !b.dataset.theme && look.shared.sharing;
  }
}
let shownList = '';
function renderThemes() {
  const grid = $('themeGrid');
  const list = JSON.stringify(look.themes);
  if (list !== shownList) { shownList = list; makeThemes(grid); }
  markTheme();
  $('themeShare').checked = look.shared.sharing;
  $('themeShareHint').textContent = t(look.shared.sharing
    ? 'El tema que elijas aquí cambia también en OpenRack y OpenClips. El aspecto de OpenCapture no se puede compartir.'
    : 'Cada app usa su propio tema.');
}
function makeThemes(grid) {
  const focused = grid.contains(document.activeElement) ? document.activeElement.dataset.theme : null;
  grid.replaceChildren(...[null, ...look.themes].map((x) => {
    const b = document.createElement('button');
    b.className = 'theme-btn';
    b.dataset.theme = x ? x.id : '';
    const c = x ? x.colors : { background: '#0b0b0d', raised: '#161618', line: '#2b2b2d', text: '#f2f2f3', muted: '#9a9aa2', accent: '#ff4554' };
    const art = document.createElement('div');
    art.className = 'theme-art';
    art.style.background = c.background.slice(0, 7);
    art.style.borderColor = c.line;
    for (const color of [c.text, c.muted, c.accent]) {
      const i = document.createElement('i');
      i.style.background = color;
      art.append(i);
    }
    const name = document.createElement('span');
    name.textContent = x ? themeName(x) : 'OpenCapture';
    b.title = name.textContent + (x && x.author ? ` (${x.author})` : '');
    b.append(art, name);
    b.onclick = (e) => {
      const r = b.getBoundingClientRect();
      const mouse = e.detail > 0; // with the keyboard there is no pointer: from the center of the button
      chooseTheme(x ? x.id : '', mouse ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    };
    return b;
  }));
  if (focused !== null) grid.querySelector(`[data-theme="${focused}"]`)?.focus({ preventScroll: true });
}

async function chooseTheme(id, from = null) {
  if (look.shared.sharing) {
    if (!id) return;
    // Shown first and written after, so the animation starts with the click.
    choices++;
    sharing++;
    look.shared = { sharing: true, id };
    showLook(from);
    const r = await window.api.themeShare(id);
    sharing--;
    if (r.error) toast(THEME_ERRORS.io, 'error', true);
    if (!sharing) await refreshLook(); // what is in the folder has the last word
    return;
  }
  look.own = id;
  localStorage.setItem(THEME_KEY, id);
  await showLook(from);
  renderThemes();
}

async function refreshLook() {
  await loadThemes();
  await showLook();
  renderThemes();
  if (!adjusting) renderSlots();
}

$('themeShare').onchange = async (e) => {
  const on = e.target.checked;
  e.target.blur();
  const now = currentTheme();
  if (on && !now) {
    e.target.checked = false;
    return toast('Elige primero un tema: el aspecto de OpenCapture no existe en las otras apps', 'palette', true);
  }
  const r = await window.api.themeShare(on ? now.id : null);
  if (r.error) toast(THEME_ERRORS.io, 'error', true);
  await refreshLook();
};
$('themeInstall').onclick = async (e) => {
  e.currentTarget.blur();
  const r = await window.api.themeInstall();
  if (r.error) return toast(THEME_ERRORS[r.error], 'error', true);
  if (!r.value) return;
  await loadThemes();
  await chooseTheme(r.value.id);
  toast(t('Tema instalado: {name}', { name: themeName(r.value) }), 'palette');
};
$('themeFolder').onclick = (e) => { e.currentTarget.blur(); window.api.themesFolder(); };

// Each picture: choose, change or remove it and, once there is one, how it is shown.
function renderSlots() {
  $('pictureSlots').replaceChildren(...Object.entries(PICTURES).map(([slot, { title }]) => {
    const conf = look.mine[slot];
    const box = document.createElement('div');
    box.className = 'slot';
    box.dataset.slot = slot;
    const head = document.createElement('div');
    head.className = 'slot-head';
    const name = document.createElement('b');
    name.textContent = t(title);
    const button = (text, fn) => {
      const b = document.createElement('button');
      b.className = 'text-btn';
      b.textContent = t(text);
      b.onclick = fn;
      return b;
    };
    if (slot === 'notice' && conf && pictures.notice.url) {
      const img = document.createElement('img');
      img.className = 'slot-thumb';
      img.alt = '';
      img.src = pictures.notice.url;
      head.append(img);
    }
    head.append(name, button(conf ? 'Cambiar' : 'Elegir', () => choosePicture(slot)));
    if (conf) head.append(button('Quitar', () => removePicture(slot)));
    box.append(head);
    if (conf && slot === 'background') {
      box.append(slider(slot, 'dim', 'Cubrir con el color del tema', 0, 1, 0.05), slider(slot, 'blur', 'Desenfoque', 0, 40, 1));
    } else if (conf && slot === 'character') {
      const label = document.createElement('label');
      label.append(t('Lado'));
      const select = document.createElement('select');
      for (const [v, text] of [['left', 'Izquierda'], ['right', 'Derecha']]) select.append(new Option(t(text), v, false, conf.side === v));
      select.onchange = () => { select.blur(); adjust(slot, { side: select.value }, 0); };
      label.append(select);
      box.append(label, slider(slot, 'size', 'Tamaño', 0.3, 1, 0.05), slider(slot, 'opacity', 'Opacidad', 0.1, 1, 0.05));
    }
    return box;
  }));
}

function slider(slot, key, text, min, max, step) {
  const label = document.createElement('label');
  label.className = 'slider';
  const out = document.createElement('output');
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, step, value: look.mine[slot][key] });
  const show = () => { out.textContent = key === 'blur' ? `${input.value} px` : `${Math.round(input.value * 100)} %`; };
  show();
  input.oninput = () => { show(); adjust(slot, { [key]: Number(input.value) }, 300); };
  label.append(t(text), out, input);
  return label;
}

// Shown right away; saved when the slider rests.
function adjust(slot, changes, delay) {
  if (!look.mine[slot]) return;
  if (adjusting) clearTimeout(adjusting.timer);
  if (adjusting && adjusting.slot !== slot) saveAdjust();
  look.mine = { ...look.mine, [slot]: { ...look.mine[slot], ...changes } };
  pictures[slot].conf = look.mine[slot];
  drawPicture(slot);
  adjusting = { slot, changes: { ...(adjusting && adjusting.slot === slot ? adjusting.changes : {}), ...changes } };
  adjusting.timer = setTimeout(saveAdjust, delay);
}
async function saveAdjust() {
  const job = adjusting;
  const r = await window.api.pictureAdjust(job.slot, job.changes);
  if (adjusting === job) adjusting = null;
  if (r.error) { toast('No se pudo guardar la imagen', 'error', true); refreshLook(); }
}

// Made smaller before saving it: a huge one would only make the app slower. The original is not touched.
async function shrink(bytes, side) {
  const all = await createImageBitmap(new Blob([bytes]));
  const k = Math.min(1, side / Math.max(all.width, all.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(all.width * k)), Math.max(1, Math.round(all.height * k)));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(all, 0, 0, c.width, c.height);
  all.close();
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.88 })).arrayBuffer());
}
async function choosePicture(slot) {
  document.activeElement?.blur();
  const r = await window.api.picturePick();
  if (!r.error && !r.value) return;
  let small;
  try { small = await shrink(r.value, PICTURES[slot].side); } catch { return toast('No se pudo abrir esa imagen', 'error', true); }
  const saved = await window.api.pictureSave(slot, small);
  if (saved.error) return toast('No se pudo guardar la imagen', 'error', true);
  await refreshLook();
}
async function removePicture(slot) {
  if (adjusting && adjusting.slot === slot) { clearTimeout(adjusting.timer); adjusting = null; }
  const r = await window.api.pictureRemove(slot);
  if (r.error) toast('No se pudo guardar la imagen', 'error', true);
  await refreshLook();
}

// Another app or window changed the shared folder, or another window changed the theme of this app.
let refreshing = Promise.resolve();
const queueRefresh = () => { refreshing = refreshing.then(refreshLook).catch((err) => console.error('Themes:', err)); };
window.api.onThemes(queueRefresh);
window.addEventListener('storage', (e) => {
  if (e.key !== THEME_KEY) return;
  look.own = e.newValue || '';
  queueRefresh();
});
queueRefresh();
