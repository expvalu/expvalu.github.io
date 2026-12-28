// The opening figure: my command search from the OpenAI CLI, drawn as one tick per command.
{
  const box = document.getElementById('find'), input = box.querySelector('input'), ghost = box.querySelector('.ghost');
  const list = box.querySelector('.hits'), speedo = box.querySelector('.ms'), canvas = box.querySelector('canvas');

  const cat = CLI.rows.map(([text, route, desc, phrases, title]) => {
    const entry = { text, desc };
    if (route) entry.path = text.replace(/ --help$/, '');
    if (phrases) entry.phrases = phrases;
    if (title) entry.title = title;
    return entry;
  });
  const search = makeSearch(cat);

  // Ticks are the runnable commands. Examples light up the command they run.
  const ticks = cat.filter(c => c.path && !c.text.endsWith('--help'));
  const seat = new Map(ticks.map((c, k) => [c.path, k]));
  const tickOf = cat.map(c => {
    const words = c.text.split(' ');
    while (words.length) { const k = seat.get(words.join(' ')); if (k !== undefined) return k; words.pop(); }
    return -1;
  });
  const n = ticks.length, cols = Math.ceil(n / 2);
  const height = new Float32Array(n), speed = new Float32Array(n), goal = new Float32Array(n), wait = new Float32Array(n);
  const rest = ticks.map(c => 3 + c.path.length * .52);   // at rest, a tick is as long as its command's name
  let lead = [], over = -1, field = 0, asked = false, xs = [], thick = 1, builtFor = '';

  // Names under the busiest stretches of the line.
  const areas = [];
  ticks.forEach((c, k) => {
    const name = c.path.split(' ')[0], a = areas[areas.length - 1];
    if (a && a.name === name) a.to = k; else areas.push({ name, from: k, to: k });
  });
  const named = ['admin', 'projects', 'vector-stores', 'images', 'audio', 'skills'].map(name => areas.find(a => a.name === name));

  function build(w, dpr) {                       // whole device pixels, so the ticks stay crisp
    const edge = 4, room = Math.round((w - edge * 2) * dpr), pitch = room / cols >= 2 ? Math.floor(room / cols) : room / cols;
    const slack = room - pitch * cols;           // left-over pixels go between areas
    const breaks = new Set(areas.slice(1).map(a => (a.from + 1) >> 1)), order = [...breaks];
    let x = 0, given = 0, seen = 0;
    xs = [];
    for (let c = 0; c < cols; c++) {
      if (breaks.has(c)) { seen++; const due = Math.round(slack * seen / order.length); x += due - given; given = due; }
      xs.push(edge + x / dpr);
      x += pitch;
    }
    thick = Math.max(1, Math.round(pitch * .36)) / dpr;
  }

  const fig = stage(canvas, {
    step(dt) {
      let busy = Math.abs(field - asked) > .004;
      field = busy ? mix(field, +asked, 1 - Math.exp(-dt * 9)) : +asked;
      for (let k = 0; k < n; k++) {
        if (wait[k] > 0) { wait[k] -= dt; busy = true; continue; }
        const d = goal[k] - height[k];
        speed[k] += (d * 330 - speed[k] * 25) * dt;
        height[k] += speed[k] * dt;
        if (Math.abs(d) > .002 || Math.abs(speed[k]) > .01) busy = true; else { height[k] = goal[k]; speed[k] = 0; }
      }
      return busy;
    },
    draw(ctx, w, h, dpr) {
      if (builtFor !== w + 'x' + dpr) { build(w, dpr); builtFor = w + 'x' + dpr; }
      const top = 8, mid = Math.round(top + (h - 28 - top) / 2), reach = mid - top;
      const size = k => rest[k] * mix(1, .62, field) + clamp(height[k], 0, 1.1) * (reach - rest[k] * .62);
      for (let k = 0; k < n; k++) {
        const len = size(k);
        ctx.fillStyle = height[k] > .03 ? alpha(C.ink, .5 + .5 * clamp(height[k], 0, 1)) : C.faint;
        ctx.fillRect(xs[k >> 1], k & 1 ? mid : mid - len, thick, len);
      }
      const dot = (k, r, color) => {
        const x = xs[k >> 1] + thick / 2, len = size(k);
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(x, k & 1 ? mid + len : mid - len, r, 0, 7); ctx.fill();
      };
      for (const k of lead.slice(1)) if (height[k] > .3) dot(k, 2.5, C.ink);
      if (lead.length) {                         // the best match runs the full height
        const k = lead[0], g = clamp(height[k], 0, 1), x = xs[k >> 1] + thick / 2, len = g * reach, wide = Math.max(2, thick);
        ctx.fillStyle = C.hot;
        ctx.fillRect(x - wide / 2, mid - len, wide, len * 2);
        ctx.beginPath(); ctx.arc(x, mid - len, 3.5 * g, 0, 7); ctx.fill();
      }
      ctx.font = `12px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const taken = [], focus = over >= 0 ? over : lead[0];
      if (over >= 0) {                           // reading a single tick
        const x = xs[over >> 1] + thick / 2;
        let name = 'openai ' + ticks[over].path;
        const tw = ctx.measureText(name).width, tx = clamp(x - tw / 2, 0, w - tw);
        ctx.fillStyle = C.ink;
        ctx.fillRect(x - .5, mid - reach, 1, reach * 2);
        ctx.fillText(name, tx, h - 3);
        return;
      }
      for (const a of named) {
        const l = xs[a.from >> 1], r = xs[a.to >> 1] + thick, text = a.name.replace('-', ' '), tw = ctx.measureText(text).width;
        const x = clamp((l + r) / 2 - tw / 2, 0, w - tw);
        if (taken.some(([p, q]) => x < q + 12 && x + tw > p - 12)) continue;
        taken.push([x, x + tw]);
        ctx.fillStyle = focus >= a.from && focus <= a.to ? C.ink : C.dim;
        ctx.fillText(text, x, h - 3);
      }
    }
  });

  let shown = '', auto = true;
  function run(q) {
    let hits, ms = 1e9;
    for (let i = 0; i < 3; i++) { const t = performance.now(); hits = search(q); ms = Math.min(ms, performance.now() - t); }   // best of three
    const lit = [...new Set(hits.map(i => tickOf[i]).filter(k => k >= 0))], rank = new Map(lit.map((k, r) => [k, r]));
    const from = lit.length ? lit[0] : lead[0] ?? n / 2;
    for (let k = 0; k < n; k++) {
      const r = rank.get(k), to = r === undefined ? 0 : r === 0 ? 1 : .2 + .6 / (1 + r * .14);
      if (to !== goal[k]) { goal[k] = to; wait[k] = still ? 0 : Math.min(.18, Math.abs(k - from) * .0011); }
    }
    asked = !!q.trim();
    const top = hits.slice(0, 3);
    lead = [...new Set(top.map(i => tickOf[i]).filter(k => k >= 0))];
    if (still) { height.set(goal); speed.fill(0); field = +asked; }
    const key = asked + '|' + top.join();
    if (key !== shown) {
      shown = key;
      list.replaceChildren(...top.map(i => {
        const c = cat[i], desc = c.desc || (tickOf[i] >= 0 ? ticks[tickOf[i]].desc : '');
        return el('li', {}, el('code', { textContent: 'openai ' + c.text }), el('span', { textContent: desc.replace(/:$/, '') }));
      }));
      if (!top.length && asked) list.append(el('li', { className: 'none', textContent: auto ? '' : 'No command matches that yet. Try a task, like “translate audio” or “rate limits”.' }));
    }
    speedo.textContent = asked ? (ms < .1 ? '<0.1' : ms.toFixed(1)) + ' ms' : '';
    fig.wake();
    if (still) fig.paint();
  }

  // It types a few examples by itself until someone takes over.
  const demo = ['create a project', 'how much did I spend last month?', 'vector stores', 'clone my voice', 'translate audio', 'stale api keys', 'count tokens offline'];
  let turn = 0, timer = 0, text = demo[0];
  const type = s => { text = s; ghost.textContent = s; ghost.scrollLeft = 1e4; run(s); };
  const later = (f, ms) => { timer = setTimeout(() => { if (auto) f(); }, ms); };
  function erase() {
    if (!fig.on || document.hidden) return later(erase, 600);
    ghost.classList.add('typing');
    if (text) { type(text.slice(0, -2)); later(erase, 16); } else { turn = (turn + 1) % demo.length; later(write, 260); }
  }
  function write() {
    const full = demo[turn];
    if (text.length < full.length) { type(full.slice(0, text.length + 1)); later(write, 34 + Math.random() * 46); }
    else { ghost.classList.remove('typing'); later(erase, 3400); }
  }
  function take(q) {
    if (auto) { auto = false; clearTimeout(timer); box.classList.add('typed'); list.setAttribute('aria-live', 'polite'); }
    if (q !== undefined) { input.value = q; run(q); }
  }
  for (const q of demo) search(q);                // warm up, so the first timing is a fair one
  type(demo[0]);
  if (!still) later(erase, 3200);

  input.addEventListener('focus', () => { if (auto) { take(text); input.select(); } });
  input.addEventListener('input', () => take(input.value));
  box.querySelector('.chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) take(b.textContent); });

  const hover = e => {
    const [x, y] = at(canvas, e);
    let c = 0;
    for (let i = 1; i < cols; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[c] - x)) c = i;
    const k = Math.min(n - 1, c * 2 + (y > (fig.h - 20) / 2 ? 1 : 0));
    if (k !== over) { over = k; fig.wake(); if (still) fig.paint(); }
  };
  canvas.addEventListener('pointermove', hover);
  canvas.addEventListener('pointerdown', hover);
  canvas.addEventListener('pointerleave', () => { over = -1; fig.wake(); if (still) fig.paint(); });
  canvas.addEventListener('click', () => { if (over >= 0) take(ticks[over].path); });

  window.cliSearch = { take, typed: () => auto ? '' : input.value };
}
