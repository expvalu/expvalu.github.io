// Ember: first place, hardware, HackPrinceton 2026. A small simulation of its decision loop.
// Patrol a set path, detect a possible fire, confirm it, drive to the right distance, squeeze the trigger.
// The real robot detected flames with a trained vision model on a Jetson; here the simulation just knows.
const Ember = () => {
  const walls = [
    [14, 14, 346, 14], [14, 14, 14, 346], [14, 346, 346, 346], [346, 14, 346, 252], [346, 312, 346, 346],
    [14, 152, 70, 152], [120, 152, 248, 152], [298, 152, 346, 152], [186, 14, 186, 152], [238, 346, 238, 276]
  ];
  const benches = [[84, 72, 44, 22], [244, 66, 54, 24], [74, 250, 58, 24], [138, 250, 40, 24]];
  const rooms = [['Lab', 26, 36, 14, 14, 186, 152], ['Storage', 198, 36, 186, 14, 346, 152], ['Hall', 26, 334, 14, 152, 238, 346], ['Exit', 304, 334, 238, 152, 346, 346]];
  const roomAt = (x, y) => (rooms.find(r => x >= r[3] && x <= r[5] && y >= r[4] && y <= r[6]) || rooms[2])[0];
  const beat = [[95, 206], [95, 150], [50, 112], [46, 50], [106, 48], [156, 60], [150, 120], [95, 150], [95, 206], [196, 214], [273, 206], [273, 150], [218, 112], [214, 46], [272, 42], [322, 50], [320, 118], [273, 150], [273, 206], [306, 280], [268, 230], [204, 226], [206, 310], [120, 312], [40, 312], [42, 224]];

  const R = 11, REACH = 175, HALF = 35 * Math.PI / 180, STAND = 46;
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // First wall hit along a ray, or the full reach
  const ray = (x, y, a, reach) => {
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = reach;
    for (const [x1, y1, x2, y2] of walls) {
      const ex = x2 - x1, ey = y2 - y1, det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((x1 - x) * ey - (y1 - y) * ex) / det, u = ((x1 - x) * dy - (y1 - y) * dx) / det;
      if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return best;
  };
  const clear = (a, b) => { const d = dist(a, b); return ray(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), d + 1) > d - .5; };

  // Free floor on a 9 px grid, for driving anywhere
  const N = 40, G = 9, open = new Uint8Array(N * N);
  const near = (x, y, r) => walls.some(([x1, y1, x2, y2]) => {
    const l = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = clamp(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / l, 0, 1);
    return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)) < r;
  });
  const onBench = (x, y, r) => benches.some(([bx, by, bw, bh]) => x > bx - r && x < bx + bw + r && y > by - r && y < by + bh + r);
  const free = (x, y, r = R) => x > 14 + r && x < 346 - r && y > 14 + r && y < 346 - r && !near(x, y, r) && !onBench(x, y, r);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) open[j * N + i] = +free((i + .5) * G, (j + .5) * G);
  const cell = p => {
    let best = -1, d = 1e9;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (open[j * N + i]) {
      const e = ((i + .5) * G - p.x) ** 2 + ((j + .5) * G - p.y) ** 2;
      if (e < d) { d = e; best = j * N + i; }
    }
    return best;
  };
  const spot = c => ({ x: (c % N + .5) * G, y: (Math.floor(c / N) + .5) * G });
  const straight = (a, b) => { const d = dist(a, b), k = Math.ceil(d / 4); for (let i = 1; i < k; i++) if (!free(mix(a.x, b.x, i / k), mix(a.y, b.y, i / k), R - 2)) return false; return true; };
  function route(from, to) {
    const s = cell(from), g = cell(to), cost = new Float32Array(N * N).fill(1e9), back = new Int32Array(N * N).fill(-1), todo = [s];
    cost[s] = 0;
    while (todo.length) {
      let k = 0;
      for (let i = 1; i < todo.length; i++) if (cost[todo[i]] < cost[todo[k]]) k = i;
      const c = todo.splice(k, 1)[0];
      if (c === g) break;
      const i = c % N, j = Math.floor(c / N);
      for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) {
        const x = i + di, y = j + dj, m = y * N + x;
        if ((!di && !dj) || x < 0 || y < 0 || x >= N || y >= N || !open[m] || (di && dj && (!open[j * N + x] || !open[y * N + i]))) continue;
        const v = cost[c] + (di && dj ? 1.414 : 1);
        if (v < cost[m]) { if (cost[m] === 1e9) todo.push(m); cost[m] = v; back[m] = c; }
      }
    }
    const pts = [];
    for (let c = g; c >= 0; c = back[c]) pts.unshift(spot(c));
    const out = [];
    let a = from;
    for (let i = 0; i < pts.length;) {
      let j = pts.length - 1;
      while (j > i && !straight(a, pts[j])) j--;
      out.push(a = pts[j]);
      i = j + 1;
    }
    return { path: out, length: cost[g] * G };
  }

  const bot = { x: 95, y: 206, a: -Math.PI / 2 };
  let phase = 0, t = 0, goal = null, path = [], at = 1, clock = 0, told = 0;
  let fires = [], lamps = [], puffs = [], marks = [], out = 0, wifi = true, quiet = 1.2, mine = true, aim = null;
  let line = 'On patrol.';
  const say = s => { line = s; told = clock; };

  const sees = p => dist(bot, p) < REACH && Math.abs(turn(bot.a, Math.atan2(p.y - bot.y, p.x - bot.x))) < HALF && clear(bot, p);
  const face = (p, dt) => { const d = turn(bot.a, Math.atan2(p.y - bot.y, p.x - bot.x)); bot.a += clamp(d, -4.4 * dt, 4.4 * dt); return Math.abs(d) < .06; };
  function drive(p, v, dt) {
    const d = dist(bot, p);
    if (d < 5) return true;
    const e = turn(bot.a, Math.atan2(p.y - bot.y, p.x - bot.x));
    bot.a += clamp(e, -3.8 * dt, 3.8 * dt);
    const s = Math.min(d, v * dt * Math.max(0, Math.cos(e)) ** 3);
    bot.x += Math.cos(bot.a) * s; bot.y += Math.sin(bot.a) * s;
    return false;
  }
  // A place to stand: right distance from the fire, clear view of it, shortest drive
  function stand(f) {
    let best = null;
    for (const r of [STAND, STAND + 9, STAND - 8, STAND + 20]) {
      for (let i = 0; i < 20; i++) {
        const p = { x: f.x + Math.cos(i * Math.PI / 10) * r, y: f.y + Math.sin(i * Math.PI / 10) * r };
        if (!free(p.x, p.y) || !clear(p, f)) continue;
        const w = route(bot, p);
        if (!best || w.length < best.length) best = { ...w, end: p };
      }
      if (best) break;
    }
    return best ? [...best.path.slice(0, -1), best.end] : [];
  }
  function resume() {
    phase = 0; goal = null;
    let d = 1e9;
    beat.forEach(([x, y], i) => { const e = Math.hypot(x - bot.x, y - bot.y); if (e < d && straight(bot, { x, y })) { d = e; at = i; } });
    path = d < 1e9 ? [] : route(bot, { x: beat[at][0], y: beat[at][1] }).path;
  }
  function light(x, y) {
    if (fires.length > 3) fires.shift();
    let p = { x: clamp(x, 26, 334), y: clamp(y, 26, 334) };
    if (near(p.x, p.y, 13)) { const q = spot(cell(p)); p = q; }
    fires.push({ ...p, heat: .35, born: clock, seed: Math.random() * 9 });
  }
  const somewhere = () => { for (;;) { const p = { x: 30 + Math.random() * 300, y: 30 + Math.random() * 300 }; if (free(p.x, p.y, 14) && dist(p, bot) > 90) return p; } };

  function step(dt) {
    clock += dt; t += dt;
    for (const f of fires) f.heat = Math.min(1, f.heat + dt * .09);
    if (mine && !fires.length && phase === 0 && (quiet -= dt) < 0) { const p = somewhere(); light(p.x, p.y); quiet = 5; }
    puffs = puffs.filter(p => (p.age += dt) < p.life);
    for (const p of puffs) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2.2 * dt; p.vy *= 1 - 2.2 * dt; }
    marks = marks.filter(m => (m.age += dt) < 14);

    if (phase === 0) {
      if (path.length) { if (drive(path[0], 58, dt)) path.shift(); }
      else if (drive({ x: beat[at][0], y: beat[at][1] }, 58, dt)) at = (at + 1) % beat.length;
      const hot = fires.find(sees), lamp = lamps.find(l => !l.known && sees(l));
      goal = hot || lamp || null;
      if (goal) { phase = 1; t = 0; say(`Something in the ${goal.room = roomAt(goal.x, goal.y)} could be a fire.`); }
      else if (clock - told > 3.5) say(out ? `On patrol. ${out} fire${out > 1 ? 's' : ''} out so far.` : 'On patrol.');
    } else if (phase === 1) {
      if (face(goal, dt) && t > .3) { phase = 2; t = 0; say('Holding still to confirm.'); }
    } else if (phase === 2) {
      face(goal, dt);
      if (goal.lamp && t > .75) { goal.known = true; say('Just a lamp. Moving on.'); resume(); }
      else if (t > 1) { phase = 3; t = 0; path = stand(goal); say(`Fire confirmed in the ${goal.room}. Leaving the patrol path.`); }
    } else if (phase === 3) {
      if (path.length) { if (drive(path[0], 86, dt)) path.shift(); }
      else if (face(goal, dt)) { phase = 4; t = 0; say('Right distance. Pulling the trigger.'); }
      if (t > 14) { path = stand(goal); t = 0; }
    } else {
      face(goal, dt);
      if (t > .25) {
        goal.heat -= dt * .8;
        for (let i = 0; i < 2; i++) { const a = bot.a + (Math.random() - .5) * .34, v = 120 + Math.random() * 70; puffs.push({ x: bot.x + Math.cos(bot.a) * 16, y: bot.y + Math.sin(bot.a) * 16, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: .5 + Math.random() * .5 }); }
      }
      if (goal.heat <= 0) {
        const took = clock - goal.born;
        fires = fires.filter(f => f !== goal); marks.push({ x: goal.x, y: goal.y, age: 0 }); out++;
        say(`Out, ${took.toFixed(1)} seconds after it started.`);
        const next = fires.find(sees);
        if (next) { goal = next; next.room = roomAt(next.x, next.y); phase = 1; t = 0; } else resume();
      }
    }
  }

  function flame(ctx, x, y, s, time) {
    const lick = Math.sin(time * 13) * .07 + Math.sin(time * 7.3) * .05;
    for (const [k, color] of [[1, C.hot], [.58, C.amber]]) {
      const r = s * k * (1 + lick), h = r * (1.9 + Math.sin(time * 9 + k * 5) * .16), sway = Math.sin(time * 6 + k) * r * .14;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x + sway, y - h * .72);
      ctx.bezierCurveTo(x + r * .5, y - h * .3, x + r, y - h * .05, x + r * .78, y + r * .42);
      ctx.bezierCurveTo(x + r * .5, y + r * .92, x - r * .5, y + r * .92, x - r * .78, y + r * .42);
      ctx.bezierCurveTo(x - r, y - h * .05, x - r * .46, y - h * .16, x + sway, y - h * .72);
      ctx.fill();
    }
  }
  function draw(ctx) {
    ctx.fillStyle = C.bg; ctx.fillRect(14, 14, 332, 332);
    ctx.fillStyle = C.panel;
    for (const b of benches) { ctx.beginPath(); ctx.roundRect(...b, 3); ctx.fill(); }
    for (const m of marks) { ctx.fillStyle = alpha(C.ink, .13 * (1 - m.age / 14)); ctx.beginPath(); ctx.ellipse(m.x, m.y + 3, 13, 9, .3, 0, 7); ctx.fill(); }
    ctx.strokeStyle = C.faint; ctx.lineWidth = 1; ctx.setLineDash([1, 5]); ctx.lineCap = 'round';
    ctx.beginPath(); beat.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);

    const alert = phase > 0;
    ctx.fillStyle = alert ? alpha(C.hot, .15) : alpha(C.ink, .075);
    ctx.beginPath(); ctx.moveTo(bot.x, bot.y);
    for (let i = 0; i <= 34; i++) { const a = bot.a - HALF + HALF * 2 * i / 34, d = ray(bot.x, bot.y, a, REACH); ctx.lineTo(bot.x + Math.cos(a) * d, bot.y + Math.sin(a) * d); }
    ctx.closePath(); ctx.fill();

    ctx.strokeStyle = C.ink; ctx.lineWidth = 3;
    ctx.beginPath(); for (const [a, b, c, d] of walls) { ctx.moveTo(a, b); ctx.lineTo(c, d); } ctx.stroke();
    ctx.fillStyle = C.dim; ctx.font = `11px ${MONO}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    for (const [name, x, y] of rooms) ctx.fillText(name, x, y);

    for (const l of lamps) {
      ctx.fillStyle = alpha(C.amber, .2); ctx.beginPath(); ctx.arc(l.x, l.y, 17, 0, 7); ctx.fill();
      ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(l.x, l.y, 6, 0, 7); ctx.fill();
      ctx.strokeStyle = C.amber; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(l.x + Math.cos(a) * 9, l.y + Math.sin(a) * 9); ctx.lineTo(l.x + Math.cos(a) * 12, l.y + Math.sin(a) * 12); }
      ctx.stroke();
    }
    for (const f of fires) {
      const s = 5 + f.heat * 8;
      ctx.fillStyle = alpha(C.hot, .13); ctx.beginPath(); ctx.arc(f.x, f.y, s * 2.3, 0, 7); ctx.fill();
      flame(ctx, f.x, f.y + 2, s, clock + f.seed);
    }

    if (phase === 1 || phase === 2) {            // checking what it saw
      const k = phase === 1 ? 0 : clamp(t / (goal.lamp ? .75 : 1), 0, 1), r = 19;
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { ctx.beginPath(); ctx.moveTo(goal.x + sx * r, goal.y + sy * (r - 7)); ctx.lineTo(goal.x + sx * r, goal.y + sy * r); ctx.lineTo(goal.x + sx * (r - 7), goal.y + sy * r); ctx.stroke(); }
      ctx.fillStyle = alpha(C.ink, .15); ctx.fillRect(goal.x - r, goal.y + r + 5, r * 2, 3);
      ctx.fillStyle = C.ink; ctx.fillRect(goal.x - r, goal.y + r + 5, r * 2 * k * (goal.lamp ? .45 : 1), 3);
    }

    for (const p of puffs) { ctx.fillStyle = alpha(C.dark ? '#ffffff' : '#8d8a83', .5 * (1 - p.age / p.life)); ctx.beginPath(); ctx.arc(p.x, p.y, 2 + p.age * 15, 0, 7); ctx.fill(); }

    ctx.save(); ctx.translate(bot.x, bot.y); ctx.rotate(bot.a);
    ctx.fillStyle = C.dark ? '#77756f' : '#3a3936';
    for (const [x, y] of [[-9, -11], [4, -11], [-9, 7], [4, 7]]) { ctx.beginPath(); ctx.roundRect(x, y, 8, 4, 1.5); ctx.fill(); }
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(-13, -8, 26, 16, 3); ctx.fill();
    ctx.fillStyle = '#d8331c'; ctx.beginPath(); ctx.arc(-6, 0, 5.2, 0, 7); ctx.fill();
    ctx.fillStyle = C.bg; ctx.beginPath(); ctx.roundRect(7, -6, 3.5, 12, 1.5); ctx.fill();
    ctx.strokeStyle = C.bg; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = wifi ? C.dim : C.hot; ctx.lineWidth = 1.6; ctx.beginPath();
    for (const r of [4, 8, 12]) { ctx.moveTo(326 + Math.cos(-2.36) * r, 37 + Math.sin(-2.36) * r); ctx.arc(326, 37, r, -2.36, -.78); }
    if (!wifi) { ctx.moveTo(316, 24); ctx.lineTo(336, 40); }
    ctx.stroke();
  }

  return {
    title: 'Ember', award: '1st place, Hardware · HackPrinceton at Princeton University, Apr 2026',
    about: 'It patrols a floor, finds a fire and puts it out with a real extinguisher, no network needed. A lamp shouldn’t fool it. Tap the floor to start a fire.',
    loop: ['patrol', 'detect', 'confirm', 'approach', 'extinguish'],
    links: [['Devpost', 'https://devpost.com/software/ember-rs7j9p'], ['Video', 'https://www.youtube.com/watch?v=eAb_lMbmE-w']],
    buttons: [
      ['Start a fire', () => { mine = false; const p = somewhere(); light(p.x, p.y); }],
      ['Turn on a lamp', () => { const p = somewhere(); lamps.push({ ...p, lamp: true }); if (lamps.length > 3) lamps.shift(); }],
      ['Cut the Wi-Fi', on => { wifi = !on; say(on ? 'Wi-Fi is off. Nothing changes: it all runs on board.' : 'Wi-Fi is back. It never needed it.'); }, true]
    ],
    label: 'Floor plan with a patrolling robot. Tap to start a fire.',
    tap: (x, y) => { mine = false; light(x, y); },
    step, draw,
    get phase() { return phase; }, get line() { return line; },
    test: { bot, walls, near, get fires() { return fires; }, get out() { return out; }, get lamps() { return lamps; } }
  };
};
if (typeof module !== 'undefined') module.exports = Ember;
