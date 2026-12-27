// Туман войны: какие клетки видят свои люди и здания. Считают и симуляция (что кому слать), и экран (что затемнить).
import { SIGHT, LAMP, nightSight } from './defs.js';
// Фонари, которые помогают видеть: только ночью. Середины клеток [x, y]
export const lampsOf = map => map.kind === 'night' ? map.props.filter(p => p[0] === 'lamp').map(p => [p[1] + .5, p[2] + .5]) : [];
// Стоит ли у фонаря кто-то из людей list
export const awake = ([x, y], list) => list.some(e => !e.s && (e.x - x) ** 2 + (e.y - y) ** 2 < LAMP.near ** 2);
export function look(map, out, list, lamps) { // lamps — список из lampsOf
  const N = map.N, night = map.kind === 'night', S = night ? SIGHT.night : SIGHT; // ночью видно хуже
  const disc = (cx, cy, r) => {
    for (let y = Math.max(0, cy - r | 0); y <= Math.min(N - 1, cy + r | 0); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(N - 1, cx + r | 0); x++)
      if ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 < r * r) out[y * N + x] = 1;
  };
  out.fill(0);
  for (const e of list) { const k = e.s ? e.s / 2 : 0; disc(e.x + k, e.y + k, e.s ? S.building : night ? nightSight(e.type) : S.unit); }
  for (const l of lamps) if (awake(l, list)) disc(...l, LAMP.r);
  return out;
}
