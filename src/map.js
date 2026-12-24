// Генератор карты: симметрична относительно центра, чтобы игроки были в равных условиях.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function noise2(seed) {
  const h = (x, y) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 144665);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

export const N = 80;
const S = 14; // левый верхний угол стартового дома

// grid: 0 — песок, 1 — скала, 2 — вода
export function genMap(seed) {
  for (let att = 0; ; att++) {
    const s = seed + att * 7919, R = rng(s), nz = noise2(s);
    const grid = new Uint8Array(N * N);
    const put = (x, y, v) => { const i = y * N + x; grid[i] = v; grid[N * N - 1 - i] = v; };
    for (let i = 0; i < 11; i++) {
      const cx = 6 + R() * (N - 12), cy = 6 + R() * (N / 2 - 6), r = 2.4 + R() * 3.4, v = i % 4 === 3 ? 2 : 1;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
        if (Math.hypot(x - cx, (y - cy) * 1.25) < r * (0.55 + 0.9 * nz(x / 3, y / 3))) put(x, y, v);
    }
    for (let y = 0; y < N / 2; y++) for (let x = 0; x < N; x++)
      if (Math.min(x, y, N - 1 - x) < 1.6 + 3 * nz(x / 4 + 50, y / 4)) put(x, y, 1);
    const clear = (cx, cy, r) => {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
        if (Math.hypot(x + .5 - cx, y + .5 - cy) < r && Math.min(x, y, N - 1 - x, N - 1 - y) > 1) put(x, y, 0);
    };
    clear(S + 1.5, S + 1.5, 11.5);
    const res = [];
    const addRes = (x, y, n) => { res.push([x, y, n], [N - 4 - x, N - 4 - y, n]); clear(x + 2, y + 2, 4); };
    addRes(S + 7, S - 4, 1500);
    addRes(S - 5, S + 7, 1500);
    for (let i = 0, t = 0; i < 3 && t < 400; t++) {
      const x = 6 + Math.floor(R() * (N - 16)), y = 6 + Math.floor(R() * (N / 2 - 8));
      if (Math.hypot(x - S, y - S) < 18 || res.some(q => Math.hypot(q[0] - x, q[1] - y) < 13)) continue;
      if (Math.hypot(x - (N - 4 - x), y - (N - 4 - y)) < 10) continue;
      addRes(x, y, 2500); i++;
    }
    const starts = [[S, S], [N - 3 - S, N - 3 - S]];
    // Всё важное должно быть достижимо пешком.
    const seen = new Uint8Array(N * N), q = [(S + 1) * N + S + 1]; seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop();
      for (const d of [1, -1, N, -N]) if (!grid[c + d] && !seen[c + d]) { seen[c + d] = 1; q.push(c + d); }
    }
    if (seen[starts[1][1] * N + starts[1][0]] && res.every(r => seen[(r[1] + 2) * N + r[0] + 2])) return { N, grid, res, starts, seed: s };
  }
}
