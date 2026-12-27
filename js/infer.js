// Infer: UC Berkeley AI Hackathon, June 2026. Two arms fold cloth from geometry alone, no training data.
// Score the outline for places to grab (corners win), lift together, lower together, check, and
// measure everything again on the next try. The cloth is a small mass-spring sheet.
const Infer = () => {
  const N = 13, GAP = 15.5, COUNT = N * N, id = (i, j) => j * N + i;
  const x = new Float32Array(COUNT), y = new Float32Array(COUNT), z = new Float32Array(COUNT);
  const px = new Float32Array(COUNT), py = new Float32Array(COUNT), pz = new Float32Array(COUNT), top = new Uint8Array(COUNT);
  const links = [];
  const link = (a, b, k, stiff) => links.push([a, b, k * GAP, stiff]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (i < N - 1) link(id(i, j), id(i + 1, j), 1, 1);
    if (j < N - 1) link(id(i, j), id(i, j + 1), 1, 1);
    if (i < N - 1 && j < N - 1) { link(id(i, j), id(i + 1, j + 1), Math.SQRT2, .5); link(id(i + 1, j), id(i, j + 1), Math.SQRT2, .5); }
    if (i < N - 2) link(id(i, j), id(i + 2, j), 2, .16);
    if (j < N - 2) link(id(i, j), id(i, j + 2), 2, .16);
  }
  const ring = [];                               // the outline, once around
  for (let i = 0; i < N - 1; i++) ring.push(id(i, 0));
  for (let j = 0; j < N - 1; j++) ring.push(id(N - 1, j));
  for (let i = N - 1; i > 0; i--) ring.push(id(i, N - 1));
  for (let j = N - 1; j > 0; j--) ring.push(id(0, j));
  const M = ring.length;

  const arms = [58, 302].map(bx => ({ bx, by: 372, x: bx + (bx < 180 ? 10 : -10), y: 306, z: 40, hold: -1, home: [bx + (bx < 180 ? 10 : -10), 306], ready: false }));
  let phase = 0, t = 0, tries = 1, folds = 0, slips = 0, plan = null, scores = new Float32Array(M), pull = null, fate = 0, fresh = null, clock = 0, message = '';

  function lay(flat) {
    const a = (Math.random() - .5) * .34, c = Math.cos(a), s = Math.sin(a), cx = 180 + (Math.random() - .5) * 26, cy = 158 + (Math.random() - .5) * 12, to = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i - 6) * GAP, v = (j - 6) * GAP; to.push([cx + u * c - v * s, cy + u * s + v * c]); }
    if (flat) to.forEach(([u, v], k) => { x[k] = px[k] = u; y[k] = py[k] = v; z[k] = pz[k] = 0; });
    top.fill(0);
    fate = Math.random() < .4 ? .25 + Math.random() * .45 : 0;   // sometimes a grip fails, as it did for us
    tries = 1;
    return to;
  }
  lay(true);

  // Graspability of each outline point: how sharply the edge turns there
  function measure() {
    for (let i = 0; i < M; i++) {
      const a = ring[(i + M - 3) % M], b = ring[i], c = ring[(i + 3) % M];
      const u = [x[b] - x[a], y[b] - y[a]], v = [x[c] - x[b], y[c] - y[b]], l = Math.hypot(...u) * Math.hypot(...v) || 1;
      scores[i] = clamp(Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / l, -1, 1)) / (Math.PI / 2), 0, 1);
    }
    const best = [], rest = [...scores.keys()].sort((p, q) => scores[q] - scores[p]);
    for (const i of rest) { if (best.every(k => Math.min(Math.abs(k - i), M - Math.abs(k - i)) > 6)) best.push(i); if (best.length === 4) break; }
    best.sort((p, q) => p - q);
    let win = null;
    for (let k = 0; k < 4; k++) {
      let [a, b, tb, ta] = [0, 1, 2, 3].map(d => ring[best[(k + d) % 4]]);
      const gap = Math.max(Math.hypot(x[a] - x[ta], y[a] - y[ta]), Math.hypot(x[b] - x[tb], y[b] - y[tb]));
      if (gap < 50) continue;
      const near = (y[a] + y[b]) / 2;
      if (x[a] > x[b]) [a, b, ta, tb] = [b, a, tb, ta];
      if (!win || near > win.near) win = { near, from: [a, b], to: [[x[ta], y[ta]], [x[tb], y[tb]]], mates: [ta, tb] };
    }
    return win && { ...win, start: win.from.map(k => [x[k], y[k]]) };
  }

  const go = (arm, tx, ty, tz, v, dt) => {
    const dx = tx - arm.x, dy = ty - arm.y, dz = tz - arm.z, d = Math.hypot(dx, dy, dz), s = Math.min(d, v * dt);
    if (d > .01) { arm.x += dx / d * s; arm.y += dy / d * s; arm.z += dz / d * s; }
    return d - s < 1;
  };
  const release = () => { for (const a of arms) a.hold = -1; };
  const enter = p => { phase = p; t = 0; for (const a of arms) a.ready = false; };
  function slip(k = Math.random() < .5 ? 0 : 1) {
    if (phase < 2 || phase > 3 || arms[k].hold < 0) return false;
    release(); slips++; tries++;
    message = `The ${k ? 'right' : 'left'} grip slipped. Measuring again.`;
    enter(5);
    return true;
  }

  function control(dt) {
    t += dt;
    const homeward = () => arms.map(a => go(a, a.home[0], a.home[1], 40, 330, dt)).every(Boolean);
    if (phase === 0) {
      homeward();
      if (t > .15) { const p = measure(); if (p) plan = p; else { enter(4); return; } }
      message = tries > 1 ? `Try ${tries}. New outline, new corners.` : 'Scoring the outline. Corners hold best.';
      if (t > 1.15) enter(1);
    } else if (phase === 1) {
      message = 'Grasping the two near corners.';
      arms.forEach((a, k) => {
        if (a.ready) return;
        const p = plan.from[k], over = Math.hypot(a.x - x[p], a.y - y[p]) < 3;
        if (go(a, x[p], y[p], over ? 2 : 34, 300, dt) && over) { a.ready = true; a.hold = p; }
      });
      if (arms.every(a => a.ready)) { plan.start = plan.from.map(k => [x[k], y[k]]); enter(2); }
    } else if (phase === 2 || phase === 3) {
      const up = phase === 2, s = clamp(t / .95, 0, 1), w = up ? ease(s) * .5 : .5 + ease(s) * .5;
      message = up ? 'Lifting. Neither arm goes down until both are up.' : 'Lowering onto the far corners.';
      arms.forEach((a, k) => {
        const [sx, sy] = plan.start[k], [ex, ey] = plan.to[k];
        a.x = mix(sx, ex, w); a.y = mix(sy, ey, w); a.z = 2 + Math.sin(w * Math.PI) * Math.min(78, Math.hypot(ex - sx, ey - sy) * .43);
      });
      if (fate && tries === 1 && w > fate) { fate = 0; if (slip()) return; }
      if (s === 1 && t > 1.02) { if (up) enter(3); else { release(); enter(4); } }
    } else if (phase === 4) {
      message = 'Checking the fold.';
      homeward();
      if (t > .8) {
        const off = plan ? Math.max(...plan.from.map((p, k) => Math.hypot(x[p] - x[plan.mates[k]], y[p] - y[plan.mates[k]]))) : 0;
        if (off < 24 || tries > 4) { folds++; message = tries > 4 ? 'Close enough. Shaking it out.' : `Folded on try ${tries}.`; enter(6); }
        else { tries++; enter(0); }
      }
    } else if (phase === 5) { homeward(); if (t > .75) enter(0); }
    else if (phase === 6) { homeward(); if (t > 2.3) { fresh = { from: [...x].map((v, k) => [v, y[k], z[k]]), to: lay(false) }; enter(7); } }
    else {                                       // shake it out flat again
      const w = ease(clamp(t / .8, 0, 1));
      message = 'Shaking it out for another go.';
      fresh.to.forEach(([u, v], k) => { const [a, b, c] = fresh.from[k]; x[k] = px[k] = mix(a, u, w); y[k] = py[k] = mix(b, v, w); z[k] = pz[k] = mix(c, 0, w) + Math.sin(w * Math.PI) * (26 + 10 * Math.sin(k * .7 + t * 9)); });
      if (w === 1) { fresh = null; enter(0); }
    }
  }

  function cloth(dt) {
    const pins = arms.map(a => a.hold).filter(k => k >= 0);
    for (let k = 0; k < COUNT; k++) {
      const vx = (x[k] - px[k]) * .985, vy = (y[k] - py[k]) * .985, vz = (z[k] - pz[k]) * .985;
      px[k] = x[k]; py[k] = y[k]; pz[k] = z[k];
      x[k] += vx; y[k] += vy; z[k] += vz - 1500 * dt * dt;
      if (z[k] > 10) top[k] = 1;
    }
    const pin = () => {
      for (const a of arms) if (a.hold >= 0) { x[a.hold] = a.x; y[a.hold] = a.y; z[a.hold] = a.z; }
      if (pull) { x[pull.k] = pull.x; y[pull.k] = pull.y; z[pull.k] = 16; }
    };
    for (let r = 0; r < 9; r++) {
      pin();
      for (const [a, b, len, stiff] of links) {
        const dx = x[b] - x[a], dy = y[b] - y[a], dz = z[b] - z[a], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        if (stiff < .3 && d > len) continue;     // bending only pushes back when squeezed
        const f = (d - len) / d * .5 * stiff;
        x[a] += dx * f; y[a] += dy * f; z[a] += dz * f; x[b] -= dx * f; y[b] -= dy * f; z[b] -= dz * f;
      }
    }
    pin();
    for (let k = 0; k < COUNT; k++) {
      const floor = top[k] ? 2 : 0;
      if (z[k] <= floor) { z[k] = floor; const grip = pull ? .45 : .82; px[k] += (x[k] - px[k]) * grip; py[k] += (y[k] - py[k]) * grip; pz[k] = z[k]; }
      x[k] = clamp(x[k], 8, 352); y[k] = clamp(y[k], 8, 352);
    }
    if (pull && pins.length) for (let k = 0; k < 2; k++) {       // pull hard enough and it lets go
      const h = arms[k].hold;
      if (h < 0) continue;
      const d = Math.hypot(pull.x - arms[k].x, pull.y - arms[k].y), i = h % N, j = Math.floor(h / N), rest = Math.hypot(i - pull.k % N, j - Math.floor(pull.k / N)) * GAP;
      if (d > rest + 30) { slip(k); break; }
    }
  }

  function step(dt) {
    clock += dt;
    if (!(pull && phase < 2)) control(dt); else { message = 'Waiting for you to let go.'; if (phase === 1) { release(); enter(0); } for (const a of arms) go(a, a.home[0], a.home[1], 40, 330, dt); }
    if (phase !== 7) { cloth(dt / 2); cloth(dt / 2); }
  }

  const quads = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) quads.push({ k: [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)], i, j, z: 0 });
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function draw(ctx) {
    ctx.fillStyle = C.faint;
    for (let a = 24; a < 360; a += 39) for (let b = 24; b < 360; b += 39) ctx.fillRect(a - .75, b - .75, 1.5, 1.5);
    const face = rgb(C.dark ? '#d9d4c8' : '#ffffff'), back = rgb(C.dark ? '#ff7a42' : '#e8602c'), edge = C.dark ? '#00000055' : '#00000038';
    const path = q => { ctx.beginPath(); q.k.forEach((k, n) => n ? ctx.lineTo(x[k], y[k]) : ctx.moveTo(x[k], y[k])); ctx.closePath(); };
    ctx.fillStyle = C.dark ? '#00000030' : '#2a201412';
    for (const q of quads) {
      q.z = (z[q.k[0]] + z[q.k[1]] + z[q.k[2]] + z[q.k[3]]) / 4 + q.k.reduce((s, k) => s + top[k], 0) * .4;
      ctx.beginPath(); q.k.forEach((k, n) => { const u = x[k] + 3 + z[k] * .28, v = y[k] + 4 + z[k] * .4; n ? ctx.lineTo(u, v) : ctx.moveTo(u, v); }); ctx.closePath(); ctx.fill();
    }
    for (const q of [...quads].sort((a, b) => a.z - b.z)) {
      const [a, b, c, d] = q.k, ux = x[c] - x[a], uy = y[c] - y[a], uz = z[c] - z[a], vx = x[d] - x[b], vy = y[d] - y[b], vz = z[d] - z[b];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1, front = nz > 0;
      nx /= l; ny /= l; nz /= l; if (!front) { nx = -nx; ny = -ny; nz = -nz; }
      const light = clamp(.7 + .3 * (nx * -.4 + ny * -.5 + nz * .77) / .77, .5, 1.04), stripe = front && (q.j === 1 || q.j === 10) ? .9 : 1;
      const col = (front ? face : back).map((v, n) => Math.min(255, Math.round(v * light * (n ? stripe : 1))));
      ctx.fillStyle = ctx.strokeStyle = `rgb(${col})`; ctx.lineWidth = .8;
      path(q); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = edge; ctx.lineWidth = 1;
      const side = (p, r) => { ctx.beginPath(); ctx.moveTo(x[p], y[p]); ctx.lineTo(x[r], y[r]); ctx.stroke(); };
      if (q.j === 0) side(a, b); if (q.j === N - 2) side(d, c); if (q.i === 0) side(a, d); if (q.i === N - 2) side(b, c);
    }
    if (phase < 2 && plan) {                     // the scores it is working from
      const show = phase === 0 ? clamp((t - .15) * 5, 0, 1) : .55;
      ring.forEach((k, i) => { ctx.fillStyle = scores[i] > .6 ? alpha(C.hot, show) : alpha(C.ink, show * .5); ctx.beginPath(); ctx.arc(x[k], y[k], 1.3 + scores[i] * 3.6, 0, 7); ctx.fill(); });
      ctx.strokeStyle = alpha(C.hot, show); ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]);
      plan.from.forEach((k, n) => { ctx.beginPath(); ctx.arc(x[k], y[k], 11, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x[k], y[k] - 11); ctx.lineTo(plan.to[n][0], plan.to[n][1]); ctx.stroke(); });
      ctx.setLineDash([]);
    }
    arms.forEach((a, n) => arm(ctx, a, n ? 1 : -1));
    ctx.font = `11.5px ${MONO}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.ink;
    ctx.fillText(`${folds} fold${folds === 1 ? '' : 's'}, ${slips} slip${slips === 1 ? '' : 's'}`, 16, 20);
  }
  function arm(ctx, a, side) {
    const L = 156, dx = a.x - a.bx, dy = a.y - a.by, d = clamp(Math.hypot(dx, dy), 20, L * 2 - 1), base = Math.atan2(dy, dx), bend = Math.acos(d / 2 / L);
    const e = [a.bx + Math.cos(base + side * bend) * L, a.by + Math.sin(base + side * bend) * L], lift = a.z * .3;
    const metal = C.dark ? '#c9c6be' : '#22211f', wire = '#d8331c';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = C.dark ? '#00000045' : '#00000018'; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(a.bx + 5, a.by + 8); ctx.lineTo(e[0] + 12, e[1] + 18); ctx.lineTo(a.x + lift, a.y + lift * 1.4 + 3); ctx.stroke();
    ctx.strokeStyle = metal; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(a.bx, a.by); ctx.lineTo(...e); ctx.stroke();
    ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(...e); ctx.lineTo(a.x, a.y); ctx.stroke();
    ctx.strokeStyle = wire; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(a.bx + 3 * side, a.by); ctx.lineTo(e[0] + 2 * side, e[1]); ctx.lineTo(mix(e[0], a.x, .86), mix(e[1], a.y, .86)); ctx.stroke();
    ctx.fillStyle = metal; ctx.beginPath(); ctx.arc(...e, 10, 0, 7); ctx.fill();
    ctx.fillStyle = C.panel; ctx.beginPath(); ctx.arc(...e, 3.6, 0, 7); ctx.fill();
    const g = Math.atan2(a.y - e[1], a.x - e[0]), wide = a.hold >= 0 ? 3.2 : 6.5;
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(g);
    ctx.fillStyle = metal; ctx.beginPath(); ctx.roundRect(-13, -8, 9, 16, 2.5); ctx.fill();
    ctx.strokeStyle = metal; ctx.lineWidth = 3.4;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-6, s * 6); ctx.lineTo(2, s * wide); ctx.lineTo(8, s * wide * .8); ctx.stroke(); }
    ctx.restore();
  }

  const nearest = (u, v) => { let b = 0, d = 1e9; for (let k = 0; k < COUNT; k++) { const e = (x[k] - u) ** 2 + (y[k] - v) ** 2 - z[k]; if (e < d) { d = e; b = k; } } return [b, Math.sqrt(Math.max(0, d))]; };
  return {
    title: 'Infer', award: 'UC Berkeley AI Hackathon, Jun 2026',
    about: 'Two arms that fold cloth with zero training data. They score the outline, take the corners, and measure again after every try. Pull the cloth out of their hands.',
    loop: ['measure', 'grasp', 'lift', 'lower', 'check'],
    links: [['Devpost', 'https://devpost.com/software/infer-t3smnh'], ['Video', 'https://www.youtube.com/watch?v=KXXXyBaSm2k']],
    buttons: [
      ['Make it slip', () => { if (!slip()) fate = .3; }],
      ['Mess it up', () => { if (phase === 7) return; release(); enter(5); for (let k = 0; k < COUNT; k++) { const i = k % N, j = Math.floor(k / N); px[k] = x[k] - Math.sin(i * .9 + clock) * 5; py[k] = y[k] - Math.cos(j * .8 + clock * 1.7) * 5; pz[k] = z[k] - 4; } }]
    ],
    label: 'Two robot arms folding a cloth on a table. Drag the cloth to pull it away.',
    drag: true,
    tap: (u, v) => { if (phase === 7) return; const [k, d] = nearest(u, v); if (d < 26) pull = { k, x: u, y: v }; },
    move: (u, v) => { if (pull) { pull.x = clamp(u, 8, 352); pull.y = clamp(v, 8, 352); } },
    drop: () => { pull = null; },
    step, draw,
    get phase() { return Math.min(phase, 4) === 4 && phase === 5 ? 0 : Math.min(phase, 4); }, get line() { return message; },
    test: { x, y, z, slip, get folds() { return folds; }, get slips() { return slips; }, get tries() { return tries; }, get phase() { return phase; } }
  };
};
if (typeof module !== 'undefined') module.exports = Infer;
