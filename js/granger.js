// Vector autoregression and Granger causality, small enough to read.
// Series j "Granger-causes" i if j's past improves the prediction of i beyond what every other past already gives.
const Granger = {
  LAGS: 5, CUTOFF: 4.6,                          // F(5, ~100) above 4.6 is p < 0.001

  // Residual sum of squares of y on the chosen columns of X, by Cholesky on the normal equations
  rss(XtX, Xty, yty, cols) {
    const n = cols.length, L = new Float64Array(n * n), b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = XtX[cols[i]][cols[j]] + (i === j ? 1e-6 : 0);
        for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
        L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
      }
      let s = Xty[cols[i]];
      for (let k = 0; k < i; k++) s -= L[i * n + k] * b[k];
      b[i] = s / L[i * n + i];
    }
    let explained = 0;
    for (let i = 0; i < n; i++) explained += b[i] * b[i];
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= L[k * n + i] * b[k]; b[i] /= L[i * n + i]; }
    return { rss: Math.max(1e-9, yty - explained), beta: b };
  },

  // F[j][i]: how strongly j's past helps predict i. lag[j][i]: how many steps later it shows up.
  test(series) {
    const m = series.length, p = this.LAGS, T = series[0].length - p, width = m * p + 1, X = [];
    const z = series.map(s => { const mean = s.reduce((a, b) => a + b) / s.length, sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length) || 1; return s.map(v => (v - mean) / sd); });
    for (let t = 0; t < T; t++) { const row = new Float64Array(width); row[width - 1] = 1; for (let j = 0; j < m; j++) for (let l = 0; l < p; l++) row[j * p + l] = z[j][t + p - 1 - l]; X.push(row); }
    const XtX = Array.from({ length: width }, () => new Float64Array(width));
    for (const r of X) for (let a = 0; a < width; a++) for (let b = 0; b <= a; b++) XtX[a][b] += r[a] * r[b];
    for (let a = 0; a < width; a++) for (let b = 0; b < a; b++) XtX[b][a] = XtX[a][b];
    const all = [...Array(width).keys()], F = z.map(() => Array(m).fill(0)), lag = z.map(() => Array(m).fill(0));
    for (let i = 0; i < m; i++) {
      const Xty = new Float64Array(width);
      let yty = 0;
      X.forEach((r, t) => { const y = z[i][t + p]; yty += y * y; for (let a = 0; a < width; a++) Xty[a] += r[a] * y; });
      const full = this.rss(XtX, Xty, yty, all);
      for (let j = 0; j < m; j++) {
        if (j === i) continue;
        const less = this.rss(XtX, Xty, yty, all.filter(a => a < j * p || a >= j * p + p));
        F[j][i] = ((less.rss - full.rss) / p) / (full.rss / (T - width));
        const w = [...full.beta.slice(j * p, j * p + p)].map(Math.abs);
        lag[j][i] = w.indexOf(Math.max(...w)) + 1;
      }
    }
    return { F, lag };
  },

  // The root cause pushes others and nothing pushes it.
  root({ F }) {
    const m = F.length, score = F.map((row, j) => { let out = 0, into = 0; for (let i = 0; i < m; i++) { out = Math.max(out, row[i]); into = Math.max(into, F[i][j]); } return Math.log(1 + out) - Math.log(1 + into); });
    return score.indexOf(Math.max(...score));
  }
};

// A made-up incident: one service starts it, the rest catch it from each other a few seconds later.
function incident(m = 6, T = 170, start = 52) {
  const g = () => { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185 * v); };
  const order = [...Array(m).keys()].sort(() => Math.random() - .5), from = Array(m).fill(-1), delay = Array(m).fill(0), gain = Array(m).fill(1);
  for (let k = 1; k < m; k++) { from[order[k]] = order[Math.max(0, k - 1 - Math.floor(Math.random() * 3))]; delay[order[k]] = 2 + Math.floor(Math.random() * 3); gain[order[k]] = .72 + Math.random() * .24; }
  const root = order[0], series = Array.from({ length: m }, () => Array(T).fill(0));
  let u = 0;
  for (const k of order) {                       // parents first, since each service feels what its parent really did
    let n = 0;
    for (let t = 0; t < T; t++) {
      n = n * .4 + g() * .55;
      if (k === root && t >= start) u = u * .82 + g();
      const push = k === root ? (t >= start ? 2.6 * (1 - Math.exp((start - t) / 9)) + u : 0) : gain[k] * (series[from[k]][t - delay[k]] ?? 0);
      series[k][t] = push + n;
    }
  }
  return { series, root, from, delay, start };
}
if (typeof module !== 'undefined') module.exports = { Granger, incident };
