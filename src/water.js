// Форма воды: одна и та же для клеток карты (map.js) и для гладкого берега на экране (render.js, sea.js).
// Мазок — точки [[x, y, r], …], вода там, где до ломаной ближе r. Речка — это два мазка, пруд может быть одним.
// Море { side, p }: side — край карты (l слева, r справа, t впереди), p — где волны береговой линии.

// Насколько далеко точка от берега: больше нуля — в воде, меньше — на суше, дальше far клеток не считаем.
// Ответ — таблица (N * q + 1)², q точек на клетку.
export function shoreField(strokes, N, q, far = 3) {
  const M = N * q + 1, f = new Float32Array(M * M).fill(-far);
  for (const l of strokes) for (let k = 0; k < l.length; k++) {
    const [x, y, r] = l[k], [a, b, e] = l[k + 1] || l[k], dx = a - x, dy = b - y, L = dx * dx + dy * dy || 1, R = Math.max(r, e) + far;
    const x0 = Math.max(0, Math.ceil((Math.min(x, a) - R) * q)), x1 = Math.min(M - 1, (Math.max(x, a) + R) * q), y0 = Math.max(0, Math.ceil((Math.min(y, b) - R) * q)), y1 = Math.min(M - 1, (Math.max(y, b) + R) * q);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const X = i / q - x, Y = j / q - y, t = Math.min(1, Math.max(0, (X * dx + Y * dy) / L)), d = r + (e - r) * t - Math.hypot(X - dx * t, Y - dy * t);
      if (d > f[j * M + i]) f[j * M + i] = d;
    }
  }
  return f;
}

export const BEACH = 7; // ширина пляжа в клетках, считая от края карты
// Море удобнее считать в своих осях: u — на сколько клеток от края карты вглубь суши, t — вдоль берега
export const seaAxes = (sea, N) => ({ l: (x, y) => [x, y], r: (x, y) => [N - x, y], t: (x, y) => [y, x] })[sea.side]; // клетки → [u, t]
export const seaPlace = (sea, N) => ({ l: (u, t) => [u, t], r: (u, t) => [N - u, t], t: (u, t) => [t, u] })[sea.side]; // [u, t] → клетки
// Где вода встречается с песком. Не дальше двух клеток от края: там и так никто не ходит, поэтому море никому не мешает
export const coast = (sea, t) => 1.05 + .55 * Math.sin(t * .19 + sea.p[0]) + .35 * Math.sin(t * .43 + sea.p[1]);
