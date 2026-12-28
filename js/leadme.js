// LeadMe: second place, hardware, YHack 2026. The steering rule here is the one that ran on the cane:
// split the camera view 25 / 50 / 25, and if something between 0.6 and 2 m sits in the middle,
// say "Stop!" and arc toward the side with more room. One addition: it sticks with a side until
// the middle is clear, because in the exact center of a hallway the two sides tie on every frame.
const LeadMe = () => {
  const S = 56.25, LEFT_WALL = .3, RIGHT_WALL = 6.1, STOP = 2, BLIND = .6, FAR = 8, LEFT_END = .25, RIGHT_START = .75;
  const HALF = 43.5 * Math.PI / 180, SPREAD = Math.tan(HALF), HAND = 1.15;
  const kinds = { chair: .27, table: .42, suitcase: .24, plant: .26, backpack: .2 };
  const bot = { x: 3.2, y: 0, a: 0 }, man = { x: 3.2, y: -HAND, a: 0 };
  let things = [], ahead = 3.4, clock = 0, bumps = 0, quiet = 0, bubble = 0, hurt = 0, phase = 0, left = FAR, right = FAR, seen = [], stride = 0;
  let line = 'Nothing in the way. Going forward.';

  const angle = ratio => bot.a + Math.atan((ratio * 2 - 1) * SPREAD);
  // Depth along one direction: nearest object or wall
  const depth = a => {
    const dx = Math.sin(a), dy = Math.cos(a);
    let d = FAR + 1;
    if (dx < 0) d = Math.min(d, (LEFT_WALL - bot.x) / dx);
    if (dx > 0) d = Math.min(d, (RIGHT_WALL - bot.x) / dx);
    for (const o of things) {
      const ox = o.x - bot.x, oy = o.y - bot.y, along = ox * dx + oy * dy, off = Math.abs(ox * dy - oy * dx);
      if (along > 0 && off < o.r) d = Math.min(d, along - Math.sqrt(o.r * o.r - off * off));
    }
    return d;
  };
  // zone_distance(): 49 depth samples, keep 0.6 to 8 m, take the 10th percentile
  const zone = (from, to) => {
    const d = [];
    for (let i = 0; i < 7; i++) { const v = depth(angle(mix(from, to, i / 6))); if (v >= BLIND && v <= FAR) for (let k = 0; k < 7; k++) d.push(v); }
    d.sort((p, q) => p - q);
    return d.length ? d[Math.floor(d.length * .1)] : FAR;
  };
  const look = () => things.map(o => {
    const ox = o.x - bot.x, oy = o.y - bot.y, range = Math.hypot(ox, oy), off = Math.atan2(ox, oy) - bot.a, d = range - o.r;
    if (Math.abs(off) > HALF || range > FAR || depth(bot.a + off) < d - .3) return null;
    const ratio = .5 + Math.tan(off) / SPREAD / 2;
    return { o, d, blocks: ratio >= LEFT_END && ratio <= RIGHT_START && d > BLIND && d < STOP };
  }).filter(Boolean);

  const put = (x, y, kind) => { things.push({ x: clamp(x, LEFT_WALL + .3, RIGHT_WALL - .3), y, kind, r: kinds[kind], a: Math.random() * 6.28 }); if (things.length > 40) things.shift(); };

  function step(dt) {
    clock += dt; bubble -= dt; hurt -= dt;
    while (ahead < bot.y + 7) { put(LEFT_WALL + .5 + Math.random() * 4.8, ahead, pick(Object.keys(kinds))); ahead += 1.9 + Math.random() * 1.7; }
    things = things.filter(o => o.y > bot.y - 3);

    seen = look();
    const blocked = seen.some(s => s.blocks);
    left = zone(0, LEFT_END); right = zone(RIGHT_START, 1);
    let v = .95, spin = 0;
    if (hurt > .5) { v = -.5; phase = 0; }        // bumped: back up for a moment
    else if (blocked) {
      if (clock - quiet > 1.5) { quiet = clock; bubble = .9; }
      const pickLeft = left >= right;
      if (!phase || (phase === 1 ? right : left) > 2 * (phase === 1 ? left : right)) phase = pickLeft ? 1 : 2;
      spin = phase === 1 ? -1.3 : 1.3; v = .8;
      const m = d => d >= FAR ? '8+ m' : d.toFixed(1) + ' m';
      line = `${phase === 1 ? 'Arc left' : 'Arc right'}. Left has ${m(left)}, right has ${m(right)}.`;
    } else {
      phase = 0;
      if (hurt <= 0) line = 'Nothing in the way. Going forward.';
      // The person holding it straightens back out once the hallway ahead is open.
      const tight = things.some(o => { const dy = o.y - bot.y; return dy > -.3 && dy < 2.7 && Math.abs(o.x - bot.x) < o.r + .46; });
      const wall = (bot.x < LEFT_WALL + .6 && bot.a < 0) || (bot.x > RIGHT_WALL - .6 && bot.a > 0);
      if (!tight || wall) spin = -Math.sign(bot.a) * Math.min(wall ? 2.4 : .75, Math.abs(bot.a) / dt);
    }
    bot.a = clamp(bot.a + spin * dt, -1.25, 1.25);
    bot.x = clamp(bot.x + Math.sin(bot.a) * v * dt, LEFT_WALL + .22, RIGHT_WALL - .22);
    bot.y += Math.cos(bot.a) * v * dt;
    for (const o of things) {
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < o.r + .12 && hurt <= 0) { bumps++; hurt = 1; o.x += (o.x > bot.x ? 1 : -1) * .5; o.y += .25; line = 'Bump. That was closer than 0.6 m, where the camera is blind.'; }
    }
    // The person follows at arm's length.
    const gx = bot.x - man.x, gy = bot.y - man.y, g = Math.hypot(gx, gy);
    man.x += gx / g * (g - HAND); man.y += gy / g * (g - HAND);
    man.a += (Math.atan2(gx, gy) - man.a) * Math.min(1, dt * 5);
    stride += Math.abs(v) * dt;
  }

  const X = x => (x - 0) * S, Y = y => 268 - (y - bot.y) * S;
  function thing(ctx, o, hot) {
    ctx.save(); ctx.translate(X(o.x), Y(o.y)); ctx.rotate(o.a);
    const r = o.r * S;
    ctx.fillStyle = hot ? alpha(C.hot, .16) : C.panel; ctx.strokeStyle = hot ? C.hot : C.soft; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (o.kind === 'table') ctx.arc(0, 0, r, 0, 7);
    else if (o.kind === 'plant') for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2, q = r * (.8 + .2 * Math.cos(a * 7)); i ? ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q) : ctx.moveTo(q, 0); }
    else ctx.roundRect(-r * .86, -r * (o.kind === 'chair' ? .86 : .62), r * 1.72, r * (o.kind === 'chair' ? 1.72 : 1.24), o.kind === 'backpack' ? 7 : 4);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    if (o.kind === 'chair') ctx.roundRect(-r * .86, -r * .98, r * 1.72, r * .4, 3);
    else if (o.kind === 'suitcase') { ctx.moveTo(-r * .3, -r * .62); ctx.lineTo(-r * .3, r * .62); ctx.moveTo(r * .3, -r * .62); ctx.lineTo(r * .3, r * .62); }
    else if (o.kind === 'table') ctx.arc(0, 0, r * .72, 0, 7);
    else if (o.kind === 'plant') ctx.arc(0, 0, r * .3, 0, 7);
    else ctx.roundRect(-r * .45, -r * .2, r * .9, r * .5, 3);
    ctx.stroke(); ctx.restore();
  }
  function draw(ctx) {
    ctx.fillStyle = C.bg; ctx.fillRect(X(LEFT_WALL), 0, X(RIGHT_WALL) - X(LEFT_WALL), 360);
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath();
    for (let y = Math.floor(bot.y - 2); y < bot.y + 5; y++) { ctx.moveTo(X(LEFT_WALL), Y(y)); ctx.lineTo(X(RIGHT_WALL), Y(y)); }
    ctx.stroke();
    ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const [x, shift] of [[LEFT_WALL, 0], [RIGHT_WALL, 3.5]]) for (let k = Math.floor((bot.y - 3 + shift) / 7); k < (bot.y + 6 + shift) / 7; k++) { const y = k * 7 - shift; ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x), Y(y + 5.9)); }   // gaps are doorways
    ctx.stroke();

    const bx = X(bot.x), by = Y(bot.y), a = bot.a - Math.PI / 2, blocked = phase > 0, L = Math.atan((LEFT_END * 2 - 1) * SPREAD);
    const wedge = (from, to, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(bx, by); ctx.arc(bx, by, r, a + from, a + to); ctx.closePath(); ctx.fill(); };
    const view = 3.7 * S;
    ctx.save(); ctx.beginPath(); ctx.rect(X(LEFT_WALL), 0, X(RIGHT_WALL) - X(LEFT_WALL), 360); ctx.clip();
    wedge(-HALF, L, view, alpha(C.ink, phase === 1 ? .13 : .05));
    wedge(-L, HALF, view, alpha(C.ink, phase === 2 ? .13 : .05));
    wedge(L, -L, view, alpha(C.ink, .075));
    wedge(L, -L, STOP * S, blocked ? alpha(C.hot, .2) : alpha(C.ink, .06));
    ctx.strokeStyle = blocked ? C.hot : C.dim; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.arc(bx, by, STOP * S, a + L, a - L); ctx.stroke(); ctx.setLineDash([]); ctx.restore();

    for (const o of things) thing(ctx, o, seen.some(s => s.o === o && s.blocks));
    ctx.font = `11px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const used = [];
    for (const s of [...seen].sort((p, q) => p.d - q.d)) {
      const tx = clamp(X(s.o.x), 66, 294), ty = Y(s.o.y) - s.o.r * S - 10;
      if (s.d > 3.6 || ty < 40 || used.some(([u, v]) => Math.abs(u - tx) < 92 && Math.abs(v - ty) < 15)) continue;
      used.push([tx, ty]);
      ctx.fillStyle = s.blocks ? C.hot : C.dim;
      ctx.fillText(`${s.o.kind} ${s.d.toFixed(1)} m`, tx, ty);
    }

    // the person, the cane, the robot at its tip
    const mx = X(man.x), my = Y(man.y), hx = mx + Math.cos(man.a) * 11, hy = my + Math.sin(man.a) * 11;
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.ink; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = C.dark ? '#111' : '#fff'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(bx, by); ctx.stroke();
    ctx.save(); ctx.translate(mx, my); ctx.rotate(man.a);
    const swing = Math.sin(stride * 4.4) * 6;
    ctx.fillStyle = C.dim; for (const [x, y] of [[-6, swing], [6, -swing]]) { ctx.beginPath(); ctx.ellipse(x, y - 2, 3.6, 7, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.ellipse(0, 0, 15, 8, 0, 0, 7); ctx.fill();
    ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(0, -1, 7.5, 0, 7); ctx.fill();
    ctx.fillStyle = C.soft; ctx.beginPath(); ctx.arc(0, -1, 6, 0, 7); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(bx, by); ctx.rotate(bot.a);
    ctx.fillStyle = '#e3a11a'; for (const x of [-11, 7]) { ctx.beginPath(); ctx.roundRect(x, -6, 4, 12, 1.5); ctx.fill(); }
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(-7, -7, 14, 15, 3); ctx.fill();
    ctx.fillStyle = C.bg; ctx.beginPath(); ctx.roundRect(-5, -5, 10, 3, 1.5); ctx.fill();
    ctx.restore();
    if (bubble > 0) {
      const tx = bx + (bot.x > 4.6 ? -44 : 44);
      ctx.globalAlpha = clamp(bubble * 5, 0, 1);
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(tx - 24, by - 14, 48, 24, 12); ctx.fill();
      ctx.fillStyle = C.bg; ctx.font = `500 12px ${MONO}`; ctx.fillText('Stop!', tx, by - 1.5);
      ctx.globalAlpha = 1;
    }
    ctx.font = `11.5px ${MONO}`; ctx.textAlign = 'left';
    const score = `${Math.floor(Math.max(0, bot.y))} m, ${bumps} bump${bumps === 1 ? '' : 's'}`, w = ctx.measureText(score).width;
    ctx.fillStyle = C.bg; ctx.beginPath(); ctx.roundRect(26, 10, w + 16, 22, 4); ctx.fill();
    ctx.fillStyle = hurt > 0 ? C.hot : C.ink; ctx.fillText(score, 34, 21.5);
  }
  const front = (d, side = 0) => [bot.x + Math.sin(bot.a) * d + Math.cos(bot.a) * side, bot.y + Math.cos(bot.a) * d - Math.sin(bot.a) * side];

  return {
    title: 'LeadMe', award: '2nd place, Hardware · YHack at Yale University, Mar 2026',
    about: 'A white cane that steers. If something within 2 m blocks the middle of its view, it says “Stop!” and arcs toward the side with more room. Tap to put a chair in its way.',
    loop: ['forward', 'arc left', 'arc right'],
    links: [['Devpost', 'https://devpost.com/software/leadme-89gtl6'], ['Video', 'https://www.youtube.com/watch?v=9Jfd2hqdgIA']],
    buttons: [
      ['Block the way', () => { for (const s of [-.75, 0, .75]) put(...front(3.1, s), 'chair'); }],
      ['Drop one too close', () => { put(...front(.52), 'chair'); }]
    ],
    label: 'Hallway seen from above. A person follows a motorized cane around obstacles. Tap to add a chair.',
    tap: (x, y) => put(x / S, bot.y + (268 - y) / S, 'chair'),
    step, draw,
    get phase() { return phase; }, get line() { return line; },
    test: { bot, get bumps() { return bumps; }, get things() { return things; } }
  };
};
if (typeof module !== 'undefined') module.exports = LeadMe;
