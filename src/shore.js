// Берег ледяного пруда. Пруд — [x, y, полуширина, полувысота, сдвиг, сдвиг]: овал, помятый двумя волнами.
const dent = ([, , , , p, q], a) => 1 + .09 * Math.sin(2 * a + p) + .06 * Math.sin(3 * a + q);
export const shore = (o, a) => { const r = dent(o, a); return [o[0] + Math.cos(a) * o[2] * r, o[1] + Math.sin(a) * o[3] * r]; }; // точка берега
export const shoreK = (o, x, y) => { const a = (x - o[0]) / o[2], b = (y - o[1]) / o[3]; return Math.hypot(a, b) / dent(o, Math.atan2(b, a)); }; // 0 — середина, 1 — берег
export const mirror = ([x, y, w, h, p, q], N) => [N - x, N - y, w, h, p, q + Math.PI]; // тот же пруд, повёрнутый на 180°

// Речка подо льдом. Мазки воды (water.js) режем на куски: каждый проламывается сам по себе.
// Кусок — { l, x, y }: l — точки [x, y, полуширина, нормаль x, нормаль y], соседние куски делят крайнюю точку; x, y — середина.
export function pieces(water, len) {
  return water.flatMap(w => {
    const l = w.map(([x, y, r], i) => { const a = w[Math.max(0, i - 1)], b = w[Math.min(w.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x, y, r, (a[1] - b[1]) / L, (b[0] - a[0]) / L]; });
    const at = [0]; for (let i = 1; i < l.length; i++) at.push(at[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const n = Math.max(1, Math.round(at.at(-1) / len)), cut = Array.from({ length: n + 1 }, (_, k) => k === n ? l.length - 1 : at.findIndex(v => v >= at.at(-1) * k / n));
    return cut.slice(1).map((b, k) => { const p = l.slice(cut[k], b + 1), m = p[p.length >> 1]; return { l: p, x: m[0], y: m[1] }; });
  });
}
export const nearest = (l, x, y) => { let b = l[0], d = 1e9; for (const p of l) { const e = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (e < d) { d = e; b = p; } } return [b, Math.sqrt(d)]; }; // ближняя точка куска и расстояние до неё
// Весь лёд карты одним списком: сначала пруды, потом куски речки. Номер в списке — номер в поле i снимка
export const iceList = (map, len) => [...(map.ponds || []).map(p => ({ pond: p, x: p[0], y: p[1] })), ...(map.kind === 'winter' ? pieces(map.water || [], len) : [])];
