// Root-cause demo: guess which service broke first, then let the math answer.
{
  const box = document.getElementById('cause'), canvas = box.querySelector('canvas'), says = box.querySelector('.says'), score = box.querySelector('.score');
  const names = [...box.querySelectorAll('.names button')], [ask, again] = box.querySelectorAll('.pill');
  const label = names.map(b => b.textContent), m = label.length;
  let now, answer = null, guess = -1, drawn = 0, arcs = 0, you = [0, 0], engine = [0, 0];

  const fig = stage(canvas, {
    step(dt) { drawn = Math.min(1, drawn + dt / 1.1); if (answer) arcs = Math.min(1, arcs + dt / .9); return drawn < 1 || (answer && arcs < 1); },
    draw(ctx, w, h) {
      const side = w < 420 ? 62 : 104, right = w - side, rows = h - 20, row = rows / m, T = now.series[0].length;
      const X = t => t / (T - 1) * right, mid = i => (i + .5) * row;
      ctx.lineWidth = 1; ctx.strokeStyle = C.line; ctx.beginPath();
      for (let i = 1; i < m; i++) { ctx.moveTo(0, Math.round(i * row) + .5); ctx.lineTo(right, Math.round(i * row) + .5); }
      ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, right * ease(drawn), h); ctx.clip();
      now.series.forEach((s, i) => {
        const root = answer && i === answer.root, y = v => mid(i) + row * .3 - (v - now.lo[i]) / now.span[i] * row * .74;
        ctx.strokeStyle = root ? C.hot : answer ? C.dim : C.ink; ctx.lineWidth = root ? 1.9 : 1.25; ctx.lineJoin = 'round';
        ctx.beginPath(); s.forEach((v, t) => t ? ctx.lineTo(X(t), y(v)) : ctx.moveTo(0, y(v))); ctx.stroke();
      });
      ctx.restore();
      ctx.font = `11.5px ${MONO}`; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = C.dim;
      ctx.textAlign = 'left'; ctx.fillText('3 min ago', 0, h - 3); ctx.textAlign = 'right'; ctx.fillText('now', right, h - 3);
      if (!answer) return;
      const grow = ease(arcs), used = [];
      answer.links.forEach(({ from, to, lag }) => {
        const a = mid(from), b = mid(to), far = Math.abs(to - from), out = right + 14 + (side - 34) * Math.min(1, .2 + far * .2), hot = from === answer.root;
        const x0 = right + 6, y1 = b - Math.sign(b - a) * 2;
        ctx.strokeStyle = ctx.fillStyle = hot ? C.hot : C.dim; ctx.lineWidth = hot ? 1.7 : 1.2;
        const reach = (Math.abs(b - a) + 20) * grow;                          // drawn from cause to effect
        ctx.save(); ctx.beginPath(); ctx.rect(right, b > a ? a - 10 : a + 10 - reach, side, reach); ctx.clip();
        ctx.beginPath(); ctx.moveTo(x0, a); ctx.bezierCurveTo(out, a, out, y1, x0 + 5, y1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0, y1); ctx.lineTo(x0 + 8, y1 - 4); ctx.lineTo(x0 + 8, y1 + 4); ctx.fill();
        ctx.restore();
        if (arcs > .8) {                         // delay, set where it doesn't cover another one
          let lx = 0, ly = 0;
          for (const u of [.5, .36, .64, .26, .74]) {
            const v = 1 - u;
            lx = v ** 3 * x0 + 3 * v * v * u * out + 3 * v * u * u * out + u ** 3 * (x0 + 5); ly = v ** 3 * a + 3 * v * v * u * a + 3 * v * u * u * y1 + u ** 3 * y1;
            if (!used.some(([p, q]) => Math.abs(p - lx) < 20 && Math.abs(q - ly) < 15)) break;
          }
          used.push([lx, ly]);
          ctx.fillStyle = C.bg; ctx.fillRect(lx - 9, ly - 8, 18, 16);
          ctx.fillStyle = hot ? C.ink : C.dim; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lag + 's', lx, ly);
        }
      });
      ctx.fillStyle = C.hot; ctx.beginPath(); ctx.arc(right + 3, mid(answer.root), 3.5 * grow, 0, 7); ctx.fill();
    }
  });

  function fresh(first) {
    now = incident();
    now.lo = now.series.map(s => Math.min(...s)); now.span = now.series.map((s, i) => Math.max(...s) - now.lo[i]);
    answer = null; guess = -1; arcs = 0; drawn = still || first === true ? 1 : 0;
    names.forEach(b => { b.disabled = false; b.className = ''; });
    ask.hidden = false;
    says.textContent = 'Pick a name on the left.';
    fig.wake(); if (still) fig.paint();
  }
  function solve(k) {
    if (answer) return;
    const t = performance.now(), found = Granger.test(now.series.map(s => s.slice(now.start - 8))), root = Granger.root(found), ms = performance.now() - t;
    const links = [];
    for (let i = 0; i < m; i++) {                // strongest significant push into each service
      let from = -1, best = Granger.CUTOFF;
      for (let j = 0; j < m; j++) if (j !== i && found.F[j][i] > best) { best = found.F[j][i]; from = j; }
      if (from >= 0 && i !== root) links.push({ from, to: i, lag: found.lag[from][i] });
    }
    answer = { root, links }; guess = k; arcs = still ? 1 : 0; drawn = 1;
    const truth = now.root, took = ms < 1 ? 'under a millisecond' : `${ms.toFixed(0)} ms`;
    engine[1]++; if (root === truth) engine[0]++;
    if (k >= 0) { you[1]++; if (k === truth) you[0]++; }
    names.forEach((b, i) => { b.disabled = true; b.className = i === truth ? 'hot' : i === k ? 'miss' : ''; });
    ask.hidden = true;
    says.textContent = root !== truth ? `It was ${label[truth]}. The engine said ${label[root]}, so it lost this one.`
      : k < 0 ? `It was ${label[truth]}. Found in ${took}.`
      : k === truth ? `Right, it was ${label[truth]}. The engine agrees, in ${took}.` : `It was ${label[truth]}, not ${label[k]}. The engine took ${took}.`;
    score.textContent = `you ${you[0]}/${you[1]} · engine ${engine[0]}/${engine[1]}`;
    fig.wake(); if (still) fig.paint();
  }
  names.forEach((b, i) => b.addEventListener('click', () => solve(i)));
  ask.addEventListener('click', () => { solve(-1); again.focus({ preventScroll: true }); });
  again.addEventListener('click', fresh);
  Granger.test(incident().series);               // warm up, so the first timing is a fair one
  fresh(true);
}
