// Дороги и рельсы вблизи. Картинка земли грубая (25 точек на клетку), поэтому всё тонкое — бордюры, разметку, щебень,
// шпалы и рельсы — рисует шейдер земли: по таблице расстояний до дороги и до пути край чёткий на любой высоте камеры.
import * as THREE from 'three';
import { rng } from './map.js';
import { armsOf, BOX, STOP } from './traffic.js';
import { WALK_SURF } from './defs.js';

export const HALF = 1.9; // от середины дороги до бордюра
const FAR = 6, ROUND = 1.7, OUT = 64; // дальше FAR клеток не считаем; ROUND — как сильно скруглены углы перекрёстков; OUT — на сколько клеток дорога продолжается за карту

const stretch = (p, q) => { const L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + (p[0] - q[0]) / L * OUT, p[1] + (p[1] - q[1]) / L * OUT]; };
// Таблицы для квадрата со стороной W клеток, левый верхний угол в (o, o), q точек на клетку.
// a: сколько до бордюра (меньше нуля — на дороге), вбок от середины дороги, до середины пути, твёрдое ли покрытие
// b: сколько пройдено вдоль дороги и вдоль пути, место у перекрёстка — вдоль улицы от его середины и вбок
export function roadField({ N, roads, rails, tram, crosses = [], depots = [], links = [], surf }, o, W, q, hard = []) {
  const M = Math.round(W * q), a = new Float32Array(M * M * 4), b = new Float32Array(M * M * 4), at = i => o + (i + .5) / q;
  for (let i = 0; i < M * M; i++) { a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = FAR; b[i * 4 + 2] = b[i * 4 + 3] = 99; }
  const span = (x, y, r, fn) => { for (let j = Math.max(0, Math.ceil((y[0] - r - o) * q - .5)); j <= Math.min(M - 1, (y[1] + r - o) * q - .5); j++) for (let i = Math.max(0, Math.ceil((x[0] - r - o) * q - .5)); i <= Math.min(M - 1, (x[1] + r - o) * q - .5); i++) fn(j * M + i, at(i), at(j)); };
  const minmax = (p, q) => p < q ? [p, q] : [q, p];
  // ближайшая точка ломаной: fn(клетка таблицы, расстояние вбок со знаком, пройдено вдоль)
  const along = (l, fn) => {
    const d = new Map(); let s = 0;
    for (let k = 0; k + 1 < l.length; k++) {
      const [x, y] = l[k], dx = l[k + 1][0] - x, dy = l[k + 1][1] - y, L = Math.hypot(dx, dy); if (!L) continue;
      span(minmax(x, x + dx), minmax(y, y + dy), FAR, (i, X, Y) => {
        const t = Math.min(1, Math.max(0, ((X - x) * dx + (Y - y) * dy) / L / L)), e = Math.hypot(X - x - dx * t, Y - y - dy * t); if (e > FAR) return;
        const was = d.get(i); if (!was || e < was[0]) d.set(i, [e, (X - x) * dy - (Y - y) * dx > 0 ? e : -e, s + L * t]);
      }); s += L;
    }
    for (const [i, [e, w, s]] of d) fn(i, e, w, s);
  };
  const out = ([x, y]) => Math.min(x, y, N - x, N - y) <= 0;
  for (const r of [...roads, ...depots.map(d => d.drive), ...links]) { // у съездов и заездов осевой линии нет
    const thin = links.includes(r) ? HALF - LINK : 0;
    const l = [...r]; if (out(r[0])) l.unshift(stretch(r[0], r[3])); if (out(r.at(-1))) l.push(stretch(r.at(-1), r.at(-4)));
    let len = 0; for (let k = 1; k < l.length; k++) len += Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]);
    along(l, (i, side, w, s) => { const e = Math.min(FAR, side + thin); // плавный минимум: углы между улицами скругляются, но не там, где улица начинается, иначе у главной дороги напротив вышел бы горб
      const was = a[i * 4] + HALF, h = Math.max(0, ROUND - Math.abs(was - e)) / ROUND * Math.min(1, s / HALF, (len - s) / HALF);
      if (roads.includes(r) && e < Math.abs(a[i * 4 + 1])) { a[i * 4 + 1] = w; b[i * 4] = s; }
      a[i * 4] = Math.min(was, e) - (was < FAR - .1 ? h * h * ROUND / 4 : 0) - HALF;
    });
  }
  const paths = (rails || []).map(l => [stretch(l[0], l.at(-1)), ...l, stretch(l.at(-1), l[0])]); if (tram) paths.push([...tram.pts, tram.pts[0]]);
  for (const l of paths) along(l, (i, e, w, s) => { if (e < a[i * 4 + 2]) { a[i * 4 + 2] = e; b[i * 4 + 1] = s; } });
  for (const c of crosses) { const arms = armsOf(roads, c); span([c[0], c[0]], [c[1], c[1]], STOP + 2, (i, X, Y) => {
    let best = -1; for (const m of arms) { const u = (X - c[0]) * m.x + (Y - c[1]) * m.y; if (u > best) { best = u; b[i * 4 + 2] = u; b[i * 4 + 3] = (Y - c[1]) * m.x - (X - c[0]) * m.y; } }
  }); }
  for (let i = 0; i < M * M; i++) { const x = Math.floor(at(i % M)), y = Math.floor(at(i / M | 0)); if (x >= 0 && y >= 0 && x < N && y < N && hard.includes(surf[y * N + x])) a[i * 4 + 3] = 1; }
  return { a, b, M, o, W, edge: (x, y) => { const i = Math.floor((x - o) * q), j = Math.floor((y - o) * q); return i < 0 || j < 0 || i >= M || j >= M ? FAR : a[(j * M + i) * 4]; } };
}

