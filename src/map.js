// Генератор посёлка. Каждый seed даёт свою карту: дороги, дворы, свалки и углы игроков.
// Карта симметрична поворотом на 180° вокруг центра, чтобы игроки были в равных условиях.
// Втроём и вчетвером заняты и два других угла: вторая пара баз тоже зеркальна. Втроём один угол пустой.
import { BEACH, coast, seaAxes, seaPlace } from './water.js';
import { mirror, shoreK } from './shore.js';
import { armsOf, curve, DEPOT, driveway, LANE, routes, STOP } from './traffic.js';
import { FROST, ICE, ICE_SURF, WOOD_SURF, EDGE, solid, sideOf, ALWAYS, BACK, BACK_EARLY, BACK_N, BIG, BIG_N, CHIZHIK, HOMES, LIVING, WALK_SURF, YARD, DEF, DUMP, KINDS, MONU, MONU_N, NPC, ONLY, PLUG, ROOMY, FILL, CHANCE, TRAM, SIZES } from './defs.js';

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

const FACING = new Set(['svetofor', 'razvod', 'lamp', 'tramstop', 'crossing']); // у зеркальной копии этих предметов разворачиваем лицо

const near = (l, x, y) => { let b = 1e9; for (const p of l) b = Math.min(b, Math.hypot(p[0] - x, p[1] - y)); return b; };

// Что возвращает genMap:
//   grid   — проходимость клеток, см. defs.js
//   surf   — покрытие, только для вида: 0 трава, 1 асфальт, 2 дорожка, 3 грядка, 4 песок, 5 и 6 стоянка (разметка | и —), 7 плитка, 8 раскопанная земля, 9 дорога, 12 вода, 14 пляж, 15 лёд, 16 лесопарк, 17 тротуар у жилого дома
//   water  — мазки воды, sea — море или null, см. water.js: по ним рисуется гладкий берег
//   wood   — с какой стороны карты лес: { side, p }, как у моря
//   roads, tracks — кривые дорог и тропинок [[x, y], …], только для вида
//   props  — предметы [тип, x, y, ширина, высота, поворот в четвертях оборота]
//   crosses — перекрёстки [x, y], всё остальное о них считает traffic.js; lights — светофоры [x, y, поворот, номер перекрёстка, чей зелёный]
//   depots — автостанции { x, y, flip, side, drive }: угол площадки, повёрнута ли она на 180°, с какой стороны въезд (l, r, b) и съезд от площадки до дороги; пути автобусов считает traffic.js
//   tram   — кольцо рельсов: pts — точки через равные промежутки (вторая половина — зеркало первой), L — длина, stops — остановки на первой половине
//   posts  — места местных (полиция, рабочие, бабки), нужны только симуляции: по сети не идут
//   res    — свалки [x, y, запас], первые две — домашние; starts — углы стартовых зданий
//   Зимой water — речка подо льдом, клетки у неё как у пруда: grid 3, surf ICE_SURF; на куски её режет pieces в shore.js
//   ponds  — ледяные пруды зимней карты, форма берега описана в shore.js; клетки льда: grid 3, surf ICE_SURF
//   kind   — вид карты из KINDS; rails — железная дорога, отрезки от края до края; по ним ездит поезд
//   gates  — шлагбаумы на переездах [x, y, поворот, длина стрелы, номер пути]: стоят, где столбик, стрела тянется поперёк дороги
// Без kind вид выбирает seed.
// Полосы машин нигде не срезают угол по траве (бывало на одной карте из четырёхсот)
const paved = ({ N, surf, roads, crosses }) => routes({ N, roads, crosses }).every(r => r.pts.every(([x, y]) => Math.min(x, y, N - x, N - y) <= 0 || surf[(y | 0) * N + (x | 0)] === 9));
// Мост через речку: насколько косо дорога может её пересекать (косинус угла между ними) и насколько гнуться над водой (радианы)
const BRIDGE = { skew: .42, bend: .35 };
export function genMap(seed, N = 80, kind, players = 2) {
  const all = Object.keys(KINDS); if (!all.includes(kind)) kind = all[rng(seed + 501)() * all.length | 0];
  const flows = kind === 'river' || kind === 'winter' && rng(seed + 733)() < FROST.chance; // зимой речка бывает подо льдом: по ней ходят
  for (let att = 0; ; att++) { const m = attempt(seed + att * 7919, N, kind, players, flows); if (m && paved(m)) return m; }
}
// Точки ломаной через равные промежутки: ровно n штук от начала до конца, последняя не включается
function even(h, n) {
  const len = h.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - h[i][0], q[1] - h[i][1]), 0), pts = [];
  for (let i = 0, d = 0, j = 0; i < n; i++) {
    const want = i * len / n; let s;
    while (d + (s = Math.hypot(h[j + 1][0] - h[j][0], h[j + 1][1] - h[j][1])) < want) { d += s; j++; }
    const k = s ? (want - d) / s : 0; pts.push([h[j][0] + (h[j + 1][0] - h[j][0]) * k, h[j][1] + (h[j + 1][1] - h[j][1]) * k]);
  }
  return { pts, len };
}

