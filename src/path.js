// A* по клеткам и сглаживание пути.
import { WOOD_SURF } from './defs.js';
export class Pather {
  // slow — клетки, которые лучше обойти (рельсы)
  constructor(N, blocked, slow = new Uint8Array(N * N)) {
    this.slow = slow; this.N = N; this.blocked = blocked;
    const n = N * N;
    this.g = new Float32Array(n); this.f = new Float32Array(n);
    this.from = new Int32Array(n); this.seen = new Uint32Array(n); this.done = new Uint32Array(n);
    this.stamp = 0; this.heap = [];
  }
  free(x, y) { return x >= 0 && y >= 0 && x < this.N && y < this.N && !this.blocked[(y | 0) * this.N + (x | 0)]; }
  nearestFree(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    let best = null, bd = 1e9;
    for (let r = 0; r < this.N; r++) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || !this.free(cx + i, cy + j)) continue;
        const px = cx + i + .5, py = cy + j + .5, d = Math.hypot(px - x, py - y);
        if (d < bd) { bd = d; best = [px, py]; }
      }
      if (best) return best;
    }
    return [x, y];
  }
  clear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / .25), m = .3;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / (n || 1), y = y0 + (y1 - y0) * i / (n || 1);
      if (!this.free(x - m, y - m) || !this.free(x + m, y - m) || !this.free(x - m, y + m) || !this.free(x + m, y + m)) return false;
    }
    return true;
  }
  push(c) {
    const h = this.heap, f = this.f; let i = h.length; h.push(c);
    while (i) { const p = (i - 1) >> 1; if (f[h[p]] <= f[c]) break; h[i] = h[p]; i = p; }
    h[i] = c;
  }
  pop() {
    const h = this.heap, f = this.f, top = h[0], c = h.pop();
    if (h.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1; if (k >= h.length) break;
        if (k + 1 < h.length && f[h[k + 1]] < f[h[k]]) k++;
        if (f[h[k]] >= f[c]) break;
        h[i] = h[k]; i = k;
      }
      h[i] = c;
    }
    return top;
  }
  // Цель — прямоугольник клеток [x0..x1]x[y0..y1]; reach=1 значит «встать вплотную».
  // Если дойти нельзя, ведёт в ближайшую доступную точку.
  find(sx, sy, x0, y0, x1, y1, reach, end) {
    const N = this.N, st = ++this.stamp, { g, f, from, seen, done, blocked, slow } = this;
    this.heap.length = 0;
    const s = (sy | 0) * N + (sx | 0);
    const hh = c => {
      const x = c % N, y = (c / N) | 0;
      const dx = Math.max(x0 - x, x - x1, 0), dy = Math.max(y0 - y, y - y1, 0);
      return Math.max(dx, dy) + .414 * Math.min(dx, dy);
    };
    g[s] = 0; f[s] = hh(s); from[s] = -1; seen[s] = st; this.push(s);
    let best = s, bh = f[s];
    while (this.heap.length) {
      const c = this.pop();
      if (done[c] === st) continue;
      done[c] = st;
      const h = hh(c);
      if (h < bh) { bh = h; best = c; }
      if (h <= reach) { best = c; break; }
      const cx = c % N;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if (!i && !j || cx + i < 0 || cx + i >= N) continue;
        const k = c + j * N + i;
        if (k < 0 || k >= N * N || blocked[k] || done[k] === st) continue;
        if (i && j && (blocked[c + i] || blocked[c + j * N])) continue;
        const ng = g[c] + (i && j ? 1.414 : 1) + slow[k] * 2;
        if (seen[k] === st && ng >= g[k]) continue;
        seen[k] = st; g[k] = ng; f[k] = ng + hh(k); from[k] = c; this.push(k);
      }
    }
    const pts = [];
    for (let c = best; c !== -1; c = from[c]) pts.push([c % N + .5, ((c / N) | 0) + .5]);
    pts.reverse();
    if (end && best === (end[1] | 0) * N + (end[0] | 0)) pts[pts.length - 1] = end;
    const out = [];
    let px = sx, py = sy, i = 0;
    while (i < pts.length) {
      let k = i;
      while (k + 1 < pts.length && this.clear(px, py, pts[k + 1][0], pts[k + 1][1])) k++;
      out.push(pts[k]); [px, py] = pts[k]; i = k + 1;
    }
    return out;
  }
}
// Путь для машины: по дороге охотнее, чем по траве, и подальше от стен. slow пересчитывает survey перед каждой поездкой, потому что здания появляются и исчезают.
export class Driver extends Pather {
  survey(grid, rail, ice, surf) { // surf — чтобы не ехать сквозь деревья лесопарка, ice — номер пруда в клетке или -1: на лёд заезжаем, только если иначе никак
    const { N, blocked } = this;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = y * N + x; let wall = false;
      for (let j = -1; j <= 1 && !wall; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && y + j >= 0 && x + i < N && y + j < N && blocked[c + j * N + i]) { wall = true; break; }
      this.slow[c] = (grid[c] === 3 ? 0 : 1) + (wall ? 3 : 0) + (rail[c] && grid[c] !== 3 ? 2 : 0) + (ice?.[c] >= 0 || surf?.[c] === WOOD_SURF ? 30 : 0);
    }
  }
  // срезать можно, только если по пути не станет хуже
  clear(x0, y0, x1, y1) {
    if (!super.clear(x0, y0, x1, y1)) return false;
    const at = (x, y) => this.slow[(y | 0) * this.N + (x | 0)], max = Math.max(at(x0, y0), at(x1, y1)), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3);
    for (let i = 1; i < n; i++) if (at(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) > max) return false;
    return true;
  }
}