// Заезды: парковки и другие асфальтовые площадки соединяем с дорогой. Только картинка: генератор и правила о них не знают,
// ходить и строить там можно, как на траве. Ответ — ломаные от площадки до середины дороги.
export const LINK = 1; // половина ширины заезда
const LOT = new Set([1, 5, 6]), BRIDGE = 10;
export function links({ N, grid, surf, props, roads, rails, tram, res, starts, crosses = [], depots = [] }) {
  const M = N + 1, at = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x, busy = new Uint8Array(N * N), out = [], seen = new Uint8Array(N * N);
  const block = (x, y, w, h) => { for (let j = Math.floor(y); j < y + h; j++) for (let i = Math.floor(x); i < x + w; i++) if (at(i, j) >= 0) busy[at(i, j)] = 1; };
  for (const [, x, y, w, h] of props) block(x, y, w, h);
  for (const [x, y] of res) block(x - 1, y - 1, 6, 6); for (const [x, y] of starts) block(x - 1, y - 1, 5, 5);
  // Сколько стоит проехать по клетке: трава дешевле всего, тротуар и тропинку пересекаем, остальное нельзя
  const price = new Float32Array(N * N).fill(1e9); for (let k = 0; k < N * N; k++) if (!busy[k] && (surf[k] === 9 || surf[k] === 1 || !grid[k])) price[k] = { 0: 1, 1: .6, 9: 1, 2: 2.5, 8: 2, [WALK_SURF]: 2.5 }[surf[k]] ?? 1e9;
  // Узлы — углы клеток: заезд шириной в две клетки проходит, если свободны все четыре вокруг
  const node = new Float32Array(M * M).fill(1e9);
  for (let y = 4; y < M - 4; y++) for (let x = 4; x < M - 4; x++) {
    let c = 0; for (const i of [-1, 0]) for (const j of [-1, 0]) c = Math.max(c, price[at(x + i, y + j)]);
    if ((rails || []).some(([a, b]) => Math.abs(a[1] === b[1] ? y - a[1] : x - a[0]) < 2.6) || crosses.some(q => Math.hypot(q[0] - x, q[1] - y) < STOP + 1.1)) c = 1e9;
    if (tram?.pts.some(p => Math.hypot(p[0] - x, p[1] - y) < 1.8)) c += 3;
    node[y * M + x] = c;
  }
  const open = (x, y) => [-.7, .7].every(i => [-.7, .7].every(j => { const k = at(Math.floor(x + i), Math.floor(y + j)); return k >= 0 && price[k] < 1e8; }));
  const mid = [...roads, ...depots.map(d => d.drive)].flat();
  for (let k = 0; k < N * N; k++) {
    if (seen[k] || !LOT.has(surf[k])) continue;
    const lot = new Set([k]); let skip = false, cars = false; seen[k] = 1;
    for (const c of lot) { if (surf[c] !== 1) cars = true; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = at(c % N + i, (c / N | 0) + j); if (q < 0) continue; if (surf[q] === BRIDGE) skip = true; if (!seen[q] && LOT.has(surf[q])) { seen[q] = 1; lot.add(q); } } }
    if (skip || depots.some(d => lot.has(at(Math.floor(d.x) + 9, Math.floor(d.y) + 5)))) continue; // подход к пешеходному мосту и автостанция: у неё свой съезд
    // Волна от площадки до ближайшей дороги или уже готового заезда
    const cost = new Float32Array(M * M).fill(1e9), from = new Int32Array(M * M).fill(-1), waves = [], limit = cars ? 64 : 20, push = (n, c) => (waves[c * 2 | 0] ||= []).push(n);
    const own = n => [0, 1].every(i => [0, 1].every(j => lot.has(at(n % M - i, (n / M | 0) - j))));
    for (const c of lot) { const n = (c / N | 0) * M + c % N; if (own(n) && node[n] < 1e8) { cost[n] = 0; push(n, 0); } }
    let end = -1;
    for (let w = 0; w < waves.length && w < limit * 2 && end < 0; w++) for (const n of waves[w] || []) {
      if (cost[n] * 2 < w) continue; const x = n % M, y = n / M | 0;
      if ([0, 1].every(i => [0, 1].every(j => surf[at(x - i, y - j)] === 9)) || out.some(l => l.some(p => Math.hypot(p[0] - x, p[1] - y) < .8))) { end = n; break; }
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const q = (y + j) * M + x + i, c = cost[n] + node[q] * Math.hypot(i, j); if (node[q] < 1e8 && c < cost[q] - 1e-4) { cost[q] = c; from[q] = n; push(q, c); }
      }
    }
    if (end < 0) continue;
    let l = []; for (let n = end; n >= 0; n = from[n]) { l.unshift([n % M, n / M | 0]); if (own(n)) break; }
    const e = l.at(-1), goal = [...mid, ...out.flat()].reduce((b, p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < Math.hypot(b[0] - e[0], b[1] - e[1]) ? p : b); l.push([goal[0], goal[1]]);
    // Чаще точки и сглаживаем повороты, пока вокруг свободно
    l = l.flatMap((p, i) => i ? [.33, .67, 1].map(t => [l[i - 1][0] + (p[0] - l[i - 1][0]) * t, l[i - 1][1] + (p[1] - l[i - 1][1]) * t]) : [p]);
    for (let t = 0; t < 40; t++) for (let i = 1; i < l.length - 1; i++) { const x = (l[i - 1][0] + l[i][0] * 2 + l[i + 1][0]) / 4, y = (l[i - 1][1] + l[i][1] * 2 + l[i + 1][1]) / 4; if (open(x, y)) l[i] = [x, y]; }
    out.push(l);
  }
  return out;
}