function attempt(seed, N, kind, players, flows) {
  const many = players > 2;
  const C = N / 2, K = N / 80, big = n => Math.round(n * K); // расстояния подобраны для 80 клеток, big растягивает их под размер карты
  const turn = l => l.map(([x, y]) => [N - x, N - y]);
  const R = rng(seed), nz = noise2(seed);
  const grid = new Uint8Array(N * N), surf = new Uint8Array(N * N);
  const keep = new Uint8Array(N * N); // здесь нельзя ставить предметы
  const used = new Uint16Array(N * N); let lot = 1; // здесь уже есть двор, стоянка и т. п.: номер участка вместе с полосой в клетку вокруг него
  const inner = new Uint16Array(N * N); // то же без полосы
  const living = []; // жилые дома, у которых ещё не искали место для площадки: [x, y, w, h, участок]
  const posts = [], sites = [], gardens = [], churches = [], pubs = [], woods = [], crowd = []; // стройки [x, y, ширина, высота, куда смотреть] и огороды [x, y]
  const props = [], depots = [], res = [], roads = [], tracks = [], ponds = [];
  const int = (a, b) => a + Math.floor(R() * (b - a + 1)), rnd = (a, b) => a + R() * (b - a), pick = a => a[int(0, a.length - 1)];
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  let alone = false; const later = []; // alone включено, пока uneven строит участок без зеркальной копии; later — клетки keep, зеркало которым нужно, но только когда построены оба участка
  const both = (arr, x, y, v) => { if (inside(x, y)) { arr[y * N + x] = v; if (!alone) arr[N * N - 1 - y * N - x] = v; else if (arr === keep) later.push(N * N - 1 - y * N - x); } };
  const area = (arr, x, y, w, h, v, only) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (inside(i, j) && (!only || only(i, j))) both(arr, i, j, v); };
  const disc = (arr, x, y, r, v) => { // самое частое действие генератора, поэтому без вызовов внутри
    const x0 = Math.max(0, Math.floor(x - r)), y0 = Math.max(0, Math.floor(y - r)), x1 = Math.min(N - 1, Math.ceil(x + r)), y1 = Math.min(N - 1, Math.ceil(y + r)), q = r * r;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const a = i + .5 - x, b = j + .5 - y; if (a * a + b * b < q) { const c = j * N + i; arr[c] = v; arr[N * N - 1 - c] = v; } }
  };
  const lawn = (i, j) => !grid[j * N + i] && !surf[j * N + i];
  // Ставит предмет и его зеркальную копию. pass — сквозь предмет можно ходить, road — ставим на дорогу или стоянку.
  const add = (type, x, y, w = 1, h = 1, rot = 0, { pass = false, road = false } = {}) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) return false;
      const c = j * N + i;
      if (keep[c] || (road ? grid[c] !== 3 : grid[c])) return false;
    }
    const mx = N - x - w, my = N - y - h;
    if (Math.abs(mx - x) < w && Math.abs(my - y) < h) return false;
    props.push([type, x, y, w, h, rot]); if (!alone) props.push([type, mx, my, w, h, rot + (FACING.has(type) ? 2 : 0)]);
    if (pass) area(keep, x, y, w, h, 1); else area(grid, x, y, w, h, 1);
    if (LIVING.has(type)) { area(surf, x - 1, y - 1, w + 2, h + 2, WALK_SURF, lawn); living.push([x, y, w, h, lot]); }
    return true;
  };
  const P = { pass: true };

  // --- углы игроков ---
  const S = [int(9, 16), int(9, 16)]; if (R() < .5) S[0] = N - 3 - S[0];
  const A = [S[0] + 1.5, S[1] + 1.5], Z = [N - A[0], N - A[1]];
  const S2 = many ? [S[0] < C ? N - 3 - int(9, 16) : int(9, 16), int(9, 16)] : null, B = many && [S2[0] + 1.5, S2[1] + 1.5], D = many && [N - B[0], N - B[1]]; // два других угла, D втроём пустой
  const homes = many ? [A, Z, B, D] : [A, Z], dist = (p, x, y) => Math.hypot(x - p[0], y - p[1]);
  const away = (x, y) => { let m = 1e9; for (const p of homes) m = Math.min(m, dist(p, x, y)); return m; };
  const fair = (x, y) => { const l = homes.map(p => dist(p, x, y)); return Math.min(...l) / Math.max(...l); };

  // --- дороги: главная через весь посёлок и ответвления, всё с поворотами ---
  const vert = R() < .5, v = (a, b) => vert ? [a, b] : [b, a];
  const e = int(big(26), big(54)), m1 = int(9, big(24)), x2 = C + int(-big(13), big(13));
  const half = [v(e, -3), v(e, m1), v(x2, m1 + int(-3, 6)), ...(R() < .6 && !flows ? [v(x2, int(big(29), big(34)))] : []), [C, C]]; // в центре мост, перед ним дорога не виляет
  roads.push(curve([...half, ...turn(half).reverse().slice(1)]));
  // Перекрёстки. От главной дороги с каждой половины карты всегда отходит улица, а иногда ещё одна пересекает её в самом центре, поэтому перекрёстков два или три
  const main = roads[0], crosses = [], beach = kind === 'sea', free = r => r.every(([x, y]) => away(x, y) > 13.2);
  // улицы расходятся под большим углом, а вдали от перекрёстков не жмутся друг к другу
  const good = (roads, crosses) => crosses.every((c, j) => { const l = armsOf(roads, c); return l.length === (j < 2 ? 3 : 4) && !l.some(a => l.some(b => a !== b && a.x * b.x + a.y * b.y > .45)); })
    && roads.every((r, i) => roads.every((o, j) => j <= i || !r.some((p, a) => a % 4 === 0 && near(crosses, ...p) > 9 && near(o, ...p) < 7)));
  for (let t = 0; t < 12 && roads.length < 2; t++) {
    const from = main[int(main.length * .16, main.length * .4) | 0], q = v(...from); let r; // q — точка в осях главной дороги
    if (beach) { // к морю дороги не ведут: улица сворачивает и выходит туда же, куда главная
      const s = pick([-1, 1]), tx = q[0] + s * int(15, big(26)); if (tx < BEACH + 4 || tx > N - BEACH - 4 || q[1] < 12) continue;
      r = curve([from, v(q[0] + s * 7, q[1]), v(tx, q[1] + int(-3, 3)), v(tx + int(-2, 2), -3)]);
    } else {
      const side = R() < .5 ? -3 : N + 3, mx = (q[0] + side) / 2 + int(-5, 5), ey = q[1] + pick([-1, 1]) * int(0, big(18)); if (ey < 6 || ey > N - 6) continue;
      r = curve([from, v(mx, q[1] + int(-2, 2)), v(mx + int(-3, 3), ey), v(side, ey)]);
    }
    const l = [main, r, turn(r)], c = [from, [N - from[0], N - from[1]]]; if (!free(r) || !good(l, c)) continue;
    roads.push(l[1], l[2]); crosses.push(...c);
  }
  if (!crosses.length) return null;
  const frozen = flows && kind === 'winter';
  if (!beach && kind !== 'river' && !frozen && R() < (N > 80 ? .75 : .6)) for (let t = 0; t < 12 && roads.length < 4; t++) { // улица через центр, зеркальная сама себе
    const ey = C + int(-big(10), big(10)), k = int(big(12), big(24)), h = [v(-3, ey), v(k, ey), v(k + int(3, 6), C + int(-1, 1)), [C, C]], r = curve([...h, ...turn(h).reverse().slice(1)]);
    const c = main.reduce((b, p) => Math.hypot(p[0] - C, p[1] - C) < Math.hypot(b[0] - C, b[1] - C) ? p : b); if (!free(r) || !good([...roads, r], [...crosses, c])) continue;
    roads.push(r); crosses.push(c);
  }
  const arms = crosses.map(c => armsOf(roads, c));
  for (const r of roads) for (const [x, y] of r) { if (away(x, y) < 13) return null; disc(grid, x, y, 2.05, 3); disc(surf, x, y, 2.05, 9); }
  const allRoads = roads.flat();

  // --- трамвайное кольцо вокруг центра: каждый раз своей формы, базы обходит стороной ---
  const trams = kind === 'river' || frozen || kind === 'prom' ? 0 : pick(TRAM.count), loop = trams && (() => {
    for (let t = 0; t < 40; t++) {
      const half = [], a0 = R() * Math.PI / 4;
      for (let k = 0; k < 4; k++) {
        const a = a0 + (k + rnd(-.22, .22)) * Math.PI / 4, dx = Math.cos(a), dy = Math.sin(a); let max = 0;
        for (let r = 14; Math.max(Math.abs(dx), Math.abs(dy)) * r < C - 6 && away(C + dx * r, C + dy * r) > 14.5; r += .5) max = r;
        const r = rnd(Math.max(15, max * .74), max); if (max >= 16) half.push([C + dx * r, C + dy * r]);
      }
      if (half.length < 4) continue;
      let p = [...half, ...turn(half)];
      for (let k = 0; k < 4; k++) p = p.flatMap(([x, y], i) => { const [c, d] = p[(i + 1) % p.length]; return [[x * .75 + c * .25, y * .75 + d * .25], [x * .25 + c * .75, y * .25 + d * .75]]; });
      const h = p.slice(0, p.length / 2 + 1), { pts, len } = even(h, Math.round(even(h, 1).len / .5)); // одинаковые шаги на половину кольца
      const all = [...pts, ...turn(pts)], dir = i => { const a = all[i % all.length], b = all[(i + 1) % all.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
      const bend = i => Math.abs(Math.atan2(Math.sin(dir(i + 8) - dir(i)), Math.cos(dir(i + 8) - dir(i))));
      if (pts.some(([x, y], i) => away(x, y) < 13.5 || Math.hypot(x - C, y - C) < 4 || near(crosses, x, y) < 6 || bend(i) > 1.05)) continue; // крутых поворотов нет
      if (pts.filter(([x, y]) => surf[Math.floor(y) * N + Math.floor(x)] === 9).length > pts.length * .3) continue; // дорогу пересекаем, а не едем по ней
      return { pts: R() < .5 ? all : all.reverse(), L: len * 2, stops: [] };
    }
    return null;
  })();
  if (trams && !loop) return null;
  const rail = new Uint8Array(N * N);
  if (loop) for (const [x, y] of loop.pts) { disc(rail, x, y, 1.3, 1); disc(keep, x, y, 1.5, 1); }
  for (let c = 0; c < N * N; c++) if (rail[c] && !grid[c]) grid[c] = 3;
  // остановки: на прямых участках, павильон лицом к рельсам
  if (loop) for (let k = 0, n = loop.pts.length / 2; k < 200 && loop.stops.length < 2; k++) {
    const i = int(0, n - 1), [x, y] = loop.pts[i], [x1, y1] = loop.pts[(i + 5) % (n * 2)], [x0, y0] = loop.pts[(i + n * 2 - 5) % (n * 2)], L = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / L, dy = (y1 - y0) / L, at = i * loop.L / n / 2;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < .97 || loop.stops.some(s => { const d = Math.abs(s - at); return Math.min(d, loop.L / 2 - d) < 16; })) continue;
    const s = pick([-1, 1]), h = Math.abs(dx) > .9, px = x - dy * 2.6 * s, py = y + dx * 2.6 * s;
    const ok = h ? add('tramstop', Math.round(px - 1.5), Math.floor(py), 3, 1, py < y ? 0 : 2) : add('tramstop', Math.floor(px), Math.round(py - 1.5), 1, 3, px < x ? 1 : 3);
    if (ok) loop.stops.push(at);
  }
  if (loop && !loop.stops.length) return null;

  // --- речка: течёт поперёк, между игроками. Там, где её пересекают дороги, получаются мосты, ещё два моста пешеходные ---
  const water = []; // мазки воды
  const banks = [], stream = []; // концы пешеходных мостов; середина речки по точкам, на одной половине карты
  if (flows) {
    const D = Math.hypot(Z[0] - A[0], Z[1] - A[1]), dx = many ? vert ? 0 : 1 : (Z[0] - A[0]) / D, dy = many ? vert ? -1 : 0 : (Z[1] - A[1]) / D; let half = null, course;
    // Мосты прямые: там, где дорога идёт над водой и ещё чуть-чуть до неё, она почти не гнётся и пересекает речку поперёк, а не вдоль
    const dir = (l, i) => { const a = l[Math.max(0, i - 2)], b = l[Math.min(l.length - 1, i + 2)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    const straight = l => roads.every(r => {
      let first = null, lo = 0, hi = 0;
      return r.every(([x, y], i) => {
        let k = 0, d = 1e9; for (let j = 0; j < l.length; j++) { const e = (l[j][0] - x) ** 2 + (l[j][1] - y) ** 2; if (e < d) { d = e; k = j; } }
        if (d > 5.5 ** 2) { first = null; return true; }
        const a = dir(r, i), b = dir(l, k); if (!first) { first = a; lo = hi = 0; } const t = Math.atan2(first[0] * a[1] - first[1] * a[0], first[0] * a[0] + first[1] * a[1]); lo = Math.min(lo, t); hi = Math.max(hi, t);
        return Math.abs(a[0] * b[0] + a[1] * b[1]) < BRIDGE.skew && hi - lo < BRIDGE.bend;
      });
    });
    // в центре речка течёт поперёк главной дороги, а дальше сворачивает как хочет. Углы заняты все — течёт поперёк главной дороги, между парами баз
    const mid = dir(main, main.reduce((b, p, i) => Math.hypot(p[0] - C, p[1] - C) < Math.hypot(main[b][0] - C, main[b][1] - C) ? i : b, 0)), to = mid[1] * dy + mid[0] * dx > 0 ? 9 : -9;
    for (let t = 0; t < 120 && !half; t++) {
      const p = [[C, C], [C - mid[1] * to, C + mid[0] * to]]; for (let k = 2; k <= 5; k++) { const r = k * C * .31, w = rnd(-7, 7) * K; p.push([C - dy * r + dx * w, C + dx * r + dy * w]); }
      const l = curve(p), on = l.filter(([x, y]) => inside(Math.floor(x), Math.floor(y)));
      if (on.some(([x, y]) => away(x, y) < 13 || near(crosses, x, y) < 7) || !straight(l)) continue;
      half = on; course = l.filter(([x, y]) => Math.min(x, y, N - x, N - y) > -4);
    }
    if (!half) return null;
    stream.push(...half);
    const riv = new Uint8Array(N * N), wet = (x, y) => inside(x, y) && riv[y * N + x];
    const flow = course.map(([x, y], i) => [x, y, 1.9 + nz(i / 9, 4) * .9]); water.push(flow, flow.map(([x, y, r]) => [N - x, N - y, r]));
    for (const [x, y, r] of flow) disc(riv, x, y, r, 1);
    for (let c = 0; c < N * N; c++) if (riv[c] && !grid[c]) { grid[c] = frozen ? 3 : 2; surf[c] = frozen ? ICE_SURF : 12; }
    const from = int(0, half.length - 1); // перебираем всю речку, начиная со случайного места
    for (let k = 0; k < half.length * 2 && !banks.length; k++) {
      const i = (from + k) % half.length, gap = k < half.length ? 8 : 5, p = half[i], q = half[Math.min(half.length - 1, i + 4)], o = half[i - 4]; if (!p || !o) continue;
      const hor = Math.abs(q[0] - o[0]) > Math.abs(q[1] - o[1]), a = Math.floor(hor ? p[0] : p[1]), m = Math.floor(hor ? p[1] : p[0]), at = (i, j) => hor ? [i, j] : [j, i];
      if (Math.min(p[0], p[1], N - p[0], N - p[1]) < 7 || Math.hypot(p[0] - C, p[1] - C) < 9 || near(allRoads, ...p) < gap) continue;
      let lo = m, hi = m; const w = b => wet(...at(a, b)) || wet(...at(a + 1, b)); while (w(lo - 1)) lo--; while (w(hi + 1)) hi++;
      if (hi - lo > 9 || [lo - 1, lo - 2, hi + 1, hi + 2].some(b => [a, a + 1].some(i => { const [x, y] = at(i, b); return !inside(x, y) || grid[y * N + x]; }))) continue;
      for (let b = lo; b <= hi; b++) for (const i of [a, a + 1]) { const [x, y] = at(i, b); both(grid, x, y, 3); both(surf, x, y, 10); }
      for (let b = lo; b <= hi; b++) for (let i = a - 1; i < a + 3; i++) both(keep, ...at(i, b), 1); // деревья не нависают над настилом
      for (const b of [lo - 1.5, hi + 2.5]) { const e = at(a + 1, b); disc(keep, ...e, 2, 1); banks.push(e); }
    }
    if (!banks.length) return null;
    // разводной мост: две половины на берегах, крылья подняты, пройти по нему нельзя
    if (!frozen && R() < .7) for (let k = 0, done = false; k < half.length && !done; k++) {
      const i = (from + 17 + k) % half.length, p = half[i], q = half[Math.min(half.length - 1, i + 4)], o = half[i - 4]; if (!o) continue;
      const hor = Math.abs(q[0] - o[0]) > Math.abs(q[1] - o[1]), a = Math.floor(hor ? p[0] : p[1]) - 1, m = Math.floor(hor ? p[1] : p[0]), cols = [a, a + 1, a + 2], at = (i, j) => hor ? [i, j] : [j, i], row = b => cols.some(i => wet(...at(i, b)));
      if (Math.min(p[0], p[1], N - p[0], N - p[1]) < 9 || Math.hypot(p[0] - C, p[1] - C) < 9 || away(...p) < 15 || near(allRoads, ...p) < 7 || near(banks, ...p) < 9) continue;
      let lo = m, hi = m; while (row(lo - 1)) lo--; while (row(hi + 1)) hi++;
      if (hi - lo < 3 || hi - lo > 8 || [1, 2, 3, 4].some(d => [lo - d, hi + d].some(b => cols.some(i => { const [x, y] = at(i, b), c = y * N + x; return !inside(x, y) || grid[c] || keep[c]; })))) continue;
      done = add('razvod', ...at(a, lo - 3), 3, 3, hor ? 0 : 1) && add('razvod', ...at(a, hi + 1), 3, 3, hor ? 2 : 3);
      for (const [b, h] of [[lo - 5, 2], [hi + 4, 2]]) area(surf, ...at(a, b), hor ? 3 : h, hor ? h : 3, 1, lawn); // подъезды
      for (let b = lo - 5; b <= hi + 5; b++) for (const i of cols) both(keep, ...at(i, b), 1);
    }
  }

  // --- железная дорога от края до края: переезды. Только там, где нет трамвая. Вагоны на путях не стоят: там ездит поезд ---
  const rails = [], gates = [];
  if (!loop && !frozen && !['river', 'sea'].includes(kind) && (kind === 'prom' || R() < .85)) for (let t = 0; t < 30 && !rails.length; t++) {
    const q = int(big(21), Math.min(big(33), C - 4)), at = (a, b) => vert ? [a, b] : [b, a], cell = (a, b) => { const [x, y] = at(a, b); return y * N + x; }, L = [...Array(N).keys()];
    if (crosses.some(c => Math.abs((vert ? c[1] : c[0]) - q) < 8 || Math.abs(N - (vert ? c[1] : c[0]) - q) < 8) || L.some(a => away(...at(a + .5, q)) < 10) || L.filter(a => surf[cell(a, q)] === 9).length > 18) continue;
    // Каждой дороге через пути — два шлагбаума, с обеих сторон. Столбик на обочине, стрела через всю дорогу. Не помещаются — ищем другое место для путей
    const road = (a, b) => a >= 0 && a < N && surf[cell(a, b)] === 9, bars = []; let ok = true;
    for (let a = 0, lo; a < N && ok; a++) {
      if (!road(a, q - 1) && !road(a, q)) continue;
      for (lo = a; road(a + 1, q - 1) || road(a + 1, q);) a++;
      for (const up of [true, false]) { // u..v — где дорога на линии шлагбаума
        const b = up ? q - 3 : q + 2, mid = (lo + a) / 2, on = L.filter(i => road(i, b) && i > lo - 4 && i < a + 4).sort((i, j) => Math.abs(i - mid) - Math.abs(j - mid))[0]; if (on === undefined) { ok = false; break; }
        let u = on, v = on; while (road(u - 1, b)) u--; while (road(v + 1, b)) v++;
        const p = up ? u - 1 : v + 1; if (p < 3 || p > N - 4 || v - u > 8 || grid[cell(p, b)] || keep[cell(p, b)]) { ok = false; break; }
        bars.push([...at(p, b), vert ? up ? 0 : 2 : up ? 3 : 1, v - u + 1.6]);
      }
    }
    if (!ok || !bars.length) continue;
    for (const a of L) for (const b of [q - 1, q]) { const [x, y] = at(a, b); if (!grid[cell(a, b)]) both(grid, x, y, 3); if (!surf[cell(a, b)]) both(surf, x, y, 13); }
    const line = [at(-3, q), at(N + 3, q)]; rails.push(line, turn(line));
    for (const a of L) for (const b of [q - 1, q]) both(keep, ...at(a, b), 1);
    for (const [x, y, r, n] of bars) { add('crossing', x, y, 1, 1, r, P); gates.push([x + .5, y + .5, r, n, 0], [N - x - .5, N - y - .5, (r + 2) % 4, n, 1]); }
    const a = int(big(20), big(50)); crowd.push({ k: 'railman', n: 2, box: vert ? [a, q - 3, 14, 6] : [q - 3, a, 6, 14], at: at(a + 7, q) });
  }

  // --- светофоры: на каждой улице справа от стоп-линии, лицом к тем, кто подъезжает ---
  const lights = [];
  for (const [j, l] of arms.entries()) if (j !== 1) for (const a of j ? [0, 1].map(g => l.find(q => q.g === g)) : l) { // у зеркальных улиц светофоры появятся сами
    const c = crosses[j]; let ok = false;
    for (const [d, w] of [[STOP, 2.7], [STOP, 3.2], [STOP - .7, 2.9], [STOP + .7, 2.9], [STOP + 1.2, 3.2]]) {
      const x = Math.floor(c[0] + a.x * d + a.y * w), y = Math.floor(c[1] + a.y * d - a.x * w), rot = +(Math.atan2(a.x, a.y) / (Math.PI / 2)).toFixed(3); if (surf[y * N + x] || !add('svetofor', x, y, 1, 1, rot, P)) continue;
      lights.push([x + .5, y + .5, rot, j, a.g], [N - x - .5, N - y - .5, rot + 2, j || 1, a.g]); ok = true; break;
    }
    if (!ok) return null;
  }
  for (const c of crosses) disc(keep, ...c, 5.5, 1); // на углах ничего не растёт: водителям нужен обзор
  for (const r of roads) for (const [x, y] of r) if (water.some(l => l.some(q => Math.hypot(q[0] - x, q[1] - y) < q[2] + 1))) disc(keep, x, y, 3.6, 1); // и у мостов: деревья не лезут на перила

  if (kind === 'prom' && !rails.length) return null; // на промзоне поезд есть всегда

  // --- свалки: одна небольшая у дома, остальные далеко и почти на равном расстоянии от игроков ---
  const spare = new Set(); // втроём: свалки, которые были бы у пустого угла, не нужны
  const addRes = (x, y, n, r) => { res.push([x, y, n], [N - 4 - x, N - 4 - y, n]); disc(keep, x + 2, y + 2, r, 1); };
  const free4 = (x, y) => { for (let j = y - 1; j < y + 5; j++) for (let i = x - 1; i < x + 5; i++) if (i < 3 || j < 3 || i >= N - 3 || j >= N - 3 || grid[j * N + i] || used[j * N + i]) return false; return true; };
  // У ничьей свалки бережём место под вторую базу: главное здание, казарму 4×4 и ларёк 3×3 через клетку от кучи и друг от друга. Главное влезает всегда, остальное — где есть место
  let outposts = 0; // у скольких свалок влезло всё
  const room = (x, y) => {
    const got = [], near4 = z => { const l = []; for (let t = -z; t <= 4; t++) for (const [i, j] of [[-1 - z, t], [5, t], [t, -1 - z], [t, 5]]) l.push([x + i, y + j, Math.hypot(i + z / 2 - 2, j + z / 2 - 2) + R()]); return l.sort((a, b) => a[2] - b[2]); };
    for (const z of [3, 4, 3]) {
      const h = got.length > 1 ? z + 1 : z; // перед окошком ларька нужна ещё строка для очереди
      const s = near4(z).find(([a, b]) => { for (let j = b; j < b + h; j++) for (let i = a; i < a + z; i++) if (i < 3 || j < 3 || i >= N - 3 || j >= N - 3 || grid[j * N + i] || used[j * N + i]) return false; return got.every(([i, j, w]) => a > i + w || i > a + z || b > j + w || j > b + z); });
      if (s) got.push([s[0], s[1], z, h]); else if (!got.length) break;
    }
    return got;
  };
  const findRes = (n, r, ok) => {
    const m = N - 11, from = flows ? int(0, m * m - 1) : 0; // с речкой свободных мест мало: не попали наугад — перебираем все подряд, иначе карта собиралась бы долго
    for (let k = 0; k < (flows ? 400 + m * m : 400); k++) {
      const c = (from + k) % (m * m), x = k < 400 ? int(4, N - 8) : 4 + c % m, y = k < 400 ? int(4, N - 8) : 4 + (c / m | 0), cx = x + 2, cy = y + 2;
      if (!free4(x, y) || !ok(cx, cy) || Math.hypot(cx - C, cy - C) < 6 || loop && near(loop.pts, cx, cy) < 5 || res.some(q => Math.hypot(q[0] - x, q[1] - y) < 13)) continue;
      const lots = r > 4 ? room(x, y) : []; if (r > 4 && !lots.length) continue;
      addRes(x, y, n, r); for (const [a, b, z, h] of lots) area(keep, a, b, z, h, 1); if (lots.length > 2) outposts++;
      return true;
    }
    return false;
  };
  disc(keep, A[0], A[1], 9.5, 1);
  if (many) disc(keep, B[0], B[1], 9.5, 1);
  for (const p of many ? [A, B] : [A]) if (!findRes(DUMP.home, 3.6, (x, y) => { const d = Math.hypot(x - p[0], y - p[1]); return d > 6.5 && d < 8.5 && Math.max(Math.abs(x - p[0]), Math.abs(y - p[1])) > 5; })) return null;
  if (many) spare.add(res[3]); // у D

  // --- море с одной стороны, там, куда не выходит главная дорога. Пляж забирает полосу у обоих краёв карты: напротив моря на тех же
  // клетках деревья и кусты, поэтому ходить и строить обоим игрокам можно одинаково ---
  const sea = kind === 'sea' ? { side: vert ? pick(['l', 'r']) : 't', p: [rnd(0, 6.3), rnd(0, 6.3)] } : null, sand = sea && seaPlace(sea, N);
  if (sea) {
    const flip = { l: 3, r: 1, t: 2 }[sea.side], lie = sea.side !== 't'; // куда смотрит лежак: к воде
    // du и dt — размер от моря и вдоль берега
    const put = (type, u, t, du = 1, dt = 1, pass = true) => {
      const [a, b] = sand(u, t), [c, d] = sand(u + du, t + dt), x = Math.min(a, c), y = Math.min(b, d), w = lie ? du : dt, h = lie ? dt : du;
      if (!add(type, x, y, w, h, flip, { pass })) return false;
      const [, mx, my] = props.pop(); // зеркальная копия: вместо зонтика куст, вместо вышки деревья
      if (pass) { if (type === 'umbrella') props.push(['bush', mx, my, 1, 1, 0]); }
      else for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) props.push([pick(['birch', 'poplar', 'apple', 'bare']), mx + i, my + j, 1, 1, 0]);
      return true;
    };
    const big = ['rescue', 'boat', 'cabin', 'icecream', 'boat', 'cabin'];
    for (let t = int(3, 5), k = int(0, 23); t < N - 6;) {
      if (++k % 4 === 0) { const b = big[(k >> 2) % big.length], n = b === 'boat' || b === 'rescue' ? 2 : 1; put(b, b === 'boat' ? 2 : 4, t + 1, b === 'boat' ? 3 : n, n, false); t += n + 2; continue; }
      put('lounger', 2, t, 2); put('umbrella', 3, t + 1); put('lounger', 2, t + 2, 2);
      if (R() < .55) put(pick(['towel', 'towel', 'beachball']), 5, t + int(0, 2)); if (R() < .4) put('palm', 6, t + int(0, 2), 1, 1, false);
      t += int(4, 5);
    }
    const [a, b] = sand(0, 0), [c, d] = sand(BEACH, N), strip = [Math.min(a, c), Math.min(b, d), Math.abs(a - c), Math.abs(b - d)];
    area(used, ...strip, 1); area(keep, ...strip, 1); // больше здесь ничего не ставим
  }

  // --- лес вдоль одного из краёв карты: здесь только выбираем сторону. Место (belt) бережём и деревья сажаем после всего важного, перед жилыми домами ---
  const wr = rng(seed + 311), wood = { side: ['l', 'r', 't'].filter(s => !sea || (s === 't') !== (sea.side === 't'))[wr() * (sea?.side === 't' ? 2 : sea ? 1 : 3) | 0], p: [0, 0] }, glade = seaPlace(wood, N), belt = new Uint8Array(N * N);
  const [bx, by, bw, bh] = (() => { const [a, b] = glade(0, 0), [c, d] = glade(EDGE, N); return [Math.min(a, c), Math.min(b, d), Math.abs(a - c), Math.abs(b - d)]; })();

  // --- кварталы: ищем свободный прямоугольник и строим в нём ---
  const fits = (x, y, w, h) => {
    if (x < 3 || y < 3 || x + w > N - 3 || y + h > N - 3) return false;
    if (Math.abs(N - x - w - x) < w + 1 && Math.abs(N - y - h - y) < h + 1) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const c = j * N + i; if (grid[c] || keep[c] || used[c] || belt[c]) return false; }
    return true;
  };
  const hard = (i, j) => solid(grid[j * N + i]) || solid(grid[N * N - 1 - j * N - i]); // здесь или на зеркальном месте: там может стоять участок из uneven
  // air — сколько клеток слева и справа (сверху и снизу на одну меньше) должно остаться без препятствий: дороги и дворы годятся, дома и деревья нет
  const roomy = (x, y, w, h, air) => { for (let j = y - air + 1; j < y + h + air - 1; j++) for (let i = x - air; i < x + w + air; i++) if (Math.min(i, j, N - 1 - i, N - 1 - j) < 2 || hard(i, j)) return false; return true; };
  // walk — вокруг участка с жилым домом нужна полоса в клетку без препятствий: там пройдёт тротуар
  const open = (x, y, w, h) => { for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (hard(i, j)) return false; return true; };
  let aim = null; // когда затыкаем проход: точки пути, рядом с которыми нужен участок
  const spotAim = (w, h, ok = fits) => { // свободное место, ближайшее к пути, но не дальше PLUG.reach
    let best = null, bd = PLUG.reach;
    for (let y = 3; y <= N - 3 - h; y++) for (let x = 3; x <= N - 3 - w; x++) if (ok(x, y, w, h)) { const d = near(aim, x + w / 2, y + h / 2); if (d < bd) { bd = d; best = [x, y]; } }
    return best;
  };
  let spot = null; // uneven уже выбрал место: угол участка
  const place = (w, h, fn, byRoad = false, air = 0, walk = false) => {
    if (spot) { fn(...spot); return true; }
    let best = null, bd = 1e9;
if (aim) { if (!(best = spotAim(w, h))) return false; }
    else for (let k = 0; k < 260; k++) {
      const x = int(3, N - 3 - w), y = int(3, N - 3 - h); if (!fits(x, y, w, h) || air && !roomy(x, y, w, h, air) || walk && !open(x, y, w, h)) continue;
      const d = typeof byRoad === 'function' ? byRoad(x + w / 2, y + h / 2) : byRoad ? near(allRoads, x + w / 2, y + h / 2) : 0;
      if (d < bd) { bd = d; best = [x, y]; } if (!byRoad) break;
    }
    if (!best) { // наугад не попали — перебираем все места подряд, начиная со случайного
      const n = N * N, from = int(0, n - 1);
      for (let k = 0; k < n && !best; k++) { const c = (from + k) % n; if (fits(c % N, c / N | 0, w, h) && (!air || roomy(c % N, c / N | 0, w, h, air)) && (!walk || open(c % N, c / N | 0, w, h))) best = [c % N, c / N | 0]; }
    }
    if (!best) return false;
    area(used, best[0] - 1, best[1] - 1, w + 2, h + 2, ++lot); area(inner, ...best, w, h, lot); fn(...best);
    if (air) area(keep, best[0] - air, best[1] - air + 1, w + air * 2, h + air * 2 - 2, 1); // и потом тут ничего не вырастет
    return true;
  };
  const tree = (x, y) => surf[y * N + x] !== WALK_SURF && add(pick(['birch', 'poplar', 'apple', 'bare', 'bare']), x, y);
  const parking = (x, y, w) => { // ряд мест и проезд перед ним
    area(surf, x, y, w, 2, 5); area(surf, x, y + 2, w, 2, 1); area(grid, x, y, w, 4, 3);
    for (let i = 0; i < w; i++) if (R() < .6) add('car', x + i, y, 1, 2, 1, { road: true });
  };
  const playground = (x, y) => { // 7×6
    area(surf, x, y, 7, 6, 4, lawn);
    const l = [['slide', 2, 2], ['swing', 2, 1], ['carousel', 2, 2], ['sandbox', 2, 2]].sort(() => R() - .5);
    [[1, 0], [4, 0], [1, 3], [4, 3]].forEach(([i, j], k) => add(l[k][0], x + i, y + j, l[k][1], l[k][2], 0, { pass: l[k][0] === 'sandbox' }));
    add('bench', x + 3, y + 5, 1, 1, 0, P); add('bin', x + 6, y + 5, 1, 1, 0, P);
  };
  const doors = (x, y) => { area(surf, x, y + 3, 10, 1, 2, lawn); for (const i of [1, 4, 6, 8]) add(i === 4 ? 'lamp' : i === 8 ? 'bin' : 'bench', x + i, y + 4, 1, 1, 0, P); };
  // какой дом стоит на месте 10×3: перетасованная колода, поэтому на карте всегда несколько разных. Свой генератор случайных чисел: остальная карта от выбора домов не меняется
  const hr = rng(seed + 77), deck = [], home = () => { if (!deck.length) deck.push(...HOMES.map(t => [t, hr()]).sort((a, b) => a[1] - b[1]).map(q => q[0])); return deck.pop(); };
  const small = hr() < .5 ? 'svechka' : 'barak'; // на одной карте «свечки», на другой бараки
  // Детские площадки у жилых домов: одна перед домом (у зеркального дома она окажется сзади) и одна сбоку. Свой генератор случайных чисел
  const yr = rng(seed + 613), bag = { big: [], small: [] }, toy = k => { if (!bag[k].length) bag[k].push(...YARD[k].map(t => [t, yr()]).sort((a, b) => a[1] - b[1]).map(q => q[0])); return bag[k].pop(); };
  const yard = (x, y, w, h, id) => { // по краю площадки всегда можно пройти
    if (x < 3 || y < 3 || x + w > N - 3 || y + h > N - 3 || Math.abs(N - x - w - x) < w + 1 && Math.abs(N - y - h - y) < h + 1) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const c = j * N + i; if (!lawn(i, j) || keep[c] || belt[c] || used[c] === 1 || inner[c] && inner[c] !== id) return false; }
    area(surf, x, y, w, h, 4); area(used, x, y, w, h, id);
    const put = (i, j, k = yr() < .6 ? 'big' : 'small') => { const t = toy(k); add(t, x + i, y + j, 2, k === 'big' ? 2 : 1, 0, { pass: t === 'sandbox' }); };
    if (h < 4) put(1, 1, 'small'); else { put(1, 1); if (w > 6) put(4, 1); if (h > 6) put(1, 4); }
    add('horse', x + w - 1, y, 1, 1, 0, P); add('bench', x + (w >> 1), y + h - 1, 1, 1, 2, P); if (yr() < .5) add('bin', x, y + h - 1, 1, 1, 0, P);
    return true;
  };
  const yards = () => {
    for (const [x, y, w, h, id] of living.splice(0)) {
      // места вокруг дома до 4 клеток от стены, ближние первыми: ends — перед домом и за ним, иначе сбоку
      const some = ends => {
        for (const [sw, sh] of [[7, 4], [4, 7], [4, 4], [4, 3]]) {
          const l = [];
          for (let j = y - 4 - sh; j <= y + h + 4; j++) for (let i = x - 4 - sw; i <= x + w + 4; i++) {
            const dx = Math.max(x - i - sw, i - x - w), dy = Math.max(y - j - sh, j - y - h); if ((ends ? dy : dx) < 1 || (ends ? dx : dy) > -2) continue;
            l.push([Math.max(dx, dy) * 9 + Math.abs(i + sw / 2 - x - w / 2) + Math.abs(j + sh / 2 - y - h / 2) + yr() * 3, i, j]);
          }
          if (l.sort((a, b) => a[0] - b[0]).some(([, i, j]) => yard(i, j, sw, sh, id))) return true;
        }
        return false;
      };
      some(true); some(false);
    }
  };
  // Пара разных мест: на участке W×H стоит a, а на зеркальном b (так просил Саша: два одинаковых стадиона или рынка на карте ни к чему).
  // Внутри этих двух участков карта не зеркальна, их границы лежат в поле lot у местных. Остальное место одинаковое, поэтому игрокам по-прежнему поровну.
  const uneven = (W, H, a, b) => place(W, H, (x, y) => {
    const from = crowd.length; alone = true;
    for (const [k, X, Y] of [[a, x, y], [b, N - x - W, N - y - H]]) {
      const [w, h] = SPAN[k] || [W, H], n = crowd.length; spot = [X + (W - w >> 1), Y + (H - h >> 1)]; LOTS[k](W);
      for (const c of crowd.slice(n)) c.lot = [X, Y, W, H];
    }
    alone = false; spot = null; for (const c of later.splice(0)) keep[c] = 1; area(keep, x, y, W, H, 1);
    return crowd.length > from;
  });
  const SPAN = { stadium: [16, 11], market: [13, 11], dk: [12, 10], cemetery: [12, 10] };
  const roomier = (W, H, w, h, fn) => place(W, H, fn, false, 0, true) || place(w, h, fn, false, 0, true); // сначала ищем участок с местом под площадку, нет такого — ставим один дом
  const LOTS = {
    // двор-колодец: дом сверху и по бокам
    court: () => place(17, 14, (x, y) => {
      const t = home(); add(t, x + 4, y, 10, 3); doors(x + 4, y); // весь двор одной серии
      const s = int(0, 2); if (s !== 1) add(t, x, y + 3, 3, 10, 1); if (s !== 0) add(t, x + 14, y + 3, 3, 10, 1);
      if (R() < .55) playground(x + 5, y + 7); else { parking(x + 5, y + 7, 7); add('carpet', x + 5, y + 12, 2, 1); add('bench', x + 9, y + 12, 1, 1, 0, P); }
      for (let i = 0; i < 5; i++) tree(x + int(3, 13), y + int(5, 13));
    }, false, 0, true),
    block: () => place(12, 9, (x, y) => {
      add(home(), x + 1, y, 10, 3); doors(x + 1, y);
      if (R() < .6) parking(x + int(1, 3), y + 5, 8); else { add('carpet', x + 2, y + 6, 2, 1); add('swing', x + 6, y + 6, 2, 1); tree(x + 5, y + 7); tree(x + 9, y + 6); }
    }, false, 0, true),
    // один дом торцом к игроку (там бывает серп с молотом) или вдоль; иногда вместо него две «свечки» или барак
    slab: () => roomier(9, 11, 5, 11, (x, y) => { if (small === 'svechka' && hr() < .25) for (const j of [0, 6]) add('svechka', x, y + j, 4, 4); else add(home(), x, y, 3, 10, 1); for (const j of [2, 5, 8]) add(j === 5 ? 'lamp' : 'bench', x + 3, y + j, 1, 1, 1, P); tree(x + 4, y + int(0, 9)); }),
    row: () => roomier(10, 9, 10, 5, (x, y) => { if (small === 'barak' && hr() < .3) add('barak', x + 1, y, 7, 3); else add(home(), x, y, 10, 3); doors(x, y); }),
    dachas: (k = int(1, 3)) => { return place(k * 7, 7, (x0, y) => {
      for (let q = 0; q < k; q++) {
        const x = x0 + q * 7;
        for (let i = 0; i < 6; i++) add('fence', x + i, y); for (let j = 1; j < 6; j++) if (j !== 5) add('fence', x, y + j, 1, 1, 1);
        add('dacha', x + 1, y + 1, 3, 3); gardens.push([x, y]); area(surf, x + 2, y + 4, 1, 3, 2, lawn); area(surf, x + 4, y + 1, 2, 3, 3, lawn);
        if (R() < .5) tree(x + 5, y + 5); if (R() < .4) add('swan', x + 1, y + 5, 1, 1, 0, P); else if (R() < .5) add('car', x + 3, y + 5, 2, 1);
      }
    }); },
    garages: () => { const k = int(3, 6), shell = R() < .4; return place(k * 2, 5, (x, y) => {
      area(surf, x, y + 2, k * 2, 3, 8, lawn);
      for (let i = 0; i < k; i++) if (R() < .9) add(shell ? 'shell' : 'garage', x + i * 2, y, 2, 2);
      if (R() < .7) add('car', x + int(0, k * 2 - 2), y + 3, 2, 1); if (R() < .6) add('tyres', x + int(0, k * 2 - 1), y + 2, 1, 1, 0, P);
    }); },
    // маленькие места с людьми, ими затыкаем проходы (см. plug), W — ширина участка: гаражный кооператив, базар на пятачке, склад
    remont: (W = 8) => { const k = W >> 1; return place(k * 2, 5, (x, y) => {
      const w = k * 2; area(surf, x, y + 2, w, 3, 8, lawn); for (let i = 0; i < k; i++) add(R() < .3 ? 'shell' : 'garage', x + i * 2, y, 2, 2);
      add('car', x + int(1, w - 3), y + 3, 2, 1); add('tyres', x, y + 3, 1, 1, 0, P); add('barrels', x + w - 1, y + 4);
      crowd.push({ k: 'mechanic', n: 2, box: [x, y + 2, w, 3], at: [x + k, y + 3] });
    }); },
    bazar: (W = 8) => { const w = W > 7 ? 8 : 5; return place(w, 5, (x, y) => {
      area(surf, x, y, w, 5, 1, lawn); for (let i = 0; i < w - 1; i += 3) { add(pick(['kiosk', 'kiosk2', 'stall']), x + i, y, 2, 1); if (i + 3 < w) add('stall', x + i + 1, y + 3, 2, 1); }
      add('bin', x + 2, y, 1, 1, 0, P); add('lamp', x + w - 1, y + 4, 1, 1, 0, P);
      crowd.push({ k: 'seller', n: 2, box: [x, y + 1, w, 4], at: [x + w / 2, y + 2] });
    }); },
    sklad: (W = 8) => { const w = W > 7 ? 8 : 5; return place(w, 5, (x, y) => {
      area(surf, x, y, w, 5, 8, lawn); for (let i = 0; i < w - 1; i += 3) add('container', x + i, y, 2, 1); add('container', x + int(1, w - 3), y + 4, 2, 1); add('crates', x + w - 1, y + 4); add('spool', x, y + 3);
      crowd.push({ k: 'loader', n: 2, box: [x, y + 1, w, 4], at: [x + w / 2, y + 2.5] });
    }); },
    // огороженная бетонным забором стройка с воротами
    site: () => { const w = int(9, 13), h = int(8, 10); return place(w, h, (x, y) => {
      const gate = int(2, w - 5), hole = int(2, h - 4);
      for (let i = 0; i < w; i++) { add('wall', x + i, y); if (i < gate || i > gate + 2) add('wall', x + i, y + h - 1); }
      for (let j = 1; j < h - 1; j++) { if (j < hole || j > hole + 1) add('wall', x, y + j, 1, 1, 1); add('wall', x + w - 1, y + j, 1, 1, 1); }
      area(surf, x + 1, y + 1, w - 2, h - 2, 8, lawn);
      add('digger', x + 2, y + 2, 3, 2); add('pipes', x + w - 4, y + 2, 2, 2); add('car', x + w - 4, y + h - 3, 2, 1);
      sites.push([x + 1, y + 1, w - 2, h - 2, [x + 3.5, y + 3]]);
    }); },
    park: () => place(14, 12, (x, y) => {
      const px = x + 7, py = y + 5;
      for (let j = y + 1; j < y + 10; j++) for (let i = x + 2; i < x + 12; i++) if (Math.hypot(i + .5 - px, (j + .5 - py) * 1.3) < 2.6 + 2 * nz(i / 2, j / 2)) both(grid, i, j, 2);
      for (let i = 0; i < 14; i++) if (i % 3 === 1) { add('bench', x + i, y + 10, 1, 1, 2, P); tree(x + i, y); } else if (i % 6 === 0) add('lamp', x + i, y + 10, 1, 1, 0, P);
      area(surf, x, y + 11, 14, 1, 2, lawn);
      for (let i = 0; i < 9; i++) tree(x + int(0, 13), y + int(0, 9));
    }),
    // ледяной пруд зимой: по льду ходят, строить нельзя. Ближе к центру, чтобы на нём дрались
    pond: () => place(14, 12, (x, y) => {
      const p = [x + 7, y + 5.5, ...ICE.size, rnd(0, 6.28), rnd(0, 6.28)]; ponds.push(p, mirror(p, N));
      for (let j = y; j < y + 12; j++) for (let i = x; i < x + 14; i++) { const k = shoreK(p, i + .5, j + .5); if (k < 1) { both(grid, i, j, 3); both(surf, i, j, ICE_SURF); } if (k < 1.22) both(keep, i, j, 1); }
      for (const [i, j] of [[0, 0], [13, 0], [0, 10], [13, 10], [12, 11], [1, 11]]) tree(x + i, y + j);
      for (const i of [3, 9]) add('bench', x + i, y + 11, 1, 1, 2, P); add('lamp', x + 6, y + 11, 1, 1, 0, P);
    }, (x, y) => { const d = Math.hypot(x - C, y - C); return d < big(15) ? 99 - d : d; }), // самая середина нужна центральным свалкам
    // лесопарк: деревья близко, но ходить между ними и сквозь них можно; строить нельзя. Тут живёт лесник
    les: (w = 13, h = 10) => place(w, h, (x, y) => {
      const inn = (i, j) => ((i + .5 - x - w / 2) / w * 2) ** 2 + ((j + .5 - y - h / 2) / h * 2) ** 2 < .8 + .4 * nz(i / 2 + 11, j / 2), trees = [];
      const hx = x + int(2, w - 6), left = hx > x + w / 2 - 1.5; add('storozhka', hx, y + 1, 3, 2); add('pen', hx + (left ? -1 : 3), y + 3, 1, 1, 0, P); add('gribok', x + int(3, w - 4), y + h - 2, 1, 1, 0, P); area(keep, hx, y + 3, 3, 1, 1); // перед дверью просвет
      for (let k = 0; k < 260; k++) {
        const i = x + int(0, w - 1), j = y + int(0, h - 1); if (!inn(i, j) || trees.some(t => Math.hypot(t[0] - i - .5, t[1] - j - .5) < 1.4)) continue;
        if (add(pick(['sosna', 'sosna', 'el', 'el', 'bereza']), i, j, 1, 1, 0, P)) trees.push([i + .5, j + .5]);
      }
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (inn(i, j) && !grid[j * N + i]) { both(grid, i, j, 3); both(surf, i, j, WOOD_SURF); both(keep, i, j, 1); }
      woods.push([x, y, w, h, trees]);
    }),
    // теплотрасса: под дугами можно пройти
    pipe: () => { const n = int(2, 4), L = n * 5 + 2, hor = R() < .5; return place(hor ? L : 1, hor ? 1 : L, (x, y) => {
      for (let i = 0; i < L;) { const a = i % 5 === 2, w = a ? 3 : 1; add(a ? 'arch' : 'pipe', hor ? x + i : x, hor ? y : y + i, hor ? w : 1, hor ? 1 : w, hor ? 0 : 1, { pass: a }); i += w; }
    }); },
    // школа буквой Н, рядом площадка с турниками
    school: () => place(16, 11, (x, y) => {
      props.push(['school', x, y, 11, 9, 0], ['school', N - x - 11, N - y - 9, 11, 9, 0]);
      area(grid, x, y, 3, 9, 1); area(grid, x + 8, y, 3, 9, 1); area(grid, x + 3, y + 3, 5, 3, 1);
      area(surf, x + 3, y + 6, 5, 4, 1, lawn); area(surf, x, y + 9, 16, 1, 2, lawn); area(surf, x + 12, y, 4, 8, 4, lawn);
      for (const j of [1, 3, 5]) add('bars', x + 12, y + j, 3, 1); add('bench', x + 12, y + 7, 1, 1, 0, P); tree(x + 5, y + 1); add('lamp', x + 3, y + 10, 1, 1, 0, P);
      crowd.push({ k: 'fizruk', n: 1, box: [x + 11, y, 5, 10], at: [x + 13.5, y + 5] });
    }),
    // рынок: ряды прилавков, между ними узко
    market: () => place(13, 11, (x, y) => {
      area(surf, x, y, 13, 11, 1, lawn); add('marketgate', x + 4, y + 10, 5, 1, 0, P);
      for (const j of [0, 3, 6, 9]) for (const i of [0, 2, 4, 7, 9, 11]) if (!(j === 9 && i > 2 && i < 9) && R() < .9) add(j || R() < .5 ? 'stall' : 'container', x + i, y + j, 2, 1);
      add('bin', x + 6, y + 7, 1, 1, 0, P);
      crowd.push({ k: 'seller', n: 3, box: [x, y + 1, 13, 7], at: [x + 6.5, y + 5] }, { k: 'gadalka', n: 1, box: [x, y + 10, 13, 2], at: [x + 6.5, y + 9] }, { k: 'guard', n: 1, box: [x + 9, y + 10, 2, 1], at: [x + 10, y + 10] });
    }),
    // заправка: будка и навес с колонками
    gas: () => place(12, 7, (x, y) => {
      area(surf, x, y, 12, 7, 1, lawn); add('gashouse', x, y, 4, 3); add('gaspumps', x + 6, y + 1, 5, 3);
      if (R() < .7) add('car', x + int(5, 8), y + 5, 2, 1); add('tyres', x, y + 4, 1, 1, 0, P); add('lamp', x + 11, y + 6, 1, 1, 0, P);
      crowd.push({ k: 'guard', n: 1, box: [x + 1, y + 3, 3, 2], at: [x + 2.5, y + 4] });
    }, true),
    dk: () => place(12, 10, (x, y) => {
      area(surf, x, y + 6, 12, 4, 7, lawn); add('dk', x + 2, y, 8, 6); for (const i of [0, 11]) { add('lamp', x + i, y + 7, 1, 1, 0, P); add('bench', x + i, y + 8, 1, 1, i ? 3 : 1, P); }
      crowd.push({ mix: ['groom', 'bride'], n: 2, box: [x + 1, y + 6, 10, 4], at: [x + 6, y + 8] });
    }),
    boiler: () => place(9, 6, (x, y) => { area(surf, x, y, 9, 6, 8, lawn); add('boiler', x, y, 6, 4); add('coal', x + 7, y + 1, 2, 2); add('tyres', x + 6, y + 5, 1, 1, 0, P); }),
    stadium: () => place(16, 11, (x, y) => {
      add('tribune', x + 3, y, 10, 2); area(surf, x + 1, y + 2, 14, 9, 11, lawn); add('field', x + 1, y + 2, 14, 9, 0, P);
      props.push(['goal', x + 1, y + 5, 1, 3, 0], ['goal', x + 14, y + 5, 1, 3, 2]); // зеркальной пары у стадиона нет, см. uneven
      for (const i of [1, 14]) add('lamp', x + i, y, 1, 1, 0, P);
      crowd.push({ k: 'fan', n: 4, box: [x + 1, y + 2, 14, 5], at: [x + 8, y + 4] });
    }),
    cemetery: () => place(12, 10, (x, y) => {
      for (let i = 0; i < 12; i++) if (i < 5 || i > 6) { add('railing2', x + i, y); add('railing2', x + i, y + 9); } // ворота с двух сторон
      for (let j = 1; j < 9; j++) { add('railing2', x, y + j, 1, 1, 1); add('railing2', x + 11, y + j, 1, 1, 1); }
      area(surf, x + 5, y, 2, 10, 2, lawn); area(keep, x + 5, y - 2, 2, 14, 1); // перед воротами ничего не растёт
      for (let j = 1; j < 9; j += 2) for (const i of [1, 3, 8, 10]) if (R() < .85) add(pick(['grave', 'grave', 'cross']), x + i, y + j); else add('bare', x + i, y + j);
      crowd.push({ k: 'granny', say: 'grave', n: 2, box: [x + 1, y + 1, 10, 8], at: [x + 6, y + 5] });
    }),
    station: () => { // площадка соединена с дорогой, автобусы на ней настоящие: приезжают и уезжают
      const [w, h] = DEPOT; let best = null;
      const clean = (x, y) => { const c = Math.floor(y) * N + Math.floor(x); return x > 3 && y > 3 && x < N - 3 && y < N - 3 && !grid[c] && !surf[c] && !keep[c] && !used[c] && !belt[c]; };
      const spots = allRoads.filter(([x, y], i) => i % 3 === 0 && Math.min(x, y, N - x, N - y) > 9 && near(crosses, x, y) > 11); // где съезд может примкнуть к дороге
      for (let k = 0; k < 500; k++) {
        const x = int(3, N - 3 - w), y = int(3, N - 3 - h); if (!fits(x, y, w, h)) continue;
        for (const side of ['l', 'r', 'b']) {
          const g = driveway({ x, y, side }), to = spots.filter(p => (p[0] - g[0]) * g[2] + (p[1] - g[1]) * g[3] > 2.2).sort((a, b) => Math.hypot(a[0] - g[0], a[1] - g[1]) - Math.hypot(b[0] - g[0], b[1] - g[1]))[0]; if (!to) continue;
          const D = Math.hypot(to[0] - g[0], to[1] - g[1]); if (D < 3.6 || D > 13 || best && D >= best.D) continue;
          // к дороге съезд подходит под прямым углом
          const road = roads.find(r => r.includes(to)), i = road.indexOf(to), a = road[i - 4], b = road[i + 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]); let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; if ((g[0] - to[0]) * nx + (g[1] - to[1]) * ny < 0) { nx = -nx; ny = -ny; }
          const q = D * .42, p = [[g[0] - g[2] * .4, g[1] - g[3] * .4], [g[0] + g[2] * q, g[1] + g[3] * q], [to[0] + nx * q, to[1] + ny * q], to];
          const drive = Array.from({ length: Math.ceil(D * 2.4) + 1 }, (_, i, n = Math.ceil(D * 2.4)) => { const t = i / n, s = 1 - t; return [0, 1].map(k => s * s * s * p[0][k] + 3 * s * s * t * p[1][k] + 3 * s * t * t * p[2][k] + t * t * t * p[3][k]); });
          const dir = i => Math.atan2(drive[i + 1][1] - drive[i][1], drive[i + 1][0] - drive[i][0]), sharp = drive.some((_, i) => i + 4 < drive.length && Math.abs(Math.sin(dir(i + 3) - dir(i))) > .55); if (sharp) continue;
          const ok = drive.every(([cx, cy], i) => { for (let v = -2.3; v < 2.4; v += .65) for (let u = -2.3; u < 2.4; u += .65) { const X = cx + u, Y = cy + v; if (Math.hypot(u, v) > 2.5 || X >= x && Y >= y && X < x + w && Y < y + h || Math.hypot(X - to[0], Y - to[1]) < 4.4 && surf[Math.floor(Y) * N + Math.floor(X)] === 9) continue; if (!clean(X, Y)) return false; } return true; });
          if (ok && Math.hypot(to[0] - N + g[0], to[1] - N + g[1]) > 6 && Math.hypot(to[0] * 2 - N, to[1] * 2 - N) > 14) best = { x, y, side, drive, D };
        }
        if (best && k > 160) break;
      }
      if (!best) return false; const { x, y, side, drive } = best;
      area(used, x - 1, y - 1, w + 2, h + 2, ++lot); area(inner, x, y, w, h, lot);
      area(surf, x, y, w, h, 1, lawn); add('station', x + 1, y, 7, 3); area(surf, x + 1, y + 3, 7, 1, 2); for (const i of [2, 5]) add('bench', x + i, y + 3, 1, 1, 0, P);
      add('bags', x + 7, y + 3, 1, 1, 0, P); add('lamp', side === 'r' ? x : x + 13, y + 8, 1, 1, 0, P); area(keep, x, y, w, h, 1);
      for (const [a, b] of drive.slice(1)) if (!(a >= x && b >= y && a < x + w && b < y + h)) for (let j = Math.floor(b - 2.05); j <= b + 2.05; j++) for (let i = Math.floor(a - 2.05); i <= a + 2.05; i++) if (Math.hypot(i + .5 - a, j + .5 - b) < 2.05 && !surf[j * N + i]) { both(grid, i, j, 3); both(surf, i, j, 9); }
      for (const p of drive) disc(keep, ...p, 2.3, 1);
      depots.push({ x, y, side, drive }, { x: N - x - w, y: N - y - h, flip: 1, side, drive: turn(drive) });
      crowd.push({ k: pick(['mechanic', 'loader']), n: 2, box: [x + 1, y + 3, 9, 1], at: [x + 6.5, y + 3.5] }); // ждут на платформе: на площадке ездят
      return true;
    },
    tower: () => place(5, 4, (x, y) => { area(surf, x, y, 5, 4, 8, lawn); add('tower', x + 1, y, 3, 3); add('bush', x, y + 3, 1, 1, 0, P); }),
    pigeons: () => place(5, 4, (x, y) => { add('pigeons', x + 1, y, 2, 2); add('bench', x + 3, y + 1, 1, 1, 3, P); add('tyres', x, y + 3, 1, 1, 0, P); tree(x + 4, y + 2); }),
    // --- промзона ---
    factory: () => place(15, 9, (x, y) => {
      area(surf, x, y, 15, 9, 8, lawn); add('factory', x, y, 12, 6); add('container', x + 13, y + 1, 2, 1); add('container', x + 13, y + 3, 2, 1);
      add('pipes', x, y + 7, 2, 2); add('paz', x + 10, y + 7, 4, 2);
      crowd.push({ k: 'guard', n: 1, box: [x + 3, y + 7, 2, 2], at: [x + 4, y + 7.5] }, { k: 'loader', n: 2, box: [x + 5, y + 6, 10, 3], at: [x + 9, y + 7] });
    }),
    tanks: () => place(9, 5, (x, y) => { area(surf, x, y, 9, 5, 8, lawn); for (const i of [0, 3, 6]) if (i !== 3 || R() < .7) add('tank', x + i, y, 3, 3); add('barrels', x + int(1, 6), y + 4, 1, 1); }),
    containers: () => place(8, 5, (x, y) => { area(surf, x, y, 8, 5, 8, lawn); for (const j of [0, 1, 4]) for (const i of [0, 2, 5]) if (R() < .7) add('container', x + i, y + j, 2, 1); add('barrels', x + 7, y + 2, 1, 1); }),
    church: () => place(9, 8, (x, y) => {
      for (let i = 0; i < 9; i++) add('fence', x + i, y); for (let j = 1; j < 7; j++) { add('fence', x, y + j, 1, 1, 1); add('fence', x + 8, y + j, 1, 1, 1); }
      add('church', x + 2, y + 1, 5, 5); churches.push([x, y]); area(surf, x + 4, y + 6, 1, 2, 2, lawn); tree(x + 1, y + 6); tree(x + 7, y + 6);
    }),
    ruin: () => place(8, 7, (x, y) => { area(surf, x, y, 8, 7, 8, lawn); add('ruin', x + 1, y + 1, 6, 4); if (R() < .6) add('tyres', x, y + 6, 1, 1, 0, P); add('bush', x + 7, y + 5, 1, 1, 0, P); add('bare', x + 7, y); }),
    brutal: () => place(8, 8, (x, y) => { area(surf, x, y + 5, 8, 3, 7, lawn); add('brutal', x + 1, y, 6, 5); for (const i of [0, 7]) add('lamp', x + i, y + 6, 1, 1, 0, P); }),
    hotel: () => place(8, 8, (x, y) => { area(surf, x, y + 6, 8, 2, 1, lawn); add('hotel', x + 1, y, 6, 6); add('car', x + 1, y + 7, 2, 1); add('lamp', x + 7, y + 6, 1, 1, 0, P); }),
    // дома поменьше: помещаются там, куда длинный уже не встаёт
    svechka: () => roomier(9, 6, 5, 5, (x, y) => { add('svechka', x, y, 4, 4); area(surf, x, y + 4, 5, 1, 2, lawn); add('bench', x + 3, y + 4, 1, 1, 0, P); add('lamp', x + 4, y + 3, 1, 1, 0, P); tree(x + 4, y + 1); }),
    barak: () => roomier(8, 9, 8, 4, (x, y) => { add('barak', x, y, 7, 3); area(surf, x, y + 3, 7, 1, 2, lawn); add('bench', x + 4, y + 3, 1, 1, 0, P); tree(x + 7, y + 1); }),
    // --- Грузия, институт робототехники и элеватор ---
    avtodor: () => place(9, 8, (x, y) => { area(surf, x, y + 6, 9, 2, 1, lawn); add('avtodor', x, y, 8, 6); add('bush', x + 8, y + 3, 1, 1, 0, P); add('lamp', x, y + 6, 1, 1, 0, P); add('lamp', x + 7, y + 6, 1, 1, 0, P); if (R() < .7) add('car', x + int(2, 4), y + 7, 2, 1); }),
    dyrka: () => place(11, 7, (x, y) => { area(surf, x, y + 5, 11, 2, 7, lawn); add('dyrka', x, y, 10, 5); add('bench', x + 2, y + 6, 1, 1, 2, P); add('bench', x + 5, y + 6, 1, 1, 2, P); add('bin', x + 6, y + 5, 1, 1, 0, P); add('lamp', x + 10, y + 5, 1, 1, 0, P); tree(x + 10, y + 2); }, true),
    robot: () => place(7, 7, (x, y) => { area(surf, x, y + 5, 7, 2, 7, lawn); add('robot', x + 1, y, 5, 5); for (const i of [0, 6]) { tree(x + i, y + 1); add('bush', x + i, y + 4, 1, 1, 0, P); add('lamp', x + i, y + 6, 1, 1, 0, P); } }),
    silos: () => place(10, 7, (x, y) => { area(surf, x, y + 5, 10, 2, 8, lawn); add('silos', x, y, 9, 5); add('bare', x + 9, y + 1); add('bare', x + 9, y + 4); add('tyres', x + 1, y + 6, 1, 1, 0, P); if (R() < .5) add('car', x + 5, y + 5, 2, 1); }),
    // бар «Бабьи слёзы»: сарай 5×2 посередине, двор спереди и сзади одинаковый — зеркальная копия тоже смотрит дверью на игрока
    pub: () => place(7, 8, (x, y) => {
      area(surf, x, y, 7, 8, 8, lawn); add('pub', x + 1, y + 3, 5, 2); pubs.push([x, y]); area(keep, x + 2, y + 5, 2, 2, 1); area(keep, x + 2, y + 1, 2, 2, 1); // перед дверью пусто
      for (const [i, j] of [[5, 5], [1, 2]]) add('bench', x + i, y + j, 1, 1, 0, P); // вторая точка каждой пары достаётся двору зеркального бара
      for (const [i, j] of [[6, 6], [0, 1]]) add('spool', x + i, y + j); add('crates', x + 6, y + 3); add('bin', x + 1, y + 5, 1, 1, 0, P); add('bush', x, y + 7, 1, 1, 0, P);
    }, false, 2),
    // ремонт водопровода: раскопанная траншея с трубой
    trench: () => place(8, 4, (x, y) => {
      area(surf, x, y, 8, 4, 8, lawn); add('trench', x + 1, y + 1, 4, 2); add('digger', x + 5, y + 1, 3, 2);
      add('barrier', x, y + 1, 1, 2, 1); add('cone', x + 2, y + 3, 1, 1, 0, P); add('cone', x + 4, y, 1, 1, 0, P);
      sites.push([x - 1, y - 1, 10, 6, [x + 3, y + 2]]);
    }, true),
    parking: () => { const w = int(6, 10); return place(w, 4, (x, y) => parking(x, y, w), true); },
    vysotka: () => place(10, 9, (x, y) => {
      area(surf, x, y + 7, 10, 2, 7, lawn); add('vysotka', x + 1, y, 8, 7);
      for (const i of [0, 9]) add('lamp', x + i, y + 7, 1, 1, 0, P); for (const i of [2, 7]) add('bench', x + i, y + 8, 1, 1, 2, P);
    }),
    sovetov: () => place(12, 7, (x, y) => {
      area(surf, x, y + 5, 12, 2, 7, lawn); add('sovetov', x, y, 12, 5);
      for (const i of [0, 11]) add('lamp', x + i, y + 6, 1, 1, 0, P); for (const i of [2, 9]) add('flowerbed', x + i - (i > 5 ? 1 : 0), y + 5, 2, 2);
    }),
    // вход в метро, по бокам ларьки
    metro: () => place(11, 8, (x, y) => {
      area(surf, x, y, 11, 8, 1, lawn); add('metro', x + 3, y, 5, 5);
      for (const [i, j] of [[0, 1], [0, 4], [9, 1], [9, 4]]) if (R() < .85) add(pick(['kiosk', 'kiosk', 'kiosk2']), x + i, y + j, 2, 1);
      add('bin', x + 2, y + 6, 1, 1, 0, P); add('bags', x + 8, y + 5, 1, 1, 0, P); for (const i of [0, 10]) add('lamp', x + i, y + 7, 1, 1, 0, P);
    }, true),
    // третья десятка
    stela: () => place(6, 3, (x, y) => { add('stela', x, y, 6, 2); for (const i of [0, 2, 3, 5]) add(i % 5 ? 'bush' : 'lamp', x + i, y + 2, 1, 1, 0, P); }, true),
    kresty: () => place(11, 10, (x, y) => { add('kresty', x, y, 11, 9); area(surf, x + 4, y + 9, 3, 1, 1, lawn); for (const i of [2, 8]) add('lamp', x + i, y + 9, 1, 1, 0, P); }),
    video: () => place(6, 5, (x, y) => { area(surf, x, y + 3, 6, 2, 7, lawn); add('video', x, y, 5, 3); add('bin', x + 5, y + 2, 1, 1, 0, P); add('bench', x + 1, y + 4, 1, 1, 2, P); add('lamp', x + 5, y + 4, 1, 1, 0, P); }, true),
    rumka: () => place(7, 5, (x, y) => { area(surf, x, y + 3, 7, 2, 8, lawn); add('rumka', x, y, 5, 3); add('crates', x + 5, y + 1); add('spool', x + 5, y + 3); add('bench', x + 1, y + 4, 1, 1, 2, P); add('bin', x + 4, y + 3, 1, 1, 0, P); }, true),
    obmen: () => place(4, 4, (x, y) => { area(surf, x, y, 4, 4, 1, lawn); add('obmen', x, y, 2, 2); if (R() < .7) add('car', x + 2, y + 2, 1, 2, 1); add('bin', x + 2, y, 1, 1, 0, P); }, true),
    // недострой: забор только сзади и по бокам, спереди кирпич и песок
    cottage: () => place(8, 7, (x, y) => {
      area(surf, x, y + 1, 8, 6, 8, lawn); for (let i = 0; i < 8; i++) add('wall', x + i, y); for (let j = 1; j < 5; j++) { add('wall', x, y + j, 1, 1, 1); add('wall', x + 7, y + j, 1, 1, 1); }
      add('cottage', x + 1, y + 1, 6, 5); add('pipes', x, y + 5, 2, 2) || add('barrels', x, y + 6); add('tyres', x + 7, y + 6, 1, 1, 0, P);
    }),
    // казино в бывшем детском саду: качели остались, у входа машины
    casino: () => place(11, 8, (x, y) => {
      area(surf, x, y + 5, 11, 3, 1, lawn); add('casino', x + 1, y, 9, 5);
      add('slide', x, y + 6, 2, 2); add('sandbox', x + 2, y + 6, 2, 2, 0, P);
      for (const i of [5, 8]) if (R() < .85) add('car', x + i, y + 7, 2, 1); add('lamp', x + 10, y + 5, 1, 1, 0, P);
    }, true),
    // --- Москва и Питер ---
    ostankino: () => place(5, 5, (x, y) => { area(surf, x, y, 5, 5, 7, lawn); add('ostankino', x + 1, y + 1, 3, 3); for (const [i, j] of [[0, 4], [4, 0]]) add('bush', x + i, y + j, 1, 1, 0, P); add('lamp', x + 4, y + 4, 1, 1, 0, P); }),
    kosmos: () => place(10, 8, (x, y) => {
      area(surf, x, y + 5, 10, 3, 1, lawn); add('kosmos', x + 1, y, 8, 5); for (const i of [0, 9]) add('lamp', x + i, y + 5, 1, 1, 0, P);
      for (const i of [1, 4, 7]) if (R() < .6) add(i === 4 ? 'bench' : 'car', x + i, y + 7, i === 4 ? 1 : 2, 1, 0, { pass: i === 4 });
    }),
    knizhka: () => place(9, 6, (x, y) => { area(surf, x, y + 4, 9, 2, 7, lawn); add('knizhka', x + 1, y, 7, 4); add('lamp', x, y + 4, 1, 1, 0, P); add('bench', x + 3, y + 5, 1, 1, 2, P); add('bin', x + 5, y + 5, 1, 1, 0, P); if (R() < .6) add('car', x + 7, y + 5, 2, 1); }),
    kolodec: () => place(9, 8, (x, y) => { area(surf, x, y + 6, 9, 2, 1, lawn); add('kolodec', x + 1, y, 7, 6); add('lamp', x, y + 6, 1, 1, 0, P); add('bin', x + 7, y + 6, 1, 1, 0, P); if (R() < .6) add('car', x + int(1, 6), y + 7, 2, 1); }),
    // Чижик-Пыжик прячется у воды, а где её нет — в траве
    chizhik: () => {
      const l = []; for (let y = 3; y < N - 3; y++) for (let x = 3; x < N - 3; x++) { const c = y * N + x; if (lawn(x, y) && !keep[c] && !used[c] && [1, -1, N, -N].some(d => grid[c + d] === 2)) l.push([x, y]); }
      return l.length ? add('chizhik', ...pick(l)) : place(2, 2, (x, y) => add('chizhik', x, y));
    },
    // «Аврора» стоит вдоль речки там, где помещается целиком: клетки под ней и так вода, ходить там нельзя
    avrora: () => {
      const from = int(0, Math.max(0, stream.length - 1)), lifts = props.filter(p => p[0] === 'razvod').map(p => [p[1] + 1.5, p[2] + 1.5]);
      for (let k = 0; k < stream.length; k++) {
        const i = (from + k) % stream.length, p = stream[i], a = stream[i - 8], b = stream[i + 8]; if (!a || !b || Math.hypot(p[0] - C, p[1] - C) < 8 || Math.min(p[0], p[1], N - p[0], N - p[1]) < 7) continue;
        let t = Math.atan2(a[1] - b[1], b[0] - a[0]); if (Math.abs(t) > Math.PI / 2) t -= Math.sign(t) * Math.PI; // одним бортом всегда к игроку
        const dx = Math.cos(t), dy = -Math.sin(t), x = Math.round(p[0] * 2) / 2, y = Math.round(p[1] * 2) / 2;
        const wet = Array.from({ length: 18 }, (_, i) => i / 2 - 4.25).every(u => (Math.abs(u) > 3.5 ? [0] : [-.75, 0, .75]).every(v => { const i = Math.floor(x + dx * u - dy * v), j = Math.floor(y + dy * u + dx * v); return inside(i, j) && grid[j * N + i] === 2; }));
        if (!wet || [-4.2, 0, 4.2].some(u => near(allRoads, x + dx * u, y + dy * u) < 3.6)) continue; // и не упирается в мост
        if (lifts.some(q => [-4.2, -2.1, 0, 2.1, 4.2].some(u => Math.hypot(x + dx * u - q[0], y + dy * u - q[1]) < 5.5))) continue; // и не задевает поднятые крылья
        const rot = +(t / (Math.PI / 2)).toFixed(3); props.push(['avrora', x - 4, y - 4, 8, 8, rot], ['avrora', N - x - 4, N - y - 4, 8, 8, rot]); return true;
      }
      return false;
    },
  };
  // Площадь с памятником рядом с дорогой, а не посреди неё. a и b — памятники с одинаковым постаментом s×s: один здесь, другой на зеркальной площади
  const plaza = (s, a, b) => place(s + 4, s + 4, (x, y) => {
    const w = s + 4, m = w >> 1, on = { road: true, pass: true }; area(surf, x, y, w, w, 7); area(grid, x, y, w, w, 3);
    if (add(a, x + 2, y + 2, s, s, 0, { road: true })) props.at(-1)[0] = b;
    for (const i of [0, w - 1]) { add('bench', x + i, y + m - 1, 1, 1, i ? 3 : 1, on); add('lamp', x + i, y + m + 1, 1, 1, 0, on); }
  }, true);
  // Случайный порядок имён из таблицы { имя: вес }: чем больше вес, тем ближе к началу
  const draw = o => Object.entries(o).filter(([k]) => !ONLY[k] || ONLY[k].includes(kind)).map(([k, w]) => [k, R() ** (1 / w)]).sort((a, b) => b[1] - a[1]).map(q => q[0]);
  // Где от угла до угла можно пройти, никому не попавшись на глаза: точки такого пути, а нет его — null. Патрули не считаем, они ходят
  const loophole = () => {
    const seen = new Uint8Array(N * N), look = (x, y, w, h, r, k, one) => { // видят на sight, а гонятся не дальше leash от места (как within в sim.js)
      const m = Math.min(r, k); for (const [X, Y] of one ? [[x, y]] : [[x, y], [N - x - w, N - y - h]]) for (let j = Math.max(0, Math.floor(Y - m)); j < Math.min(N, Y + h + m); j++) for (let i = Math.max(0, Math.floor(X - m)); i < Math.min(N, X + w + m); i++) seen[j * N + i] = 1;
    };
    for (const { k, mix, box, lot } of crowd) { const d = DEF[mix ? mix[0] : k]; look(...box, d.sight, d.leash / 2, !!lot); }
    for (const [x, y] of gardens) look(x + 1, y + 1, 6, 6, DEF.granny.sight - 2, 9);
    for (const [x, y] of churches) look(x, y, 9, 8, DEF.priest.sight - 2, 9);
    for (const [x, y, w, h] of woods) look(x, y, w, h, 1.5, 9);
    for (const [x, y, w, h] of sites) look(x, y, w, h, 0, 0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (away(i + .5, j + .5) < NPC.home) seen[j * N + i] = 0;
    const cell = p => Math.floor(p[1] + 2) * N + Math.floor(p[0]), from = cell(A), prev = new Int32Array(N * N).fill(-1), q = [from]; prev[from] = from;
    for (let i = 0; i < q.length; i++) { const c = q[i], x = c % N, y = c / N | 0; if (dist(Z, x, y) < 8) { const l = []; for (let e = c; e !== from; e = prev[e]) l.push([e % N + .5, (e / N | 0) + .5]); return l.filter(p => away(...p) > PLUG.home); }
      for (const d of [1, -1, N, -N]) { const e = c + d, a = e % N, b = e / N | 0; if (Math.min(a, b, N - 1 - a, N - 1 - b) > 1 && prev[e] < 0 && !solid(grid[e]) && !seen[e]) { prev[e] = c; q.push(e); } } }
    return null;
  };
  const little = () => { const [a, b] = PLUG.lots.map(k => [k, R()]).sort((p, q) => p[1] - q[1]).map(q => q[0]); return uneven(8, 5, a, b) || uneven(6, 5, a, b); }; // маленькие места, напротив друг друга всегда разные
  const plug = n => {
    while (n-- > 0 && (aim = loophole())?.length) { const garden = R() < PLUG.garden; if (!(garden && LOTS.dachas(1) || little() || !garden && LOTS.dachas(1))) break; }
    aim = null;
  };
  // места с людьми: просторные ставим раньше дальних свалок, пока есть место
  const must = ALWAYS[kind] || { big: [], back: [] }, set = [...new Set([...must.big, ...draw(BIG)])].slice(0, BIG_N[N]), ROOM = ['stadium', 'school', 'factory', 'market', 'station', 'cemetery', 'dk', 'church'];
  if (kind === 'winter' && !LOTS.pond()) return null; // раньше всех, чтобы достался середине карты: там дерутся
  const spent = new Set(); // стадион и рынок — напротив друг друга или другого места с людьми
  for (const k of ROOM) if (set.includes(k) && !spent.has(k)) {
    if (k !== 'stadium' && k !== 'market') { LOTS[k](); continue; }
    const mates = Object.keys(SPAN).filter(q => q !== k && !spent.has(q)).map(q => [q, R() + set.includes(q)]).sort((p, q) => q[1] - p[1]).map(q => q[0]), W = q => Math.max(SPAN[k][0], SPAN[q][0]);
    for (const q of mates) if (uneven(W(q), 11, k, q)) { spent.add(k).add(q); break; }
  }
  // --- остальные свалки: далеко и почти поровну от игроков ---
  if (!findRes(DUMP.center, ROOMY[N], (x, y) => Math.hypot(x - C, y - C) < 13 && fair(x, y) > .68)) return null;
  if (many) {
    // каждому своя, все одинаково далеко от хозяев и вдвое дальше от остальных
    const t = rnd(22, 26); for (const p of [A, B]) { if (!findRes(DUMP.side, ROOMY[N], (x, y) => Math.abs(dist(p, x, y) - t) < 1.5 && homes.every(q => q === p || dist(q, x, y) > t * 1.6))) return null; if (p === B) spare.add(res.at(-1)); }
    // и спорная посередине между каждыми двумя соседями; втроём у пустого угла спорить не с кем, там её нет
    for (const q of [B, D]) {
      if (!findRes(DUMP.side, ROOMY[N], (x, y) => { const a = dist(A, x, y), b = dist(q, x, y); return Math.min(a, b) / Math.max(a, b) > .85 && Math.min(a, b) > 27 && Math.hypot(x - C, y - C) > big(17) && away(x, y) >= Math.min(a, b); })) return null;
      spare.add(res.at(q === B ? -1 : -2));
    }
  } else if (!findRes(DUMP.side, ROOMY[N], (x, y) => Math.hypot(x - C, y - C) > big(20) && away(x, y) > big(25) && fair(x, y) > .7)) return null;
  const extra = SIZES.find(s => sideOf(s.N, players) === N)?.extra || 0; let plus = 0;
  for (let k = extra; k--;) plus += findRes(DUMP.side, ROOMY[N], (x, y) => away(x, y) > 23 && fair(x, y) > .5);
  if (extra && !plus) return null; // на большой карте свалок должно быть больше, чем на маленькой
  if (players === 3) { const l = res.filter(r => !spare.has(r)); res.length = 0; res.push(...l); }
  if (R() < .5) findRes(DUMP.side, ROOMY[N], (x, y) => away(x, y) > 23 && fair(x, y) > .62);
  if (!outposts) return null; // хотя бы одна свалка с местом под целую базу нужна всегда

  // --- тропинки, протоптанные по газонам: заодно гарантируют проход ---
  const trail = (x, y, to, solo) => {
    const mx = (x + to[0]) / 2 + rnd(-3, 3), my = (y + to[1]) / 2 + rnd(-3, 3), t = curve([[x, y], [mx, my], to]);
    for (const p of t) disc(keep, p[0], p[1], .9, 1);
    tracks.push(t); if (!solo) tracks.push(turn(t));
  };
  const closest = (x, y) => allRoads.reduce((b, p) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? p : b);
  trail(A[0], A[1] + 1, closest(...A)); trail(A[0], A[1], [res[0][0] + 2, res[0][1] + 2]);
  if (many) { trail(B[0], B[1] + 1, closest(...B), players === 3); trail(B[0], B[1], [res[2][0] + 2, res[2][1] + 2], players === 3); }
  if (players === 3) for (let i = 3; i < res.length; i++) trail(res[i][0] + 2, res[i][1] + 2, closest(res[i][0] + 2, res[i][1] + 2), true); // набор свалок уже не парный
  else for (let i = many ? 4 : 2; i < res.length; i += 2) trail(res[i][0] + 2, res[i][1] + 2, closest(res[i][0] + 2, res[i][1] + 2));
  for (const b of banks) trail(b[0], b[1], closest(...b));

  // --- застройка ---
  // памятники берём парами с одинаковым постаментом: на зеркальных площадях они разные
  const size = {}; for (const w in MONU) for (const k in MONU[w]) size[k] = +w;
  let left = draw(Object.assign({}, ...Object.values(MONU))), plazas = 0;
  const statues = n => { while (left.length && plazas < n) { const a = left.shift(), b = left.find(k => size[k] === size[a]) || a; left = left.filter(k => k !== b); if (plaza(size[a], a, b)) plazas++; } };
  statues(1); // одну площадь ставим сразу, остальные после мест с людьми
  // здания для вида: часть, BACK_EARLY, ставим сейчас, до мест с людьми поменьше, иначе большим места не достанется никогда
  const scenery = [...new Set([...must.back, ...draw(BACK)])]; let backs = 0;
  const build = n => { while (backs < n && scenery.length) if (LOTS[scenery.shift()]()) backs++; };
  const forest = sizes => sizes.some(q => LOTS.les(...q)), park = forest(N > 80 ? [[13, 10], [11, 8]] : [[11, 8]]); // лесопарк с лесником
  build(BACK_EARLY[N]);
  // дача с бабкой есть всегда, дальше по важности: места с людьми, памятники, здания для вида, жилые дома
  if (!LOTS.dachas() && !LOTS.dachas(1)) return null;
  for (const k of ['pub', 'gas']) if (set.includes(k)) LOTS[k](); // от большого к маленькому: чаще влезают все
  if (!park) forest([[9, 7], [8, 6]]); // не влез большой — хотя бы маленький
  plug(PLUG.n[N]); // пока есть место
  const crews = ['site', 'trench'], more = k => R() < CHANCE[k] && LOTS[k](); crews.forEach(more);
  LOTS.slab() || LOTS.row(); yards(); // хотя бы пара жилых домов с площадкой нужна любой карте, поэтому один ставим раньше остальных зданий
  for (let k = 0; k < PLUG.more; k++) little();
  statues(MONU_N[N]);
  if (!plazas) return null;
  build(BACK_N[N]);
  area(belt, bx, by, bw, bh, 1);
  yards(); LOTS.row(); yards();
  for (const k in CHANCE) if (!crews.includes(k)) { more(k); yards(); }
  LOTS.pipe(); LOTS.garages(); if (kind === 'prom') { LOTS.containers(); LOTS.pipe(); }
  for (let k = 0; k < FILL.blocks * K * K; k++) LOTS[pick(kind === 'prom' ? ['containers', 'containers', 'tanks', 'garages', 'pipe', 'pipe', 'slab', small, 'parking', 'trench', 'dachas'] : ['slab', 'slab', 'row', 'block', small, 'dachas', 'dachas', 'garages', kind === 'winter' ? 'row' : 'park', 'pipe', 'parking', 'trench'])](), yards(); // зимой пруд один, ледяной
  plug(1);
  if (R() < CHIZHIK) LOTS.chizhik(); // после прудов: он прячется у воды

  // Лес: полоса сосен и ёлок, дальше чаща (её рисует render.js). У зеркального края на тех же клетках стоят обычные деревья,
  // поэтому проходимость одинаковая. Стволы не касаются даже углами: между ними всегда можно пройти
  for (const u of [2, 4]) for (let t = 2 + (u >> 1) % 2; t < N - 2; t += 2) {
    const [x, y] = glade(u + .5, t + .5).map(Math.floor), c = y * N + x; if (wr() < .24 || used[c] || used[N * N - 1 - c] || surf[c] || loop && near(loop.pts, x + .5, y + .5) < 3.5) continue; // между рельсами и лесом остаётся проход
    if (add(wr() < .5 ? 'sosna' : wr() < .75 ? 'el' : 'bereza', x, y)) props.at(-1)[0] = ['birch', 'poplar', 'apple', 'bare'][wr() * 4 | 0];
  }
  area(keep, bx, by, bw, bh, 1);

  // --- круг деда на «Запорожце»: по главной дороге туда по своей полосе и обратно ---
  if (R() < DEF.ded.chance) {
    const way = roads[0].filter(([x, y]) => Math.min(x, y, N - x, N - y) > 5), side = (l, w) => l.map((p, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / L * w, p[1] + (b[0] - a[0]) / L * w]; });
    const clear = l => l.every(([x, y]) => [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4]].every(([i, j]) => !solid(grid[Math.floor(y + j) * N + Math.floor(x + i)])));
    const out = side(way.slice(0, way.length / 2 + 1 | 0), .55), back = side(turn(way.slice(0, way.length / 2 + 1 | 0)).reverse(), .55), l = [...out, ...back];
    if (l.length > 60) {
      const half = even([...l, [N - l[0][0], N - l[0][1]]], Math.round(even(l, 1).len / .5)), pts = [...half.pts, ...turn(half.pts)]; // вторая половина круга — зеркало первой
      if (clear(half.pts)) { for (const p of pts) disc(keep, ...p, .8, 1); posts.push({ k: 'ded', n: 1, route: pts, L: half.len * 2 }); }
    }
  }

  // полосы, по которым ездят машины, ничем не заставляем
  for (const r of roads) for (let i = 0; i + 1 < r.length; i++) { const [x, y] = r[i], dx = (r[i + 1][0] - x) * 2, dy = (r[i + 1][1] - y) * 2; for (const w of [-LANE, LANE]) disc(keep, x - dy * w, y + dx * w, .75, 1); }

  // --- вдоль дорог: фонари и тополя ---
  for (const r of roads) for (let i = 6, k = 0; i < r.length - 6; i += 9, k++) {
    const [x, y] = r[i], dx = (r[i + 1][0] - x) * 2, dy = (r[i + 1][1] - y) * 2; // единичный вектор вдоль дороги
    for (const s of [-1, 1]) {
      const px = x - dy * 2.9 * s, py = y + dx * 2.9 * s, fx = Math.floor(px), fy = Math.floor(py);
      if (surf[fy * N + fx] === 0) { if ((k + (s > 0)) % 2) props.some(p => p[0] === 'lamp' && Math.hypot(p[1] - fx, p[2] - fy) < 3.5) || add('lamp', fx, fy, 1, 1, Math.atan2(x - px, y - py) / (Math.PI / 2), P); else if (R() < .7) add(pick(['poplar', 'poplar', 'bare']), fx, fy); }
    }
  }
  for (let i = 0; i < 40 * K * K; i++) { const x = int(4, N - 9), y = int(4, N - 9), h = R() < .5; if (fits(x, y, h ? 5 : 1, h ? 1 : 5)) for (let k = int(3, 5); k--;) add(i % 2 ? 'wall' : 'fence', h ? x + k : x, h ? y : y + k, 1, 1, h ? 0 : 1); }
  for (let i = 0; i < FILL.trees * K * K; i++) { const x = int(2, N - 3), y = int(2, N - 3); if (surf[y * N + x] === 0) i % 6 === 5 ? add('bush', x, y, 1, 1, 0, P) : tree(x, y); }

  // --- край посёлка: дальше не пройти, ворота на выездах открыты только для машин ---
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (Math.min(x, y, N - 1 - x, N - 1 - y) < 2) grid[y * N + x] = 1;
  }

  if (players === 3) { // пустой угол: заброшка среди деревьев
    const x = Math.round(D[0]) - 3, y = Math.round(D[1]) - 2; props.push(['ruin', x, y, 6, 4, 0]); for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) grid[(y + j) * N + x + i] = 1;
    for (let k = 0; k < 40; k++) {
      const a = Math.floor(D[0] + rnd(-9, 9)), b = Math.floor(D[1] + rnd(-9, 9)), c = b * N + a, bush = k % 3 === 0;
      if (Math.min(a, b, N - 1 - a, N - 1 - b) < 3 || dist(D, a, b) > 9 || a > x - 2 && b > y - 2 && a < x + 7 && b < y + 5 || grid[c] || surf[c] || sea && seaAxes(sea, N)(a, b)[0] < BEACH) continue;
      props.push([bush ? 'bush' : pick(['birch', 'poplar', 'apple', 'bare']), a, b, 1, 1, 0]); if (!bush) grid[c] = 1;
    }
  }

  if (sea) { // песок и вода у берега: только вид, поэтому зеркальной копии нет
    const uv = seaAxes(sea, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [u, t] = uv(x + .5, y + .5), c = y * N + x; if (u < BEACH && !surf[c]) surf[c] = u < coast(sea, t) ? 12 : 14; }
  }

  // Всё важное должно быть достижимо пешком, и когда весь лёд проломлен
  const starts = [S, [N - 3 - S[0], N - 3 - S[1]]]; if (many) starts.push(S2); if (players > 3) starts.push([N - 3 - S2[0], N - 3 - S2[1]]);
  const seen = new Uint8Array(N * N), q = [(S[1] + 1) * N + S[0] + 1]; seen[q[0]] = 1;
  while (q.length) { const c = q.pop(); for (const d of [1, -1, N, -N]) if (!solid(grid[c + d]) && surf[c + d] !== ICE_SURF && !seen[c + d]) { seen[c + d] = 1; q.push(c + d); } }
  if (!starts.every(([x, y]) => seen[(y + 1) * N + x + 1]) || !res.every(r => seen[(r[1] + 2) * N + r[0] + 2])) return null;

  if (many) for (let i = starts.length; --i;) { const j = int(0, i); [starts[i], starts[j]] = [starts[j], starts[i]]; } // кому какой угол, решает случай

  // --- местные: всё парами, чтобы игрокам было поровну ---
  const can = (x, y) => inside(x, y) && !!seen[Math.floor(y) * N + Math.floor(x)], back = l => l.map(([x, y]) => [N - x, N - y]);
  const cells = (x, y, w, h) => { const l = []; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (can(i, j) && !rail[j * N + i]) l.push([i + .5, j + .5]); return l; };
  // маршруты патрулей — длинные куски дорог вдали от обеих баз, точки через 2 клетки. Чем больше патрулей, тем короче куски; ставим их подальше друг от друга
  const pairs = NPC.patrols[N] / 2, long = pairs > 1 ? 13 : 18, runs = [];
  for (const r of [roads[0].slice(0, roads[0].length / 2 - 6 | 0), roads[1], ...(roads[3] ? [roads[3].slice(0, roads[3].length / 2 - 6 | 0)] : [])]) {
    let run = [];
    for (let i = 0; i < r.length; i += 4) {
      const [x, y] = r[i], good = Math.min(x, y, N - x, N - y) > 4 && away(x, y) > NPC.home + 5;
      if (!good || run.length === long) { if (run.length > 5) runs.push(run); run = []; }
      if (good && can(x, y)) run.push(r[i]);
    }
    if (run.length > 5) runs.push(run);
  }
  if (!runs.length) return null;
  runs.sort((a, b) => b.length - a.length);
  for (let k = 0; k < pairs; k++) { const r = runs[k % runs.length], route = k < runs.length ? r : [...r].reverse(); posts.push({ k: 'cop', n: NPC.patrol, route }, { k: 'cop', n: NPC.patrol, route: back(route) }); } // дороги не хватило — второй патруль ходит навстречу первому
  for (const [x, y, w, h, at] of sites) {
    const spots = cells(x, y, w, h); if (spots.length < 4) continue;
    posts.push({ k: 'builder', n: NPC.crew, zone: [x, y, w, h], spots, at }, { k: 'builder', n: NPC.crew, zone: [N - x - w, N - y - h, w, h], spots: back(spots), at: [N - at[0], N - at[1]] });
  }
  for (const [x, y] of gardens) {
    const spots = cells(x + 1, y + 1, 6, 6); if (!spots.length) continue;
    const at = [x + 5, y + 2.5];
    posts.push({ k: 'granny', n: 1, spots, at }, { k: 'granny', n: 1, spots: back(spots), at: back([at])[0] });
  }
  for (const [x, y, w, h, trees] of woods) { // лесник стоит рядом с деревьями и любуется
    const spots = cells(x, y, w, h).filter(([i, j]) => surf[(j | 0) * N + (i | 0)] === WOOD_SURF && Math.min(...trees.map(t => Math.hypot(t[0] - i, t[1] - j)).map(d => d || 9)) < 1.5 && !trees.some(t => t[0] === i && t[1] === j)); if (!spots.length) continue;
    posts.push({ k: 'lesnik', n: 1, spots, trees, at: [x + w / 2, y + h / 2], box: [x, y, w, h] }, { k: 'lesnik', n: 1, spots: back(spots), trees: back(trees), at: [N - x - w / 2, N - y - h / 2], box: [N - x - w, N - y - h, w, h] });
  }
  for (const [x, y] of churches) { // поп ходит вокруг церкви, и внутри ограды, и снаружи
    const spots = cells(x - 1, y - 1, 11, 11), at = [x + 4.5, y + 4.5]; if (!spots.length) continue;
    posts.push({ k: 'priest', n: 1, spots, at }, { k: 'priest', n: 1, spots: back(spots), at: back([at])[0] });
  }
  for (const { k, mix, n, say, box, at, lot } of crowd) { // продавцы, болельщики, обходчики: каждый гуляет по своему месту
    const spots = cells(...box); if (!spots.length) continue;
    const [x, y, w, h] = box;
    posts.push({ k, mix, n, say, spots, at, box, lot }); if (!lot) posts.push({ k, mix, n, say, spots: back(spots), at: back([at])[0], box: [N - x - w, N - y - h, w, h] });
  }
  for (const [x, y] of pubs) for (const [a, b] of [[x, y], [N - x - 7, N - y - 8]]) { // пьяный гуляет перед входом, door — откуда выходят друзья
    const box = [a, b + 5, 7, 3], spots = cells(...box); if (spots.length) posts.push({ k: 'drunk', n: 1, spots, at: [a + 3, b + 6.5], box, door: [a + 2.95, b + 5.4] });
  }
  const short = l => l.map(p => p.map(n => +n.toFixed(2)));
  return { N, seed, kind, rails, water: water.map(short), sea, wood, ponds, gates, crosses: short(crosses), lights, depots: depots.map(d => ({ ...d, drive: short(d.drive) })), grid, surf, props, posts, res, starts, roads: roads.map(short), tram: !loop ? null : { n: trams, pts: short(loop.pts), L: +loop.L.toFixed(3), stops: loop.stops.map(s => +s.toFixed(2)) }, tracks: tracks.map(short) };
}

