// Shared by every figure: theme colors, a canvas that sizes itself, a loop that rests off screen.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
const pick = list => list[Math.floor(Math.random() * list.length)];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// Canvas needs real colors, so read them from the page and again whenever the theme changes.
const C = {}, painters = new Set();
const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';
const readTheme = () => {
  const s = getComputedStyle(document.documentElement);
  for (const k of ['bg', 'panel', 'line', 'faint', 'ink', 'soft', 'dim', 'hot', 'amber']) C[k] = s.getPropertyValue('--' + k).trim();
  C.dark = s.colorScheme.includes('dark');
  for (const paint of painters) paint();
};
const alpha = (hex, a) => hex + Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0');
readTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTheme);
new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
document.fonts?.ready.then(() => { for (const paint of painters) paint(); });

// draw(ctx, w, h) paints one frame. step(dt) moves things and returns false when it has nothing left to do.
function stage(canvas, { draw, step }) {
  const ctx = canvas.getContext('2d');
  const s = { w: 0, h: 0, dpr: 1, on: false, paint, wake };
  let last = 0, frame = 0;
  function paint() {
    if (!s.w) return;
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.clearRect(0, 0, s.w, s.h);
    draw(ctx, s.w, s.h, s.dpr);
  }
  function wake() {
    if (s.on && !frame && step && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }
  function tick(now) {
    frame = 0;
    if (!s.on || document.hidden) return;
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    const more = step(dt);
    paint();
    if (more !== false) frame = requestAnimationFrame(tick);
  }
  s.resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
    if (!w || (w === s.w && h === s.h && dpr === s.dpr)) return;
    Object.assign(s, { w, h, dpr });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    paint();
  };
  s.sizes = new ResizeObserver(s.resize);
  s.sizes.observe(canvas);
  s.seen = new IntersectionObserver(([e]) => { s.on = e.isIntersecting; wake(); });
  s.seen.observe(canvas);
  document.addEventListener('visibilitychange', wake);
  painters.add(paint);
  return s;
}

// Pointer position inside a canvas, in the units the figure draws in.
const at = (canvas, e, size) => {
  const r = canvas.getBoundingClientRect(), k = size ? size / r.width : 1;
  return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
};
