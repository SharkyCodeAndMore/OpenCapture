// The control bar and the notices float in a see-through window over the console picture (attachHud in main.js),
// so programs that record this window don't get them. They are the same elements, moved from one document to the
// other: they keep their handlers, and $() finds them in both. While a menu is open they go back to this window,
// under the menu, as always. On systems without the floating window they never leave.
(() => {
  const PARTS = ['toasts', 'banner', 'bar'];
  const parts = PARTS.map($);
  const homes = parts.map((el) => { const mark = document.createComment(el.id); el.before(mark); return mark; });
  const menus = ['settings', 'colorPanel', 'help', 'about', 'tutorial', 'gallery'].map($);
  let hud = null, floating = false, visible = false, inside = false, hideTimer = null;

  function open() {
    const w = window.open('about:blank', 'hud');
    if (!w) return;
    const doc = w.document;
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('styles.css', location.href).href;
    css.onload = () => { hud = w; hudDoc = doc; mirror(); sync(); }; // before that, the controls would show without their look
    doc.head.append(css);
    doc.addEventListener('mousemove', (e) => {
      wake();
      if (!e.buttons && !overControl(e.clientX, e.clientY)) takeMouse(false);
    });
    doc.documentElement.addEventListener('mouseleave', (e) => { if (!e.buttons) takeMouse(false); });
    doc.addEventListener('mousedown', () => { window.api.hudFocus(); wake(); }, true);
    // The volume was let go outside the bar.
    doc.addEventListener('mouseup', (e) => { if (!overControl(e.clientX, e.clientY)) takeMouse(false); });
    doc.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
  }

  // The theme and the state of the window reach the other document as classes and variables.
  function mirror() {
    const root = hudDoc.documentElement;
    root.lang = document.documentElement.lang;
    root.style.cssText = document.documentElement.style.cssText;
    root.className = 'hud';
    hudDoc.body.className = document.body.className;
  }

  const menuOpen = () => menus.some((m) => !m.classList.contains('hidden'));
  const busy = () => !document.body.classList.contains('idle') || $('toasts').childElementCount > 0 || !$('banner').classList.contains('hidden');

  function sync() {
    if (!hud) return;
    const out = !menuOpen();
    if (out !== floating) {
      floating = out;
      parts.forEach((el, i) => { if (out) hudDoc.body.append(el); else homes[i].after(el); });
      if (!out) inside = false;
    }
    clearTimeout(hideTimer);
    // Hidden whenever it has nothing to show: with a window on top, Windows takes longer to show the console.
    if (floating && busy()) show(true);
    else if (floating) hideTimer = setTimeout(() => show(false), 300); // the bar fades out first
    else show(false);
  }
  function show(on) {
    if (visible === on) return;
    visible = on;
    if (!on) inside = false;
    window.api.hudShow(on);
  }

  function overControl(x, y) {
    return ['bar', 'banner'].some((id) => {
      const r = $(id).getBoundingClientRect();
      return r.width > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    });
  }
  function takeMouse(on) {
    if (inside === on) return;
    inside = on;
    window.api.hudMouse(on);
  }
  // The floating window lets the mouse through, so its moves arrive here first.
  window.addEventListener('mousemove', (e) => {
    if (floating && visible && !e.buttons && overControl(e.clientX, e.clientY)) takeMouse(true);
    else if (inside) takeMouse(false);
  });

  appInfoReady.then((info) => { if (info.hud) open(); });

  const attrs = { attributes: true, attributeFilter: ['class', 'style'] };
  const watch = new MutationObserver(() => { if (hud) { mirror(); sync(); } });
  watch.observe(document.documentElement, attrs);
  watch.observe(document.body, attrs);
  const state = new MutationObserver(sync);
  for (const m of menus) state.observe(m, { attributes: true, attributeFilter: ['class'] });
  state.observe($('toasts'), { childList: true });
  state.observe($('banner'), { attributes: true, attributeFilter: ['class'] });
})();
