// Turns the nine colors of a theme into the variables of styles.css.
// The look of OpenCapture is what styles.css says without any of these.
(() => {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const alpha = (h) => (h.length === 9 ? parseInt(h.slice(7, 9), 16) / 255 : 1);
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, n) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * n));
  const fade = (h, a) => `rgba(${rgb(h).join(', ')}, ${Math.round(a * 1000) / 1000})`;
  // A color with transparency, as it looks over another one. Menus go over the console picture,
  // so what a theme leaves transparent must not let the game through.
  const solid = (h, over) => mix(over, h, alpha(h));

  function lookVars(theme) {
    if (!theme) return null;
    const c = theme.colors;
    const wall = c.background.slice(0, 7);
    const raised = solid(c.raised, wall);
    const field = solid(c.surface, wall);
    const hover = solid(c.hover, raised);
    const light = theme.scheme === 'light';
    return {
      'color-scheme': theme.scheme,
      'scrollbar-color': `${mix(raised, c.text, 0.35)} transparent`,
      '--surface': fade(raised, 0.96),
      '--surface-solid': raised,
      '--line': c.line,
      '--text': c.text,
      '--muted': c.muted,
      '--accent': c.accent,
      '--accent-soft': fade(c.accent, 0.18 * alpha(c.accent)),
      '--accent-mid': fade(c.accent, 0.45 * alpha(c.accent)),
      '--on-accent': c.onAccent,
      '--field': field,
      '--field-deep': field,
      '--btn': raised,
      '--btn-hover': hover,
      '--primary-hover': c.accent,
      '--icon-hover': hover,
      '--icon-active': mix(hover, c.text, 0.1),
      '--chip': field,
      '--soft': field,
      '--dash': c.muted,
      '--wall-a': field,
      '--wall-b': wall,
      '--gallery-a': fade(field, 0.96),
      '--gallery-b': fade(wall, 0.97),
      '--ring-gap': wall,
      '--danger': light ? '#8f1020' : '#ff9aa2',
      '--armed': '#b3202e',
      '--on-armed': '#ffffff',
    };
  }

  const NAMES = Object.keys(lookVars({ scheme: 'dark', colors: Object.fromEntries(['background', 'surface', 'raised', 'hover', 'text', 'muted', 'line', 'accent', 'onAccent'].map((k) => [k, '#000000'])) }));
  function applyLook(vars) {
    const style = document.documentElement.style;
    for (const n of NAMES) {
      if (vars && typeof vars[n] === 'string') style.setProperty(n, vars[n]);
      else style.removeProperty(n);
    }
  }
  window.lookVars = lookVars;
  window.applyLook = applyLook;
})();