// Общая мелкая фактура, 4 на 4 клетки, края сходятся: зерно асфальта, щебень, пятна, трещины
let tile;
function grain() {
  if (tile) return tile;
  const S = 512, R = rng(77), px = new Uint8Array(S * S * 4);
  const layer = draw => { const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); draw(g); return g.getImageData(0, 0, S, S).data; };
  const wrap = (x, y, r, fn) => { for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) if (x + i > -r && x + i < S + r && y + j > -r && y + j < S + r) fn(x + i, y + j); };
  const put = (k, d) => { for (let i = 0; i < S * S; i++) px[i * 4 + k] = d[i * 4]; }, grey = v => `rgb(${v} ${v} ${v})`;
  put(0, layer(g => { for (let i = 0; i < 26000; i++) { const v = 128 + (R() - .5) * 190 | 0, r = .5 + R() * 1.3; g.fillStyle = grey(v); wrap(R() * S, R() * S, 2, (x, y) => g.fillRect(x, y, r * 1.4, r)); } }));
  put(1, layer(g => { // камни: тёмная щель, бок и освещённая верхушка
    g.fillStyle = grey(40); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 5200; i++) { const r = 3 + R() * 4, v = 95 + R() * 120, t = R() * 6, k = .65 + R() * .35; wrap(R() * S, R() * S, 9, (x, y) => { for (const [d, m, c] of [[1, 1.12, 34], [0, 1, v * .72], [-.8, .68, v]]) { g.fillStyle = grey(c | 0); g.beginPath(); g.ellipse(x + d, y + d, r * m, r * k * m, t, 0, 7); g.fill(); } }); }
  }));
  { const n = 16, v = Array.from({ length: n * n }, R), f = t => t * t * (3 - 2 * t); // мягкие пятна
    for (let i = 0; i < S * S; i++) { let s = 0; for (const [m, w] of [[4, .5], [8, .3], [16, .2]]) { const x = i % S / S * m, y = (i / S | 0) / S * m, a = x | 0, b = y | 0, p = f(x - a), q = f(y - b), c = (i, j) => v[(j % m) * n + i % m + (m & 7)] ?? .5; s += w * ((c(a, b) * (1 - p) + c(a + 1, b) * p) * (1 - q) + (c(a, b + 1) * (1 - p) + c(a + 1, b + 1) * p) * q); } px[i * 4 + 2] = s * 255; } }
  put(3, layer(g => { // трещины ветвятся
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
    const crack = (x, y, t, n, w) => { for (let i = 0; i < n; i++) { const X = x + Math.cos(t) * 9, Y = y + Math.sin(t) * 9; g.strokeStyle = '#fff'; g.lineWidth = w * (1 - i / n * .6); wrap(x, y, 16, (a, b) => { g.beginPath(); g.moveTo(a, b); g.lineTo(a + X - x, b + Y - y); g.stroke(); }); x = (X + S) % S; y = (Y + S) % S; t += (R() - .5) * 1.1; if (R() < .13 && n > 8) crack(x, y, t + (R() < .5 ? 1 : -1), n * .5 | 0, w * .7); } };
    for (let i = 0; i < 9; i++) crack(R() * S, R() * S, R() * 6.3, 16 + R() * 18 | 0, 2);
  }));
  tile = new THREE.DataTexture(px, S, S); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.magFilter = THREE.LinearFilter; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.generateMipmaps = true; tile.anisotropy = 2; tile.needsUpdate = true;
  return tile;
}

