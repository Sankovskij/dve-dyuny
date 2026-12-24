// Туман войны: какие клетки видят свои люди и здания. Считают и симуляция (что кому слать), и экран (что затемнить).
import { SIGHT } from './defs.js';
export function look(N, out, list, k0 = 1) { // k0 — множитель дальности: ночью видно хуже
  out.fill(0);
  for (const e of list) {
    const k = e.s ? e.s / 2 : 0, r = (e.s ? SIGHT.building : SIGHT.unit) * k0, cx = e.x + k, cy = e.y + k;
    for (let y = Math.max(0, cy - r | 0); y <= Math.min(N - 1, cy + r | 0); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(N - 1, cx + r | 0); x++)
      if ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 < r * r) out[y * N + x] = 1;
  }
  return out;
}
