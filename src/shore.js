// Берег ледяного пруда. Пруд — [x, y, полуширина, полувысота, сдвиг, сдвиг]: овал, помятый двумя волнами.
const dent = ([, , , , p, q], a) => 1 + .09 * Math.sin(2 * a + p) + .06 * Math.sin(3 * a + q);
export const shore = (o, a) => { const r = dent(o, a); return [o[0] + Math.cos(a) * o[2] * r, o[1] + Math.sin(a) * o[3] * r]; }; // точка берега
export const shoreK = (o, x, y) => { const a = (x - o[0]) / o[2], b = (y - o[1]) / o[3]; return Math.hypot(a, b) / dent(o, Math.atan2(b, a)); }; // 0 — середина, 1 — берег
export const mirror = ([x, y, w, h, p, q], N) => [N - x, N - y, w, h, p, q + Math.PI]; // тот же пруд, повёрнутый на 180°
