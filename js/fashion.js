// Semantic Fashion Search in miniature. The scoring below follows api/search_service.py:
// keyword score with a gender adjustment, vector similarity, then reciprocal rank fusion with k = 60.
{
  const box = document.getElementById('fashion'), input = box.querySelector('input'), canvas = box.querySelector('canvas'), list = box.querySelector('.rows'), sum = box.querySelector('.sum');
  const { dims, products, words, vectors } = STYLE, raw = Uint8Array.from(atob(vectors), c => c.charCodeAt(0)), nums = new Int8Array(raw.buffer);
  const row = new Map(words.split(' ').map((w, i) => [w, i])), N = products.length, SHOW = 5, K = 60;
  const STOP = new Set(['the', 'a', 'an', 'of', 'for', 'and', 'to', 'in', 'on', 'with']);
  const MEN = ['men', 'mens', 'man', 'male', 'boys', 'boy'], WOMEN = ['women', 'womens', 'woman', 'female', 'girls', 'girl', 'ladies', 'lady'];
  const lower = s => s.toLowerCase().replace(/['’]s\b/g, 's'), tokens = s => lower(s).match(/[a-z0-9]+/g) || [];

  const embed = text => {
    const v = new Float32Array(dims);
    let known = 0;
    for (const w of tokens(text)) {
      if (['men', 'mens', 'women', 'womens'].includes(w)) continue;       // gender is scored on its own
      const i = row.get(w) ?? row.get(w.replace(/(ing|ed|es|s)$/, '')) ?? -1;
      if (i < 0) continue;
      known++;
      for (let d = 0; d < dims; d++) v[d] += nums[i * dims + d];
    }
    const l = Math.hypot(...v) || 1;
    return { v: v.map(x => x / l), known };
  };
  const items = products.map(([title, about]) => ({ title, low: lower(title), set: new Set(tokens(title)), v: embed(`${title} ${title} ${about}`).v }));
  const keyword = (item, terms, q) => {
    let s = 0;
    for (const t of terms) {
      const n = item.low.split(t).length - 1;
      if (n) s += Math.log1p(n); else if ([...item.set].some(w => t.includes(w) || w.includes(t))) s += .5;
    }
    return s / terms.length + (item.low.includes(q) ? .5 : 0);
  };
  const gender = (item, terms) => {
    const has = (set, list) => list.some(w => set.has(w)), q = new Set(terms), qm = has(q, MEN), qw = has(q, WOMEN), im = has(item.set, MEN), iw = has(item.set, WOMEN);
    return (qm && iw) || (qw && im) ? -1.5 : (qm && im) || (qw && iw) ? .6 : 0;
  };
  const ranks = s => { const r = []; s.map((v, i) => i).sort((a, b) => s[b] - s[a] || a - b).forEach((i, k) => { r[i] = k + 1; }); return r; };
  function rank(text) {
    const q = lower(text).trim(), all = q.split(/\s+/).filter(Boolean), terms = all.filter(t => !STOP.has(t)), use = terms.length ? terms : all, e = embed(q);
    const near = items.map((item, i) => ({ i, v: e.known ? item.v.reduce((s, x, d) => s + x * e.v[d], 0) : 0 })).sort((a, b) => b.v - a.v);   // the kNN step
    const word = near.map(h => Math.max(0, keyword(items[h.i], use, q) + gender(items[h.i], tokens(q)))), rv = ranks(near.map(h => h.v)), rk = ranks(word);
    return { known: e.known, hits: near.map((h, n) => ({ i: h.i, vec: rv[n], key: rk[n], match: word[n] > 0, score: 1 / (K + rv[n]) + 1 / (K + rk[n]) })).sort((a, b) => b.score - a.score) };
  }

  const rows = items.map((item, i) => { const li = el('li', { textContent: item.title }); li.onpointerenter = () => focus(i); li.onpointerleave = () => focus(-1); list.append(li); return li; });
  const at0 = items.map(() => ({ l: 0, r: 0, c: 0, o: 0, tl: 0, tr: 0, tc: 0, to: 0, match: true, place: 99 }));
  let hits = [], lit = -1;
  const TOP = 30;
  const y = (r, h) => TOP + 9 + (r - 1) * (h - TOP - 18) / (N - 1);

  const fig = stage(canvas, {
    step(dt) {
      let busy = false;
      const k = 1 - Math.exp(-dt * 11);
      at0.forEach((p, i) => {
        for (const [a, b] of [['l', 'tl'], ['r', 'tr'], ['c', 'tc'], ['o', 'to']]) { const d = p[b] - p[a]; if (Math.abs(d) > .002) { p[a] += d * k; busy = true; } else p[a] = p[b]; }
        place(i);
      });
      return busy;
    },
    draw(ctx, w, h) {
      const edge = w < 480 ? 26 : 40, a = list.offsetLeft, b = a + list.offsetWidth, gap = (h - TOP) / SHOW;
      ctx.font = `12px ${MONO}`; ctx.fillStyle = C.dim; ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left'; ctx.fillText('by words', 0, 13); ctx.textAlign = 'right'; ctx.fillText('by meaning', w, 13); ctx.textAlign = 'center'; ctx.fillText('fused', (a + b) / 2, 13);
      const top = lit >= 0 ? lit : hits[0]?.i;
      const order = at0.map((p, i) => i).sort((p, q) => (p === top) - (q === top));
      for (const i of order) {
        const p = at0[i], hot = i === top, yl = y(p.l, h), yr = y(p.r, h), yc = TOP + (p.c + .5) * gap;
        if (p.o > .02) {
          ctx.globalAlpha = p.o; ctx.strokeStyle = hot ? C.hot : C.faint; ctx.lineWidth = hot ? 1.8 : 1.1;
          ctx.setLineDash(p.match ? [] : [2, 4]);
          ctx.beginPath(); ctx.moveTo(edge + 5, yl); ctx.bezierCurveTo(mix(edge, a, .55), yl, mix(edge, a, .45), yc, a - 8, yc); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(b + 8, yc); ctx.bezierCurveTo(mix(b, w - edge, .55), yc, mix(b, w - edge, .45), yr, w - edge - 5, yr); ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const shown = p.o > .5;
        for (const [x, yy, r, side, solid] of [[edge, yl, p.tl, -1, p.match], [w - edge, yr, p.tr, 1, true]]) {
          ctx.beginPath(); ctx.arc(x, yy, shown ? 3.2 : 1.7, 0, 7);
          if (solid) { ctx.fillStyle = hot ? C.hot : shown ? C.ink : C.faint; ctx.fill(); }
          else { ctx.fillStyle = C.bg; ctx.fill(); ctx.strokeStyle = hot ? C.hot : shown ? C.dim : C.faint; ctx.lineWidth = 1; ctx.stroke(); }
          if (shown) { ctx.fillStyle = hot ? C.ink : C.dim; ctx.textAlign = side < 0 ? 'right' : 'left'; ctx.textBaseline = 'middle'; ctx.fillText(solid ? r : '–', x + side * 9, yy + .5); }
        }
      }
    }
  });
  const place = i => { const p = at0[i], gap = (canvas.clientHeight - TOP) / SHOW; rows[i].style.transform = `translateY(${TOP + p.c * gap}px)`; rows[i].style.opacity = p.o; };
  function focus(i) {
    if (i >= 0 && at0[i].place >= SHOW) i = -1;
    lit = i;
    const h = hits.find(h => h.i === (i >= 0 ? i : hits[0]?.i));
    rows.forEach((r, k) => r.classList.toggle('on', k === h?.i));
    if (h) sum.replaceChildren(el('b', { textContent: items[h.i].title }), h.match ? ` 1/(60+${h.key}) + 1/(60+${h.vec}) = ${h.score.toFixed(4)}` : ' shares no words with that, found by meaning alone');
    fig.paint();
  }
  function run(q) {
    const res = rank(q || 'clothes');
    hits = res.hits;
    hits.forEach((h, n) => {
      const p = at0[h.i];
      Object.assign(p, { tl: h.key, tr: h.vec, tc: n < SHOW ? n : SHOW, to: n < SHOW ? 1 : 0, match: h.match, place: n });
      rows[h.i].setAttribute('aria-hidden', n >= SHOW); rows[h.i].style.order = n;
      if (still || !p.l) Object.assign(p, { l: p.tl, r: p.tr, c: p.tc, o: p.to });
      place(h.i);
    });
    focus(-1);
    if (!q.trim()) sum.textContent = 'Type what you need.';
    else if (!res.known) sum.textContent = 'Those words aren’t in this small vocabulary. Try something from everyday life.';
    fig.wake();
  }
  input.addEventListener('input', () => run(input.value));
  box.querySelector('.chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { input.value = b.textContent; run(input.value); } });
  new ResizeObserver(() => rows.forEach((_, i) => place(i))).observe(canvas);
  run(input.value);

  // Keep what a visitor typed if the page updates while it is open.
  window.claude?.hot?.snapshot?.(() => ({ q: cliSearch.typed(), want: input.value }));
  window.claude?.hot?.ready?.(d => { if (d?.q) cliSearch.take(d.q); if (d?.want) { input.value = d.want; run(d.want); } });
}