const f1 = v => v.toFixed(3);
const HEAD = `varying vec2 vRoad; uniform sampler2D roadA, roadB, roadT; uniform vec4 roadBox; uniform float roadGauge, roadSnow;
  float band(float d, float w, float e) { return 1.0 - smoothstep(w - e, w + e, d); }`;
const BODY = `{
  vec2 p = vRoad, uv = (p - roadBox.x) / roadBox.y; vec4 a = texture2D(roadA, uv);
  vec4 t = texture2D(roadT, p / 4.0), big = texture2D(roadT, p / 23.0 + .37); // вблизи зерно, издалека пятна
  float e = clamp(length(fwidth(p)) * .5, .004, .3), white = roadSnow * smoothstep(.16, .5, diffuseColor.g);
  float road = band(a.x, 0.0, e), firm = max(road, step(.5, a.w));
  if (firm > 0.0 || a.x < .3 || a.z < 1.6) {
    // вторую таблицу смешиваем сами: у видеокарт телефонов дробные числа такой точности сами не смешиваются
    vec2 g = uv * roadBox.z - .5, k = fract(g); ivec2 c = ivec2(floor(g)), m = ivec2(int(roadBox.z) - 1);
    #define RB(i, j) texelFetch(roadB, clamp(c + ivec2(i, j), ivec2(0), m), 0)
    vec4 b = mix(mix(RB(0, 0), RB(1, 0), k.x), mix(RB(0, 1), RB(1, 1), k.x), k.y);
    if (abs(RB(0, 0).w - RB(1, 1).w) + abs(RB(1, 0).w - RB(0, 1).w) > 1.0) b.zw = vec2(0.0, 99.0); // стык двух улиц: смешивать их места нельзя
    vec3 col = diffuseColor.rgb; float wear = t.b * .55 + big.b * .45, wet = (1.0 - roadSnow) * road * smoothstep(.125, .16, diffuseColor.g), bare = (1.0 - white) * (1.0 - wet * .85); // wet — лужа
    // асфальт: зерно, пятна, колеи от колёс, пыль у бордюра, трещины
    float rut = band(abs(abs(abs(a.y) - .75) - .42), .02, .2) * road * step(${f1(BOX)}, b.z);
    float ash = 1.0 + (t.r - .5) * .75 + (big.b - .5) * .5 - rut * .1;
    ash *= 1.0 - .55 * smoothstep(.25, .7, t.a) * smoothstep(.46, .6, big.b);
    col = mix(col, col * ash, firm * bare);
    col = mix(col, vec3(.17, .15, .125), road * bare * (1.0 - step(.5, a.w)) * smoothstep(-.55, 0.0, a.x) * (.25 + t.b * .5));
    float way = 1.0 - band(a.z, roadGauge + .3, e); // у рельсов нет ни разметки, ни бордюра
    // разметка: осевая, зебра, стоп-линия; краска местами стёрта
    float mid = band(abs(a.y), .06, e) * band(abs(fract(b.x / 1.8) - .5) * 1.8, .5, e) * step(${f1(STOP + .3)}, b.z);
    float zeb = band(abs(b.z - ${f1(BOX + .58)}), .48, e) * band(abs(fract(b.w / .52 + .5) - .5) * .52, .14, e) * step(abs(b.w), 1.82);
    float stop = band(abs(b.z - ${f1(STOP + .01)}), .085, e) * step(-1.8, b.w) * step(b.w, -.06);
    float paint = max(mid * .85, max(zeb, stop)) * band(a.x, -.12, e) * way * (1.0 - wet * .8) * smoothstep(.2, .42, wear + (t.r - .5) * .35) * (1.0 - smoothstep(.25, .7, t.a) * .6);
    col = mix(col, vec3(.6, .59, .55) * (.85 + t.r * .3), paint * .85 * (1.0 - white * .75));
    // бордюр: камни по клетке со швами, свет сверху, тень к дороге
    float curb = band(abs(a.x - .08), .085, e) * way * (1.0 - step(.5, a.w)), seam = band(abs(fract(b.x) - .5), .02, e) * band(e, .06, .02);
    vec3 stone = vec3(.33, .325, .31) * (.72 + t.r * .3 + big.b * .3) * (1.0 - seam * .6);
    stone = mix(stone, vec3(.8, .85, .9), roadSnow * smoothstep(.4, .62, t.b));
    col = mix(col, col * .55, band(abs(a.x + .04), .05, e + .02) * way * road * (1.0 - step(.5, a.w)) * .8);
    col = mix(col, stone, curb);
    // насыпь: щебень с рваным краем, между рельсами темнее от мазута
    float w = roadGauge + .55 + (t.b - .5) * .5 + (t.g - .5) * .25, soft = 1.0 - firm;
    vec3 rock = mix(vec3(.2, .185, .165), vec3(.25, .245, .24), big.b) * (.42 + t.g * 1.15) * (1.0 - .4 * band(a.z, roadGauge * .6, .25));
    rock = mix(rock, vec3(.78, .83, .88), roadSnow * smoothstep(.42, .7, t.b + (t.g - .5) * .3) * .85);
    col = mix(col, rock, band(a.z, w, .07 + e) * soft);
    // шпалы: доска с волокнами и тенью, у каждой свой оттенок
    float n = b.y / .52, own = fract(sin(floor(n) * 12.99) * 437.5), s = abs(fract(n) - .5) * .52, len = roadGauge + .26 + own * .05;
    float ties = band(s, .125, e) * band(a.z, len, e) * soft, shade = band(abs(fract(n - .1) - .5) * .52, .14, e + .02) * band(a.z, len + .04, e + .02) * soft;
    vec3 wood = mix(vec3(.075, .052, .038), vec3(.13, .1, .078), own) * (.7 + textureLod(roadT, vec2(b.y * 1.4, a.z * .12 + own), log2(max(1.0, e * 1400.0))).r * .6);
    wood = mix(wood, vec3(.8, .85, .9), roadSnow * smoothstep(.5, .66, t.b) * .8);
    col = mix(col * (1.0 - shade * .55), wood, ties);
    // настил на переезде через железную дорогу
    if (roadGauge > .45) { float deck = band(a.z, .98, e) * road; vec3 slab = vec3(.2, .198, .19) * (.75 + t.r * .35 + big.b * .2) * (1.0 - .55 * band(abs(fract(b.y / .9) - .5) * .9, .02, e)); col = mix(col, slab, deck * bare); }
    // рельс: тёмная щель или подошва, ржавый бок, накатанная головка с бликом
    float r = abs(a.z - roadGauge); vec3 iron = mix(vec3(.13, .075, .05), vec3(.1, .085, .075), t.b);
    col = mix(col, vec3(.018, .017, .017), band(r, .105, e + .015) * .85);
    col = mix(col, iron, band(r, .075, e)); col = mix(col, vec3(.42, .44, .47) * (.85 + big.b * .3), band(r, .04, e)); col = mix(col, vec3(.8, .83, .87), band(abs(r - .005), .012, e) * .6);
    diffuseColor.rgb = col;
  }
}`;

// Материал земли узнаёт о дорогах. Вернёт материал и free, чтобы освободить таблицы
export function paved(m, map, f, snow) {
  const tex = (d, type, filter) => { const t = new THREE.DataTexture(d, f.M, f.M, THREE.RGBAFormat, type); t.magFilter = t.minFilter = filter; t.needsUpdate = true; return t; };
  const half = new Uint16Array(f.a.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f.a[i]);
  const A = tex(half, THREE.HalfFloatType, THREE.LinearFilter), B = tex(f.b, THREE.FloatType, THREE.NearestFilter);
  const u = { roadA: { value: A }, roadB: { value: B }, roadT: { value: grain() }, roadBox: { value: new THREE.Vector4(f.o, f.W, f.M, 0) }, roadGauge: { value: map.rails?.length ? .5 : .42 }, roadSnow: { value: +snow } };
  m.customProgramCacheKey = () => 'roads';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoad;').replace('#include <project_vertex>', '#include <project_vertex>\nvRoad = (modelMatrix * vec4(transformed, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <map_fragment>', '#include <map_fragment>\n' + BODY);
  };
  return { m, free: () => { A.dispose(); B.dispose(); } };
}
