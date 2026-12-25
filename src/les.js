// Лес: полоса вдоль одного края карты и лесопарк, где живёт лесник. Здесь модели, земля под деревьями и чаща за краем карты.
// Крона (team: 1) полупрозрачная: людей за деревьями видно, но не очень хорошо, см. makeMaterial.
import { EDGE } from './defs.js';
import { seaAxes, seaPlace } from './water.js';
import { B, CONC2, RED, WHITE, WOOD, ball, bit, cone, cyl, dome, gable, rod, seq, win } from './shapes.js';

const FAR = 30;        // на сколько клеток лес тянется за край
const BARK = 0xa8683e, LOG = 0x7a5838;

const sosna = () => [{ g: cyl(.09, .15, 1.5, 6), p: [0, .75, 0], c: 0x5f4636 }, { g: cyl(.06, .09, 1.7, 6), p: [0, 2.3, 0], c: BARK }, // снизу кора тёмная, сверху рыжая
  rod([0, 1.9, 0], [.5, 2.3, .1], .035, BARK, .02, 4), rod([0, 2.2, 0], [-.45, 2.6, -.15], .035, BARK, .02, 4),
  ...[[.42, 2.45, .1, .42], [-.4, 2.75, -.15, .46], [.12, 3.1, -.05, .56], [0, 3.5, .05, .34]].map(([x, y, z, r]) => ({ g: ball(r), p: [x, y, z], s: [1.15, .6, 1.15], c: 0, team: 1 }))];
const el = () => [{ g: cyl(.08, .13, .7, 6), p: [0, .35, 0], c: 0x4f3b2e }, ...[[.85, 1.0, .95], [.7, .95, 1.55], [.52, .9, 2.15], [.34, .8, 2.75], [.16, .5, 3.25]].map(([r, h, y], i) => ({ g: cone(r, h, 7), p: [0, y, 0], r: [0, i * .5, 0], c: 0, team: 1 }))];
const bereza = () => [{ g: cyl(.05, .1, 2.7, 6), p: [0, 1.35, 0], c: 0xf1eee4 }, ...seq(6, i => B((bit(i) - .5) * .08, .3 + i * .4, .06, .1, .05, .08, 0x33313a)), ...[[.15, 2.0, .1, .42], [-.18, 2.5, -.05, .46], [.05, 3.0, 0, .36]].map(([x, y, z, r]) => ({ g: ball(r), p: [x, y, z], s: [1, 1.1, 1], c: 0, team: 1 }))];
export const LES_MODELS = {
  sosna, el, bereza, sosnaT: sosna, elT: el, berezaT: bereza, // …T — такие же деревья за краем карты, непрозрачные: сквозь них смотреть не на кого
  // сторожка лесника: сруб, рога над дверью
  storozhka: () => [B(0, .08, 0, 2.7, .16, 1.7, CONC2), ...seq(6, i => [-.74, .74].map(z => ({ g: cyl(.125, .125, 2.7, 7), p: [0, .28 + i * .22, z], r: [0, 0, Math.PI / 2], c: i % 2 ? LOG : WOOD }))), ...seq(6, i => [-1.22, 1.22].map(x => ({ g: cyl(.125, .125, 1.75, 7), p: [x, .28 + i * .22, 0], r: [Math.PI / 2, 0, 0], c: i % 2 ? WOOD : LOG }))),
    B(0, .85, 0, 2.3, 1.3, 1.35, 0x6b4c30), { ...gable(2.1, .85, 3.1, 1.52, 0x4f5a48), r: [0, Math.PI / 2, 0] }, B(-.45, .72, .87, .55, 1.05, .05, 0x55402c), { g: ball(.035, 0), p: [-.27, .72, .92], c: 0xffc93a }, win(.55, .95, .88, .5, .45, 0, 3), ...[.27, .83].map(x => B(x, .95, .9, .1, .5, .04, 0x3f7a86)),
    ...[-1, 1].flatMap(k => [rod([-.45, 1.38, .92], [-.45 + k * .22, 1.62, .98], .025, 0xe0d4b8, .02, 4), rod([-.45 + k * .12, 1.5, .95], [-.45 + k * .1, 1.68, .98], .02, 0xe0d4b8, .012, 4)]), { g: cyl(.11, .13, .7, 7), p: [.8, 2.35, -.25], c: 0x8a5a48 }],
  pen: () => [{ g: cyl(.24, .32, .36, 9), p: [0, .18, 0], c: 0x5f4636 }, { g: cyl(.22, .22, .02, 9), p: [0, .37, 0], c: 0xd0a870 }, rod([.02, .3, 0], [.38, .95, .05], .025, WOOD), B(.0, .42, 0, .1, .16, .22, 0x8f98a3, { r: [0, 0, -.5] })], // пень с топором
  // деревянный грибок-мухомор, как на детских площадках
  gribok: () => [{ g: cyl(.1, .13, 1.5, 7), p: [0, .75, 0], c: WHITE }, { g: dome(.8, 12), p: [0, 1.4, 0], s: [1, .6, 1], c: RED }, ...seq(7, i => ({ g: ball(.09, 0), p: [Math.cos(i * .9) * (i ? .5 : 0), i ? 1.78 : 1.88, Math.sin(i * .9) * (i ? .5 : 0)], s: [1, .4, 1], c: WHITE })), { g: cyl(.42, .42, .07, 9), p: [0, .42, 0], c: WOOD }],
  fern: () => seq(6, i => { const a = i * 1.05, d = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r]; return [rod(d(.02, 0), d(.2, .24), .05, 0x5f7a44, .04, 3), rod(d(.2, .24), d(.4, .14), .04, 0x6d8a4c, .008, 3)]; }),
  muhomor: () => [[0, 0, 1], [.16, .1, .65]].flatMap(([x, z, k]) => [{ g: cyl(.025 * k, .035 * k, .2 * k, 5), p: [x, .1 * k, z], c: WHITE }, { g: dome(.11 * k, 7), p: [x, .18 * k, z], c: RED }, { g: ball(.02, 0), p: [x, .29 * k, z], c: WHITE }]),
};

