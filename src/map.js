// Генератор посёлка: симметричен относительно центра, чтобы игроки были в равных условиях.
import { solid } from './defs.js';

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

// surf (только для вида): 0 трава, 1 асфальт, 2 дорожка, 3 грядка, 4 песок
export function genMap(seed) {
  for (let att = 0; ; att++) {
    const s = seed + att * 7919, R = rng(s), nz = noise2(s);
    const grid = new Uint8Array(N * N), surf = new Uint8Array(N * N), keep = new Uint8Array(N * N), props = [], res = [];
    const both = (arr, x, y, v) => { if (x < 0 || y < 0 || x >= N || y >= N) return; arr[y * N + x] = v; arr[N * N - 1 - y * N - x] = v; };
    const area = (arr, x, y, w, h, v, only) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!only || only(i, j)) both(arr, i, j, v); };
    const int = (a, b) => a + Math.floor(R() * (b - a + 1));
    const grass = (i, j) => grid[j * N + i] === 0;
    // Ставит предмет и его зеркальную копию
    const add = (type, x, y, w = 1, h = 1, rot = 0, block = true) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++)
        if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2 || grid[j * N + i] || keep[j * N + i]) return false;
      const mx = N - x - w, my = N - y - h;
      if (Math.abs(mx - x) < w && Math.abs(my - y) < h) return false;
      props.push([type, x, y, w, h, rot], [type, mx, my, w, h, rot]);
      if (block) area(grid, x, y, w, h, 1); else area(keep, x, y, w, h, 1);
      return true;
    };

    // Дороги делят посёлок на кварталы
    const a = int(27, 29), b = int(26, 28);
    area(grid, a, 0, 3, N, 3); area(grid, 0, b, N, 3, 3);
    for (let i = 0; i < N * N; i++) if (grid[i] === 3) surf[i] = 1;

    // Места, которые нельзя застраивать декорациями
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x + .5 - S - 1.5, y + .5 - S - 1.5) < 10.5) both(keep, x, y, 1);
    const addRes = (x, y, n) => { res.push([x, y, n], [N - 4 - x, N - 4 - y, n]); area(keep, x - 1, y - 1, 6, 6, 1); };
    addRes(S + 7, S - 4, 1500); addRes(S - 5, S + 7, 1500);
    addRes(int(5, a - 8), N - int(12, 20), 2500);
    addRes(int(a + 5, N - a - 9), int(5, 9), 2500);
    addRes(a + 4, 38, 2500);

    const dachas = (x0, y0, x1, y1) => {
      for (let y = y0; y + 6 <= y1; y += 7) for (let x = x0; x + 6 <= x1; x += 7) {
        for (let i = 0; i < 5; i++) add('fence', x + i, y);
        if (!add('dacha', x + 1, y + 1, 3, 3)) continue;
        area(surf, x + 2, y + 4, 1, 2, 2, grass);
        area(surf, x + 4, y + 1, 2, 3, 3, (i, j) => grass(i, j) && !keep[j * N + i]);
        if (R() < .6) add(R() < .5 ? 'apple' : 'birch', x + 5, y + 5);
        if (R() < .4) add('swan', x, y + 4, 1, 1, 0, false);
        else if (R() < .4) add('car', x + 3, y + 4, 2, 1);
      }
    };
    const playground = (x, y) => {
      area(surf, x, y, 7, 7, 4, (i, j) => grass(i, j) && !keep[j * N + i]);
      add('slide', x + 1, y + 1, 2, 2); add('swing', x + 4, y + 1, 2, 1); add('carousel', x + 4, y + 4, 2, 2); add('sandbox', x + 1, y + 4, 2, 2, 0, false);
      add('bench', x + 3, y + 6, 1, 1, 0, false);
    };
    const panels = (x0, y0, x1, y1) => {
      const w = x1 - x0;
      for (let y = y0 + 1, k = 0; y + 5 <= y1; y += 9, k++) {
        const x = x0 + Math.max(0, Math.floor((w - 10) / 2)) + (k % 2 ? 2 : -1);
        if (add('panel', x, y, 10, 3)) {
          area(surf, x - 1, y + 3, 12, 1, 2, grass);
          for (const i of [1, 5, 8]) add(i === 5 ? 'lamp' : 'bench', x + i, y + 4, 1, 1, 0, false);
          if (R() < .7) add('car', x + 2, y + 5, 2, 1);
          if (R() < .7) add('car', x + 6, y + 5, 2, 1);
        }
      }
      playground(x0 + int(0, 2), y1 - 8);
    };
    const park = (x0, y0, x1, y1, pond) => {
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
      if (pond) {
        const px = x1 - 5.5, py = y0 + 4.5;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++)
          if (Math.hypot(x + .5 - px, (y + .5 - py) * 1.2) < 2.4 + 1.6 * nz(x / 2, y / 2) && grass(x, y) && !keep[y * N + x]) both(grid, x, y, 2);
      }
      area(surf, x0, cy - 1, x1 - x0, 2, 2, grass); area(surf, cx - 1, y0, 2, y1 - y0, 2, grass);
      area(keep, x0, cy - 1, x1 - x0, 2, 1); area(keep, cx - 1, y0, 2, y1 - y0, 1);
      for (let x = x0; x < x1; x += 3) { add('poplar', x, cy - 2); add('poplar', x, cy + 1); add('lamp', x + 1, cy - 2, 1, 1, 0, false); }
      for (let y = y0 + 1; y < y1; y += 3) { add('birch', cx - 2, y); add('birch', cx + 1, y); if (y % 2) add('bench', cx + 1, y + 1, 1, 1, 3, false); }
      playground(x0 + 1, y0 + 1);
    };
    const X0 = 3, X1 = a - 1, X2 = a + 4, X3 = N - a - 4, Y1 = b - 1, Y2 = b + 4, Y3 = N - b - 4, Y4 = N - b + 1;
    const flip = R() < .5;
    (flip ? panels : dachas)(X2, 3, X3, Y1);
    (flip ? dachas : panels)(X0, Y2, X1, Y3);
    if (R() < .5) park(X0, Y4, X1, N - 3, false); else dachas(X0, Y4, X1, N - 3);
    park(X2, Y2, X3, Y3, true);

    // Аллеи вдоль дорог, фонари и отдельные деревья
    for (let i = 4; i < N - 4; i += 4) {
      const l = i % 8 === 0;
      add(l ? 'lamp' : 'poplar', a - 1, i, 1, 1, 0, !l); add(l ? 'poplar' : 'lamp', a + 3, i, 1, 1, 0, l);
      add(l ? 'birch' : 'lamp', i, b - 1, 1, 1, 0, l); add(l ? 'lamp' : 'birch', i, b + 3, 1, 1, 0, !l);
    }
    for (let i = 0; i < 70; i++) add(['birch', 'apple', 'poplar'][int(0, 2)], int(2, N - 3), int(2, N - 3));
    // Край посёлка: лес, на выездах — бетонные блоки
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.min(x, y, N - 1 - x, N - 1 - y) < 2) {
      if (surf[y * N + x] === 1 && Math.min(x, y, N - 1 - x, N - 1 - y) === 1) props.push(['block', x, y, 1, 1, y === 1 || y === N - 2 ? 0 : 1]);
      grid[y * N + x] = 1;
    }

    const starts = [[S, S], [N - 3 - S, N - 3 - S]];
    // Всё важное должно быть достижимо пешком.
    const seen = new Uint8Array(N * N), q = [(S + 1) * N + S + 1]; seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop();
      for (const d of [1, -1, N, -N]) if (!solid(grid[c + d]) && !seen[c + d]) { seen[c + d] = 1; q.push(c + d); }
    }
    if (seen[starts[1][1] * N + starts[1][0]] && res.every(r => seen[(r[1] + 2) * N + r[0] + 2])) return { N, grid, surf, props, res, starts, seed: s };
  }
}
