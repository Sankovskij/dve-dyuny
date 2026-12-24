// Генератор посёлка. Каждый seed даёт свою карту: дороги, дворы, свалки и углы игроков.
// Карта симметрична поворотом на 180° вокруг центра, чтобы игроки были в равных условиях.
import { solid, DUMP, NPC, CHANCE, TRAM, SIZES } from './defs.js';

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

const FACING = new Set(['lamp', 'tramstop']); // у зеркальной копии этих предметов разворачиваем лицо

// Сглаживает углы ломаной (Чайкин) и расставляет точки через равные промежутки
function curve(pts, step = .5) {
  for (let k = 0; k < 3; k++) {
    const q = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = pts[i], [c, d] = pts[i + 1], L = Math.hypot(c - a, d - b) || 1, t = Math.min(.25, 5 / L); // длинные участки остаются прямыми
      q.push([a + (c - a) * t, b + (d - b) * t], [c - (c - a) * t, d - (d - b) * t]);
    }
    q.push(pts.at(-1)); pts = q;
  }
  const out = [pts[0]]; let left = step;
  for (let i = 0; i + 1 < pts.length; i++) {
    let [x, y] = pts[i]; const [c, d] = pts[i + 1]; let L = Math.hypot(c - x, d - y);
    while (L >= left) { x += (c - x) * left / L; y += (d - y) * left / L; L -= left; left = step; out.push([x, y]); }
    left -= L;
  }
  return out;
}
const near = (l, x, y) => { let b = 1e9; for (const p of l) b = Math.min(b, Math.hypot(p[0] - x, p[1] - y)); return b; };

// Что возвращает genMap:
//   grid   — проходимость клеток, см. defs.js
//   surf   — покрытие, только для вида: 0 трава, 1 асфальт, 2 дорожка, 3 грядка, 4 песок, 5 и 6 стоянка (разметка | и —), 7 плитка, 8 раскопанная земля, 9 дорога
//   roads, tracks — кривые дорог и тропинок [[x, y], …], только для вида
//   props  — предметы [тип, x, y, ширина, высота, поворот в четвертях оборота]
//   tram   — кольцо рельсов: pts — точки через равные промежутки (вторая половина — зеркало первой), L — длина, stops — остановки на первой половине
//   posts  — места местных (полиция, рабочие, бабки), нужны только симуляции: по сети не идут
//   res    — свалки [x, y, запас], первые две — домашние; starts — углы стартовых зданий
export function genMap(seed, N = 80) {
  for (let att = 0; ; att++) { const m = attempt(seed + att * 7919, N); if (m) return m; }
}