const steps = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
// Земля в лесу темнее: хвоя и мох. X — на сколько клеток картинка начинается раньше карты, W — где кончается
export function paintWood(g, wood, N, K, X, W, nz, snow) {
  const at = seaPlace(wood, N), wavy = (t, u) => u + (nz(t / 3 + 40, 11) - .5) * 2.4 + (nz(t / .8, 60) - .5) * .7;
  for (const [u, c] of snow ? [[EDGE + .8, 'rgb(150 162 170 / .16)'], [EDGE - .6, 'rgb(128 142 150 / .2)']] : [[EDGE + .9, 'rgb(70 72 46 / .3)'], [EDGE, 'rgb(66 66 42 / .45)'], [EDGE - 1.4, 'rgb(58 60 38 / .5)']]) {
    g.fillStyle = c; g.beginPath(); for (const [a, t] of [[-X, -X], ...steps(-X, W - X, .5).map(t => [wavy(t + u * 50, u), t]), [-X, W - X]]) { const [x, y] = at(a, t); g.lineTo((x + X) * K, (y + X) * K); } g.fill();
  }
}

// Чаща у самого края и за ним: точки [x, y]. Дороги и рельсы, которые уходят в лес, остаются свободными
export function thicket({ N, wood, roads, rails, sea }, R) {
  const at = seaPlace(wood, N), out = [], lanes = [];
  for (const r of roads) for (const [p, q] of [[r[0], r[3]], [r.at(-1), r.at(-4)]]) if (Math.min(p[0], p[1], N - p[0], N - p[1]) <= 0) { const L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; lanes.push([...q, (p[0] - q[0]) / L, (p[1] - q[1]) / L, 3.4]); }
  for (const [a, b] of rails || []) for (const [p, k] of [[a, -1], [b, 1]]) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); lanes.push([p[0] - (b[0] - a[0]) / L * k * 8, p[1] - (b[1] - a[1]) / L * k * 8, (b[0] - a[0]) / L * k, (b[1] - a[1]) / L * k, 2.2]); }
  const onLane = (x, y) => lanes.some(([a, b, dx, dy, w]) => { const s = (x - a) * dx + (y - b) * dy; return s > -2 && Math.abs((x - a) * dy - (y - b) * dx) < w; });
  const wet = sea && seaAxes(sea, N);
  for (let u = 1.1; u > -FAR; u -= 1.75) for (let t = -14; t < N + 14; t += 1.75) {
    const [x, y] = at(u + (R() - .5) * 1.1, t + (R() - .5) * 1.2); if (R() < .12 + Math.max(0, -u - 10) * .03 || onLane(x, y) || wet && wet(x, y)[0] < 8) continue;
    out.push([x, y]);
  }
  return out;
}
