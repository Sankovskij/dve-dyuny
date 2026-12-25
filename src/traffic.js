// Уличное движение: общее для генератора, симуляции и экрана. Перекрёстки, фазы светофоров, полосы и маршруты машин.
// Перекрёсток — точка [x, y] из поля карты crosses, дороги проходят через неё или начинаются в ней. Движение правостороннее.
import { LIGHT } from './defs.js';

export const LANE = .65; // от середины дороги до середины полосы
export const BOX = 2.7; // радиус перекрёстка: внутри него машина поворачивает
export const STOP = BOX + 1.35; // где стоп-линия, между ней и перекрёстком зебра
const OUT = 16; // на сколько клеток за краем карты машины появляются и исчезают

const nearest = (r, [x, y]) => { let b = 1e9, k = -1; r.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < b) { b = d; k = i; } }); return b < .8 ? k : -1; };
// Улицы, выходящие из перекрёстка: x, y — направление наружу, g — чей зелёный: 0 — сквозная дорога, 1 — та, что пересекает её или примыкает
export function armsOf(roads, cross) {
  const out = []; let first = -1;
  roads.forEach((r, k) => {
    const i = nearest(r, cross); if (i < 0) return;
    const ends = [[-1, i > 8], [1, i < r.length - 9]].filter(e => e[1]); if (ends.length > 1 && first < 0) first = k;
    for (const [s] of ends) { const p = r[i + s * 8], L = Math.hypot(p[0] - cross[0], p[1] - cross[1]); out.push({ k, s, x: (p[0] - cross[0]) / L, y: (p[1] - cross[1]) / L }); }
  });
  for (const a of out) a.g = a.k === first ? 0 : 1;
  return out;
}
// Что горит на перекрёстке j для улиц группы g: 0 красный, 1 жёлтый, 2 зелёный, 3 красный с жёлтым. tick — шаг симуляции, поэтому по сети ничего слать не надо
export function signal(j, g, tick) {
  const { green: [a, b], yellow: y, red: r } = LIGHT, all = a + b + (y + r) * 2, t = (((tick / 20 + j * 7 - (g ? a + y + r : 0)) % all) + all) % all, on = g ? b : a;
  return t < on ? 2 : t < on + y ? 1 : t > all - r ? 3 : 0;
}

const side = (l, w) => l.map((p, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / L * w, p[1] + (b[0] - a[0]) / L * w]; });
// Плавная дуга от конца одной полосы к началу другой
function bend(a, b) {
  const [px, py] = a.at(-1), [qx, qy] = b[0], [ax, ay] = a.at(-3), [bx, by] = b[2], ux = px - ax, uy = py - ay, vx = bx - qx, vy = by - qy, det = ux * vy - uy * vx;
  const k = Math.abs(det) > .25 ? Math.max(0, ((qx - px) * vy - (qy - py) * vx) / det) : 0, c = k ? [px + ux * k, py + uy * k] : [(px + qx) / 2, (py + qy) / 2], out = [];
  for (let i = 1; i < 16; i++) { const t = i / 16, s = 1 - t; out.push([s * s * px + 2 * s * t * c[0] + t * t * qx, s * s * py + 2 * s * t * c[1] + t * t * qy]); }
  return out;
}
export const STEP = .25; // шаг точек маршрута
// Все маршруты от края до края. pts — точки через STEP, slow — где надо сбросить скорость,
// boxes — перекрёстки по пути: j — какой, g — чей зелёный, a и b — где машина в него въезжает и где покидает, stop — где стоп-линия, from и pts — чтобы понять, кто кому мешает
export function routes({ N, roads, crosses }) {
  const links = []; // куски дорог между перекрёстками и краями, в обе стороны
  roads.forEach((r, k) => {
    const cuts = crosses.map((c, j) => [nearest(r, c), j]).filter(c => c[0] >= 0).sort((a, b) => a[0] - b[0]);
    if (!cuts.length || cuts[0][0] > 8) cuts.unshift([0, -1]); if (cuts.at(-1)[0] < r.length - 9) cuts.push([r.length - 1, -1]);
    for (let i = 0; i + 1 < cuts.length; i++) for (const [[a, from], [b, to]] of [[cuts[i], cuts[i + 1]], [cuts[i + 1], cuts[i]]]) {
      let l = a < b ? r.slice(a, b + 1) : r.slice(b, a + 1).reverse(); const far = ([x, y], j) => j < 0 || Math.hypot(x - crosses[j][0], y - crosses[j][1]) > BOX;
      l = l.filter(p => far(p, from) && far(p, to)); if (l.length < 6) continue;
      const ext = (p, q) => { const L = Math.hypot(p[0] - q[0], p[1] - q[1]); return Array.from({ length: OUT * 2 }, (_, i) => [p[0] + (p[0] - q[0]) / L * (i + 1) / 2, p[1] + (p[1] - q[1]) / L * (i + 1) / 2]); };
      if (from < 0) l = [...ext(l[0], l[3]).reverse(), ...l]; if (to < 0) l = [...l, ...ext(l.at(-1), l.at(-4))];
      links.push({ from, to, g: armsOf(roads, crosses[to] || [-99, -99]).find(q => q.k === k)?.g, pts: side(l, LANE), id: links.length });
    }
  });
  const out = [], walk = (way, been) => {
    const last = way.at(-1); if (last.to < 0) { out.push(join(way)); return; }
    for (const l of links) if (l.from === last.to && l.id !== (last.id ^ 1) && !been.includes(l.to)) walk([...way, l], [...been, l.to < 0 ? -9 : l.to]);
  };
  // id подобран так, что встречная полоса того же куска — это id ^ 1
  const join = way => {
    const raw = [], marks = [];
    way.forEach((l, i) => { if (i) { const from = raw.length - 1; raw.push(...bend(way[i - 1].pts, l.pts)); marks.push([from, raw.length, way[i - 1]]); } raw.push(...l.pts); });
    const pts = [raw[0]], at = [0]; let sum = 0, left = STEP; // at — сколько пройдено до каждой исходной точки
    for (let i = 1; i < raw.length; i++) {
      let [x, y] = raw[i - 1]; const [c, d] = raw[i]; let L = Math.hypot(c - x, d - y); sum += L; at.push(sum);
      while (L >= left) { x += (c - x) * left / L; y += (d - y) * left / L; L -= left; left = STEP; pts.push([x, y]); }
      left -= L;
    }
    const dir = i => { const a = pts[Math.max(0, Math.min(pts.length - 2, i))], b = pts[Math.max(1, Math.min(pts.length - 1, i + 1))]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    const slow = pts.map((_, i) => { const d = dir(i + 6) - dir(i); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > .3; });
    const boxes = marks.map(([a, b, l]) => ({ j: l.to, g: l.g, from: l.id, a: at[a], b: at[b], stop: at[a] - (STOP - BOX), pts: pts.slice(Math.floor(at[a] / STEP), Math.ceil(at[b] / STEP) + 1) }));
    return { pts, slow, boxes, L: (pts.length - 1) * STEP, start: way[0].id };
  };
  for (const l of links) if (l.from < 0) walk([l], []);
  return out;
}
// Мешают ли друг другу два проезда через один перекрёсток
export const clash = (p, q) => p.j === q.j && p.from !== q.from && p.pts.some(a => q.pts.some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.1));