// Карта для гостя. По сети идут все поля, кроме мест местных: они нужны только симуляции. Новое поле попадает сюда само.
export function packMap({ posts, grid, surf, ...m }) { return { ...m, grid: Array.from(grid).join(''), surf: Array.from(surf, v => v.toString(36)).join('') }; }
export function unpackMap({ k, me, names, facs, teams, grid, surf, ...m }) { return { ...m, grid: Uint8Array.from(grid, Number), surf: Uint8Array.from(surf, v => parseInt(v, 36)) }; }
// Игра командами: союзники получают соседние углы, а напротив каждого соперник. Втроём пара сидит рядом, одиночка — через угол от одного из них
export function seatAllies(starts, N, teams) {
  const opp = ([x, y]) => starts.find(s => s[0] === N - 3 - x && s[1] === N - 3 - y), a = starts.find(opp), b = opp(a), rest = starts.filter(s => s !== a && s !== b), out = [];
  const [big, few] = [0, 1].map(t => teams.flatMap((v, i) => v === t ? [i] : [])).sort((p, q) => q.length - p.length), two = [a, rest[0]].sort((p, q) => starts.indexOf(p) - starts.indexOf(q));
  out[big[0]] = two[0]; out[big[1]] = two[1]; out[few[0]] = b; if (few.length > 1) out[few[1]] = rest[1];
  return out;
}