function attempt(seed, N) {
  const C = N / 2, K = N / 80, big = n => Math.round(n * K); // расстояния подобраны для 80 клеток, big растягивает их под размер карты
  const turn = l => l.map(([x, y]) => [N - x, N - y]);
  const R = rng(seed), nz = noise2(seed);
  const grid = new Uint8Array(N * N), surf = new Uint8Array(N * N);
  const keep = new Uint8Array(N * N); // здесь нельзя ставить предметы
  const used = new Uint8Array(N * N); // здесь уже есть двор, стоянка и т. п.
  const posts = [], sites = [], gardens = [], churches = []; // стройки [x, y, ширина, высота, куда смотреть] и огороды [x, y]
  const props = [], res = [], roads = [], tracks = [];
  const int = (a, b) => a + Math.floor(R() * (b - a + 1)), rnd = (a, b) => a + R() * (b - a), pick = a => a[int(0, a.length - 1)];
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  const both = (arr, x, y, v) => { if (inside(x, y)) { arr[y * N + x] = v; arr[N * N - 1 - y * N - x] = v; } };
  const area = (arr, x, y, w, h, v, only) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (inside(i, j) && (!only || only(i, j))) both(arr, i, j, v); };
  const disc = (arr, x, y, r, v) => area(arr, Math.floor(x - r), Math.floor(y - r), Math.ceil(r * 2) + 1, Math.ceil(r * 2) + 1, v, (i, j) => Math.hypot(i + .5 - x, j + .5 - y) < r);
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
    props.push([type, x, y, w, h, rot], [type, mx, my, w, h, rot + (FACING.has(type) ? 2 : 0)]);
    if (pass) area(keep, x, y, w, h, 1); else area(grid, x, y, w, h, 1);
    return true;
  };
  const P = { pass: true };

  // --- углы игроков ---
  const S = [int(9, 16), int(9, 16)]; if (R() < .5) S[0] = N - 3 - S[0];
  const A = [S[0] + 1.5, S[1] + 1.5], Z = [N - A[0], N - A[1]];
  const away = (x, y) => Math.min(Math.hypot(x - A[0], y - A[1]), Math.hypot(x - Z[0], y - Z[1]));
  const fair = (x, y) => { const a = Math.hypot(x - A[0], y - A[1]), b = Math.hypot(x - Z[0], y - Z[1]); return Math.min(a, b) / Math.max(a, b); };

  // --- дороги: главная через весь посёлок и ответвления, всё с поворотами ---
  const vert = R() < .5, v = (a, b) => vert ? [a, b] : [b, a];
  const e = int(big(26), big(54)), m1 = int(9, big(24)), x2 = C + int(-big(13), big(13));
  const half = [v(e, -3), v(e, m1), v(x2, m1 + int(-3, 6)), ...(R() < .6 ? [v(x2, int(big(29), big(34)))] : []), [C, C]];
  roads.push(curve([...half, ...turn(half).reverse().slice(1)]));
  for (let k = int(1, 2); k--;) {
    const main = roads[0], p = main[int(main.length * .12, main.length * .42) | 0], side = R() < .5 ? -3 : N + 3, q = v(...p); // q — точка в осях главной дороги
    const mx = (q[0] + side) / 2 + int(-5, 5), ey = q[1] + pick([-1, 1]) * int(6, big(18));
    if (ey < 6 || ey > N - 6) return null;
    const r = curve([p, v(mx, q[1] + int(-2, 2)), v(mx + int(-3, 3), ey), v(side, ey)]);
    if (roads.length > 1 && near(roads[1].slice(12), r.at(-1)[0], r.at(-1)[1]) < 12) continue;
    roads.push(r, turn(r));
  }
  if (roads.length < 3) return null;
  for (const r of roads) for (const [x, y] of r) { if (away(x, y) < 13) return null; disc(grid, x, y, 2.05, 3); disc(surf, x, y, 2.05, 9); }
  const allRoads = roads.flat();

  // --- центр: площадь с Лениным или просто перекрёсток (тогда Ленин стоит у дороги) ---
  const square = R() < .6, sr = square ? rnd(4.6, 6.8) : 0;
  if (square) {
    const round = R() < .5, r = Math.round(sr);
    area(surf, C - r, C - r, r * 2, r * 2, 7, (i, j) => !round || Math.hypot(i + .5 - C, j + .5 - C) < r);
    area(grid, C - r, C - r, r * 2, r * 2, 3, (i, j) => surf[j * N + i] === 7);
    props.push(['lenin', C - 1, C - 1, 2, 2, 0]); area(grid, C - 1, C - 1, 2, 2, 1);
    const q = Math.max(2, r - 3);
    for (const [x, y, w, h] of [[-q - 1, -q - 1], [q - 1, -q - 1]].map(p => [...p, 2, 2])) add('flowerbed', C + x, C + y, w, h, 0, { road: true });
    for (const x of [-3, 2]) { add('bench', C + x, C - 1, 1, 1, x < 0 ? 1 : 3, { road: true, pass: true }); add('lamp', C + x, C + 1, 1, 1, 1, { road: true, pass: true }); }
  }

  // --- трамвайное кольцо вокруг центра: каждый раз своей формы, базы обходит стороной ---
  const trams = pick(TRAM.count), loop = trams && (() => {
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
      const h = p.slice(0, p.length / 2 + 1), len = h.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - h[i][0], q[1] - h[i][1]), 0), n = Math.round(len / .5), pts = [];
      for (let i = 0, d = 0, j = 0; i < n; i++) { // ровно n одинаковых шагов на половину кольца
        const want = i * len / n; let s;
        while (d + (s = Math.hypot(h[j + 1][0] - h[j][0], h[j + 1][1] - h[j][1])) < want) { d += s; j++; }
        const k = (want - d) / s; pts.push([h[j][0] + (h[j + 1][0] - h[j][0]) * k, h[j][1] + (h[j + 1][1] - h[j][1]) * k]);
      }
      const all = [...pts, ...turn(pts)], dir = i => { const a = all[i % all.length], b = all[(i + 1) % all.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
      const bend = i => Math.abs(Math.atan2(Math.sin(dir(i + 8) - dir(i)), Math.cos(dir(i + 8) - dir(i))));
      if (pts.some(([x, y], i) => away(x, y) < 13.5 || Math.hypot(x - C, y - C) < sr + 4 || bend(i) > 1.05)) continue; // крутых поворотов нет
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

  // --- свалки: одна небольшая у дома, остальные далеко и почти на равном расстоянии от игроков ---
  const addRes = (x, y, n, r) => { res.push([x, y, n], [N - 4 - x, N - 4 - y, n]); disc(keep, x + 2, y + 2, r, 1); };
  const free4 = (x, y) => { for (let j = y - 1; j < y + 5; j++) for (let i = x - 1; i < x + 5; i++) if (i < 3 || j < 3 || i >= N - 3 || j >= N - 3 || grid[j * N + i]) return false; return true; };
  const findRes = (n, r, ok) => {
    for (let k = 0; k < 400; k++) {
      const x = int(4, N - 8), y = int(4, N - 8), cx = x + 2, cy = y + 2;
      if (!free4(x, y) || !ok(cx, cy) || Math.hypot(cx - C, cy - C) < 6 || loop && near(loop.pts, cx, cy) < 5 || res.some(q => Math.hypot(q[0] - x, q[1] - y) < 13)) continue;
      addRes(x, y, n, r); return true;
    }
    return false;
  };
  disc(keep, A[0], A[1], 9.5, 1);
  if (!findRes(DUMP.home, 3.6, (x, y) => { const d = Math.hypot(x - A[0], y - A[1]); return d > 6.5 && d < 8.5 && Math.max(Math.abs(x - A[0]), Math.abs(y - A[1])) > 5; })) return null;
  if (!findRes(DUMP.center, 6, (x, y) => Math.hypot(x - C, y - C) < sr + 9 && fair(x, y) > .68)) return null;
  if (!findRes(DUMP.side, 6, (x, y) => Math.hypot(x - C, y - C) > big(20) && away(x, y) > big(25) && fair(x, y) > .7)) return null;
  for (let k = SIZES.find(s => s.N === N)?.extra || 0; k--;) findRes(DUMP.side, 6, (x, y) => away(x, y) > 23 && fair(x, y) > .5);
  if (R() < .5) findRes(DUMP.side, 6, (x, y) => away(x, y) > 23 && fair(x, y) > .62);

  // --- тропинки, протоптанные по газонам: заодно гарантируют проход ---
  const trail = (x, y, to) => {
    const mx = (x + to[0]) / 2 + rnd(-3, 3), my = (y + to[1]) / 2 + rnd(-3, 3), t = curve([[x, y], [mx, my], to]);
    for (const p of t) disc(keep, p[0], p[1], .9, 1);
    tracks.push(t, turn(t));
  };
  const closest = (x, y) => allRoads.reduce((b, p) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? p : b);
  trail(A[0], A[1] + 1, closest(...A)); trail(A[0], A[1], [res[0][0] + 2, res[0][1] + 2]);
  for (let i = 2; i < res.length; i += 2) trail(res[i][0] + 2, res[i][1] + 2, closest(res[i][0] + 2, res[i][1] + 2));

  // --- кварталы: ищем свободный прямоугольник и строим в нём ---
  const fits = (x, y, w, h) => {
    if (x < 3 || y < 3 || x + w > N - 3 || y + h > N - 3) return false;
    if (Math.abs(N - x - w - x) < w + 1 && Math.abs(N - y - h - y) < h + 1) return false;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const c = j * N + i; if (grid[c] || keep[c] || used[c]) return false; }
    return true;
  };
  const place = (w, h, fn, byRoad = false) => {
    let best = null, bd = 1e9;
    for (let k = 0; k < 260; k++) {
      const x = int(3, N - 3 - w), y = int(3, N - 3 - h); if (!fits(x, y, w, h)) continue;
      const d = byRoad ? near(allRoads, x + w / 2, y + h / 2) : 0;
      if (d < bd) { bd = d; best = [x, y]; } if (!byRoad) break;
    }
    if (!best) { // наугад не попали — перебираем все места подряд, начиная со случайного
      const n = N * N, from = int(0, n - 1);
      for (let k = 0; k < n && !best; k++) { const c = (from + k) % n; if (fits(c % N, c / N | 0, w, h)) best = [c % N, c / N | 0]; }
    }
    if (!best) return false;
    area(used, best[0] - 1, best[1] - 1, w + 2, h + 2, 1); fn(...best); return true;
  };
  const tree = (x, y) => add(pick(['birch', 'poplar', 'apple', 'bare', 'bare']), x, y);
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
  const LOTS = {
    // двор-колодец: дом сверху и по бокам
    court: () => place(17, 14, (x, y) => {
      add('panel', x + 4, y, 10, 3); doors(x + 4, y);
      const s = int(0, 2); if (s !== 1) add('panel', x, y + 3, 3, 10, 1); if (s !== 0) add('panel', x + 14, y + 3, 3, 10, 1);
      if (R() < .55) playground(x + 5, y + 7); else { parking(x + 5, y + 7, 7); add('carpet', x + 5, y + 12, 2, 1); add('bench', x + 9, y + 12, 1, 1, 0, P); }
      for (let i = 0; i < 5; i++) tree(x + int(3, 13), y + int(5, 13));
    }),
    block: () => place(12, 9, (x, y) => {
      add('panel', x + 1, y, 10, 3); doors(x + 1, y);
      if (R() < .6) parking(x + int(1, 3), y + 5, 8); else { add('carpet', x + 2, y + 6, 2, 1); add('swing', x + 6, y + 6, 2, 1); tree(x + 5, y + 7); tree(x + 9, y + 6); }
    }),
    // один дом: торцом к игроку (там бывает серп с молотом) или вдоль
    slab: () => place(5, 11, (x, y) => { add('panel', x, y, 3, 10, 1); for (const j of [2, 5, 8]) add(j === 5 ? 'lamp' : 'bench', x + 3, y + j, 1, 1, 1, P); tree(x + 4, y + int(0, 9)); }),
    row: () => place(10, 5, (x, y) => { add('panel', x, y, 10, 3); doors(x, y); }),
    dachas: (k = int(1, 3)) => { return place(k * 7, 7, (x0, y) => {
      for (let q = 0; q < k; q++) {
        const x = x0 + q * 7;
        for (let i = 0; i < 6; i++) add('fence', x + i, y); for (let j = 1; j < 6; j++) if (j !== 5) add('fence', x, y + j, 1, 1, 1);
        add('dacha', x + 1, y + 1, 3, 3); gardens.push([x, y]); area(surf, x + 2, y + 4, 1, 3, 2, lawn); area(surf, x + 4, y + 1, 2, 3, 3, lawn);
        if (R() < .5) tree(x + 5, y + 5); if (R() < .4) add('swan', x + 1, y + 5, 1, 1, 0, P); else if (R() < .5) add('car', x + 3, y + 5, 2, 1);
      }
    }); },
    garages: () => { const k = int(3, 6); return place(k * 2, 5, (x, y) => {
      area(surf, x, y + 2, k * 2, 3, 8, lawn);
      for (let i = 0; i < k; i++) if (R() < .9) add('garage', x + i * 2, y, 2, 2);
      if (R() < .7) add('car', x + int(0, k * 2 - 2), y + 3, 2, 1); if (R() < .6) add('tyres', x + int(0, k * 2 - 1), y + 2, 1, 1, 0, P);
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
    }),
    church: () => place(9, 8, (x, y) => {
      for (let i = 0; i < 9; i++) add('fence', x + i, y); for (let j = 1; j < 7; j++) { add('fence', x, y + j, 1, 1, 1); add('fence', x + 8, y + j, 1, 1, 1); }
      add('church', x + 2, y + 1, 5, 5); churches.push([x, y]); area(surf, x + 4, y + 6, 1, 2, 2, lawn); tree(x + 1, y + 6); tree(x + 7, y + 6);
    }),
    ruin: () => place(8, 7, (x, y) => { area(surf, x, y, 8, 7, 8, lawn); add('ruin', x + 1, y + 1, 6, 4); if (R() < .6) add('tyres', x, y + 6, 1, 1, 0, P); add('bush', x + 7, y + 5, 1, 1, 0, P); add('bare', x + 7, y); }),
    brutal: () => place(8, 8, (x, y) => { area(surf, x, y + 5, 8, 3, 7, lawn); add('brutal', x + 1, y, 6, 5); for (const i of [0, 7]) add('lamp', x + i, y + 6, 1, 1, 0, P); }),
    hotel: () => place(8, 8, (x, y) => { area(surf, x, y + 6, 8, 2, 1, lawn); add('hotel', x + 1, y, 6, 6); add('car', x + 1, y + 7, 2, 1); add('lamp', x + 7, y + 6, 1, 1, 0, P); }),
    // ремонт водопровода: раскопанная траншея с трубой
    trench: () => place(8, 4, (x, y) => {
      area(surf, x, y, 8, 4, 8, lawn); add('trench', x + 1, y + 1, 4, 2); add('digger', x + 5, y + 1, 3, 2);
      add('barrier', x, y + 1, 1, 2, 1); add('cone', x + 2, y + 3, 1, 1, 0, P); add('cone', x + 4, y, 1, 1, 0, P);
      sites.push([x - 1, y - 1, 10, 6, [x + 3, y + 2]]);
    }, true),
    parking: () => { const w = int(6, 10); return place(w, 4, (x, y) => parking(x, y, w), true); },
    lenin: () => place(6, 6, (x, y) => {
      area(surf, x, y, 6, 6, 7); area(grid, x, y, 6, 6, 3); add('lenin', x + 2, y + 2, 2, 2, 0, { road: true });
      for (const i of [0, 5]) { add('bench', x + i, y + 2, 1, 1, i ? 3 : 1, { road: true, pass: true }); add('lamp', x + i, y + 4, 1, 1, 0, { road: true, pass: true }); }
    }, true),
  };
  if (!square && !LOTS.lenin()) return null;
  // обязательное в каждой карте, потом случайная добавка, пока есть место
  // что-то выпадает, что-то нет, поэтому посёлки разные. Большое ставим первым, пока есть место.
  if (!LOTS.dachas() && !LOTS.dachas(1)) return null; // дача с бабкой есть всегда
  for (const k in CHANCE) if (R() < CHANCE[k]) LOTS[k]();
  LOTS.pipe(); LOTS.garages();
  for (let k = 0; k < 16 * K * K; k++) LOTS[pick(['slab', 'slab', 'row', 'block', 'dachas', 'dachas', 'garages', 'park', 'pipe', 'parking', 'trench'])]();

  // --- вдоль дорог: ремонт, машины у обочины, фонари и тополя ---
  let works = 0; const plan = int(0, 2);
  for (let k = 0; k < 80 && works < plan; k++) {
    const r = pick(roads), i = int(14, r.length - 15), [x, y] = r[i], dx = r[i + 1][0] - x, dy = r[i + 1][1] - y;
    if (Math.hypot(x - C, y - C) < sr + 5 || Math.min(x, y, N - x, N - y) < 7) continue;
    const s = pick([-1, 1]), px = Math.round(x - dy * 2 * s), py = Math.round(y + dx * 2 * s);
    if (!add('repair', px - 1, py - 1, 2, 2, Math.abs(dx) > Math.abs(dy) ? 0 : 1, { road: true })) continue;
    works++;
    for (const [i, j] of [[-2, -1], [1, 0], [0, 1], [-1, -2]]) add('cone', px + i, py + j, 1, 1, 0, { road: true, pass: true });
  }
  for (const r of roads) for (let i = 6, k = 0; i < r.length - 6; i += 9, k++) {
    const [x, y] = r[i], dx = (r[i + 1][0] - x) * 2, dy = (r[i + 1][1] - y) * 2; // единичный вектор вдоль дороги
    for (const s of [-1, 1]) {
      const px = x - dy * 2.9 * s, py = y + dx * 2.9 * s, fx = Math.floor(px), fy = Math.floor(py);
      if (surf[fy * N + fx] === 0) { if ((k + (s > 0)) % 2) props.some(p => p[0] === 'lamp' && Math.hypot(p[1] - fx, p[2] - fy) < 3.5) || add('lamp', fx, fy, 1, 1, Math.atan2(x - px, y - py) / (Math.PI / 2), P); else if (R() < .7) add(pick(['poplar', 'poplar', 'bare']), fx, fy); }
    }
    if (R() < .3 && Math.max(Math.abs(dx), Math.abs(dy)) > .98) { const h = Math.abs(dx) > .9, s = pick([-1, 1]); add('car', Math.floor(x - dy * 1.4 * s) - (h ? 1 : 0), Math.floor(y + dx * 1.4 * s) - (h ? 0 : 1), h ? 2 : 1, h ? 1 : 2, h ? 0 : 1, { road: true }); }
  }
  for (let i = 0; i < 40 * K * K; i++) { const x = int(4, N - 9), y = int(4, N - 9), h = R() < .5; if (fits(x, y, h ? 5 : 1, h ? 1 : 5)) for (let k = int(3, 5); k--;) add(i % 2 ? 'wall' : 'fence', h ? x + k : x, h ? y : y + k, 1, 1, h ? 0 : 1); }
  for (let i = 0; i < 90 * K * K; i++) { const x = int(2, N - 3), y = int(2, N - 3); if (surf[y * N + x] === 0) i % 6 === 5 ? add('bush', x, y, 1, 1, 0, P) : tree(x, y); }

  // --- край посёлка: дальше не пройти, на выездах бетонные блоки ---
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.min(x, y, N - 1 - x, N - 1 - y); if (d >= 2) continue;
    if (surf[y * N + x] === 9 && d === 1) props.push(['block', x, y, 1, 1, y === 1 || y === N - 2 ? 0 : 1]);
    grid[y * N + x] = 1;
  }

  // Всё важное должно быть достижимо пешком
  const starts = [S, [N - 3 - S[0], N - 3 - S[1]]], seen = new Uint8Array(N * N), q = [(S[1] + 1) * N + S[0] + 1]; seen[q[0]] = 1;
  while (q.length) { const c = q.pop(); for (const d of [1, -1, N, -N]) if (!solid(grid[c + d]) && !seen[c + d]) { seen[c + d] = 1; q.push(c + d); } }
  if (!seen[(starts[1][1] + 1) * N + starts[1][0] + 1] || !res.every(r => seen[(r[1] + 2) * N + r[0] + 2])) return null;

  // --- местные: всё парами, чтобы игрокам было поровну ---
  const can = (x, y) => inside(x, y) && !!seen[Math.floor(y) * N + Math.floor(x)], back = l => l.map(([x, y]) => [N - x, N - y]);
  const cells = (x, y, w, h) => { const l = []; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (can(i, j) && !rail[j * N + i]) l.push([i + .5, j + .5]); return l; };
  // маршрут патруля — самый длинный кусок дороги вдали от обеих баз, точки через 2 клетки
  let route = [];
  for (const r of [roads[0].slice(0, roads[0].length / 2 - (sr + 3) * 2 | 0), ...roads.slice(1).filter((_, i) => i % 2 === 0)]) {
    let run = [];
    for (let i = 0; i < r.length; i += 4) {
      const [x, y] = r[i], good = Math.min(x, y, N - x, N - y) > 4 && away(x, y) > NPC.home + 5;
      if (!good) run = []; else if (can(x, y)) run.push(r[i]);
      if (run.length > route.length) route = run.slice(0, 18);
    }
  }
  if (route.length < 6) return null;
  for (let k = 0; k < NPC.patrols; k++) posts.push({ k: 'cop', n: NPC.patrol, route: k % 2 ? back(route) : route });
  for (const [x, y, w, h, at] of sites) {
    const spots = cells(x, y, w, h); if (spots.length < 4) continue;
    posts.push({ k: 'builder', n: NPC.crew, zone: [x, y, w, h], spots, at }, { k: 'builder', n: NPC.crew, zone: [N - x - w, N - y - h, w, h], spots: back(spots), at: [N - at[0], N - at[1]] });
  }
  for (const [x, y] of gardens) {
    const spots = cells(x + 1, y + 1, 6, 6); if (!spots.length) continue;
    const at = [x + 5, y + 2.5];
    posts.push({ k: 'granny', n: 1, spots, at }, { k: 'granny', n: 1, spots: back(spots), at: back([at])[0] });
  }
  for (const [x, y] of churches) { // поп ходит вокруг церкви, и внутри ограды, и снаружи
    const spots = cells(x - 1, y - 1, 11, 11), at = [x + 4.5, y + 4.5]; if (!spots.length) continue;
    posts.push({ k: 'priest', n: 1, spots, at }, { k: 'priest', n: 1, spots: back(spots), at: back([at])[0] });
  }
  const short = l => l.map(p => p.map(n => +n.toFixed(2)));
  return { N, seed, grid, surf, props, posts, res, starts, roads: roads.map(short), tram: !loop ? null : { n: trams, pts: short(loop.pts), L: +loop.L.toFixed(3), stops: loop.stops.map(s => +s.toFixed(2)) }, tracks: tracks.map(short) };
}
