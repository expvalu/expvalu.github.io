// RelaySync in miniature. The numbers follow its config: batches of 200 rows or half a second.
// Dots are the latest position (Redis). Lines are rows a worker has already written (Postgres).
{
  const box = document.getElementById('relay'), canvas = box.querySelector('canvas'), cells = [...box.querySelectorAll('.stats b')], [stop, more] = box.querySelectorAll('.pill'), says = box.querySelector('.says');
  const BATCH = 200, FLUSH = .5, KEEP = 26, W = 672, H = 230;
  const lane = (size, lo, hi) => { const l = [10]; while (l[l.length - 1] < size - 30) l.push(l[l.length - 1] + lo + Math.random() * (hi - lo)); l[l.length - 1] = size - 10; return l; };
  const cols = lane(W, 24, 46), rows = lane(H, 22, 38), couriers = [];
  let stream = [], written = 0, running = true, clock = 0, since = 0, rate = 0, busy = 0, spot = null, shown = 0;

  function hire(k) {
    while (k--) {
      const i = Math.floor(Math.random() * cols.length), j = Math.floor(Math.random() * rows.length);
      couriers.push({ i, j, x: cols[i], y: rows[j], tx: cols[i], ty: rows[j], v: 13 + Math.random() * 22, every: 1 / (1 + Math.random() * 4), next: Math.random(), live: [cols[i], rows[j]], sx: cols[i], sy: rows[j], trail: [], dir: null });
    }
  }
  function turn(c) {                             // next corner, rarely a U-turn
    const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => cols[c.i + a] !== undefined && rows[c.j + b] !== undefined && !(c.dir && a === -c.dir[0] && b === -c.dir[1]));
    const ahead = c.dir && ways.find(([a, b]) => a === c.dir[0] && b === c.dir[1]);
    c.dir = ahead && Math.random() < .6 ? ahead : pick(ways);
    c.i += c.dir[0]; c.j += c.dir[1]; c.tx = cols[c.i]; c.ty = rows[c.j];
  }
  function step(dt) {
    clock += dt; since += dt; busy -= dt;
    let pings = 0;
    for (const c of couriers) {
      let go = c.v * dt;
      while (go > 0) {
        const d = Math.abs(c.tx - c.x) + Math.abs(c.ty - c.y);
        if (d <= go) { c.x = c.tx; c.y = c.ty; go -= d; stream.push({ c, x: c.x, y: c.y, t: clock, corner: true }); turn(c); }
        else { c.x += Math.sign(c.tx - c.x) * go; c.y += Math.sign(c.ty - c.y) * go; go = 0; }
      }
      if ((c.next -= dt) < 0) { c.next += c.every; c.live = [c.x, c.y]; stream.push({ c, x: c.x, y: c.y, t: clock }); pings++; }
      c.sx += (c.live[0] - c.sx) * Math.min(1, dt * 14); c.sy += (c.live[1] - c.sy) * Math.min(1, dt * 14);
      while (c.trail.length && c.trail[0].t < clock - KEEP) c.trail.shift();
    }
    rate = mix(rate, pings / Math.max(dt, .001), 1 - Math.exp(-dt * 1.4));
    const waiting = stream.reduce((n, e) => n + !e.corner, 0);
    if (running && busy <= 0 && (waiting >= BATCH || since >= FLUSH)) {
      let n = 0, k = 0;
      while (k < stream.length && n < BATCH) { if (!stream[k].corner) n++; stream[k].c.trail.push(stream[k]); k++; }
      stream.splice(0, k); written += n; since = 0; busy = .11;
    }
    if ((shown -= dt) < 0) { shown = .2; tell(waiting); }
  }
  const fmt = n => Math.round(n).toLocaleString('en-US');
  function tell(waiting) { [rate, couriers.length, waiting, written].forEach((v, i) => { const s = fmt(v); if (cells[i].textContent !== s) cells[i].textContent = s; }); }

  const fig = stage(canvas, {
    step,
    draw(ctx, w, h) {
      const k = Math.max(w / W, h / H), ox = (w - W * k) / 2, X = x => ox + x * k, Y = y => y * k;
      ctx.lineJoin = 'round'; ctx.lineCap = 'butt'; ctx.lineWidth = 1.5;
      for (const c of couriers) for (let i = 0; i < c.trail.length - 1; i += 7) {   // short runs, so joints don't double up
        const run = c.trail.slice(i, i + 8);
        ctx.strokeStyle = alpha(C.ink, .36 * clamp(1 - (clock - run[run.length - 1].t) / KEEP, 0, 1));
        ctx.beginPath(); run.forEach((p, n) => n ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))); ctx.stroke();
      }
      let inside = 0;
      if (spot) { ctx.fillStyle = alpha(C.hot, .09); ctx.strokeStyle = C.hot; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(spot[0], spot[1], 62, 0, 7); ctx.fill(); ctx.stroke(); }
      for (const c of couriers) {
        const x = X(c.sx), y = Y(c.sy), near = spot && Math.hypot(x - spot[0], y - spot[1]) < 62;
        if (near) inside++;
        ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
        ctx.fillStyle = near ? C.hot : C.ink; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
      }
      if (spot) {
        ctx.font = `500 12px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const text = `${inside} nearby`, tw = ctx.measureText(text).width + 14, tx = clamp(spot[0], tw / 2 + 4, w - tw / 2 - 4), ty = spot[1] > 84 ? spot[1] - 74 : spot[1] + 74;
        ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(tx - tw / 2, ty - 11, tw, 22, 5); ctx.fill(); ctx.fillStyle = C.bg; ctx.fillText(text, tx, ty + .5);
      }
    }
  });
  stop.addEventListener('click', () => {
    running = !running;
    stop.setAttribute('aria-pressed', !running);
    stop.textContent = running ? 'Stop the writer' : 'Start the writer';
    says.textContent = running ? 'Catching up, 200 rows at a time.' : 'History is frozen. Live positions don’t notice.';
    fig.wake();
  });
  more.addEventListener('click', () => { if (couriers.length < 160) hire(20); else says.textContent = '160 couriers is plenty for one small city.'; fig.wake(); });
  const aim = e => { spot = at(canvas, e); if (still) fig.paint(); };
  canvas.addEventListener('pointermove', aim);
  canvas.addEventListener('pointerdown', aim);
  canvas.addEventListener('pointerleave', () => { spot = null; });
  hire(40);
  for (let i = 0; i < 60 * 22; i++) step(1 / 60);  // open on a city already moving
  fig.paint();
}
