// Все модели собираются из простых фигур прямо в коде, без внешних файлов.
import * as THREE from 'three';

const col = new THREE.Color();
// Части тела: L — левая/правая нога, рука, голова, туловище. По ним работают анимации (poses.js).
export const LEG_L = 1, LEG_R = 2, ARM_L = 3, ARM_R = 4, HEAD = 5, BODY = 6;
function build(parts) {
  const P = [], Nn = [], C = [], T = [], L = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const p of parts) {
    const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    const s = p.s || [1, 1, 1];
    g.applyMatrix4(m.compose(new THREE.Vector3(...(p.p || [0, 0, 0])), q.setFromEuler(e.set(...(p.r || [0, 0, 0]))), new THREE.Vector3(...(typeof s === 'number' ? [s, s, s] : s))));
    g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal;
    col.set(p.c ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); Nn.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      C.push(col.r, col.g, col.b); T.push(p.team || 0, p.glow || 0, p.f || 0); L.push(...(p.l || [0, 0, 0]));
    }
  }
  const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
  g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(Nn, 3)); g.setAttribute('color', f(C, 3));
  g.setAttribute('aTG', f(T, 3)); // цвет владельца, свечение, номер мигающего окна
  g.setAttribute('aLimb', f(L, 3));
  return g;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const dome = (r, n = 10) => new THREE.SphereGeometry(r, n, 4, 0, Math.PI * 2, 0, Math.PI / 2);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const ring = (r, t, n = 14, k = 5) => new THREE.TorusGeometry(r, t, k, n);
const H = Math.PI / 2;
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
const B = (x, y, z, w, h, d, c, o) => ({ g: box(w, h, d), p: [x, y, z], c, ...o }); // коробка: центр, размеры, цвет

// Половинки оград для углов: k — в какую сторону от середины клетки
const fenceHalf = k => [...[.19, .39].flatMap(x => [B(x * k, .36, 0, .15, .72, .05, 0, { team: 1 }), { g: cone(.106, .12, 4), p: [x * k, .77, 0], r: [0, Math.PI / 4, 0], s: [1, 1, .3], c: 0, team: 1 }]), B(.25 * k, .22, -.04, .5, .07, .04, WOOD), B(.25 * k, .52, -.04, .5, .07, .04, WOOD)];
const wallHalf = k => [B(.25 * k, .13, 0, .5, .26, .16, 0x8b8a86), B(.25 * k, .7, 0, .5, .9, .08, 0, { team: 1 }), B(.25 * k, 1.18, 0, .5, .08, .16, 0xa09f9a)];
const railHalf = k => [B(.25 * k, .1, 0, .5, .05, .05, 0x3f5f6a), B(.25 * k, .55, 0, .5, .05, .05, 0x3f5f6a), ...[.2, .4].flatMap(x => [B(x * k, .35, 0, .03, .66, .03, 0x3f5f6a), { g: cone(.035, .09, 4), p: [x * k, .72, 0], c: GOLD }])];

// --- люди ---
const SKIN = 0xf0b58a, PALE = 0xf3e2dd, RUDDY = 0xe59a78, BLACK = 0x2b2833, WHITE = 0xf4f1ea, RED = 0xd8262e, GOLD = 0xffc93a;
let banded = false; // людям игроков — повязки и нашивка на спине цвета хозяина: по ним отличают одинаковые фракции
// Заготовка: крупная голова, короткие ноги, большие руки. Возвращает части и функции «прикрепить к ...».
function human(o) {
  const { hip = .34, gap = .11, leg = .15, th = .42, top = [.21, .24], head = .22, arm = .1, armLen = .36, skin = SKIN, pants, shirt, sleeve = shirt, shoe = WHITE, shoeS = 1, noLegs } = o;
  const sh = hip + th - .05, neck = hip + th - .02, ax = Math.max(...top) * .82 + arm * .75, hy = neck + head * .82;
  const at = { leg: k => [k < 0 ? LEG_L : LEG_R, hip, hip], arm: k => [k < 0 ? ARM_L : ARM_R, sh, hip], head: [HEAD, neck, hip], body: [BODY, hip, hip] };
  const parts = [];
  if (!noLegs) for (const k of [-1, 1]) parts.push(
    B(k * gap, hip / 2 + .04, 0, leg, hip, leg, pants, { l: at.leg(k) }),
    B(k * gap, .06 * shoeS, .05, leg * 1.15 * shoeS, .12 * shoeS, leg * 1.9 * shoeS, shoe, { l: at.leg(k) }));
  parts.push({ g: cyl(top[0], top[1], th, 8), p: [0, hip + th / 2, 0], s: [1, 1, .8], c: shirt, l: at.body });
  for (const k of [-1, 1]) parts.push(
    B(k * ax, sh - armLen / 2, 0, arm, armLen, arm, sleeve, { l: at.arm(k) }),
    { g: ball(arm * .72, 0), p: [k * ax, sh - armLen - .02, 0], c: skin, l: at.arm(k) });
  if (banded) parts.push(...[-1, 1].map(k => B(k * ax, sh - armLen * .36, 0, arm + .055, .13, arm + .055, 0, { team: 1, glow: .3, l: at.arm(k) })), B(0, hip + th * .62, -Math.max(...top) * .8 - .015, .24, .22, .05, 0, { team: 1, glow: .3, l: at.body }));
  parts.push({ g: ball(head), p: [0, hy, 0], c: skin, l: at.head });
  parts.push({ g: ball(head * .27, 0), p: [0, hy - head * .1, head * 1.0], c: o.nose ?? skin, l: at.head }); // нос
  for (const k of [-1, 1]) parts.push(B(k * head * .38, hy + head * .14, head * .87, head * .26, head * .26, head * .16, o.eye ?? 0x221a22, { l: at.head, ...(o.eyeGlow ? { glow: o.eyeGlow } : {}) }));
  return {
    parts, hy, sh, ax, head, hip, neck,
    H: (...a) => a.map(p => ({ ...p, l: at.head })), T: (...a) => a.map(p => ({ ...p, l: at.body })),
    R: (...a) => a.map(p => ({ ...p, l: at.arm(1) })), L: (...a) => a.map(p => ({ ...p, l: at.arm(-1) })),
    hand: [ax, sh - armLen - .02], leg: k => at.leg(k),
  };
}
// Три полоски на штанах и рукавах
const stripes = (h, c, hip, gap, leg) => [-1, 1].flatMap(k => [-1, 0, 1].flatMap(i => [
  B(k * (gap + leg / 2 + .008), hip / 2 + .06, i * .048, .015, hip * .9, .024, c, { l: h.leg(k) }),
  ...(k < 0 ? h.L : h.R)(B(k * (h.ax + .056), h.sh - .17, i * .034, .015, .32, .018, c))]));
const cap = (h, c, c2) => h.H({ g: cyl(h.head * 1.0, h.head * 1.12, .1, 8), p: [0, h.hy + h.head * .72, -.01], c }, { g: cyl(h.head * .3, h.head * .95, .08, 8), p: [0, h.hy + h.head * 1.05, -.01], c }, B(0, h.hy + h.head * .58, h.head * 1.12, h.head * 1.3, .035, h.head * .75, c2));
const bottle = (x, y, z, c, s = 1, r) => { // бутылка вдоль оси z, если r не задан
  const g1 = cyl(.055 * s, .055 * s, .22 * s, 7), g2 = cyl(.022 * s, .05 * s, .12 * s, 7);
  g1.translate(0, .11 * s, 0); g2.translate(0, .28 * s, 0);
  return [{ g: g1, p: [x, y, z], r: r || [H, 0, 0], c, glow: .15 }, { g: g2, p: [x, y, z], r: r || [H, 0, 0], c, glow: .15 }];
};

const UNITS = {
  gop_worker() {
    const h = human({ pants: BLACK, shirt: RED, shoe: WHITE });
    return [...h.parts, ...stripes(h, WHITE, .34, .11, .15), ...cap(h, BLACK, 0x1d1a22),
      ...h.T(B(0, .56, .19, .03, .36, .02, WHITE), B(0, .37, 0, .44, .05, .36, WHITE)),
      ...h.L(B(-h.ax, h.hand[1] - .04, .1, .13, .17, .06, 0xf2c14a), B(-h.ax, h.hand[1] + .06, .1, .11, .03, .05, 0x3a2a20)), // пакетик семечек
      ...h.H({ g: ball(.02, 0), p: [.05, h.hy - .1, .21], c: 0x3a2a20 })];
  },
  gop_melee() {
    const h = human({ hip: .36, gap: .14, leg: .18, th: .52, top: [.32, .24], head: .21, arm: .14, armLen: .4, pants: BLACK, shirt: BLACK, shoe: WHITE });
    return [...h.parts, ...stripes(h, WHITE, .36, .14, .18),
      ...h.H({ g: dome(.215, 8), p: [0, h.hy + .02, -.01], c: 0x9c7a62 }, B(0, h.hy + .1, .19, .26, .04, .04, 0x5a4030), B(0, h.hy - .12, .17, .16, .03, .04, 0x8a4a3a)),
      ...h.T({ g: ring(.17, .032, 12), p: [0, .84, .1], r: [1.1, 0, 0], c: GOLD, glow: .25 }, B(0, .68, .27, .1, .12, .03, GOLD, { glow: .25 }), B(0, .72, .235, .14, .28, .02, WHITE)),
      ...h.R({ g: cyl(.075, .035, .78, 8), p: [h.ax, h.hand[1], .42], r: [H, 0, 0], c: 0xd9a35c }, { g: cyl(.04, .04, .16, 7), p: [h.ax, h.hand[1], .06], r: [H, 0, 0], c: RED })];
  },
  gop_ranged() {
    const h = human({ hip: .46, gap: .09, leg: .11, th: .44, top: [.17, .16], head: .19, arm: .08, armLen: .42, pants: RED, shirt: WHITE, sleeve: RED, shoe: BLACK });
    return [...h.parts, ...stripes(h, WHITE, .46, .09, .11), ...cap(h, RED, 0x9c1820),
      ...h.T(B(0, .7, .13, .025, .36, .02, RED), B(0, .84, 0, .32, .08, .28, RED), ...seq(3, i => B(-.04 + i * .05, .62 + i * .09, -.2, .24, .085, .12, 0xb5502e, { r: [0, i * .3, 0] }))),
      ...h.R(B(h.ax, h.hand[1] - .02, .08, .14, .1, .26, 0xc4552f)), ...h.L(B(-h.ax, h.hand[1] - .02, .06, .13, .1, .22, 0xa9472a))];
  },
  goth_melee() { // Гот
    const h = human({ hip: .42, gap: .1, leg: .1, th: .42, top: [.16, .17], head: .2, arm: .075, armLen: .4, skin: PALE, pants: 0x25222e, shirt: 0x312c3d, shoe: 0x17151c, shoeS: 1.75 });
    return [...h.parts,
      ...h.H({ g: ball(.225), p: [0, h.hy + .06, -.05], c: 0x1b1822 }, B(.07, h.hy + .06, .19, .24, .2, .06, 0x1b1822, { r: [0, 0, .5] }), B(-.13, h.hy - .1, -.02, .08, .34, .16, 0x1b1822), B(.14, h.hy - .08, -.02, .08, .3, .16, 0x1b1822), { g: ring(.03, .01, 6, 3), p: [.03, h.hy - .1, .2], c: 0xc9ced6 }),
      ...h.T({ g: ring(.12, .018, 10, 3), p: [.13, .42, .13], r: [0, .4, 0], c: 0xc9ced6 }, { g: ring(.13, .02, 10, 4), p: [0, .8, .02], r: [H, 0, 0], c: 0x8a1f3a }, B(0, .64, .15, .13, .13, .02, WHITE), B(-.03, .65, .165, .03, .04, .01, BLACK), B(.03, .65, .165, .03, .04, .01, BLACK)),
      ...h.R(B(h.ax, h.hand[1] + .09, 0, .1, .04, .1, 0x8a1f3a)), ...[-1, 1].flatMap(k => [...(k < 0 ? h.L : h.R)({ g: cone(.04, .13, 4), p: [k * (h.ax + .02), h.sh + .07, 0], c: 0xc9ced6 }), B(k * .1, .2, .15, .13, .03, .04, 0xc9ced6, { l: h.leg(k) })])];
  },
  goth_worker() { // Альтушка
    const h = human({ hip: .44, gap: .1, leg: .11, th: .36, top: [.16, .14], head: .2, arm: .075, armLen: .36, skin: PALE, pants: 0x2a2434, shirt: 0x1f1b27, sleeve: 0x1f1b27, shoe: 0x17151c, shoeS: 1.7 });
    const pink = 0xff3fa4, vio = 0x9a4dff;
    return [...h.parts,
      ...[-1, 1].flatMap(k => [B(k * .1, .3, 0, .125, .03, .125, pink, { l: h.leg(k) }), B(k * .1, .37, 0, .125, .03, .125, pink, { l: h.leg(k) }), B(k * .1, .16, .14, .13, .03, .04, 0xc9ced6, { l: h.leg(k) })]),
      ...h.T({ g: cone(.33, .26, 9), p: [0, .5, 0], c: 0x7a1f4a }, { g: ring(.12, .02, 10, 4), p: [0, .79, 0], r: [H, 0, 0], c: 0xc9ced6 }, B(0, .7, .125, .12, .1, .02, pink)),
      ...[-1, 1].flatMap(k => (k < 0 ? h.L : h.R)(...seq(3, i => B(k * h.ax, h.sh - .06 - i * .11, 0, .088, .05, .088, pink)))),
      ...h.H({ g: ball(.222), p: [0, h.hy + .05, -.04], c: 0x1b1822 }, B(0, h.hy + .12, .17, .32, .09, .08, pink),
        ...[-1, 1].flatMap(k => [{ g: ball(.08, 0), p: [k * .22, h.hy + .16, -.04], c: vio }, { g: cone(.1, .46, 6), p: [k * .3, h.hy - .06, -.06], r: [Math.PI, 0, k * .3], c: k < 0 ? pink : vio }]))];
  },
  goth_ranged() {
    const h = human({ hip: .4, th: .5, top: [.15, .17], head: .2, arm: .08, armLen: .38, skin: PALE, shirt: 0x2a2038, sleeve: 0x3a2856, noLegs: true, eye: 0xc86bff, eyeGlow: .8 });
    const v = 0xb04dff;
    return [...h.parts,
      ...h.T({ g: cyl(.17, .42, .5, 9), p: [0, .27, 0], c: 0x241c30 }, { g: cyl(.425, .44, .06, 9), p: [0, .05, 0], c: v, glow: .35 }, { g: ring(.19, .025, 10, 4), p: [0, .5, 0], r: [H, 0, 0], c: GOLD }, { g: ball(.05, 0), p: [0, .74, .15], c: v, glow: 1 }),
      ...h.H({ g: ball(.225), p: [0, h.hy + .05, -.05], c: 0x2c1c44 }, B(0, h.hy - .26, -.13, .36, .56, .12, 0x2c1c44), { g: cyl(.4, .42, .04, 10), p: [0, h.hy + .2, -.02], c: 0x1f1828 }, { g: cone(.22, .5, 8), p: [0, h.hy + .44, -.06], r: [-.18, 0, 0], c: 0x1f1828 }, { g: ring(.21, .03, 10, 4), p: [0, h.hy + .25, -.02], r: [H, 0, 0], c: v, glow: .6 }),
      ...h.R(...seq(3, i => B(h.ax + (i - 1) * .07, h.hand[1] - .06, .1 + i * .012, .11, .17, .012, [0xfff2c4, 0xd9a6ff, 0xfff2c4][i], { r: [0, 0, (1 - i) * .4], glow: .45 }))), ...h.L({ g: ball(.09, 1), p: [-h.ax, h.hand[1] - .06, .06], c: v, glow: 1 })];
  },
  alco_worker() {
    const h = human({ hip: .32, gap: .12, leg: .16, th: .46, top: [.23, .29], head: .21, skin: RUDDY, nose: 0xe0503c, pants: 0x6a6358, shirt: 0x3f6b9c, shoe: 0x4b3b30 });
    return [...h.parts,
      ...h.H({ g: ball(.17), p: [0, h.hy - .13, .1], s: [1.1, 1, .7], c: 0x9a8f84 }, { g: cyl(.2, .235, .17, 8), p: [0, h.hy + .19, 0], c: 0x6b5a4a }, B(0, h.hy + .14, .2, .3, .13, .07, 0x8a7560), B(-.23, h.hy, -.01, .06, .22, .16, 0x8a7560, { r: [0, 0, -.35] }), B(.23, h.hy, -.01, .06, .22, .16, 0x8a7560, { r: [0, 0, .35] })),
      ...h.T(B(0, .56, .215, .03, .4, .02, 0xd9dde0), B(.12, .46, .22, .13, .12, .02, WOOD), { g: cyl(.3, .31, .07, 8), p: [0, .37, 0], s: [1, 1, .82], c: 0x33587f }),
      ...h.L({ g: ball(.17, 1), p: [-h.ax, h.hand[1] - .2, .02], s: [.85, 1, .6], c: 0xf1f3ee }, B(-h.ax, h.hand[1] - .03, .02, .1, .1, .03, 0xf1f3ee), B(-h.ax, h.hand[1] - .2, .125, .12, .1, .02, RED))];
  },
  alco_melee() {
    const h = human({ hip: .3, gap: .13, leg: .16, th: .5, top: [.24, .33], head: .22, arm: .11, skin: RUDDY, nose: 0xd83c30, pants: 0x4b5563, shirt: 0x5f9bd0, sleeve: 0x2f5480, shoe: 0x3a332e });
    return [...h.parts,
      ...h.T(...seq(4, i => ({ g: cyl(.255 + i * .024, .261 + i * .024, .035, 8), p: [0, .7 - i * .1, 0], s: [1, 1, .81], c: WHITE })), { g: ball(.09, 0), p: [0, .36, .22], c: RUDDY }, B(-.23, .56, .06, .1, .46, .34, 0x2f5480), B(.23, .56, .06, .1, .46, .34, 0x2f5480)),
      ...h.H({ g: ball(.2), p: [0, h.hy - .15, .09], s: [1.05, 1.15, .75], c: 0x5b3a26 }, ...[-1, 1].map(k => B(k * .2, h.hy + .03, -.04, .08, .16, .2, 0x5b3a26)), B(.05, h.hy + .21, 0, .05, .06, .1, 0x5b3a26)),
      ...h.R(...bottle(h.ax, h.hand[1], -.02, 0x3f9a4a, 1.45))];
  },
  alco_ranged() {
    const h = human({ hip: .4, gap: .1, leg: .13, th: .42, top: [.19, .2], head: .2, arm: .09, armLen: .38, skin: 0xe8ad8a, nose: 0xe0604a, pants: 0x3b4658, shirt: 0x2f5f94, shoe: 0x5a4636 });
    return [...h.parts,
      ...h.H({ g: ball(.17), p: [0, h.hy - .07, .06], s: [1.02, .8, .9], c: 0xa89284 }, { g: dome(.215, 8), p: [0, h.hy + .05, -.01], c: 0x8fd0ea }, { g: cyl(.22, .22, .07, 8), p: [0, h.hy + .08, -.01], c: 0x2f5f94 }, { g: ball(.06, 0), p: [0, h.hy + .28, -.01], c: WHITE }),
      ...h.T(B(0, .6, .155, .03, .36, .02, 0xd9dde0), B(-.02, .6, -.25, .34, .26, .2, 0x9a6b3e), ...seq(3, i => bottle(-.12 + i * .1, .68, -.25, [0x3f9a4a, 0x8a5a2a, 0x9fd8e8][i], .9, [0, 0, 0])), B(0, .66, 0, .07, .5, .34, 0x6b4a2e, { r: [0, 0, .6] })),
      ...h.R(...bottle(h.ax, h.hand[1], 0, 0x3f9a4a, 1.1)), ...h.L(...bottle(-h.ax, h.hand[1], 0, 0x9fd8e8, 1.1, [Math.PI, 0, 0]))];
  },
};

// --- местные ---
Object.assign(UNITS, {
  cop() {
    const navy = 0x27375c, h = human({ hip: .4, gap: .12, leg: .15, th: .5, top: [.27, .23], head: .2, arm: .115, armLen: .4, pants: 0x1d2944, shirt: navy, shoe: BLACK });
    return [...h.parts,
      ...h.H({ g: cyl(.21, .2, .09, 10), p: [0, h.hy + .14, -.01], c: 0xb3252d }, { g: cyl(.3, .22, .09, 10), p: [0, h.hy + .22, 0], c: 0x1d2944 }, B(0, h.hy + .1, .22, .28, .03, .14, BLACK), B(0, h.hy + .17, .21, .08, .08, .02, GOLD, { glow: .4 }), B(0, h.hy - .1, .18, .16, .04, .04, 0x4a3324)),
      ...h.T({ g: cyl(.25, .25, .07, 8), p: [0, .44, 0], s: [1, 1, .82], c: BLACK }, B(0, .44, .2, .09, .07, .02, GOLD), B(0, .72, .19, .05, .3, .02, BLACK), B(.13, .74, .2, .09, .08, .02, GOLD, { glow: .3 }), B(0, .72, -.215, .3, .1, .02, WHITE), { g: cyl(.256, .256, .05, 8), p: [0, .57, 0], s: [1, 1, .82], c: 0xd5dbe2, glow: .2 }),
      ...[-1, 1].flatMap(k => (k < 0 ? h.L : h.R)(B(k * h.ax, h.sh + .02, 0, .15, .04, .17, GOLD))),
      ...h.R({ g: cyl(.03, .035, .58, 7), p: [h.ax, h.hand[1], .26], r: [H, 0, 0], c: BLACK }, B(h.ax, h.hand[1] - .07, .1, .03, .12, .03, BLACK)),
      ...h.L(B(-h.ax, h.hand[1] - .05, .03, .07, .17, .05, 0x17181c), B(-h.ax, h.hand[1] - .02, .06, .05, .08, .01, 0x8fe0ff, { glow: .6 }))]; // телефон
  },
  // подмога: бронежилет, каска и пистолет
  swat() {
    const navy = 0x1f2c4a, h = human({ hip: .4, gap: .12, leg: .15, th: .5, top: [.27, .23], head: .2, arm: .115, armLen: .4, pants: 0x1a2136, shirt: navy, shoe: BLACK });
    return [...h.parts,
      ...h.H({ g: dome(.245, 10), p: [0, h.hy + .03, -.01], c: 0x22262f }, { g: cyl(.25, .25, .04, 10), p: [0, h.hy + .04, 0], c: 0x3f6fe0, glow: .3 }, B(0, h.hy - .07, .1, .3, .16, .24, 0x22262f)),
      ...h.T(B(0, .7, .02, .46, .38, .42, 0x2c313c), B(0, .76, .235, .34, .1, .02, WHITE, { glow: .3 }), B(0, .76, -.2, .38, .12, .02, WHITE, { glow: .3 }), ...[-.13, 0, .13].map(x => B(x, .58, .245, .09, .12, .05, 0x3a404d)), { g: cyl(.25, .25, .07, 8), p: [0, .44, 0], s: [1, 1, .82], c: BLACK }),
      ...h.R(B(h.ax, h.hand[1] - .12, .02, .055, .28, .07, 0x111216), B(h.ax, h.hand[1] - .02, .09, .05, .08, .14, 0x111216))]; // ствол смотрит вдоль руки: рука поднята — целится
  },
  builder() {
    const or = 0xff7a1f, h = human({ hip: .36, gap: .12, leg: .16, th: .48, top: [.26, .24], head: .2, arm: .11, armLen: .38, skin: 0xd99a70, pants: 0x3d4a5c, shirt: or, sleeve: 0x6a7686, shoe: 0x5a4030 });
    return [...h.parts,
      ...h.H({ g: dome(.24, 10), p: [0, h.hy + .06, -.01], c: 0xffd21f, glow: .1 }, { g: cyl(.27, .27, .03, 10), p: [0, h.hy + .07, .02], c: 0xffd21f }, B(0, h.hy + .2, -.01, .05, .17, .38, 0xe0b010), B(0, h.hy - .11, .17, .2, .07, .05, 0x55443a)),
      ...h.T({ g: cyl(.262, .262, .05, 8), p: [0, .5, 0], s: [1, 1, .82], c: 0xf3f6c0, glow: .4 }, { g: cyl(.266, .266, .05, 8), p: [0, .64, 0], s: [1, 1, .82], c: 0xf3f6c0, glow: .4 }),
      ...h.R({ g: cyl(.026, .026, .95, 6), p: [h.ax, h.hand[1], .2], r: [H, 0, 0], c: 0xa87444 }, B(h.ax, h.hand[1], .78, .24, .04, .3, 0x8f98a3), B(h.ax, h.hand[1], -.28, .16, .04, .04, 0xa87444))];
  },
  priest() {
    const robe = 0x2a2530, h = human({ hip: .38, th: .5, top: [.21, .27], head: .2, arm: .11, armLen: .38, skin: 0xeab48e, nose: 0xdd8068, shirt: robe, sleeve: robe, noLegs: true });
    return [...h.parts,
      ...h.T({ g: cyl(.27, .4, .44, 9), p: [0, .24, 0], c: robe }, { g: cyl(.405, .42, .05, 9), p: [0, .04, 0], c: GOLD }, { g: ball(.23, 1), p: [0, .5, .06], c: robe }, // пузо
        B(0, .42, .33, .13, .76, .03, GOLD, { r: [-.16, 0, 0] }), ...seq(3, i => B(0, .2 + i * .2, .375 - i * .03, .06, .06, .02, 0x9a2030, { r: [-.16, 0, 0] })),
        B(0, .68, .3, .05, .24, .04, 0xfff0b0, { glow: .5 }), B(0, .72, .3, .16, .05, .04, 0xfff0b0, { glow: .5 })),
      ...h.H({ g: ball(.17), p: [0, h.hy - .17, .1], s: [1, 1.35, .65], c: 0x6a4a34 }, { g: ball(.215), p: [0, h.hy + .02, -.05], c: 0x6a4a34 }, { g: cyl(.24, .2, .3, 10), p: [0, h.hy + .27, -.02], c: 0x1d1922 }, B(0, h.hy + .28, .2, .035, .15, .03, GOLD, { glow: .4 }), B(0, h.hy + .3, .2, .1, .035, .03, GOLD, { glow: .4 })),
      ...h.R({ g: cyl(.012, .012, .34, 4), p: [h.ax, h.hand[1] - .16, .05], c: GOLD }, { g: ball(.09, 1), p: [h.ax, h.hand[1] - .35, .05], c: GOLD, glow: .3 }, { g: cone(.05, .1, 6), p: [h.ax, h.hand[1] - .24, .05], c: GOLD }), // кадило
      ...h.L({ g: ball(.08, 1), p: [-h.ax, h.hand[1] - .08, .05], c: 0xffe27a, glow: 1 })];
  },
  granny() {
    const scarf = 0xc9363c, h = human({ hip: .26, gap: .1, leg: .1, th: .44, top: [.22, .27], head: .2, arm: .09, armLen: .34, skin: 0xe9b795, nose: 0xdc8a72, pants: 0x8a6b58, shirt: 0x6d4f7c, shoe: 0x4a4440, shoeS: 1.15 });
    return [...h.parts,
      ...h.T({ g: cyl(.26, .37, .36, 9), p: [0, .3, 0], c: 0x3f5a4c }, B(0, .38, .29, .32, .36, .04, 0xe9e2d2, { r: [-.12, 0, 0] }), ...seq(4, i => ({ g: ball(.035, 0), p: [-.1 + (i % 2) * .2, .3 + (i > 1 ? .16 : 0), .335 - (i > 1 ? .02 : 0)], c: scarf })), { g: cone(.3, .24, 8), p: [0, .66, -.02], c: 0x8c8378 }),
      ...h.H({ g: ball(.235), p: [0, h.hy + .05, -.06], c: scarf }, { g: cone(.13, .24, 4), p: [0, h.hy - .12, -.22], r: [-2.5, 0, 0], c: scarf }, { g: ball(.055, 0), p: [0, h.hy - .2, .13], c: scarf }, ...seq(5, i => ({ g: ball(.03, 0), p: [Math.cos(i * 1.25) * .2, h.hy + .17 + (i % 2) * .05, -.06 + Math.sin(i * 1.25) * .16], c: WHITE })), B(0, h.hy + .13, .15, .22, .05, .06, 0xd8d5d0), B(0, h.hy - .1, .19, .1, .045, .02, 0x6a2020)),
      ...h.R({ g: cyl(.025, .03, .7, 6), p: [h.ax, h.hand[1], .26], r: [H, 0, 0], c: 0x7a5232 }, B(h.ax, h.hand[1] + .05, -.09, .04, .14, .04, 0x7a5232))];
  },
});

// --- жители новых мест ---
for (const k in UNITS) if (/^(gop|goth|alco)_/.test(k)) { const make = UNITS[k]; UNITS[k] = () => { banded = true; try { return make(); } finally { banded = false; } }; }
const folk = o => human({ hip: .36, gap: .11, leg: .14, th: .46, top: [.23, .23], head: .2, arm: .1, armLen: .38, ...o });
Object.assign(UNITS, {
  guard() {
    const k = 0x3c4a34, h = folk({ hip: .36, top: [.25, .29], arm: .115, skin: 0xe2a884, nose: 0xd07a60, pants: 0x2f382c, shirt: k, shoe: BLACK });
    return [...h.parts, ...cap(h, 0x2c3328, 0x2c3328), ...h.H(B(0, h.hy - .08, .19, .2, .06, .05, 0x8a8580)),
      ...h.T({ g: ball(.23, 1), p: [0, .5, .06], c: k }, B(0, .7, -.215, .36, .12, .02, GOLD), B(.12, .7, .2, .1, .08, .02, GOLD, { glow: .3 }), { g: cyl(.29, .29, .06, 8), p: [0, .42, 0], s: [1, 1, .85], c: BLACK }),
      ...h.R({ g: cyl(.035, .035, .5, 7), p: [h.ax, h.hand[1], .22], r: [H, 0, 0], c: 0x26282c }, { g: cyl(.06, .04, .1, 8), p: [h.ax, h.hand[1], .48], r: [H, 0, 0], c: 0xfff0b8, glow: .9 })]; // фонарик
  },
  gadalka() {
    const sk = 0x8f2f5c, h = human({ hip: .38, th: .46, top: [.18, .22], head: .2, arm: .09, armLen: .36, skin: 0xe8b48e, nose: 0xd89a78, shirt: 0x5a3a8c, sleeve: 0x5a3a8c, noLegs: true });
    return [...h.parts,
      ...h.T({ g: cyl(.22, .42, .42, 10), p: [0, .23, 0], c: sk }, { g: cyl(.425, .44, .06, 10), p: [0, .05, 0], c: GOLD }, { g: cyl(.34, .36, .05, 10), p: [0, .2, 0], c: 0x2f8a80 }, { g: cone(.28, .26, 7), p: [0, .72, -.03], c: 0x2f8a80 }, ...seq(6, i => ({ g: ball(.028, 0), p: [Math.cos(i * .5 + .3) * .2, .74 - Math.sin(i * .5 + .3) * .1, .17], c: GOLD, glow: .4 }))),
      ...h.H({ g: ball(.225), p: [0, h.hy + .06, -.05], c: 0x3f2f78 }, { g: cyl(.226, .226, .06, 10), p: [0, h.hy + .12, -.03], r: [-.2, 0, 0], c: GOLD }, { g: cone(.12, .4, 5), p: [0, h.hy - .16, -.2], r: [Math.PI + .2, 0, 0], c: 0x3f2f78 }, ...[-1, 1].map(k => ({ g: ring(.05, .014, 8, 4), p: [k * .21, h.hy - .1, .02], c: GOLD, glow: .5 })), B(0, h.hy - .1, .19, .1, .035, .02, RED)),
      ...h.L({ g: ball(.11, 1), p: [-h.ax, h.hand[1] - .06, .08], c: 0xa080ff, glow: .7 }), ...h.R(...[-.3, 0, .3].map(a => B(h.ax + a * .2, h.hand[1] - .1, .06, .09, .15, .012, 0xfff0c0, { r: [0, 0, a], glow: .2 })))]; // шар и карты
  },
  fizruk() {
    const b = 0x2456a8, h = folk({ hip: .4, top: [.27, .22], arm: .11, armLen: .4, pants: b, shirt: b, skin: 0xe0a07a, nose: 0xd0705c });
    return [...h.parts, ...stripes(h, WHITE, .4, .11, .14), ...h.T(B(0, .82, .15, .2, .07, .06, WHITE), B(0, .62, .2, .02, .36, .02, WHITE), { g: ball(.04, 0), p: [0, .58, .23], c: GOLD, glow: .4 }, B(0, .68, -.2, .3, .12, .02, WHITE)),
      ...h.H({ g: dome(.21, 8), p: [0, h.hy + .04, -.02], c: 0x4a3a30 }, B(0, h.hy - .1, .19, .18, .05, .04, 0x4a3a30), B(0, h.hy + .1, .02, .41, .05, .4, RED)), ...h.L(B(-h.ax, h.hand[1] - .06, .06, .2, .28, .03, 0x6a4a34, { r: [.4, 0, 0] }))]; // классный журнал
  },
  fan() {
    const h = folk({ pants: 0x3a4a68, shirt: 0xe8e4da, sleeve: RED, skin: 0xe9ab88, nose: 0xe06a52 });
    return [...h.parts, ...h.T(...[.5, .64].map(y => ({ g: cyl(.236, .236, .07, 8), p: [0, y, 0], s: [1, 1, .82], c: RED })), { g: ring(.17, .06, 10, 5), p: [0, .82, 0], r: [H, 0, 0], c: RED }, ...seq(4, i => B(.12, .72 - i * .09, .22, .11, .09, .03, i % 2 ? RED : WHITE))),
      ...h.H({ g: dome(.225, 8), p: [0, h.hy + .04, -.01], c: RED }, { g: cyl(.23, .23, .06, 8), p: [0, h.hy + .05, -.01], c: WHITE }, { g: ball(.07, 0), p: [0, h.hy + .28, 0], c: WHITE }, B(0, h.hy - .09, .185, .14, .07, .03, 0x5a2020), ...[-1, 1].map(k => B(k * .12, h.hy - .03, .175, .05, .05, .02, RED))), // орёт
      ...h.R({ g: cyl(.05, .11, .26, 8), p: [h.ax, h.hand[1], .16], r: [-H, 0, 0], c: GOLD })]; // дудка
  },
  mechanic() {
    const b = 0x3d5468, h = folk({ pants: b, shirt: 0xb8b0a0, sleeve: 0xb8b0a0, skin: 0xd9a07c, shoe: BLACK });
    return [...h.parts, ...cap(h, 0x30404f, 0x30404f), ...h.H(B(.08, h.hy - .06, .19, .1, .04, .02, 0x3a3430), B(0, h.hy - .11, .18, .16, .05, .04, 0x5a463a)),
      ...h.T(B(0, .56, .14, .3, .34, .1, b), B(0, .55, -.14, .3, .4, .1, b), ...[-1, 1].map(k => B(k * .11, .78, 0, .05, .05, .42, b)), B(.05, .52, .2, .12, .09, .02, 0x2c2a28)),
      ...h.R(B(h.ax, h.hand[1], .2, .05, .05, .5, 0xb4bcc4), B(h.ax - .05, h.hand[1], .48, .05, .06, .13, 0xb4bcc4), B(h.ax + .05, h.hand[1], .48, .05, .06, .13, 0xb4bcc4))]; // ключ на семнадцать
  },
  loader() {
    const h = folk({ hip: .34, gap: .13, leg: .16, th: .5, top: [.3, .26], arm: .13, armLen: .4, pants: 0x4a4e58, shirt: 0x6f7a4a, sleeve: 0xd99a70, skin: 0xd99a70, nose: 0xd0604c, shoe: 0x4a3a30 });
    return [...h.parts, ...h.H({ g: dome(.215, 8), p: [0, h.hy + .04, -.02], c: 0x2f3a44 }, B(0, h.hy - .1, .17, .24, .1, .08, 0x6b5a4c)),
      ...h.T(B(0, .72, -.34, .62, .48, .34, 0xc8c0b4), ...[-.2, 0, .2].map(x => B(x, .72, -.34, .07, .49, .35, x ? 0x3f6fb0 : RED)), B(0, .72, -.34, .63, .06, .35, 0x3f6fb0)), ...[-1, 1].flatMap(k => (k < 0 ? h.L : h.R)(B(k * h.ax, h.hand[1] + .02, 0, .15, .1, .15, 0xd8c8a0)))]; // клетчатый баул
  },
  groom() {
    const s = 0x23242c, h = folk({ hip: .38, th: .46, pants: s, shirt: s, shoe: BLACK });
    return [...h.parts, ...h.T(B(0, .68, .175, .14, .3, .03, WHITE), B(0, .66, .195, .05, .26, .02, RED), B(-.14, .74, .2, .08, .08, .04, WHITE), B(0, .6, .02, .5, .1, .4, RED, { r: [0, 0, .75] })),
      ...h.H({ g: dome(.215, 8), p: [0, h.hy + .03, -.02], c: 0x3a2a22 }, B(.05, h.hy + .15, .14, .2, .07, .14, 0x3a2a22), B(0, h.hy - .1, .18, .12, .03, .03, 0xa04030)), ...h.R(...bottle(h.ax, h.hand[1], 0, 0x2f6a3a, 1.35))]; // лента через плечо и шампанское
  },
  bride() {
    const w = 0xfaf6f0, h = human({ hip: .38, th: .44, top: [.18, .16], head: .195, arm: .075, armLen: .36, skin: PALE, shirt: w, sleeve: w, noLegs: true });
    return [...h.parts, ...h.T({ g: cyl(.17, .48, .4, 11), p: [0, .22, 0], c: w }, { g: cyl(.49, .5, .05, 11), p: [0, .03, 0], c: 0xe6dcd4 }, { g: cyl(.38, .4, .04, 11), p: [0, .16, 0], c: 0xe6dcd4 }, { g: cyl(.175, .175, .05, 8), p: [0, .44, 0], c: 0xffb8cc }),
      ...h.H({ g: ball(.215), p: [0, h.hy + .05, -.05], c: 0xe8c070 }, { g: cone(.26, .62, 7), p: [0, h.hy - .06, -.17], s: [1, 1, .45], c: w }, { g: ring(.13, .03, 9, 4), p: [0, h.hy + .2, -.02], r: [H, 0, 0], c: GOLD, glow: .3 }, B(0, h.hy - .09, .18, .09, .035, .02, RED)),
      ...h.R({ g: cone(.07, .2, 6), p: [h.ax, h.hand[1], .1], r: [-H, 0, 0], c: 0x4f8a3f }, ...seq(6, i => ({ g: ball(.065, 0), p: [h.ax + Math.cos(i * 1.05) * .08, h.hand[1] + Math.sin(i * 1.05) * .08, .22], c: [0xff5f8a, WHITE, RED][i % 3] })))];
  },
  seller() {
    const h = human({ hip: .28, gap: .1, leg: .12, th: .48, top: [.25, .32], head: .2, arm: .11, armLen: .36, skin: 0xefb592, nose: 0xe08a74, pants: 0x55606a, shirt: 0x3f86a4, shoe: 0x6a4a44 });
    return [...h.parts, ...h.T({ g: ball(.27, 1), p: [0, .56, .05], c: 0x3f86a4 }, B(0, .44, .31, .36, .44, .03, WHITE, { r: [-.05, 0, 0] }), B(0, .36, .335, .22, .12, .02, 0xd9d2c4)),
      ...h.H({ g: ball(.23), p: [0, h.hy + .07, -.05], c: 0xc8553a }, ...seq(6, i => ({ g: ball(.09, 0), p: [Math.cos(i * 1.05) * .19, h.hy + .16, -.04 + Math.sin(i * 1.05) * .16], c: 0xc8553a })), B(0, h.hy + .27, .04, .24, .1, .14, WHITE), B(0, h.hy - .1, .19, .1, .045, .02, RED), ...[-1, 1].map(k => B(k * .08, h.hy + .1, .19, .1, .03, .02, 0x4a90c8))),
      ...h.R({ g: cyl(.09, .1, .1, 8), p: [h.ax, h.hand[1] - .02, .06], c: 0x3c4046 }, { g: ring(.05, .015, 7, 4), p: [h.ax, h.hand[1] + .07, .06], c: 0x3c4046 })]; // гиря
  },
  railman() {
    const or = 0xf08a1c, h = folk({ pants: 0x39404c, shirt: or, sleeve: 0x4a5260, skin: 0xd99a74, nose: 0xd0644c, shoe: BLACK });
    return [...h.parts, ...h.T(...[.48, .64].map(y => ({ g: cyl(.24, .24, .05, 8), p: [0, y, 0], s: [1, 1, .82], c: 0xf3f6c0, glow: .35 })), B(-.22, .4, .05, .08, .12, .1, 0xff4a30, { glow: .7 })), ...cap(h, 0x2f3a55, 0x20283c), ...h.H({ g: ball(.15), p: [0, h.hy - .12, .07], s: [1.1, .8, .8], c: 0x9a948c }),
      ...h.R({ g: cyl(.022, .022, .9, 6), p: [h.ax, h.hand[1], .24], r: [H, 0, 0], c: WOOD }, B(h.ax, h.hand[1], .68, .07, .26, .07, 0x6a727a))]; // молоток на длинной ручке
  },
  // Пьяный у бара: растянутый свитер, плащ нараспашку, галстук на голове, в руке бутылка
  drunk() {
    const coat = 0x8a7a55, h = folk({ hip: .36, gap: .13, th: .5, top: [.23, .27], skin: 0xe89a7c, nose: 0xe0302a, pants: 0x4a4038, shirt: 0x7a2f3c, sleeve: coat, shoe: 0x2f2a28 });
    return [...h.parts, ...h.T(...[-1, 1].map(k => B(k * .2, .54, .03, .17, .66, .44, coat, { r: [0, 0, k * .07] })), B(0, .54, -.2, .48, .66, .06, coat), B(-.1, .8, .2, .12, .16, .04, 0x6f6244, { r: [0, 0, .5] }), B(.1, .8, .2, .12, .16, .04, 0x6f6244, { r: [0, 0, -.5] }), B(.06, .5, .235, .1, .07, .02, 0xd8c8a0)),
      ...h.H({ g: dome(.212, 8), p: [0, h.hy + .05, -.03], c: 0x5a5048 }, ...seq(5, i => B(-.14 + i * .07, h.hy + .24, -.04, .035, .13, .05, 0x5a5048, { r: [0, 0, (2 - i) * .35] })), { g: cyl(.216, .216, .06, 10), p: [0, h.hy + .1, 0], c: 0x2f6fd0 }, B(.2, h.hy - .03, .08, .07, .28, .03, 0x2f6fd0, { r: [0, 0, .25] }), // галстук на лбу
        B(0, h.hy - .12, .17, .2, .08, .06, 0x6f645a), ...[-1, 1].map(k => ({ g: ball(.05, 0), p: [k * .13, h.hy - .05, .155], c: 0xe8604c }))),
      ...h.R(...bottle(h.ax, h.hand[1], -.02, 0x9fd8e8, 1.35))];
  },
  // друзья из бара: один в майке и с табуреткой
  pal() {
    const h = folk({ hip: .33, gap: .13, leg: .16, th: .52, top: [.28, .32], arm: .12, armLen: .4, skin: 0xe6a684, sleeve: 0xe6a684, nose: 0xd8503c, pants: 0x35507a, shirt: 0xe4e0d2, shoe: 0x7a4a34 }), x = h.ax, y = h.hand[1];
    return [...h.parts, ...h.T(...[-1, 1].map(k => B(k * .13, .8, 0, .07, .05, .46, 0xe4e0d2)), { g: ball(.23, 1), p: [0, .5, .1], c: 0xe4e0d2 }, B(.06, .58, .32, .09, .07, .02, 0xb89a5a)),
      ...h.H(B(0, h.hy - .09, .19, .26, .07, .06, 0x4a3426), ...[-1, 1].map(k => B(k * .19, h.hy + .04, -.03, .06, .14, .22, 0x4a3426)), B(0, h.hy + .06, -.17, .3, .16, .08, 0x4a3426)),
      ...h.R(B(x, y, .58, .36, .34, .06, 0xa8703c), ...[[-.13, -.12], [.13, -.12], [-.13, .12], [.13, .12]].map(([a, b]) => B(x + a, y + b, .32, .045, .045, .5, 0x7f5229)))]; // держит за ножку
  },
  // другой в ушанке и кожанке, с кружкой и битой бутылкой
  pal2() {
    const j = 0x3a2a26, h = folk({ hip: .36, gap: .12, leg: .15, th: .48, top: [.28, .24], arm: .12, skin: 0xe09a78, nose: 0xd84a38, pants: 0x55524c, shirt: j, shoe: BLACK });
    return [...h.parts, ...h.T(B(0, .62, .2, .13, .4, .03, 0xc8a23a), ...[-1, 1].map(k => B(k * .09, .74, .215, .06, .2, .03, 0x5a423a, { r: [0, 0, k * .35] }))),
      ...h.H({ g: cyl(.21, .235, .18, 9), p: [0, h.hy + .17, -.01], c: 0x5f564e }, B(0, h.hy + .17, .2, .3, .14, .06, 0x8a7f72), ...[-1, 1].map(k => B(k * .27, h.hy + .1, -.01, .2, .06, .14, 0x8a7f72, { r: [0, 0, k * -.35] })), B(0, h.hy - .1, .185, .22, .05, .05, 0x6a4a34)),
      ...h.L({ g: cyl(.085, .075, .2, 9), p: [-h.ax, h.hand[1] + .02, .1], c: 0xf0a828, glow: .25 }, { g: cyl(.09, .088, .05, 9), p: [-h.ax, h.hand[1] + .14, .1], c: WHITE }, { g: ring(.055, .016, 8, 4), p: [-h.ax - .1, h.hand[1] + .02, .1], c: 0xf5d79a }),
      ...h.R(...bottle(h.ax, h.hand[1], -.02, 0x3f9a4a, 1.3))];
  },
  // Бобик: белый УАЗ с синей полосой и мигалкой. Огни мигалки зажигает render.js
  bobik() {
    const w = 0xf2f3f1, b = 0x1f49d0, g = 0x39454f, d = 0x25262b, X = [-1, 1], wh = (x, z) => [{ g: cyl(.215, .215, .15, 11), p: [x, .215, z], r: [0, 0, H], c: 0x202024 }, { g: cyl(.1, .1, .16, 8), p: [x, .215, z], r: [0, 0, H], c: 0x8f959c }];
    return [B(0, .47, -.22, .84, .4, 1.36, w), B(0, .46, .72, .8, .34, .6, w), { g: cyl(.4, .4, .56, 10), p: [0, .54, .72], r: [H, 0, 0], s: [.98, 1, .3], c: w }, // кузов и капот
      B(0, .55, -.22, .855, .1, 1.37, b), ...X.map(x => B(x * .398, .55, .72, .02, .1, .58, b)), ...X.map(x => B(x * .43, .55, .02, .008, .055, .4, WHITE, { glow: .3 })), // полоса с надписью
      B(0, .82, -.24, .78, .32, 1.26, w), B(0, .83, -.24, .795, .2, 1.1, g), B(0, .83, -.24, .64, .22, 1.275, g), ...[-.56, -.24, .08].map(z => B(0, .82, z, .81, .3, .06, w)), B(0, 1, -.24, .84, .06, 1.34, w), // окна, стойки, крыша
      B(0, 1.05, .1, .62, .035, .15, 0x9aa0a8), ...X.map(x => B(x * .2, 1.11, .1, .2, .1, .15, 0x2f6bff, { glow: .7 })), B(0, 1.11, .1, .16, .08, .14, WHITE, { glow: .3 }), // мигалка
      ...X.flatMap(x => [.66, -.6].flatMap(z => [...wh(x * .4, z), B(x * .43, .42, z, .06, .06, .54, w)])),
      B(0, .46, 1.02, .5, .16, .03, 0x8d9298), ...X.map(x => ({ g: cyl(.095, .095, .05, 10), p: [x * .3, .5, 1.03], r: [H, 0, 0], c: 0xfff3c4, glow: .9 })), B(0, .25, 1.09, .86, .1, .08, d), B(0, .25, -.95, .86, .1, .08, d), B(0, .26, 1.135, .26, .07, .01, WHITE),
      ...X.map(x => B(x * .35, .44, -.905, .09, .14, .02, 0xff3a2a, { glow: .5 })), { g: cyl(.2, .2, .1, 11), p: [.1, .6, -.95], r: [H, 0, 0], c: 0x202024 }, ...X.map(x => B(x * .46, .76, .34, .09, .1, .04, d))]; // фары, бамперы, запаска, зеркала
  },
  // Дед в «Запорожце»: горбатый кузов, на крыше рассада и лопата. Машина смотрит вдоль оси z
  ded() {
    const c = 0xd8863a, g = 0x9fc8d8, wh = (x, z) => ({ g: cyl(.17, .17, .1, 9), p: [x, .17, z], r: [0, 0, H], c: 0x26242c });
    return [B(0, .34, 0, .76, .3, 1.7, c), { g: ball(.42, 1), p: [0, .42, .52], s: [.9, .55, .85], c }, { g: ball(.42, 1), p: [0, .44, -.58], s: [.9, .6, .75], c }, B(0, .66, -.05, .66, .32, .84, c), B(0, .67, -.05, .69, .2, .7, g), B(0, .67, -.05, .54, .2, .87, g), B(0, .84, -.05, .68, .05, .88, 0xc0722c),
      ...[[-.36, .5], [.36, .5], [-.36, -.52], [.36, -.52]].map(q => wh(...q)), ...[-.24, .24].map(x => ({ g: cyl(.085, .085, .06, 9), p: [x, .42, .88], r: [H, 0, 0], c: 0xfff0b8, glow: .9 })), ...[-.28, .28].map(x => B(x, .42, -.89, .1, .08, .03, 0xff3a2a, { glow: .6 })), ...[.92, -.93].map(z => B(0, .24, z, .8, .07, .05, 0xc9ced6)), B(0, .3, .93, .3, .08, .02, WHITE),
      ...[-.44, -.4].map(x => B(x, .5, -.35, .03, .16, .24, 0x4a2f24)), // жабры
      { g: ball(.13), p: [-.14, .72, .1], c: SKIN }, { g: cyl(.15, .15, .05, 8), p: [-.14, .82, .1], c: 0x5a5040 }, B(-.14, .68, .22, .1, .05, .04, WHITE),
      B(0, .91, -.05, .6, .04, .72, 0x6a5a48), B(.12, .97, -.15, .28, .1, .3, WOOD), ...seq(5, i => ({ g: cone(.06, .2, 4), p: [.03 + (i % 3) * .09, 1.1, -.24 + (i % 2) * .16], c: 0x5fae3e })), { g: cyl(.02, .02, 1.1, 5), p: [-.18, .96, 0], r: [H, 0, 0], c: WOOD }, B(-.18, .96, .6, .16, .03, .2, STEEL)];
  },
});

// --- здания ---
const CONC = 0xb9b3a6, CONC2 = 0x99948a, RUST = 0x9c5a34, WOOD = 0xa87444, STEEL = 0x8f98a3;
const pad = (s, c = CONC2) => [B(0, .04, 0, s - .06, .1, s - .06, c), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => B(x * (s / 2 - .14), .14, z * (s / 2 - .14), .22, .26, .22, 0, { team: 1 }))];
const flag = (x, y, z) => [{ g: cyl(.025, .03, 1.1, 5), p: [x, y + .55, z], c: STEEL }, B(x + .28, y + .92, z, .52, .32, .03, 0, { team: 1 })];
const tyre = (x, y, z, r = .24, flat = true) => ({ g: ring(r * .72, r * .34, 10), p: [x, y, z], r: flat ? [H, 0, 0] : [0, 0, 0], c: 0x33313a });
const gable = (w, h, d, y, c, z = 0) => { // двускатная крыша
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2); return { g, p: [0, y, z], c };
};
// Бетонный забор ПО-2: ряды гранёных «пирамидок» с двух сторон панели
const facets = (len, y0, y1, cols, rows, z, c) => [-1, 1].flatMap(k => seq(rows, j => seq(cols, i => {
  const w = len / cols, h = (y1 - y0) / rows, g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true);
  g.rotateY(Math.PI / 4); g.rotateX(k * H); g.scale(w, h, .11);
  return { g, p: [-len / 2 + (i + .5) * w, y0 + (j + .5) * h, k * (z + .055)], c };
})));
const star = (r, t, c, glow, p, rot) => seq(5, i => { const a = i * 4 * Math.PI / 5 + H, b = (i + 1) * 4 * Math.PI / 5 + H, x = (Math.cos(a) + Math.cos(b)) / 2 * r, y = (Math.sin(a) + Math.sin(b)) / 2 * r; return { g: (() => { const g = box(r * 1.9, t, t); g.rotateZ(Math.atan2(Math.sin(b) - Math.sin(a), Math.cos(b) - Math.cos(a))); g.translate(x, y, 0); return g; })(), p, r: rot, c, glow }; });

const HOUSES = {
  // ГОПНИКИ: гараж с облезлой краской, покрышками и инструментом
  gop_base: () => [...pad(3),
    B(0, .82, -.2, 2.3, 1.5, 1.95, 0xb23a32), gable(2.5, .42, 2.15, 1.56, 0x7d7f86, -.2),
    ...seq(5, i => B(-1.16, .8, -1.0 + i * .4, .04, 1.4, .07, 0x8c2c28)), ...seq(5, i => B(1.16, .8, -1.0 + i * .4, .04, 1.4, .07, 0x8c2c28)),
    B(-.44, .74, .8, .84, 1.24, .07, 0xd9d2c4), B(.44, .74, .82, .84, 1.24, .07, 0xd9d2c4, { r: [0, .1, 0] }),
    ...[[-.6, .5, .3, .24], [.5, .9, .26, .3], [-.3, 1.15, .3, .14], [.62, .35, .26, .16], [-.7, .95, .16, .2]].map(([x, y, w, h]) => B(x, y, .86, w, h, .04, RUST)),
    B(.02, .75, .9, .1, .16, .06, GOLD, { glow: .2 }),
    tyre(-1.12, .2, 1.1, .27), tyre(-1.12, .38, 1.1, .27), tyre(-1.12, .56, 1.1, .25), tyre(1.2, .32, .86, .28, false),
    B(.66, .2, 1.2, .5, .22, .26, RED), B(.66, .35, 1.2, .3, .05, .05, BLACK), B(.2, .14, 1.26, .44, .05, .07, STEEL, { r: [0, .5, 0] }),
    B(.75, 2.0, -.5, .24, .36, .24, RUST), ...flag(-.9, 1.6, -.9)],
  // Ларёк: полосатый навес, окошко и огромная пачка сигарет на крыше
  gop_eco: () => [...pad(3),
    B(0, .85, -.2, 1.95, 1.5, 1.7, 0xe9e4da), B(0, .28, -.2, 2.0, .42, 1.75, RED), B(0, 1.63, -.2, 2.25, .12, 2.0, BLACK),
    B(0, .98, .67, 1.5, .66, .05, 0x57c3e8, { glow: .25 }), B(0, .9, .7, .42, .42, .05, 0xffe08a, { glow: .7 }), B(0, .66, .82, .7, .06, .26, CONC),
    ...seq(7, i => B(-.96 + i * .32, 1.42, .92, .32, .05, .62, i % 2 ? WHITE : RED, { r: [.38, 0, 0] })),
    ...seq(5, i => B(-.62 + (i > 1 ? i + 1.2 : i) * .24, .86, .7, .15, .2, .05, [RED, 0x2f66c4, GOLD, WHITE, RED][i])),
    B(0, 2.1, -.45, .78, .92, .42, WHITE), B(0, 2.0, -.45, .8, .42, .44, RED), B(0, 2.62, -.45, .8, .2, .44, 0xe8c25a),
    ...seq(4, i => [{ g: cyl(.055, .055, .4, 7), p: [-.25 + i * .17, 2.8 + (i % 2) * .1, -.45], c: WHITE }, { g: cyl(.058, .058, .12, 7), p: [-.25 + i * .17, 3.03 + (i % 2) * .1, -.45], c: 0xff8a2c, glow: .4 }]),
    { g: cyl(.13, .1, .32, 8), p: [1.15, .26, .8], c: STEEL }, ...seq(4, i => B(-1.0 + i * .17, .11, 1.1 + (i % 2) * .16, .12, .03, .03, WHITE, { r: [0, i, 0] })), ...flag(.85, 1.65, -.95)],
  // Качалка: подвал с гигантской штангой на крыше
  gop_army: () => [...pad(4),
    B(0, .75, -.5, 3.3, 1.35, 2.3, 0x9a5a44), ...seq(4, i => B(0, .3 + i * .33, -.5, 3.34, .03, 2.34, 0x7d4636)), B(0, 1.48, -.5, 3.5, .14, 2.5, BLACK),
    B(0, .66, .7, .8, 1.1, .08, BLACK), B(0, .66, .75, .62, .95, .06, 0x5a5f68), B(0, 1.28, .85, 1.1, .08, .45, RED),
    ...[-1.1, 1.1].flatMap(x => [B(x, .55, .68, .7, .3, .06, 0xffd27a, { glow: .5 }), ...seq(3, i => B(x - .2 + i * .2, .55, .73, .03, .3, .03, BLACK))]),
    B(-1.1, 1.05, .69, .36, .44, .04, GOLD), B(-1.1, 1.07, .72, .14, .26, .03, 0xb5502e), B(1.1, 1.05, .69, .36, .44, .04, WHITE), B(1.1, 1.07, .72, .2, .2, .03, RED),
    { g: cyl(.07, .07, 3.5, 8), p: [0, 2.15, -.5], r: [0, 0, H], c: STEEL },
    ...[-1, 1].flatMap(k => [[1.05, .62], [1.24, .62], [1.42, .46]].map(([x, r], i) => ({ g: cyl(r, r, .15, 14), p: [k * x, 2.15, -.5], r: [0, 0, H], c: i === 1 ? RED : 0x3a3843 }))),
    B(-.5, 1.75, -.5, .2, .55, .5, RUST), B(.5, 1.75, -.5, .2, .55, .5, RUST),
    B(-1.1, .3, 1.35, .32, .1, .95, RED), ...[1.0, 1.7].flatMap(z => [B(-1.24, .2, z, .05, .25, .05, RUST), B(-.96, .2, z, .05, .25, .05, RUST)]), B(-1.38, .45, 1.05, .05, .75, .05, RUST), B(-.82, .45, 1.05, .05, .75, .05, RUST),
    { g: cyl(.03, .03, 1.3, 6), p: [-1.1, .84, 1.08], r: [0, 0, H], c: STEEL }, ...[-1.62, -.58].map(x => ({ g: cyl(.24, .24, .09, 10), p: [x, .84, 1.08], r: [0, 0, H], c: 0x3a3843 })),
    ...[[.75, 1.4], [1.3, 1.6]].flatMap(([x, z]) => [{ g: cyl(.03, .03, .36, 6), p: [x, .2, z], r: [0, 0, H], c: STEEL }, ...[-.16, .16].map(d => ({ g: cyl(.12, .12, .1, 8), p: [x + d, .2, z], r: [0, 0, H], c: 0x3a3843 }))]), ...flag(1.4, 1.5, -1.4)],
  // ГОТЫ: клуб с неоном, шпилями и колонками
  goth_base: () => { const v = 0xb04dff, k = 0x2c2638; return [...pad(3, 0x5b5566),
    B(0, .8, -.2, 2.2, 1.45, 1.9, k), B(0, 1.6, -.2, 2.36, .16, 2.06, 0x1d1926), ...[[1, .75], [-1, .75], [1, -1.12], [-1, -1.12]].flatMap(([x, z]) => [B(x * 1.05, 1.0, z, .28, 1.9, .28, 0x3a3249), { g: cone(.25, .72, 4), p: [x * 1.05, 2.3, z], r: [0, Math.PI / 4, 0], c: 0x5a2a7a }]),
    { g: cone(.72, 1.0, 4), p: [0, 2.16, -.3], r: [0, Math.PI / 4, 0], c: 0x46255f }, { g: ball(.1, 0), p: [0, 2.72, -.3], c: v, glow: 1 },
    B(0, .6, .78, .66, .95, .08, 0x14111a), { g: cone(.46, .42, 4), p: [0, 1.25, .76], r: [0, Math.PI / 4, 0], s: [1, 1, .3], c: 0x14111a },
    ...[-.4, .4].map(x => B(x, .62, .82, .05, 1.0, .05, v, { glow: 1 })), B(-.2, 1.3, .83, .55, .05, .05, v, { glow: 1, r: [0, 0, .85] }), B(.2, 1.3, .83, .55, .05, .05, v, { glow: 1, r: [0, 0, -.85] }),
    B(0, 1.6, .85, 2.0, .05, .05, 0xff3f8f, { glow: .9 }), B(1.12, 1.1, -.2, .04, .06, 1.7, v, { glow: .9 }), B(-1.12, 1.1, -.2, .04, .06, 1.7, v, { glow: .9 }),
    ...[-1, 1].flatMap(s => [B(s * .92, .48, 1.12, .44, .78, .36, 0x14111a), { g: cyl(.16, .1, .06, 10), p: [s * .92, .33, 1.3], r: [H, 0, 0], c: 0x7d7a88 }, { g: cyl(.1, .06, .06, 10), p: [s * .92, .66, 1.3], r: [H, 0, 0], c: v, glow: .6 }]), ...flag(.6, 1.65, -.95)]; },
  // Палатка с Ягуаром: шатёр, холодильник и банка-великан
  goth_eco: () => { const v = 0xb04dff, k = 0x2c2638; return [...pad(3, 0x5b5566),
    B(0, .5, .75, 1.9, .75, .4, k), B(0, .9, .75, 2.05, .07, .55, 0x7a3aa8), B(0, .5, .97, 1.5, .3, .03, v, { glow: .6 }), B(0, .75, -.75, 2.0, 1.3, .3, 0x3a3249),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => B(x * 1.1, .85, z * .95 - .1, .06, 1.6, .06, STEEL)),
    ...seq(8, i => { const g = new THREE.ConeGeometry(1.42, .7, 8, 1, false, i * Math.PI / 4, Math.PI / 4); return { g, p: [0, 2.0, -.45], c: i % 2 ? 0x8a3fd0 : 0x221d2c }; }),
    { g: cyl(.36, .36, 1.05, 12), p: [0, 2.75, -.45], c: 0x17141e }, { g: cyl(.37, .37, .36, 12), p: [0, 2.75, -.45], c: v, glow: .55 }, { g: cyl(.37, .37, .08, 12), p: [0, 3.02, -.45], c: GOLD, glow: .3 }, { g: cyl(.28, .36, .1, 12), p: [0, 3.32, -.45], c: 0xd5d9de }, { g: cyl(.36, .28, .1, 12), p: [0, 2.2, -.45], c: 0xd5d9de },
    B(.85, .75, -.4, .55, 1.3, .5, 0xe7e9ee), B(.85, .8, -.14, .42, 1.0, .04, 0x7fe0ff, { glow: .5 }), ...seq(6, i => ({ g: cyl(.05, .05, .15, 7), p: [.72 + (i % 3) * .13, .55 + (i > 2 ? .4 : 0), -.09], c: i % 2 ? v : BLACK })),
    ...seq(4, i => ({ g: cyl(.065, .065, .19, 8), p: [-.7 + i * .22, 1.03, .8], c: i % 2 ? v : 0x17141e, glow: i % 2 ? .4 : 0 })), { g: cyl(.065, .065, .19, 8), p: [-1.1, .16, 1.1], r: [H, 0, .7], c: v }, ...flag(-1.1, 1.5, -1.1)]; },
  // Алтарь: ступени, свечи, череп, карты Таро и пентаграмма
  goth_army: () => { const v = 0xb04dff, k = 0x3a3249, r = 0xe0243f; return [...pad(4, 0x5b5566),
    { g: cyl(1.65, 1.8, .2, 8), p: [0, .16, 0], c: 0x4a4259 }, { g: cyl(1.3, 1.5, .18, 8), p: [0, .34, 0], c: k }, { g: ring(1.12, .035, 24, 4), p: [0, .46, 0], r: [H, 0, 0], c: r, glow: 1 }, ...star(1.1, .045, r, 1, [0, .45, 0], [-H, 0, 0]),
    ...seq(5, i => { const a = Math.PI + i * Math.PI / 4, x = Math.cos(a) * 1.5, z = Math.sin(a) * 1.4 - .05; return [{ g: cyl(.15, .2, 2.0, 6), p: [x, 1.25, z], c: k }, { g: cone(.24, .7, 6), p: [x, 2.6, z], c: 0x5a2a7a }, { g: ball(.07, 0), p: [x, 3.0, z], c: v, glow: 1 }]; }),
    B(0, .72, -.1, 1.15, .55, .65, 0x231e2d), B(0, 1.02, -.1, 1.35, .1, .8, 0x7a1f33),
    { g: ball(.3), p: [0, 1.4, -.1], s: [1, 1, 1.05], c: 0xf0e8d6 }, B(0, 1.16, .08, .3, .2, .26, 0xf0e8d6), ...[-.11, .11].map(x => ({ g: ball(.075, 0), p: [x, 1.4, .19], c: r, glow: 1 })), ...[-.09, 0, .09].map(x => B(x, 1.12, .22, .02, .1, .02, 0x231e2d)),
    ...[[-.5, 1.07, .14], [.5, 1.07, .14], [-1.15, .43, .65], [1.15, .43, .65], [-.6, .43, 1.15], [.6, .43, 1.15]].flatMap(([x, y, z], i) => [{ g: cyl(.07, .08, .26 + i % 3 * .08, 7), p: [x, y + .14, z], c: 0xf4e9d0 }, { g: cone(.05, .16, 5), p: [x, y + .38 + i % 3 * .04, z], c: 0xffb03a, glow: 1 }]),
    ...[-1, 0, 1].flatMap(i => [B(i * .72, 2.15 + (i ? 0 : .3), -.75, .46, .75, .04, 0xfff0c0, { glow: .25, r: [0, -i * .35, -i * .16] }), B(i * .72, 2.15 + (i ? 0 : .3), -.72, .36, .62, .04, [0xc23a2a, 0x3f2a6a, 0x2a4fa0][i + 1], { glow: .3, r: [0, -i * .35, -i * .16] }), { g: ball(.09, 0), p: [i * .72, 2.15 + (i ? 0 : .3), -.67], c: GOLD, glow: .8 }]), ...flag(1.6, .2, -1.6)]; },
  // АЛКОГОЛИКИ: бетонная остановка с мозаикой
  alco_base: () => [...pad(3),
    B(0, .85, -.85, 2.5, 1.55, .18, 0xc9c4b6), B(-1.2, .85, -.35, .16, 1.55, 1.1, CONC), B(1.2, .85, -.35, .16, 1.55, 1.1, CONC),
    ...seq(24, i => B(-1.0 + (i % 8) * .285, .72 + Math.floor(i / 8) * .3, -.74, .26, .27, .04, [0x3f86c4, 0x7cc0e4, 0xf1f3ee, 0x2f5f94, 0xe8b13a][(i * 7 + Math.floor(i / 8) * 3) % 5])),
    B(0, 1.75, -.2, 2.8, .16, 1.7, 0x5f9bd0, { r: [-.12, 0, 0] }), B(0, 1.71, .65, 2.84, .2, .08, WHITE, { r: [-.12, 0, 0] }),
    B(0, .42, -.45, 1.9, .08, .38, WOOD), ...[-.75, .75].map(x => B(x, .24, -.45, .12, .32, .34, CONC2)),
    { g: cyl(.035, .035, 1.9, 6), p: [1.22, 1.0, 1.05], c: STEEL }, B(1.22, 1.95, 1.05, .5, .42, .05, GOLD), B(1.22, 1.97, 1.085, .3, .2, .03, 0x2f5f94), B(1.22, 1.35, 1.05, .32, .4, .04, WHITE), ...seq(4, i => B(1.22, 1.48 - i * .08, 1.08, .24, .025, .01, BLACK)),
    { g: cyl(.17, .13, .42, 8), p: [-1.15, .3, .75], c: 0x55707d }, { g: ball(.14, 0), p: [-1.15, .52, .75], c: WHITE }, ...bottle(-.6, .14, .85, 0x3f9a4a, 1.2, [H, 0, .8]), ...bottle(.1, .1, 1.05, 0x9fd8e8, 1.2, [0, 0, 0]), ...bottle(-.35, .47, -.4, 0x8a5a2a, 1.2, [0, 0, 0]), B(.55, .11, .9, .5, .02, .36, 0xd8d2bd, { r: [0, .5, 0] }), ...flag(-1.05, 1.8, -.7)],
  // Разливнушка: кружка-великан на крыше и кеги
  alco_eco: () => [...pad(3),
    B(0, .8, -.25, 2.2, 1.4, 1.7, 0x6f9fc4), ...seq(6, i => B(0, .3 + i * .22, -.25, 2.23, .03, 1.73, 0x5a87aa)), B(0, 1.56, -.25, 2.4, .13, 1.95, 0x35566f),
    B(-.6, .7, .62, .56, 1.1, .06, 0x3b4658), B(-.42, .7, .67, .05, .2, .04, GOLD), B(.4, .85, .62, .95, .62, .05, 0xffe08a, { glow: .55 }), ...seq(3, i => ({ g: cyl(.07, .055, .2, 8), p: [.12 + i * .26, .72, .7], c: 0xf0a828, glow: .2 })), B(.4, .5, .74, 1.05, .06, .26, WOOD),
    B(0, 1.42, .75, 1.9, .26, .06, 0x2f5f94),
    { g: cyl(.5, .44, 1.0, 12), p: [0, 2.15, -.3], c: 0xf5b02e, glow: .25 }, { g: cyl(.55, .52, .16, 12), p: [0, 2.7, -.3], c: WHITE }, ...[[.2, .1], [-.22, -.05], [.02, -.25], [-.05, .26]].map(([x, z]) => ({ g: ball(.27), p: [x, 2.82, -.3 + z], c: WHITE })), { g: ring(.27, .075, 12, 5), p: [.62, 2.15, -.3], c: 0xf5d79a }, ...seq(6, i => B(Math.cos(i * 1.05) * .48, 2.1, -.3 + Math.sin(i * 1.05) * .48, .05, .8, .05, 0xffd880)),
    ...[[1.05, .32, 1.05], [.7, .32, 1.2], [.9, .78, 1.1]].flatMap(([x, y, z]) => [{ g: cyl(.2, .2, .42, 10), p: [x, y, z], c: STEEL }, { g: cyl(.21, .21, .05, 10), p: [x, y, z], c: 0x5f9bd0 }]),
    ...seq(3, i => ({ g: cyl(.06, .045, .14, 7), p: [-1.1 + i * .2, .16, 1.15 - (i % 2) * .2], c: WHITE })), ...flag(-.95, 1.6, -.95)],
  // Детская площадка: ракета-лесенка, горка, качели, песочница
  alco_army: () => { const b = 0x3f86c4, y = 0xe8b13a, r = 0xc4402f; return [...pad(4, 0xa39c78), B(0, .1, 0, 3.7, .04, 3.7, 0xd9c48e),
    ...seq(4, i => { const a = i * H + .78; return [{ g: cyl(.035, .035, 1.7, 5), p: [-.95 + Math.cos(a) * .42, .95, -.95 + Math.sin(a) * .42], c: r }]; }), ...seq(4, i => ({ g: ring(.44 - (i === 3 ? .1 : 0), .032, 10, 4), p: [-.95, .5 + i * .45, -.95], r: [H, 0, 0], c: i % 2 ? y : b })), { g: cone(.42, .95, 8), p: [-.95, 2.25, -.95], c: r }, { g: ball(.09, 0), p: [-.95, 2.76, -.95], c: GOLD }, ...seq(3, i => { const a = i * 2.1; return B(-.95 + Math.cos(a) * .55, .4, -.95 + Math.sin(a) * .55, .32, .6, .05, y, { r: [0, -a, 0] }); }),
    B(.95, 1.05, -1.2, .6, .07, .6, b), ...[[.68, -1.46], [1.22, -1.46], [.68, -.94], [1.22, -.94]].map(([x, z]) => B(x, .75, z, .06, 1.35, .06, RUST)), B(.95, .62, -.32, .5, .05, 1.5, 0xc9ced6, { r: [.62, 0, 0] }), ...[-.27, .27].map(d => B(.95 + d, .7, -.32, .05, .16, 1.5, r, { r: [.62, 0, 0] })), ...seq(4, i => B(.95, .25 + i * .24, -1.52, .5, .04, .05, RUST)), { g: cone(.5, .4, 4), p: [.95, 1.65, -1.2], r: [0, Math.PI / 4, 0], c: y },
    ...[-1, 1].flatMap(k => [B(-.9 + k * .72, .72, .72, .06, 1.35, .06, RUST, { r: [.3, 0, 0] }), B(-.9 + k * .72, .72, 1.08, .06, 1.35, .06, RUST, { r: [-.3, 0, 0] })]), B(-.9, 1.36, .9, 1.55, .07, .07, b), ...[-.3, -.02].map(x => B(-.9 + x, .95, 1.0, .02, .8, .02, STEEL, { r: [-.25, 0, 0] })), B(-1.06, .56, 1.1, .36, .05, .22, r, { r: [-.25, 0, 0] }), B(-.6, .9, .9, .02, .9, .02, STEEL), B(-.55, .42, .9, .34, .05, .22, r, { r: [0, 0, 1.1] }),
    ...[[0, -.55], [0, .55]].map(([, z]) => B(1.05, .2, 1.05 + z, 1.2, .2, .1, y)), ...[-.55, .55].map(x => B(1.05 + x, .2, 1.05, .1, .2, 1.2, b)), B(1.05, .18, 1.05, 1.0, .08, 1.0, 0xf0dca0), { g: cone(.2, .2, 7), p: [.85, .3, 1.15], c: 0xe6cf8c }, { g: cyl(.09, .07, .15, 7), p: [1.3, .3, .9], c: r }, ...bottle(1.15, .22, 1.3, 0x3f9a4a, 1.2, [.3, 0, .3]), ...bottle(.1, .12, .3, 0x9fd8e8, 1.3, [H, 0, 1]), ...flag(.1, .1, -1.6)]; },
};

// --- посёлок ---
const foliage = (y, r, o = {}) => ({ g: ball(r), p: [0, y, 0], c: 0, team: 1, ...o });
const PROPS = {
  dump: () => [{ g: cyl(1.95, 2.0, .05, 14), p: [0, .015, 0], c: 0x8a7f6a },
    { g: ball(.95), p: [0, .15, -.05], s: [1, .75, 1], c: 0x6b6058 }, { g: ball(.6), p: [.55, .15, .35], s: [1, .7, 1], c: 0x7d6e5c }, { g: ball(.55), p: [-.6, .12, .3], s: [1, .7, 1], c: 0x5b5560 },
    ...[[.1, .85, .1, 0x2f3540], [-.45, .6, -.35, 0x2f3540], [.6, .55, -.25, 0x3a4a6a]].map(([x, y, z, c]) => ({ g: ball(.27, 1), p: [x, y, z], s: [1, .8, 1], c })),
    B(-.15, .72, .5, .34, .26, .3, 0xb98a56, { r: [.3, .5, .2] }), B(.45, .72, .55, .26, .34, .1, WHITE, { r: [-.6, .3, .3] }), B(.45, .78, .56, .27, .14, .11, RED, { r: [-.6, .3, .3] }), B(-.6, .55, .55, .5, .35, .36, 0x4a5a6a, { r: [.2, -.4, .25] }), B(-.56, .58, .74, .34, .24, .03, 0x9fd8e8, { r: [.2, -.4, .25], glow: .2 }),
    tyre(.95, .16, .85, .3), tyre(-1.1, .16, -.5, .28), ...bottle(.1, .75, .6, 0x3f9a4a, 1.5, [.7, 0, .6]), ...bottle(.8, .6, .1, 0x9fd8e8, 1.5, [.4, 0, -.7]), ...bottle(-.9, .3, .8, 0x8a5a2a, 1.4, [H, 0, .4]),
    { g: cyl(.09, .09, .28, 8), p: [-.25, 1.0, .1], r: [.4, 0, .7], c: 0xb04dff, glow: .5 }, { g: cyl(.09, .09, .28, 8), p: [.95, .4, -.6], r: [.9, 0, .3], c: 0xb04dff, glow: .5 },
    B(0, .5, -1.15, 1.7, .75, .6, 0x3f7a55), B(0, .9, -1.2, 1.76, .06, .7, 0x2f5f42, { r: [-.35, 0, 0] })],
  dacha: () => [B(0, .12, 0, 2.5, .24, 2.3, CONC2), B(0, .85, 0, 2.3, 1.3, 2.1, 0, { team: 1 }), ...seq(5, i => B(0, .4 + i * .25, 0, 2.33, .025, 2.13, 0x6b4a34)), gable(2.75, 1.05, 2.5, 1.48, 0x9a4a3a),
    B(0, 1.8, 1.27, .42, .38, .06, 0xbfe6f2), B(0, 1.8, 1.3, .5, .05, .04, WHITE), B(-.65, .85, 1.08, .62, .6, .06, WHITE), B(-.65, .85, 1.12, .46, .44, .04, 0xffe6a0, { glow: .35 }), B(-.65, .85, 1.15, .04, .46, .02, WHITE), B(.55, .7, 1.08, .56, 1.0, .06, 0x5b7fa8), B(.55, .2, 1.35, .8, .14, .5, WOOD), B(.55, 1.32, 1.35, .95, .07, .6, 0x7a3a2e), ...[.13, .97].map(x => B(x, .75, 1.55, .07, 1.1, .07, WHITE)), B(.65, 2.4, -.5, .3, .7, .3, 0xb0654a),
    ...[-1.17, 1.17].map(x => [B(x, .9, 0, .05, .56, .56, WHITE), B(x * 1.02, .9, 0, .05, .42, .42, 0xbfe6f2)]).flat()],
  panel: () => [B(0, 1.7, 0, 9.6, 3.4, 2.5, 0, { team: 1 }), B(0, 3.48, 0, 9.8, .16, 2.7, 0x7f8790), ...seq(4, i => B(0, .85 * i + .02, 0, 9.63, .05, 2.53, 0x9aa0a6)), ...seq(6, i => B(-4.8 + i * 1.92, 1.7, 0, .05, 3.4, 2.54, 0x9aa0a6)),
    ...seq(4, f => seq(10, i => { const x = -4.32 + i * .96, y = .5 + f * .85; if (f === 0 && (i === 2 || i === 7)) return [B(x, .42, 1.27, .5, .8, .06, 0x5a4636), B(x, .9, 1.5, .8, .07, .55, 0x7f8790)]; const w = win(x, y, 1.26, .5, .46, 0, i + f * 10); return (i % 5 === 0 || i % 5 === 4) && f ? [w, B(x, y - .16, 1.45, .8, .34, .4, [0xd8c9a8, 0x8fb0c4, 0xc98a6a][(i + f) % 3])] : [w]; })),
    B(-2, 3.75, -.3, .8, .45, .8, 0x8f8a80), B(2.6, 3.75, -.3, .8, .45, .8, 0x8f8a80), ...[-3.6, .4, 3.9].flatMap(x => [B(x, 3.95, .4, .04, .9, .04, STEEL), B(x, 4.3, .4, .6, .04, .04, STEEL), B(x, 4.15, .4, .45, .04, .04, STEEL)]), { g: cyl(.32, .28, .1, 9), p: [3.6, 2.4, 1.6], r: [1.2, 0, 0], c: WHITE }],
  birch: () => [{ g: cyl(.07, .1, 1.7, 6), p: [0, .85, 0], c: 0xf1eee4 }, ...seq(4, i => B(0, .3 + i * .36, .06, .1, .05, .08, 0x33313a)), foliage(1.75, .5, { s: [1, 1.15, 1] }), foliage(2.3, .34), foliage(1.45, .3, { p: [.32, 1.45, .12] })],
  poplar: () => [{ g: cyl(.09, .13, .9, 6), p: [0, .45, 0], c: 0x7a5a40 }, foliage(1.3, .46, { s: [1, 1.2, 1] }), foliage(2.0, .4, { s: [1, 1.35, 1] }), foliage(2.65, .26, { s: [1, 1.5, 1] })],
  apple: () => [{ g: cyl(.1, .14, .8, 6), p: [0, .4, 0], c: 0x6f5038 }, foliage(1.2, .58), foliage(1.05, .38, { p: [.42, 1.05, .15] }), foliage(1.15, .36, { p: [-.38, 1.15, -.12] }), ...seq(5, i => ({ g: ball(.08, 0), p: [Math.cos(i * 1.3) * .55, 1.15 + (i % 3) * .18, Math.sin(i * 1.3) * .5 + .05], c: 0xe0342e }))],
  // Углы оград: половинки L (от середины клетки влево) и R (вправо) и столбик P на стыке. Где какие, решает fences в render.js
  fenceL: () => fenceHalf(-1), fenceR: () => fenceHalf(1),
  fenceP: () => [B(0, .4, 0, .13, .8, .13, 0, { team: 1 }), { g: cone(.12, .12, 4), p: [0, .86, 0], r: [0, Math.PI / 4, 0], c: 0, team: 1 }],
  wallL: () => wallHalf(-1), wallR: () => wallHalf(1), wallP: () => [B(0, .63, 0, .24, 1.26, .24, 0x9b9a95)],
  railing2L: () => railHalf(-1), railing2R: () => railHalf(1), railing2P: () => [B(0, .42, 0, .09, .84, .09, 0x35505a)],
  fence: () => [...seq(4, i => [B(-.375 + i * .25, .36, 0, .17, .72, .05, 0, { team: 1 }), { g: cone(.12, .12, 4), p: [-.375 + i * .25, .77, 0], r: [0, Math.PI / 4, 0], s: [1, 1, .3], c: 0, team: 1 }]), B(0, .22, -.04, 1, .07, .04, WOOD), B(0, .52, -.04, 1, .07, .04, WOOD)],
  block: () => [B(0, .3, 0, 1.0, .6, .5, CONC), B(0, .3, .26, 1.0, .2, .02, RED), B(.25, .3, .27, .2, .2, .02, WHITE), B(-.25, .3, .27, .2, .2, .02, WHITE)],
  lamp: () => [{ g: cyl(.04, .07, 2.5, 6), p: [0, 1.25, 0], c: 0x7d8790 }, B(0, 2.5, .25, .05, .05, .55, 0x7d8790), B(0, 2.46, .55, .18, .08, .32, 0xfff0b8, { glow: .8 })],
  bench: () => [B(0, .28, .05, .9, .06, .3, 0x4f9a52), B(0, .5, -.12, .9, .2, .05, 0x4f9a52), ...[-.32, .32].map(x => B(x, .14, 0, .08, .28, .32, CONC2))],
  swan: () => [tyre(0, .16, 0, .3), { g: ring(.2, .075, 10, 5), p: [0, .3, -.02], r: [H, 0, 0], c: WHITE }, ...[-1, 1].map(k => B(k * .24, .38, -.05, .06, .26, .4, WHITE, { r: [0, 0, -k * .5] })), { g: cyl(.045, .06, .46, 6), p: [0, .52, .22], r: [-.25, 0, 0], c: WHITE }, { g: ball(.085, 0), p: [0, .77, .2], c: WHITE }, B(0, .75, .31, .05, .04, .13, 0xff8a2c), ...seq(3, i => ({ g: ball(.08, 0), p: [-.08 + i * .08, .34, -.04 + (i % 2) * .08], c: [0xff5fa8, GOLD, 0xff5a4a][i] }))],
  car: () => [B(0, .32, 0, 1.75, .32, .78, 0, { team: 1 }), B(-.05, .6, 0, .95, .3, .7, 0, { team: 1 }), B(-.05, .61, 0, .82, .2, .72, 0x9fc8d8), B(-.05, .61, 0, .97, .2, .58, 0x9fc8d8), ...[[-.55, .4], [.55, .4], [-.55, -.4], [.55, -.4]].map(([x, z]) => ({ g: cyl(.17, .17, .1, 9), p: [x, .17, z], r: [H, 0, 0], c: 0x26242c })), B(.88, .34, .25, .04, .1, .14, 0xfff0b8, { glow: .5 }), B(.88, .34, -.25, .04, .1, .14, 0xfff0b8, { glow: .5 }), B(0, .22, 0, 1.82, .06, .7, 0xc9ced6)],
  slide: () => [B(-.5, 1.0, -.5, .7, .07, .7, 0xe8b13a), ...[[-.8, -.8], [-.2, -.8], [-.8, -.2], [-.2, -.2]].map(([x, z]) => B(x, .65, z, .06, 1.3, .06, 0x3f86c4)), B(-.5, .56, .38, .55, .05, 1.35, 0xc9ced6, { r: [.68, 0, 0] }), ...[-.29, .29].map(d => B(-.5 + d, .64, .38, .05, .14, 1.35, 0xe0503c, { r: [.68, 0, 0] })), { g: cone(.55, .4, 4), p: [-.5, 1.55, -.5], r: [0, Math.PI / 4, 0], c: 0x4f9a52 }],
  swing: () => [...[-1, 1].flatMap(k => [B(k * .85, .65, .2, .06, 1.35, .06, 0x4f9a52, { r: [-.3, 0, 0] }), B(k * .85, .65, -.2, .06, 1.35, .06, 0x4f9a52, { r: [.3, 0, 0] })]), B(0, 1.28, 0, 1.8, .07, .07, 0xe0503c), ...[-.4, .4].flatMap(x => [B(x - .14, .85, 0, .02, .85, .02, STEEL), B(x + .14, .85, 0, .02, .85, .02, STEEL), B(x, .42, 0, .34, .05, .22, 0xe8b13a)])],
  carousel: () => [{ g: cyl(.8, .8, .08, 12), p: [0, .22, 0], c: 0xe0503c }, { g: cyl(.05, .05, .9, 6), p: [0, .5, 0], c: STEEL }, { g: ring(.35, .03, 10, 4), p: [0, .75, 0], r: [H, 0, 0], c: 0xe8b13a }, ...seq(4, i => B(Math.cos(i * H) * .6, .36, Math.sin(i * H) * .6, .26, .2, .26, i % 2 ? 0x3f86c4 : 0xe8b13a))],
  sandbox: () => [B(0, .1, 0, 1.5, .1, 1.5, 0xf0dca0), ...[-.78, .78].flatMap(d => [B(d, .13, 0, .12, .24, 1.68, 0xe0503c), B(0, .13, d, 1.68, .24, .12, 0x3f86c4)]), { g: cone(.2, .22, 7), p: [.3, .24, -.2], c: 0xe6cf8c }, { g: cyl(.09, .07, .15, 7), p: [-.3, .22, .2], c: 0x4f9a52 }],
  // --- приметные здания ---
  soviet: () => PROPS.panel(), // та же панелька, на торцах серп и молот (MURAL)
  school: () => { const win = (x, y, z, side, i) => B(x, y, z, side ? .05 : .62, .6, side ? .62 : .05, 0xffdf8a, { f: 1 + i + Math.abs(Math.round(x * 3)) }); return [
    ...[-4, 4].flatMap(x => [B(x, 1.35, 0, 2.8, 2.7, 8.8, 0, { team: 1 }), B(x, 2.76, 0, 3.0, .14, 9.0, 0x6e6a66), B(x, .16, 0, 2.9, .32, 8.9, CONC2), B(x, 1.42, 0, 2.84, .08, 8.84, WHITE),
      ...seq(2, f => seq(3, i => win(x - .85 + i * .85, .8 + f * 1.2, 4.41, 0, i + f * 2))), ...seq(2, f => seq(8, i => [-1, 1].map(k => win(x + k * 1.41, .8 + f * 1.2, -3.8 + i * 1.08, 1, i * 3 + f + k))))]),
    B(0, 1.35, 0, 5.4, 2.7, 2.7, 0, { team: 1 }), B(0, 2.76, 0, 5.4, .14, 2.9, 0x6e6a66), B(0, 1.42, 0, 5.4, .08, 2.74, WHITE), ...seq(2, f => seq(5, i => f || i !== 2 ? win(-1.9 + i * .95, .8 + f * 1.2, 1.37, 0, i + f) : [])),
    B(0, .6, 1.4, .95, 1.15, .08, 0x5a4636), B(0, .1, 1.8, 1.9, .2, .8, CONC), B(0, 1.28, 1.8, 1.9, .1, .9, 0x8a4a3a), ...[-.8, .8].map(x => B(x, .7, 2.1, .1, 1.15, .1, WHITE)),
    { g: cyl(.03, .04, 1.7, 5), p: [1.6, 3.5, 0], c: STEEL }, B(1.9, 4.1, 0, .6, .36, .03, RED)]; },
  // турники трёх высот и шведская стенка
  bars: () => [...[[-1.3, 1.5], [-.5, 1.5], [-.5, 1.15], [.3, 1.15], [.3, .8], [1.0, .8]].map(([x, h]) => B(x, h / 2, 0, .07, h, .07, 0x3f86c4)), B(-.9, 1.48, 0, .85, .06, .06, 0xe8b13a), B(-.1, 1.13, 0, .85, .06, .06, 0xe0503c), B(.65, .78, 0, .75, .06, .06, 0xe8b13a), ...[-.3, .3].map(z => B(1.3, .75, z, .06, 1.5, .06, 0x4f9a52)), ...seq(5, i => B(1.3, .3 + i * .28, 0, .05, .05, .6, STEEL))],
  church: () => { const w = 0xece8de, plum = 0x5a3038, gold = 0xd9b45a;
    const onion = (x, y, z, r) => { const g = new THREE.LatheGeometry([[.62, 0], [.95, .3], [1, .6], [.82, 1], [.45, 1.4], [.15, 1.8], [0, 2.1]].map(p => new THREE.Vector2(p[0] * r, p[1] * r)), 10); return [{ g: cyl(r * .62, r * .62, r * 1.5, 9), p: [x, y - r * .7, z], c: w }, B(x, y - r * .7, z + r * .6, r * .22, r * .8, .05, 0x2c2a2c), { g, p: [x, y, z], c: plum }, B(x, y + r * 2.45, z, .045, r * 1.1, .045, gold, { glow: .2 }), B(x, y + r * 2.6, z, r * .62, .045, .045, gold, { glow: .2 }), B(x, y + r * 2.3, z, r * .4, .04, .04, gold, { r: [0, 0, .4], glow: .2 })]; };
    return [B(0, .1, 0, 4.4, .2, 4.8, CONC2), B(0, 1.15, -.8, 3.3, 2.0, 2.9, w), B(0, 2.18, -.8, 3.55, .12, 3.15, 0x7a4038), { g: cone(2.3, .6, 4), p: [0, 2.5, -.8], r: [0, Math.PI / 4, 0], s: [1.05, 1, .92], c: 0x7a4038 }, { g: cyl(.8, .8, 1.5, 9), p: [0, .85, -2.0], c: w },
      ...onion(0, 3.7, -.8, .62), ...[[-1, .1], [1, .1], [-1, -1.7], [1, -1.7]].flatMap(([x, z]) => onion(x, 3.0, z, .36)),
      ...[-1, 1].flatMap(k => seq(3, i => B(k * 1.66, 1.2, -1.7 + i * .85, .05, .8, .24, 0x2f3338))),
      B(0, 1.5, 1.5, 1.4, 2.8, 1.4, w), B(0, 2.0, 1.5, 1.55, .1, 1.55, 0xd2cdc0), B(0, 2.95, 1.5, 1.6, .12, 1.6, 0xd2cdc0), ...[0, H].map(r => B(0, 2.45, 1.5, .5, .7, 1.43, 0x2c2a2c, { r: [0, r, 0] })), { g: ball(.18), p: [0, 2.5, 2.12], c: gold },
      { g: dome(.78), p: [0, 3.0, 1.5], c: 0x4a6a58 }, { g: cone(.24, 1.3, 7), p: [0, 4.2, 1.5], c: 0x2f8a80 }, B(0, 5.0, 1.5, .045, .5, .045, gold, { glow: .2 }), B(0, 5.08, 1.5, .3, .045, .045, gold, { glow: .2 }),
      B(0, .75, 2.22, .6, 1.1, .06, 0x5a4030), B(0, .15, 2.45, 1.2, .14, .5, CONC)]; },
  // бар «Бабьи слёзы»: сарай из серых досок под волнистым шифером, сбоку белёный кирпич и лист железа. Надписи рисует pubSign
  pub: () => { const W = [0x8f8c88, 0x7f7c78, 0x9a9690, 0x87837c, 0x747270], F = .86, D = 0x46423e, bit = i => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1; return [
    B(0, 1.3, -.05, 4.7, 2.6, 1.7, 0x6b6864), ...seq(26, i => B(-2.05 + i * .172, 1.35, F, .16, 2.7, .05, W[i * 7 % 5], { r: [0, 0, (bit(i) - .5) * .012] })), ...seq(9, i => [-1, 1].map(k => B(k * 2.37, 1.25, -.75 + i * .19, .04, 2.5, .175, W[(i * 3 + k + 1) % 5]))).flat(), // доски
    ...seq(9, r => seq(3, i => B(-2.3 + (i - 1) * .17, .15 + r * .29, F + .05, .155, .26, .12, (r + i) % 3 ? 0xdedbd2 : 0xcbc7bc))), // белёный кирпич слева
    ...seq(8, i => B(-1.32 + i * .197, .66, F + .04, .18, 1.3, .04, W[(i * 3 + 2) % 5])), B(-.63, .66, F + .065, .025, 1.3, .02, D), ...[-1.45, .19].map(x => B(x, .68, F + .05, .07, 1.36, .06, D)), B(-.63, 1.35, F + .05, 1.72, .07, .07, D), // ворота
    B(-.63, .74, F + .08, 1.2, .05, .03, 0x4a3a34), B(-.6, .74, F + .11, .08, .12, .05, RUST), B(-1.1, .4, F + .065, .2, .08, .01, RUST),
    B(1.98, .62, F + .06, .52, 1.24, .03, 0xaab4ba), ...seq(4, i => B(1.79 + i * .13, .62, F + .08, .04, 1.24, .02, 0x8e989e)), B(1.62, .85, F + .07, .08, 1.7, .04, 0x7a5a3c, { r: [0, 0, .05] }), // железо и доска
    B(0, 2.72, -.04, 4.95, .06, 1.8, 0x5a5854, { r: [-.07, 0, 0] }), ...seq(20, i => ({ g: cyl(.13, .13, 1.9, 7), p: [-2.42 + i * .255, 2.75, -.05], r: [H - .07, 0, 0], s: [1, 1, .6], c: i % 4 ? 0x9a9c98 : 0x868a84 })), // шифер
    B(.36, 1.5, F + .14, .04, .04, .22, D), { g: ball(.075, 1), p: [.36, 1.43, F + .24], c: 0xffdf8a, glow: 1 }, { g: cyl(.09, .09, .7, 7), p: [1.7, 3.1, -.5], c: 0x6a625a }, B(-.63, .05, F + .32, 1.5, .1, .4, CONC2)]; }, // лампочка, труба, порог
  // катушка от кабеля вместо стола
  spool: () => [...[.06, .5].map(y => ({ g: cyl(.42, .42, .07, 12), p: [0, y, 0], c: 0xa07a4c })), { g: cyl(.2, .2, .4, 8), p: [0, .28, 0], c: 0x7a5a3a }, ...bottle(.12, .54, .1, 0x3f9a4a, 1, [0, 0, 0]), ...bottle(-.05, .54, -.18, 0x8a5a2a, 1, [0, 0, 0]), { g: cyl(.06, .05, .15, 7), p: [-.2, .61, .1], c: 0xf0a828, glow: .2 }, B(.05, .545, .24, .26, .012, .16, 0xd8d2bd, { r: [0, .4, 0] }), B(.05, .57, .24, .16, .03, .05, 0xb8a078, { r: [0, .7, 0] })], // на газете вобла
  crates: () => [0, 1].flatMap(i => [B(i * .08, .2 + i * .36, 0, .78, .32, .56, i ? 0x3f6f9a : 0x9a4030, { r: [0, i * .25, 0] }), ...seq(6, k => ({ g: cyl(.045, .05, .14, 6), p: [-.24 + (k % 3) * .24 + i * .08, .4 + i * .36, k > 2 ? .13 : -.13], c: k % 2 ? 0x3f9a4a : 0x8a5a2a, glow: .1 }))]),
  // заброшка: фасад обрушен, видны комнаты, верх неровный, внизу битый кирпич
  ruin: () => { const w = 0xb9b0a2, br = 0x8a5140, hole = 0x25211f, bit = i => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1; return [
    B(0, 1.75, -1.6, 5.5, 3.5, .22, w), B(-2.65, 1.95, -.3, .24, 3.9, 2.8, br), B(.35, 1.6, -.4, .2, 3.2, 2.4, w), B(2.65, 1.3, -.5, .24, 2.6, 2.3, br), B(2.0, .55, .85, 1.4, 1.1, .2, br), B(-1.9, .4, 1.05, 1.2, .8, .2, br),
    ...seq(3, f => [B(-1.15, .1 + f * 1.2, -.3 - f * .12, 3.0, .16, 2.7 - f * .35, 0x7f7a72), ...(f < 3 ? [B(1.5, .1 + f * 1.15, -.5 - f * .2, 2.3, .16, 2.3 - f * .5, 0x7f7a72, { r: [0, 0, f === 2 ? -.12 : 0] })] : [])]),
    ...seq(3, f => [-2, -.8, 1.4].map((x, i) => [B(x, .75 + f * 1.15, -1.47, .62, .66, .06, hole), (f + i) % 2 ? B(x - .2, .75 + f * 1.15, -1.43, .2, .6, .04, 0x8a5a34) : B(x + .1, .6 + f * 1.15, -1.43, .3, .3, .04, 0x6f98a8, { r: [0, 0, .5] })]).flat()),
    ...seq(16, i => B(-2.65 + i * .35, 3.5 + bit(i) * .35, -1.6, .33, .3 + bit(i + 9) * .7, .24, i % 3 ? br : w)), ...seq(7, i => B(-2.65, 3.9 + bit(i + 30) * .2, -1.6 + i * .4, .25, .2 + bit(i + 40) * .6, .36, br)),
    ...seq(5, i => B(-2.5 + i * .62, 2.45, .8 - bit(i) * .3, .03, .03, .7, 0x5a3a2c, { r: [bit(i) * .6, bit(i + 3) - .5, 0] })),
    ...seq(34, i => B(-2.8 + bit(i + 50) * 5.6, .1 + bit(i + 90) * .18, .5 + bit(i + 130) * 1.3, .2 + bit(i) * .35, .16 + bit(i + 5) * .16, .18 + bit(i + 7) * .25, [br, w, 0x7f7a72, 0x9a6550][i % 4], { r: [bit(i), bit(i + 1) * 3, bit(i + 2)] })),
    { g: ball(.7), p: [-1.1, 0, 1.0], s: [1.5, .6, .8], c: 0x6f665c }, { g: ball(.6), p: [1.3, 0, .9], s: [1.4, .7, .8], c: 0x7a6a5e }]; },
  // бетонная громадина: гладкие башни, наклонный блок, низкий вход с красной подсветкой
  brutal: () => { const c = 0x85878a, d = 0x74767a, k = 0x2a2c30; return [B(0, .1, 0, 5.9, .2, 4.9, CONC2),
    ...[[-2.3, 4.5, -.6, .55], [.35, 5.3, .2, .72]].flatMap(([x, h, z, r]) => [{ g: cyl(r, r, h, 14), p: [x, h / 2, z], c }, B(x, h / 2, z - .5, r * 2, h, 1.1, c), B(x + r * .55, h / 2, z + r * .84, .12, h * .92, .06, k), B(x, h + .03, z - .4, r * 1.7, .06, 1.3, d)]),
    B(-1.0, 1.6, -.4, 1.8, 3.2, 1.8, d, { r: [-.13, 0, 0] }), B(-1.0, 3.9, -.4, 1.9, 1.5, 2.2, c), B(-1.0, 3.2, .5, 1.3, .16, .4, k), B(-1.0, 4.1, .72, .7, .22, .04, k),
    B(1.95, 2.3, -.6, 2.0, 4.6, 2.6, d), B(1.95, 4.45, -.6, 2.04, .4, 2.64, 0x5d5b5c), ...seq(9, i => B(1.05 + i * .22, 2.1, .71, .04, 3.9, .04, 0x65676b)), ...seq(6, i => B(1.5 + (i % 3) * .42, 3.4 + (i > 2 ? .42 : 0), .73, .24, .2, .04, k)),
    B(1.9, .7, 1.5, 2.1, 1.2, 1.7, c), B(1.9, 1.38, 1.6, 2.3, .16, 1.9, d), ...seq(5, i => B(1.1 + i * .4, .35, 2.37, .16, .5, .04, 0xff7a4a, { glow: .9 })), ...seq(3, i => B(1.5 + i * .5, 5.0, -.6, .03, .9, .03, STEEL))]; },
  // гостиница: этажи-лотки с балконами крест-накрест, сверху вывеска и колосья
  hotel: () => { const w = 0xd8d6cf, a = 0xc98a4a, r = 0x8f2a28, o = 0x3c4a54; return [B(0, .15, 0, 5.8, .3, 5.8, CONC2), B(0, 2.4, 0, 3.3, 4.6, 3.3, w), B(0, .75, 0, 4.2, .9, 4.2, 0x9b9993),
    ...seq(7, f => { const y = 1.5 + f * .48, c = f % 2 ? r : a, s = f % 2 ? .28 : -.28; return [B(s, y, 0, 3.4, .4, 4.9, w), B(0, y, -s, 4.9, .4, 3.0, w), ...[-1, 1].flatMap(k => [B(s, y + .04, k * 2.46, 3.2, .3, .04, c), B(k * 2.46, y + .04, -s, .04, .3, 2.8, c), B(s, y - .08, k * 2.52, 3.3, .14, .05, WHITE), B(k * 2.52, y - .08, -s, .05, .14, 2.9, WHITE), ...seq(5, i => [B(s - 1.28 + i * .64, y + .06, k * 2.48, .3, .24, .04, 0xffdf8a, { f: 1 + i + f * 5 + (k > 0) * 40 }), B(s - 1.6 + i * .64, y, k * 2.5, .04, .36, .08, w)])])]; }),
    B(0, 5.0, 0, 2.6, .7, 2.6, w), B(0, 5.55, 0, 3.2, .1, 3.2, 0x8f98a3), B(0, 5.95, -.05, 3.0, .7, 2.9, 0x4a4c50),
    ...[-1, 1].flatMap(k => [B(k * 1.53, 5.62, 0, .06, .07, 3.0, GOLD), B(k * 1.53, 6.3, 0, .06, .07, 3.0, GOLD), ...seq(6, i => [B(k * 1.55, 5.95, -1.2 + i * .48, .05, .55, .06, 0xd9a03a), ...[-1, 1].map(q => B(k * 1.55, 6.02, -1.2 + i * .48 + q * .1, .05, .32, .08, 0xe8b13a, { r: [q * .5, 0, 0] }))])]),
    ...seq(5, i => B(-1.2 + i * .6, 6.75, -.5 + (i % 2) * .8, .03, .9, .03, STEEL)), ...seq(3, i => B(-.9 + i * .8, 6.8, .1, .1, .5, .06, WHITE))]; },
  // --- трамвай ---
  tram: () => { const cr = 0xf0e6c4, rd = 0xc8221f, gl = 0x9fc0d0; return [B(0, .25, 0, 3.0, .24, .9, 0x26242a), ...[-1.05, 1.05].flatMap(x => [-.42, .42].map(z => ({ g: cyl(.17, .17, .1, 9), p: [x, .17, z], r: [H, 0, 0], c: 0x3a383e }))),
    B(0, .62, 0, 3.4, .5, 1.24, rd), B(0, .38, 0, 3.3, .1, 1.2, cr), B(0, 1.2, 0, 3.36, .68, 1.2, cr), B(0, 1.24, 0, 2.95, .44, 1.23, gl), ...seq(6, i => B(-1.5 + i * .6, 1.24, 0, .09, .46, 1.25, cr)), ...[-1, 1].map(k => B(k * 1.69, 1.24, 0, .03, .5, 1.0, gl)),
    B(0, 1.6, 0, 3.3, .14, 1.16, 0xd9cfae), ...[-.9, .5].flatMap(x => [-1, 1].map(k => B(x, .9, k * .625, .44, 1.05, .02, 0x3f474e))), ...[-.4, .4].map(z => ({ g: cyl(.09, .09, .05, 9), p: [1.71, .62, z], r: [0, 0, H], c: 0xfff0b8, glow: 1 })), ...[-.45, .45].map(z => B(-1.71, .62, z, .03, .1, .14, 0xff3a2a, { glow: .8 })), B(1.78, .4, 0, .14, .12, 1.1, STEEL),
    B(1.7, 1.52, 0, .05, .13, .5, 0xffe08a, { glow: .7 }), B(-.25, 1.95, 0, .05, .68, .05, rd, { r: [0, 0, .75] }), B(-.25, 2.3, 0, .05, .6, .05, rd, { r: [0, 0, -.7] }), B(-.05, 2.52, 0, .06, .05, .95, 0x26242a)]; },
  tramstop: () => [B(0, .06, 0, 2.95, .12, .95, CONC), B(0, .85, -.38, 2.7, 1.5, .08, 0x6d8f9c), ...[-1.3, 1.3].map(x => B(x, .85, -.05, .08, 1.5, .7, 0x5f7480)), B(0, 1.66, 0, 3.0, .1, 1.05, RED), B(0, .42, -.18, 1.9, .07, .3, 0xa87444), ...[-.7, .7].map(x => B(x, .25, -.18, .08, .3, .26, CONC2)), B(-.7, 1.0, -.32, .6, .7, .03, WHITE), B(-.7, 1.1, -.3, .45, .2, .02, 0xd9a03a),
    { g: cyl(.03, .03, 2.2, 5), p: [1.42, 1.1, .4], c: STEEL }, B(1.42, 2.1, .4, .42, .42, .05, WHITE), B(1.42, 2.1, .43, .26, .22, .02, RED)],
  wirepole: () => [{ g: cyl(.05, .07, 2.9, 6), p: [0, 1.45, 0], c: 0x6b7076 }, B(0, 2.72, .62, .04, .04, 1.3, 0x6b7076)],
  // --- двор и коммуналка ---
  bare: () => { const c = 0x4d443e; return [{ g: cyl(.06, .12, 1.5, 6), p: [0, .75, 0], c }, ...seq(6, i => { const a = i * 1.05, h = 1.05 + i * .16; return [{ g: cyl(.015, .045, .8, 4), p: [Math.cos(a) * .24, h + .25, Math.sin(a) * .24], r: [Math.sin(a) * .8, 0, -Math.cos(a) * .8], c }, { g: cyl(.01, .02, .42, 3), p: [Math.cos(a + .5) * .45, h + .55, Math.sin(a + .5) * .45], r: [Math.sin(a + .5) * .4, 0, -Math.cos(a + .5) * .4], c }]; }), { g: cyl(.015, .05, .9, 4), p: [0, 1.9, 0], c }]; },
  bush: () => [foliage(.25, .34, { s: [1, .8, 1] }), foliage(.2, .26, { p: [.28, .18, .1], s: [1, .8, 1] }), foliage(.2, .24, { p: [-.22, .16, -.14], s: [1, .8, 1] })],
  wall: () => [B(0, .13, 0, 1, .26, .16, 0x8b8a86), B(0, .7, 0, .98, .9, .08, 0, { team: 1 }), ...facets(.92, .27, 1.13, 3, 3, .04, 0xa9a8a3), B(0, 1.18, 0, 1, .08, .16, 0xa09f9a), B(-.48, .62, 0, .09, 1.24, .22, 0x9b9a95)],
  // забор по краю карты и запертые ворота на выездах, секции по две клетки
  border: () => [B(0, .22, 0, 2, .44, .2, 0x8b8a86), B(0, 1.15, 0, 1.96, 1.5, .1, 0x94938e), ...facets(1.8, .46, 1.84, 6, 4, .05, 0xaaa9a4), B(0, 1.92, 0, 2, .12, .2, 0xa3a29d), B(-1, 1.0, 0, .16, 2.02, .3, 0x9f9e99)],
  gate: () => [...[-.5, .5].flatMap(x => [B(x, 1.0, 0, .96, 1.6, .06, 0x5c6b66), B(x, 1.0, .04, .06, 1.6, .05, 0x46524e), B(x, 1.0, -.04, .06, 1.6, .05, 0x46524e)]), ...[.3, 1.72].flatMap(y => [B(0, y, 0, 1.96, .08, .12, 0x46524e)]), B(.2, .6, .04, .5, .34, .02, RUST), B(-.6, 1.4, -.04, .4, .4, .02, RUST), ...[-1, 1].map(x => B(x, .95, 0, .12, 1.9, .16, 0x3d4744))],
  pipe: () => [...[-.17, .17].flatMap(z => [{ g: cyl(.145, .145, 1.01, 9), p: [0, .5, z], r: [0, 0, H], c: 0xa9adb0 }, { g: cyl(.155, .155, .1, 9), p: [.3, .5, z], r: [0, 0, H], c: 0x6f6a62 }]), B(-.15, .35, .19, .3, .07, .1, 0x7d5a3c), B(0, .18, 0, .2, .36, .62, 0x8a8781)],
  arch: () => [...[-.17, .17].flatMap(z => [...[-1.3, 1.3].map(x => ({ g: cyl(.145, .145, 1.75, 9), p: [x, 1.3, z], c: 0xa9adb0 })), { g: cyl(.145, .145, 2.88, 9), p: [0, 2.12, z], r: [0, 0, H], c: 0xa9adb0 }, ...[-1.4, 1.4].map(x => ({ g: cyl(.145, .145, .3, 9), p: [x, .5, z], r: [0, 0, H], c: 0xa9adb0 }))]), ...[-1.05, 1.05].map(x => B(x, 1.0, 0, .08, 2.0, .08, 0x6a5a4c)), B(.3, 2.0, .19, .4, .1, .1, 0x7d5a3c)],
  // Ленин: ступени, постамент, фигура в пальто, рука указывает путь
  lenin: () => { const b = 0x6d7371, d = 0x585e5c; return [B(0, .1, 0, 1.96, .2, 1.96, 0x8d8b87), B(0, .28, 0, 1.6, .18, 1.6, 0x9a9894), B(0, 1.0, 0, 1.0, 1.35, 1.0, 0x7c5f5a), B(0, 1.7, 0, 1.16, .12, 1.16, 0x8a6c66), B(0, 1.1, .51, .7, .2, .03, 0xc9b88a), ...[-.13, .13].map(x => B(x, 2.0, .02, .18, .5, .22, d)),
    { g: cyl(.24, .36, .95, 8), p: [0, 2.5, 0], s: [1, 1, .75], c: b }, B(0, 2.9, 0, .66, .22, .34, b), B(0, 2.65, .22, .12, .6, .06, d), B(.05, 2.3, .27, .06, .5, .04, d),
    B(.55, 3.02, .3, .17, .17, .85, b, { r: [-.25, .6, 0] }), { g: ball(.09, 0), p: [.8, 3.13, .7], c: b }, B(-.38, 2.6, .06, .17, .62, .18, b, { r: [.15, 0, -.12] }), { g: cyl(.12, .1, .1, 7), p: [-.42, 2.24, .14], c: d },
    { g: ball(.21, 1), p: [0, 3.24, .02], s: [.92, 1.12, 1], c: b }, { g: cone(.08, .16, 5), p: [0, 3.03, .17], r: [Math.PI, 0, 0], c: d }, B(0, 3.2, .21, .12, .03, .04, d)]; },
  flowerbed: () => [{ g: cyl(.95, 1.0, .3, 10), p: [0, .15, 0], c: 0x8f8d88 }, { g: cyl(.82, .82, .06, 10), p: [0, .3, 0], c: 0x4a4038 }, ...seq(9, i => ({ g: ball(.11, 0), p: [Math.cos(i * 2.4) * .09 * (i + 1) * .9, .38, Math.sin(i * 2.4) * .09 * (i + 1) * .9], c: [0x9c4038, 0x5d6b45, 0xa8894a][i % 3] }))],
  bin: () => [{ g: cyl(.17, .13, .42, 8), p: [0, .25, 0], c: 0x5f6b62 }, { g: ball(.13, 0), p: [0, .46, 0], c: 0x9a958c }, ...bottle(.26, .06, .12, 0x3f7a4a, 1.1, [H, 0, .7])],
  carpet: () => [...[-.85, .85].map(x => B(x, .7, 0, .07, 1.4, .07, 0x55606a)), B(0, 1.38, 0, 1.76, .07, .07, 0x55606a), B(-.15, .95, .05, 1.1, .86, .05, 0x7c2f2c), B(-.15, .95, .08, .8, .56, .03, 0xa88454), B(-.15, .95, .1, .5, .3, .03, 0x4d2b33), B(-.15, 1.18, -.05, 1.1, .4, .05, 0x7c2f2c)],
  garage: () => [B(0, .75, 0, 1.86, 1.5, 1.8, 0, { team: 1 }), B(0, 1.55, 0, 1.96, .1, 1.96, 0x4e4d4c), ...[-.42, .42].map(x => B(x, .66, .92, .8, 1.26, .05, 0x66615b)), B(0, .66, .95, .03, 1.26, .03, 0x35322f), B(.14, .66, .97, .1, .14, .06, 0x2b2927), B(-.5, .35, .96, .4, .5, .02, RUST), B(.62, 1.1, .96, .24, .3, .02, RUST), B(-.6, 1.62, -.4, .6, .06, .5, RUST)],
  tyres: () => [tyre(0, .1, 0, .3), tyre(.05, .28, .03, .3), tyre(-.03, .46, -.02, .28), tyre(.4, .26, .2, .28, false)],
  pipes: () => [[-.6, .32], [0, .32], [.6, .32], [-.3, .84], [.3, .84]].flatMap(([x, y]) => [{ g: cyl(.3, .3, 1.8, 10), p: [x, y, 0], r: [H, 0, 0], c: 0x9d9a94 }, ...[-1, 1].map(k => ({ g: cyl(.22, .22, .02, 10), p: [x, y, k * .905], r: [H, 0, 0], c: 0x2c2a29 }))]),
  cone: () => [B(0, .03, 0, .3, .05, .3, 0x2f2c2b), { g: cone(.12, .42, 8), p: [0, .25, 0], c: 0xd9622e }, { g: cyl(.062, .082, .09, 8), p: [0, .27, 0], c: WHITE }],
  barrier: () => [...[-.75, .75].map(x => B(x, .4, 0, .06, .8, .34, 0x6b6763)), ...[.45, .72].flatMap(y => seq(6, i => B(-.83 + i * .333, y, 0, .333, .17, .05, i % 2 ? WHITE : 0xb8382f)))],
  // ремонт дороги: яма, снятый асфальт, ограждение
  repair: () => [B(0, .02, 0, 1.75, .04, 1.75, 0x3b332d), B(0, .035, .1, 1.1, .03, .95, 0x1d1917), { g: ball(.42), p: [-.55, .05, -.5], s: [1, .75, .9], c: 0x574a3e }, { g: ball(.3), p: [-.15, .04, -.62], s: [1, .7, 1], c: 0x63564a }, ...[[.6, .12, -.55, .4], [.72, .2, -.3, 1.1], [.45, .1, -.75, 2]].map(([x, y, z, a]) => B(x, y, z, .42, .1, .34, 0x4a4b4e, { r: [.25, a, .15] })),
    ...seq(5, i => B(-.72 + i * .36, .62, .86, .36, .18, .05, i % 2 ? WHITE : 0xb8382f)), ...[-.8, .8].map(x => B(x, .36, .86, .06, .72, .3, 0x6b6763)), B(.1, .35, .1, .05, .95, .05, WOOD, { r: [.5, 0, .4] }), B(.3, .06, .3, .2, .03, .28, STEEL)],
  // прорыв водопровода: траншея с трубой и лужей
  trench: () => [B(0, .02, 0, 3.8, .04, 1.1, 0x1f1a17), B(0, .05, .1, 3.5, .03, .4, 0x55666c), { g: cyl(.17, .17, 3.8, 9), p: [0, .16, -.14], r: [0, 0, H], c: 0x6b4a36 }, { g: cyl(.21, .21, .2, 9), p: [-.6, .16, -.14], r: [0, 0, H], c: 0x4f3a2e }, { g: cyl(.21, .21, .2, 9), p: [.9, .16, -.14], r: [0, 0, H], c: 0x4f3a2e }, { g: ring(.16, .03, 10, 4), p: [.9, .5, -.14], r: [H, 0, 0], c: 0xa33a30 }, B(.9, .4, -.14, .05, .2, .05, STEEL),
    ...seq(7, i => ({ g: ball(.36 + (i % 3) * .07), p: [-1.7 + i * .57, .04, -.76], s: [1, .8, .7], c: i % 2 ? 0x5e5145 : 0x4f443a })), ...seq(5, i => ({ g: ball(.24), p: [-1.6 + i * .8, .02, .78], s: [1, .6, .7], c: 0x5e5145 })), ...[-1.2, 1.3].map(x => B(x, .1, .05, .3, .05, 1.7, WOOD))],
  digger: () => { const y = 0xb98f35; return [...[-.5, .5].map(z => B(-.4, .24, z, 1.7, .42, .32, 0x2d2b2a)), B(-.4, .55, 0, 1.3, .2, .9, 0x4b4845), B(-.65, .9, 0, .95, .55, .95, y), B(-.02, 1.05, -.2, .55, .85, .5, y), B(.02, 1.18, -.2, .54, .45, .52, 0x7f98a2), B(.55, 1.45, .25, 1.15, .16, .16, y, { r: [0, 0, .55] }), B(1.2, 1.25, .25, .14, .95, .14, y, { r: [0, 0, .22] }), B(1.22, .68, .25, .36, .36, .46, 0x4b4845, { r: [0, 0, .3] })]; },
  // Дошик: квадратная ванночка с лапшой, крышка приоткрыта, вилка торчит
  bonus: () => [{ g: cyl(.62, .46, .34, 4), p: [0, .2, 0], r: [0, Math.PI / 4, 0], c: 0xf0ede4 }, { g: cyl(.625, .55, .16, 4), p: [0, .24, 0], r: [0, Math.PI / 4, 0], c: RED, glow: .25 }, { g: cyl(.57, .57, .05, 4), p: [0, .36, 0], r: [0, Math.PI / 4, 0], c: 0xffc94a, glow: .35 },
    ...seq(7, i => ({ g: ring(.11 + (i % 3) * .03, .025, 9, 4), p: [Math.cos(i * 2.2) * .2, .41, Math.sin(i * 2.2) * .2], r: [H + Math.sin(i) * .4, 0, i], c: 0xffe08a, glow: .3 })), ...seq(4, i => B(Math.cos(i * 1.7 + 1) * .26, .43, Math.sin(i * 1.7 + 1) * .26, .07, .05, .07, i % 2 ? 0x5fae3e : 0xe8683a)),
    B(0, .62, -.44, .86, .03, .6, RED, { r: [1.15, 0, 0], glow: .2 }), B(0, .64, -.405, .5, .02, .22, GOLD, { r: [1.15, 0, 0], glow: .3 }), B(.22, .68, .1, .05, .6, .03, WHITE, { r: [.25, 0, -.35] })],
  dot: () => [{ g: cyl(.13, .13, .03, 8), c: 0, team: 1, glow: 1 }],
  tuft: () => seq(4, i => ({ g: cone(.04, .24, 3), p: [Math.cos(i * 1.7) * .07, .1, Math.sin(i * 1.7) * .07], r: [Math.sin(i * 1.7) * .4, 0, -Math.cos(i * 1.7) * .4], c: 0x7d8060 })),
  flower: () => [{ g: cyl(.012, .012, .2, 3), p: [0, .1, 0], c: 0x5a9a3a }, { g: ball(.06, 0), p: [0, .21, 0], c: 0, team: 1 }],
  scaffold: () => [...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => B(x * .47, .75, z * .47, .045, 1.5, .045, 0x9c6b45)), ...[.5, 1.1].flatMap(y => [-1, 1].flatMap(k => [B(0, y, k * .47, .98, .05, .03, 0xb98554), B(k * .47, y, 0, .03, .05, .98, 0xb98554)]))],
  spark: () => [{ g: new THREE.OctahedronGeometry(.09), c: 0, team: 1, glow: .8 }],
  // то, что носят рабочие (на спине), и то, что летает
  gop_carry: () => [B(0, 0, 0, .3, .38, .16, WHITE), B(0, -.05, 0, .31, .2, .17, RED), ...seq(3, i => ({ g: cyl(.028, .028, .14, 5), p: [-.08 + i * .08, .24, 0], c: 0xffb066 }))],
  goth_carry: () => [{ g: cyl(.13, .13, .36, 10), c: 0x17141e }, { g: cyl(.134, .134, .15, 10), c: 0xb04dff, glow: .5 }, { g: cyl(.1, .13, .04, 10), p: [0, .2, 0], c: 0xd5d9de }],
  alco_carry: () => [...bottle(-.06, -.2, 0, 0xbfe9f5, 1.35, [0, 0, .12]), ...bottle(.1, -.2, 0, 0xbfe9f5, 1.35, [0, 0, -.15]), B(-.07, -.06, .06, .09, .1, .04, WHITE), B(.1, -.06, .06, .09, .1, .04, 0x2f66c4)],
  brick: () => [B(0, 0, 0, .34, .15, .18, 0xc4552f)],
  card: () => [B(0, 0, 0, .26, .4, .03, 0xfff0c0, { glow: .4 }), B(0, 0, 0, .19, .32, .045, 0, { team: 1, glow: .7 })],
  bullet: () => [B(0, 0, 0, .05, .05, .55, 0xffe9a0, { glow: 1 })],
  orb: () => [{ g: ball(.15, 1), p: [0, 0, 0], c: 0xffe27a, glow: 1 }, B(0, 0, 0, .07, .56, .07, 0xfff6cf, { glow: 1 }), B(0, .08, 0, .38, .07, .07, 0xfff6cf, { glow: 1 })], // магия попа: светящийся крест
  meteor: () => [{ g: ball(.34, 0), c: 0x5a3a2c }, { g: ball(.3, 1), p: [.05, -.09, .04], c: 0xff7a22, glow: 1 }, { g: ball(.17, 0), p: [-.2, .12, -.12], c: 0x3c2a24 }], // камень огненного дождя
  flask: () => bottle(0, -.2, 0, 0x3f9a4a, 1.4, [0, 0, 0]),
};
// --- новые места. f — номер окна: такие окна сами загораются, гаснут и мигают (см. makeMaterial) ---
const win = (x, y, z, w, h, side, i) => B(x, y, z, side ? .05 : w, h, side ? w : .05, 0xffdf8a, { f: 1 + i });
Object.assign(PROPS, {
  // рынок
  stall: () => [B(0, .42, .1, 1.7, .1, .7, WOOD), B(0, .2, .1, 1.6, .4, .6, 0x7a6a58), ...[[-.85, -.4], [.85, -.4], [-.85, .42], [.85, .42]].map(([x, z]) => B(x, .72, z, .05, 1.44, .05, STEEL)), ...seq(6, i => B(-.8 + i * .32, 1.5, 0, .32, .05, 1.05, i % 2 ? WHITE : 0, { r: [.18, 0, 0], glow: .06, ...(i % 2 ? {} : { team: 1 }) })),
    ...seq(5, i => ({ g: ball(.1, 0), p: [-.65 + i * .16, .53, .1 + (i % 2) * .15], c: [0xd8402e, 0xe8a53a, 0x5f9a3e][i % 3] })), B(.45, .56, .1, .5, .2, .4, 0x8a5a9a), B(.3, 1.0, -.4, .34, .5, .06, 0x3f6fb0), B(.7, 1.0, -.4, .3, .5, .06, 0xb03a4a), B(-.4, 1.0, -.4, .8, .5, .04, 0xc9a86a)],
  container: () => [B(0, .62, 0, 1.94, 1.2, .92, 0, { team: 1 }), ...seq(9, i => [-1, 1].map(k => B(-.86 + i * .215, .62, k * .465, .07, 1.1, .03, 0, { team: 1 }))), ...[-.96, .96].flatMap(x => [-.44, .44].map(z => B(x, .62, z, .07, 1.24, .07, 0x4a4846))), B(.98, .62, 0, .03, 1.05, .04, 0x2f2d2c), B(0, 1.24, 0, 1.96, .04, .94, 0x5a5754)],
  marketgate: () => [...[-2.3, 2.3].map(x => B(x, 1.1, 0, .16, 2.2, .16, 0x3f6f8a)), B(0, 2.2, 0, 4.8, .5, .1, 0xb8382f), ...seq(9, i => ({ g: ball(.07, 0), p: [-2.2 + i * .55, 2.5, 0], c: [GOLD, 0xff5a4a, 0x6fd08a][i % 3], glow: .8, f: 40 + i }))],
  // заправка
  gashouse: () => [B(0, .08, 0, 3.8, .16, 2.8, CONC2), B(0, .85, -.2, 3.2, 1.5, 1.9, WHITE), B(0, .5, -.2, 3.24, .3, 1.94, RED), B(0, 1.68, -.1, 3.6, .22, 2.4, RED), B(0, 1.82, -.1, 3.4, .06, 2.2, 0x8f98a3), win(-.7, 1.05, .77, 1.2, .55, 0, 1), B(.8, .75, .77, .6, 1.15, .06, 0x4a5a66), B(1.3, 2.05, -.6, .5, .4, .5, STEEL)],
  gaspumps: () => [B(0, .07, 0, 4.6, .14, 1.2, CONC), ...[-1.7, 1.7].map(x => B(x, 1.2, 0, .22, 2.3, .22, 0xd8d5cc)), B(0, 2.4, 0, 5.0, .34, 2.8, WHITE), B(0, 2.4, 0, 5.04, .12, 2.84, RED), B(0, 2.2, 0, 3.6, .04, .3, 0xfff4d0, { glow: 1, f: 5 }),
    ...[-.75, .75].flatMap(x => [B(x, .65, 0, .5, 1.0, .4, RED), B(x, .95, .21, .36, .24, .02, 0xbfe0c0, { glow: .6 }), B(x, 1.2, 0, .54, .1, .44, WHITE), B(x + .3, .7, .1, .06, .3, .08, 0x26242a), { g: ring(.16, .025, 9, 4), p: [x + .3, .45, .1], c: 0x26242a }])],
  // дом культуры: колонны, фронтон со звездой
  dk: () => { const w = 0xd9cfae, y = 0xc9a45a; return [B(0, .15, 0, 7.9, .3, 5.9, CONC2), B(0, 1.75, -.5, 7.2, 2.9, 4.4, y), B(0, 3.25, -.5, 7.5, .18, 4.7, w), B(0, 3.42, -.6, 6.9, .2, 4.2, 0x7a4a3a), B(0, .28, 2.35, 5.6, .26, 1.1, CONC), B(0, .2, 2.75, 6.2, .16, .5, CONC),
    ...seq(6, i => [{ g: cyl(.17, .2, 2.5, 10), p: [-2.25 + i * .9, 1.65, 2.2], c: WHITE }, B(-2.25 + i * .9, .45, 2.2, .46, .1, .46, WHITE), B(-2.25 + i * .9, 2.93, 2.2, .46, .1, .46, WHITE)]), B(0, 3.08, 1.95, 5.3, .22, 1.0, w), gable(5.5, 1.0, .9, 3.18, w, 1.98), gable(4.4, .7, .94, 3.27, 0xa84a3a, 1.98), ...star(.26, .07, GOLD, .5, [0, 3.6, 2.5], [0, 0, 0]),
    ...[-3.05, 3.05].flatMap((x, k) => [win(x, 1.2, 1.72, .6, .8, 0, 3 + k), win(x, 2.35, 1.72, .6, .6, 0, 7 + k)]), ...[-1.35, 1.35].map((x, i) => win(x, 1.4, 1.72, .7, 1.4, 0, 11 + i)), B(0, 1.1, 1.72, 1.2, 1.7, .06, 0x5a3626), ...seq(4, i => [-1, 1].map(k => win(k * 3.61, 1.9, -2.1 + i * 1.1, .6, 1.1, 1, 14 + i * 2 + (k > 0)))), { g: cyl(.025, .03, 1.3, 5), p: [0, 4.6, 1.9], c: STEEL }, B(.3, 5.05, 1.9, .55, .34, .03, RED)]; },
  // котельная с кирпичной трубой
  boiler: () => { const br = 0x8f5a48; return [B(0, .06, 0, 5.9, .12, 3.9, CONC2), B(-.7, 1.2, -.1, 4.2, 2.3, 3.2, br), B(-.7, 2.42, -.1, 4.4, .14, 3.4, 0x4e4d4c), B(-.7, .3, -.1, 4.24, .4, 3.24, 0x6f6a64), ...seq(3, i => win(-2.1 + i * 1.1, 1.5, 1.52, .7, .8, 0, 2 + i)), B(1.0, .85, 1.52, .7, 1.4, .06, 0x4a5a5a), B(-1.6, 2.7, -.6, 1.2, .5, 1.0, 0x7a7672),
    { g: cyl(.36, .58, 7.2, 12), p: [2.2, 3.6, -.5], c: 0xa0614a }, ...[2.2, 4.4, 6.4].map((y, i) => ({ g: cyl(.53 - i * .06, .55 - i * .06, .3, 12), p: [2.2, y, -.5], c: i === 2 ? WHITE : 0x7a4636 })), { g: cyl(.41, .38, .2, 12), p: [2.2, 7.2, -.5], c: 0x4a3a34 }, { g: cyl(.2, .2, 1.4, 8), p: [1.3, 1.8, -.5], r: [0, 0, H], c: 0x9a9d9e }, { g: ball(.07, 0), p: [2.2, 7.4, -.12], c: 0xff2a20, glow: 1 }]; },
  coal: () => [{ g: ball(.85), p: [0, 0, 0], s: [1.05, .75, 1], c: 0x24232a }, { g: ball(.45), p: [.5, 0, .45], s: [1, .7, 1], c: 0x2e2c34 }, ...seq(8, i => ({ g: ball(.12, 0), p: [Math.cos(i * .8) * .85, .06, Math.sin(i * .8) * .8], c: 0x1c1b20 })), B(-.5, .6, .5, .05, 1.0, .05, WOOD, { r: [.4, 0, .3] })],
  // стадион
  tribune: () => [...seq(4, i => [B(0, .2 + i * .28, .6 - i * .45, 9.8, .4 + i * .56 > 1.2 ? .3 : .3, .46, CONC), ...seq(16, k => (k * 7 + i * 3) % 9 ? [B(-4.6 + k * .61, .42 + i * .28, .62 - i * .45, .44, .08, .26, [0x3f6fb0, 0xc8b04a, 0xb0483a][i % 3])] : [])]), B(0, .55, -.85, 9.8, 1.1, .2, 0x8a8782), ...[-4.8, 4.8].map(x => B(x, .7, -.1, .08, 1.4, 1.8, 0x7a7772)), B(0, 1.95, -.95, 3.0, 1.0, .12, 0x26302c), B(-.7, 1.95, -.88, .4, .6, .02, 0xffb83a, { glow: .9 }), B(0, 1.95, -.88, .1, .3, .02, 0xffb83a, { glow: .9 }), B(.7, 1.95, -.88, .4, .6, .02, 0xffb83a, { glow: .9, f: 3 }), ...[-1.2, 1.2].map(x => B(x, 1.3, -.95, .1, .7, .1, STEEL))],
  field: () => { const L = (x, z, w, d) => B(x, .025, z, w, .02, d, 0xd8dcd0); return [L(0, -4.2, 13, .1), L(0, 4.2, 13, .1), L(-6.5, 0, .1, 8.5), L(6.5, 0, .1, 8.5), L(0, 0, .1, 8.4), { g: ring(1.3, .045, 24, 4), p: [0, .015, 0], r: [H, 0, 0], c: 0xd8dcd0 }, ...[-1, 1].flatMap(k => [L(k * 5, 0, .1, 4.2), L(k * 5.75, 2.1, 1.5, .1), L(k * 5.75, -2.1, 1.5, .1)]), { g: ball(.14, 1), p: [1.8, .15, 1.2], c: WHITE }, ...seq(9, i => ({ g: cyl(.5 + (i % 3) * .15, .5 + (i % 3) * .15, .012, 8), p: [-5.6 + (i * 37 % 11), .01, -3 + (i * 17 % 6)], c: 0x7a6a50 }))]; },
  goal: () => [...[-1.35, 1.35].map(z => B(.35, .6, z, .08, 1.2, .08, WHITE)), B(.35, 1.2, 0, .08, .08, 2.78, WHITE), ...[-1.35, 1.35].map(z => B(0, .6, z, .04, 1.35, .04, 0xb8b8b4, { r: [0, 0, -.55] })), ...seq(6, i => B(.02, .55, -1.1 + i * .44, .015, 1.3, .015, 0xc8c8c4, { r: [0, 0, -.55] })), ...seq(3, i => B(.18 - i * .2, .95 - i * .35, 0, .015, .015, 2.7, 0xc8c8c4))],
  // кладбище
  railing2: () => [B(0, .1, 0, 1, .05, .05, 0x3f5f6a), B(0, .55, 0, 1, .05, .05, 0x3f5f6a), ...seq(5, i => [B(-.4 + i * .2, .35, 0, .03, .66, .03, 0x3f5f6a), { g: cone(.035, .09, 4), p: [-.4 + i * .2, .72, 0], c: GOLD }]), B(-.5, .4, 0, .07, .8, .07, 0x35505a)],
  grave: () => [{ g: ball(.42), p: [0, 0, .12], s: [.75, .4, 1.05], c: 0x5a4a3c }, B(0, .06, -.32, .6, .12, .26, 0x77787a), B(0, .42, -.34, .46, .64, .1, 0x4a4c52), B(0, .56, -.28, .16, .2, .02, 0xcac6bc), B(0, .3, -.28, .3, .03, .02, 0xb0aca0), ...seq(3, i => ({ g: ball(.06, 0), p: [-.12 + i * .12, .2, .1], c: [0xd84a5a, 0xe8c84a, 0xd86aa8][i] }))],
  cross: () => [{ g: ball(.42), p: [0, 0, .12], s: [.75, .4, 1.05], c: 0x5a4a3c }, B(0, .5, -.34, .08, 1.0, .08, 0x6a4a34), B(0, .72, -.34, .46, .07, .07, 0x6a4a34), B(0, .87, -.34, .24, .05, .06, 0x6a4a34), B(0, .42, -.34, .28, .05, .06, 0x6a4a34, { r: [0, 0, -.4] }), { g: ring(.13, .045, 9, 4), p: [0, .3, -.27], c: 0x4a7a4a }],
  // автостанция и ПАЗик
  station: () => { const w = 0xbfb8a8, b = 0x4a7a94; return [B(0, .08, 0, 6.9, .16, 2.9, CONC2), B(0, .95, -.3, 6.4, 1.7, 2.0, w), B(0, 1.88, .05, 6.9, .2, 2.9, b), B(-2.2, 2.6, -.3, 1.7, 1.3, 1.6, w), B(-2.2, 3.3, -.3, 1.9, .12, 1.8, b), { g: cyl(.42, .42, .08, 14), p: [-2.2, 2.65, .54], r: [H, 0, 0], c: WHITE, glow: .3 }, B(-2.2, 2.76, .6, .04, .26, .02, BLACK), B(-2.1, 2.65, .6, .22, .04, .02, BLACK), ...seq(4, i => win(-.9 + i * 1.05, 1.1, .72, .8, .75, 0, 3 + i)), B(-2.2, .75, .72, 1.0, 1.25, .06, 0x5a4636), ...[-3.2, -1, 1, 3.2].map(x => B(x, .95, 1.25, .1, 1.8, .1, STEEL)), B(2.6, .7, .74, .5, .7, .04, 0xe8dfc4)]; },
  paz: () => { const c = 0xd8d0b8, b = 0x3f7aa4, gl = 0x86aebc; return [B(0, .34, 0, 3.4, .22, 1.3, 0x2c2a2e), B(0, .72, 0, 3.6, .56, 1.4, b), B(0, 1.22, 0, 3.6, .56, 1.38, c), B(0, 1.56, 0, 3.4, .16, 1.26, c), B(0, 1.26, 0, 3.2, .4, 1.42, gl), ...seq(6, i => B(-1.6 + i * .64, 1.26, 0, .09, .44, 1.44, c)), ...[-1, 1].map(k => B(k * 1.8, 1.24, 0, .04, .46, 1.1, gl)), ...[[-1.05, .62], [1.05, .62], [-1.05, -.62], [1.05, -.62]].map(([x, z]) => ({ g: cyl(.27, .27, .18, 10), p: [x, .27, z], r: [H, 0, 0], c: 0x26242c })), ...[-.42, .42].map(z => ({ g: cyl(.11, .11, .05, 9), p: [1.82, .66, z], r: [0, 0, H], c: 0xfff0b8, glow: .7 })), B(1.84, .4, 0, .08, .12, 1.4, WHITE), B(.55, .82, .71, .5, 1.1, .02, 0x55707c), B(1.81, 1.55, 0, .03, .14, .6, 0xfff0b0, { glow: .5 }), B(-1.2, .72, .71, .5, .2, .02, RUST)]; },
  bags: () => [[-.18, .2, 0, .5, .4, .32], [.24, .16, .2, .42, .32, .3], [.1, .52, 0, .44, .24, .3]].flatMap(([x, y, z, w, h, d], i) => [B(x, y, z, w, h, d, 0xd8d0c4), ...[-.12, .08].map(q => B(x + q, y, z, .05, h + .01, d + .01, i % 2 ? RED : 0x3f6fb0)), B(x, y, z, w + .01, .05, d + .01, i % 2 ? RED : 0x3f6fb0)]),
  // мелочь
  tower: () => { const c = 0x8a9298, r = 0x9c6a4a; return [B(0, .06, 0, 2.7, .12, 2.7, CONC2), { g: cyl(.5, .55, 4.4, 10), p: [0, 2.3, 0], c }, { g: cyl(1.2, .55, .7, 12), p: [0, 4.6, 0], c: r }, { g: cyl(1.2, 1.2, 1.6, 12), p: [0, 5.7, 0], c }, { g: cone(1.35, .8, 12), p: [0, 6.9, 0], c: r }, ...[5.1, 6.3].map(y => ({ g: cyl(1.23, 1.23, .1, 12), p: [0, y, 0], c: r })), ...[-.13, .13].map(x => B(x, 3.0, .62, .03, 5.6, .03, 0x4a4e54)), ...seq(14, i => B(0, .4 + i * .4, .62, .26, .03, .03, 0x4a4e54)), B(0, .7, .52, .5, 1.1, .1, 0x5a4636)]; },
  pigeons: () => { const b = 0x4a86b0; return [...[[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]].map(([x, z]) => B(x, .6, z, .1, 1.2, .1, WOOD)), B(0, 1.75, 0, 1.6, 1.1, 1.6, b), ...seq(5, i => B(0, 1.3 + i * .22, 0, 1.63, .025, 1.63, 0x35648a)), gable(1.95, .7, 1.9, 2.3, 0x9a4a3a), ...seq(3, i => [B(-.45 + i * .45, 1.8, .82, .22, .26, .04, 0x1f1c1c), B(-.45 + i * .45, 1.64, .9, .3, .03, .16, WOOD)]), ...seq(5, i => { const x = -.5 + i * .27, y = i % 2 ? 1.72 : 3.0 - Math.abs(x) * .7 - .02, z = i % 2 ? .94 : -.3; return [{ g: ball(.08, 0), p: [x, y, z], s: [.8, .8, 1.3], c: i % 3 ? 0xd8dce0 : 0x8a90a0 }, { g: ball(.045, 0), p: [x, y + .08, z + .08], c: 0x8a90a0 }]; }), ...[-.13, .13].map(x => B(x - .3, .7, .95, .04, 1.4, .04, WOOD, { r: [-.2, 0, 0] })), ...seq(5, i => B(-.3, .2 + i * .25, 1.03 - i * .05, .28, .03, .03, WOOD))]; },
  shell: () => { const g = new THREE.CylinderGeometry(.92, .92, 1.8, 10, 1, false, H, Math.PI); g.rotateX(H); return [{ g, p: [0, .55, 0], c: 0, team: 1 }, ...[-.92, .92].map(x => B(x, .28, 0, .04, .56, 1.8, 0, { team: 1 })), B(0, .6, .91, 1.5, 1.1, .03, 0x55524e), ...seq(4, i => B(0, .25 + i * .26, .93, 1.5, .03, .02, 0x3c3a38)), ...[-.5, 0, .5].map(z => ({ g: ring(.94, .02, 12, 4), p: [0, .55, z], c: 0x4a4846 })), B(.4, .4, .94, .4, .3, .02, RUST)]; },
  plane: () => { const s = 0xa8b0b8; return [B(0, .12, 0, 3.9, .24, 3.9, 0x8d8b87), B(0, .32, 0, 2.6, .2, 2.6, 0x9a9894), { g: cyl(.16, .4, 2.2, 6), p: [0, 1.4, .1], r: [.2, 0, 0], c: 0x7f8480 }, B(0, .8, .5, .8, .3, .03, GOLD),
    ...(() => { const T = l => l.map(p => { const [x, y, z] = p.p, a = -.35, c = Math.cos(a), d = Math.sin(a), g = p.g.clone(); if (p.r) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...p.r))); if (p.s) g.scale(...p.s); g.rotateX(a); return { ...p, g, r: undefined, s: undefined, p: [x, 2.75 + y * c - z * d, y * d + z * c] }; });
      const wing = k => { const g = new THREE.ExtrudeGeometry(new THREE.Shape([[0, .5], [1.6, -.55], [1.6, -.85], [0, -.5]].map(p => new THREE.Vector2(p[0] * k, p[1]))), { depth: .06, bevelEnabled: false }); g.rotateX(H); return { g, p: [k * .2, 0, 0], c: s }; };
      return T([{ g: cyl(.24, .3, 2.6, 9), p: [0, 0, 0], r: [H, 0, 0], c: s }, { g: cyl(.12, .24, .5, 9), p: [0, 0, 1.5], r: [H, 0, 0], c: s }, { g: cyl(.09, .11, .04, 9), p: [0, 0, 1.76], r: [H, 0, 0], c: BLACK }, { g: ball(.2), p: [0, .24, .6], s: [.8, .8, 1.8], c: 0x7fb0c4 }, wing(1), wing(-1), B(0, .55, -1.1, .05, .8, .5, s, { r: [-.4, 0, 0] }), B(0, .5, -1.2, 1.3, .05, .35, s), ...star(.13, .03, RED, .3, [1.1, .07, -.2], [-H, 0, 0]), ...star(.13, .03, RED, .3, [-1.1, .07, -.2], [-H, 0, 0])]); })()]; },
  // промзона
  factory: () => { const w = 0x9a9488, br = 0x85604e; return [B(0, .08, 0, 11.8, .16, 5.8, CONC2), B(-1, 1.5, 0, 9.4, 2.8, 5.0, w), B(-1, .5, 0, 9.44, .7, 5.04, br), ...seq(4, i => { const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-1.15, 0], [1.15, 0], [-1.15, 1.1]].map(p => new THREE.Vector2(...p))), { depth: 5.0, bevelEnabled: false }); return [{ g, p: [-4.5 + i * 2.35, 2.9, -2.5], c: 0x5f5e5c }, B(-5.68 + i * 2.35, 3.4, 0, .06, .7, 4.4, 0xb8d0d4, { f: 60 + i })]; }), // пила на крыше
    ...seq(6, i => win(-5.0 + i * 1.5, 1.9, 2.52, 1.0, .7, 0, 2 + i)), B(1.9, .95, 2.54, 1.5, 1.7, .06, 0x4a5a5a), ...seq(4, i => B(1.35 + i * .37, .95, 2.58, .04, 1.7, .03, 0x35403f)),
    ...[[4.6, -1.6, 6.6], [4.7, .6, 5.2]].flatMap(([x, z, h]) => [{ g: cyl(.32, .46, h, 11), p: [x, h / 2, z], c: 0xa0705a }, ...seq(3, i => ({ g: cyl(.42 - i * .035, .43 - i * .035, .28, 11), p: [x, h * (.5 + i * .22), z], c: i % 2 ? WHITE : 0xb8382f })), { g: ball(.07, 0), p: [x, h + .12, z], c: 0xff2a20, glow: 1 }]), { g: cyl(.18, .18, 2.0, 8), p: [4.0, 2.2, -1.0], r: [0, 0, H], c: 0x9a9d9e }, { g: cyl(.6, .6, 1.8, 10), p: [4.7, .95, 2.0], c: 0x7a8288 }]; },
  tank: () => [{ g: cyl(1.35, 1.35, 2.0, 14), p: [0, 1.0, 0], c: 0, team: 1 }, { g: cone(1.4, .35, 14), p: [0, 2.17, 0], c: 0x8a8e90 }, ...[.6, 1.4].map(y => ({ g: cyl(1.38, 1.38, .06, 14), p: [0, y, 0], c: 0x77797a })), ...seq(8, i => B(1.2 * Math.cos(2.2 + i * .16), .25 + i * .25, 1.2 * Math.sin(2.2 + i * .16) + .25, .3, .04, .3, STEEL)), B(.3, 1.1, 1.36, .9, .35, .03, RUST), { g: cyl(.1, .1, .8, 7), p: [1.2, .2, .8], r: [H, 0, 0], c: 0x5f5e5c }],
  barrels: () => [[-.22, -.2, 0x3f6f8a], [.24, -.15, 0xb0683a], [0, .24, 0x5f7a4a]].flatMap(([x, z, c]) => [{ g: cyl(.2, .2, .56, 9), p: [x, .28, z], c }, ...[.18, .4].map(y => ({ g: cyl(.21, .21, .03, 9), p: [x, y, z], c: 0x4a4846 }))]),
  // железная дорога: вагоны вдоль оси x
  wagon: () => [B(0, .42, 0, 3.7, .16, 1.2, 0x33302e), ...[-1.3, -.85, .85, 1.3].flatMap(x => [-.5, .5].map(z => ({ g: cyl(.2, .2, .1, 9), p: [x, .22, z], r: [H, 0, 0], c: 0x2a282a }))), B(0, 1.25, 0, 3.6, 1.5, 1.5, 0, { team: 1 }), ...seq(9, i => [-1, 1].map(k => B(-1.68 + i * .42, 1.25, k * .76, .06, 1.5, .05, 0, { team: 1 }))), { g: cyl(.86, .86, 3.7, 10), p: [0, 1.75, 0], r: [0, 0, H], s: [.55, 1, .92], c: 0x5a5856 }, ...[-1, 1].map(k => B(0, 1.2, k * .79, .95, 1.3, .05, 0x4a4442)), B(1.1, 1.5, .8, .5, .2, .02, 0xd8d4c8), ...[-1.92, 1.92].map(x => B(x, .45, 0, .2, .14, .2, 0x26242a))],
  loco: () => { const g = 0x3f6f4a; return [B(0, .42, 0, 3.8, .18, 1.2, 0x2c2a2a), ...seq(4, i => [-.5, .5].map(z => ({ g: cyl(.21, .21, .1, 9), p: [-1.35 + i * .9, .22, z], r: [H, 0, 0], c: 0x2a282a }))), B(.4, 1.1, 0, 2.7, 1.1, 1.1, g), B(-1.2, 1.4, 0, 1.1, 1.75, 1.45, g), B(-1.2, 1.75, 0, 1.14, .5, 1.3, 0x86aebc), B(-1.2, 1.75, 0, .9, .5, 1.48, 0x86aebc), B(-1.2, 2.32, 0, 1.3, .1, 1.6, 0x35403a), B(.4, .85, 0, 2.74, .16, 1.14, RED), { g: cyl(.12, .12, .3, 8), p: [1.0, 1.8, 0], c: 0x2a282a }, { g: ball(.13, 1), p: [1.76, 1.45, 0], c: 0xfff0b8, glow: 1 }, B(1.9, .5, 0, .1, .3, 1.2, RED), ...seq(4, i => B(-.3 + i * .5, 1.15, 0, .28, .5, 1.13, 0x2f5638))]; },
  crossing: () => [B(0, .15, 0, .35, .3, .35, CONC2), B(0, .9, 0, .09, 1.6, .09, 0x4a4c50), ...seq(6, i => B(.35 + i * .5, .85, .08, .5, .1, .06, i % 2 ? WHITE : RED)), B(-.3, .85, .08, .3, .2, .1, 0x3a3a3c), B(0, 1.55, 0, .7, .1, .06, WHITE, { r: [0, 0, .5] }), B(0, 1.55, 0, .7, .1, .06, RED, { r: [0, 0, -.5] }), B(0, 1.25, .06, .6, .22, .06, BLACK)],
  // мост: перила по краю и настил
  railing: () => [B(0, -.28, 0, 1, .5, .14, 0x8a8782), B(0, .04, 0, 1.02, .12, .22, 0xa3a19b), ...[.4, .68].map(y => B(0, y, 0, 1, .05, .05, 0x5f8494)), ...[-.5, 0].map(x => B(x, .38, 0, .07, .64, .07, 0x4f7484))],
  deck: () => [...seq(4, i => B(0, .0, -.375 + i * .25, 1.0, .07, .23, i % 2 ? 0x8a6848 : 0x7a5a3e)), ...[-.4, .4].map(x => B(x, -.1, 0, .12, .14, 1, 0x5a4432)), B(.4, -.4, 0, .12, .6, .12, 0x4a382c)],
  // зима
  fir: () => [{ g: cyl(.07, .1, .5, 6), p: [0, .25, 0], c: 0x5a4434 }, ...[[.62, .85, .75], [.5, .8, 1.25], [.36, .75, 1.75], [.2, .5, 2.2]].map(([r, h, y]) => ({ g: cone(r, h, 8), p: [0, y, 0], c: 0, team: 1 }))],
  elka: () => [{ g: cyl(.95, 1.0, .2, 10), p: [0, .1, 0], c: 0x8f8d88 }, { g: cyl(.1, .14, .6, 6), p: [0, .4, 0], c: 0x5a4434 }, ...[[.95, 1.2, 1.1], [.78, 1.1, 1.8], [.58, 1.0, 2.45], [.34, .8, 3.05]].map(([r, h, y]) => ({ g: cone(r, h, 10), p: [0, y, 0], c: 0x2f5a3c })), ...seq(26, i => { const y = .75 + i * .1, r = .9 - i * .031; return { g: ball(.065, 0), p: [Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r], c: [0xff4a3a, 0xffd23a, 0x4aa8ff, 0x6fe06a][i % 4], glow: 1, f: 40 + i % 8 }; }), ...star(.2, .07, 0xff3a2a, 1, [0, 3.6, 0], [0, 0, 0])],
});
// --- жилые дома: стоят на том же месте 10×3, что и панелька (какой где, решает genMap), и два своих участка ---
const roofX = (w, h, d, y, c) => { const r = gable(d, h, w, 0, c); r.g.rotateY(H); r.p = [0, y, 0]; return r; }; // двускатная крыша, конёк вдоль дома
const aerial = (x, y, z) => [B(x, y + .4, z, .04, .8, .04, STEEL), B(x, y + .75, z, .55, .04, .04, STEEL), B(x, y + .6, z, .4, .04, .04, STEEL)];
const porch = (x, z, c = 0x5a4636) => [B(x, .4, z + .02, .46, .74, .06, c), B(x, .84, z + .22, .74, .07, .5, 0x7f8790)];
const ends = (n, f) => [-1, 1].flatMap(k => seq(n, i => f(k, i))); // торцы: k — какой, i — этаж
const wash = [0xd8d4c8, 0x8fb0c4, 0xc98a6a, 0x9aa58a];
Object.assign(PROPS, {
  // хрущёвка: пять низких этажей кирпича, шиферная крыша, балкончики с бельём
  hrush: () => [B(0, 1.65, 0, 9.5, 3.3, 2.3, 0, { team: 1 }), B(0, .14, 0, 9.6, .28, 2.4, 0x7d7871), B(0, 3.34, 0, 9.8, .1, 2.7, 0xd6d0c2), roofX(9.8, .62, 2.7, 3.38, 0x84888a), ...seq(16, i => { const q = roofX(.05, .62, 2.7, 3.41, 0x676b6e); q.p[0] = -4.6 + i * .613; return q; }), ...seq(5, i => B(-3.6 + i * 1.8, 3.8, (i % 2 ? -.35 : .4), .3, .6, .3, 0x8a5a48)),
    ...seq(5, f => seq(10, i => { const x = -4.28 + i * .95, y = .58 + f * .6; if (i === 2 || i === 7) return f ? [win(x, y - .28, 1.16, .34, .3, 0, i + f)] : porch(x, 1.15); const b = f && (i === 1 || i === 4 || i === 5 || i === 8);
      return [win(x, y, 1.16, .44, .34, 0, i + f * 10), B(x, y - .2, 1.17, .52, .04, .06, 0xd6d0c2), ...(b ? [B(x, y - .24, 1.36, .74, .05, .4, 0xb8b2a4), B(x, y - .1, 1.55, .74, .24, .03, [0x6f8f9a, 0xa07a5a, 0x7a8a6a, 0xb0aa9a][(i * 3 + f) % 4]), ...((i + f) % 3 ? [] : [B(x - .12, y + .06, 1.5, .2, .24, .02, wash[f % 4]), B(x + .14, y + .08, 1.5, .16, .2, .02, wash[(f + 2) % 4])])] : [])]; })),
    ...ends(5, (k, f) => win(k * 4.76, .58 + f * .6, .5, .36, .34, 1, f + 3)), B(0, .36, 1.2, 9.4, .05, .05, 0xc9a03a)], // жёлтая газовая труба
  // «корабль»: длинный белый борт, ленты приземистых окон, на торцах палубы-лоджии, сверху рубка
  korabl: () => { const d = 0x4f565c, w = 0xd9dad6; return [B(0, 2.25, 0, 8.7, 3.8, 2.2, 0, { team: 1 }), B(0, .2, 0, 8.4, .4, 2.0, 0x5f6468), B(0, 4.2, 0, 9.9, .14, 2.6, w), B(0, 4.32, 0, 9.4, .12, 2.1, 0x6f7478),
    ...seq(7, f => { const y = .72 + f * .52; return [B(0, y, 1.1, 8.6, .27, .05, d), B(0, y, -1.1, 8.6, .27, .05, d), ...seq(11, i => i === 3 || i === 7 ? [B(-4 + i * .8, y, 1.12, .3, .5, .06, 0, { team: 1 }), win(-4 + i * .8, y + .2, 1.16, .14, .2, 0, f + i)] : [win(-4 + i * .8, y, 1.13, .56, .23, 0, i * 3 + f * 7)]),
      ...[-1, 1].flatMap(k => [B(k * 4.62, y - .26, 0, .62, .06, 2.5, w), B(k * 4.9, y - .13, 0, .05, .24, 2.5, w), win(k * 4.36, y + .06, .55, .5, .3, 1, f + 20), win(k * 4.36, y + .06, -.5, .5, .3, 1, f + 27)])]; }),
    ...[-1, 1].flatMap(k => [-1.22, 1.22].map(z => B(k * 4.62, 2.2, z, .62, 4.0, .07, 0, { team: 1 }))), ...[-1.6, 1.6].flatMap(x => porch(x, 1.1, 0x3f6f8a)),
    B(-1.6, 4.68, 0, 1.6, .62, 1.3, w), B(-1.6, 4.72, .67, 1.3, .2, .04, d), B(1.6, 4.6, 0, 1.2, .46, 1.2, w), { g: cyl(.13, .16, .5, 9), p: [.2, 4.6, 0], c: 0xb0483a }, ...aerial(-2.1, 4.95, 0), ...aerial(3.4, 4.3, .3)]; },
  // брежневка: высокая панелька, цветные лоджии столбиками, мозаика на торцах
  brezhnevka: () => { const P = [0x5f8f9a, 0xc08a4a, 0xa8584a]; return [B(0, 2.4, 0, 9.5, 4.7, 2.3, 0, { team: 1 }), B(0, .18, 0, 9.6, .36, 2.4, 0x6f7276), B(0, 4.82, 0, 9.7, .2, 2.5, 0xc4c2ba), B(0, 4.93, 0, 9.4, .03, 2.2, 0x56585a), ...seq(7, f => B(0, .64 + f * .57, 0, 9.53, .035, 2.33, 0x85888a)),
    ...seq(8, f => seq(9, i => { const x = -4.24 + i * 1.06, y = .5 + f * .56; if (!f && i % 4 === 2) return porch(x, 1.15); if (f && i % 4 === 0) return [B(x, y - .02, 1.3, .86, .5, .26, 0x4a4c50), B(x, y - .14, 1.44, .9, .26, .05, P[(i / 4 + (f > 4 ? 1 : 0)) % 3]), ...[-.45, .45].map(q => B(x + q, y, 1.3, .05, .56, .32, 0xc4c2ba)), ...((i + f) % 3 ? [] : [win(x, y + .1, 1.45, .8, .2, 0, i + f * 9)])]; return [win(x, y, 1.16, .46, .32, 0, i + f * 9)]; })),
    ...ends(8, (k, f) => B(k * 4.77, .5 + f * .56, 0, .04, .5, 1.1, P[f % 3])), ...ends(8, (k, f) => [win(k * 4.77, .5 + f * .56, .82, .3, .32, 1, f)]), ...[-2.12, 2.12].flatMap(x => [B(x, 5.2, -.2, 1.1, .6, 1.2, 0x9a9a96), B(x, 5.52, -.2, 1.2, .06, 1.3, 0x6f7276)]), ...aerial(.2, 4.9, .3), ...aerial(-4, 4.9, 0)]; },
  // сталинка: рустованный низ, арка во двор, эркеры, карниз и башенки
  stalinka: () => { const w = 0xe4dcc6; return [B(0, 2.0, 0, 9.3, 3.8, 2.2, 0, { team: 1 }), B(0, .5, 0, 9.5, 1.0, 2.36, 0xb3a68e), ...seq(3, i => B(0, .28 + i * .27, 0, 9.53, .03, 2.39, 0x8f846f)), B(0, 1.04, 0, 9.6, .09, 2.46, w), B(0, 3.62, 0, 9.5, .08, 2.36, w), B(0, 3.94, 0, 9.8, .14, 2.7, w), ...seq(24, i => B(-4.6 + i * .4, 3.82, 1.24, .13, .12, .16, w)), roofX(9.4, .5, 2.4, 4.0, 0x6a5148),
    B(0, .75, 1.16, 1.2, 1.5, .1, 0x2c2826), { g: cyl(.6, .6, .1, 14), p: [0, 1.5, 1.16], r: [H, 0, 0], c: 0x2c2826 }, { g: new THREE.TorusGeometry(.66, .09, 5, 12, Math.PI), p: [0, 1.5, 1.2], c: w }, ...[-.66, .66].map(x => B(x, .75, 1.2, .17, 1.5, .1, w)),
    ...seq(5, f => seq(10, i => { const x = -4.23 + i * .94, y = .58 + f * .68, mid = i === 4 || i === 5; if (mid && f < 3) return []; const e = (i === 1 || i === 8) && f, z = e ? 1.52 : 1.13; return [...(e ? [B(x, y, 1.3, .72, .68, .4, 0, { team: 1 }), B(x, y - .33, 1.32, .8, .06, .46, w)] : []), win(x, y, z, .36, .42, 0, i + f * 10), B(x, y + .27, z, .5, .06, .1, w)]; })),
    ...[-3, -1.88, 1.88, 3].map(x => B(x, 2.35, 1.14, .13, 2.5, .08, w)), ...[-3.3, 3.3].flatMap(x => [B(x, 4.3, .5, 1.1, .7, 1.2, 0, { team: 1 }), B(x, 4.68, .5, 1.3, .1, 1.4, w), { g: cone(1.0, .6, 4), p: [x, 5.02, .5], r: [0, Math.PI / 4, 0], c: 0x6a5148 }, win(x, 4.3, 1.11, .36, .36, 0, 70)]),
    gable(2.2, .62, .3, 4.0, w, 1.12), ...star(.17, .05, 0xb0483a, .3, [0, 4.24, 1.3], [0, 0, 0]), ...ends(4, (k, f) => [win(k * 4.67, 1.26 + f * .68, .45, .36, .42, 1, f), win(k * 4.67, 1.26 + f * .68, -.45, .36, .42, 1, f + 5)]), ...[-2.4, 2.4].map(x => B(x, .42, 1.2, .46, .8, .06, 0x5a3a2a))]; },
  // дом на ножках: первый этаж пустой, дом держат косые бетонные опоры
  nozhki: () => { const c = 0xb4b0a6; return [B(0, .05, 0, 9.4, .1, 2.4, 0x8b8983), ...seq(6, i => [-.55, .55].flatMap(z => [-1, 1].map(k => B(-4 + i * 1.6 + k * .2, .66, z, .2, 1.25, .34, c, { r: [0, 0, -k * .3] })))), ...[-2.4, 2.4].flatMap(x => [B(x, .65, -.1, .9, 1.2, 1.3, 0x5c6468), win(x, .65, .57, .7, .8, 0, 90)]), B(0, 1.32, 0, 9.7, .16, 2.5, c), B(0, 3.0, 0, 9.5, 3.3, 2.2, 0, { team: 1 }), B(0, 4.7, 0, 9.7, .14, 2.45, c), B(0, 4.78, 0, 9.4, .03, 2.15, 0x6a6058), ...[-3.6, 0, 3.6].map(x => B(x, 4.8, -.3, 1.4, .03, 1.0, 0x54504c)),
    ...seq(6, f => { const y = 1.72 + f * .53; return [B(0, y - .25, 1.18, 9.5, .05, .22, c), ...seq(12, i => [win(-4.35 + i * .79, y + .02, 1.11, .5, .32, 0, i + f * 12), ...((i + f * 2) % 4 ? [] : [B(-4.35 + i * .79, y - .12, 1.29, .74, .22, .05, [0xc9a03a, 0xb0583f, 0x5f8494][f % 3])])])]; }), ...seq(13, i => B(-4.74 + i * .79, 3.0, 1.18, .06, 3.3, .22, c)),
    ...ends(6, (k, f) => [win(k * 4.76, 1.74 + f * .53, 0, .5, .32, 1, f + 9)]), B(-2.4, 5.0, 0, 1.3, .5, 1.2, 0x8f8d88), B(2.4, 5.0, 0, 1.3, .5, 1.2, 0x8f8d88), ...aerial(0, 4.75, .2)]; },
  // малосемейка: двери выходят на общие галереи, сбоку лестница из стеклоблоков
  malosem: () => { const c = 0xc2bdb0; return [B(.5, 1.95, -.3, 8.3, 3.9, 1.6, 0x77736b), B(.5, 3.98, -.05, 8.6, .16, 2.5, 0x7f8790), B(4.62, 1.95, -.05, .12, 3.9, 2.4, 0, { team: 1 }),
    ...seq(6, f => { const y = .1 + f * .64; return [B(.5, y, .3, 8.3, .1, 1.7, c), B(.5, y + .15, 1.13, 8.3, .22, .06, 0, { team: 1 }), ...seq(2, i => B(-2.58 + ((f * 3 + i * 2) % 4) * 2.06, y + .15, 1.17, 1.0, .22, .04, [0xb0583f, 0x5f8494, 0xc9a03a][(f + i) % 3])), ...seq(8, i => [B(-3.1 + i * 1.03, y + .3, .52, .28, .5, .05, [0x6a4a38, 0x4a5f6a, 0x7a3a30][(i * 5 + f) % 3]), win(-2.68 + i * 1.03, y + .38, .52, .36, .3, 0, i + f * 8), ...((i * 7 + f * 5) % 6 ? [] : [B(-2.8 + i * 1.03, y + .42, 1.1, .5, .22, .02, wash[(i + f) % 4])])])]; }), ...seq(4, i => B(-1.55 + i * 2.06, 1.95, 1.12, .1, 3.8, .1, c)),
    B(-4.2, 2.2, 0, 1.2, 4.4, 2.3, 0, { team: 1 }), B(-4.2, 2.4, 1.16, .74, 3.4, .05, 0x8fb0b0, { f: 33 }), ...seq(9, i => B(-4.2, .9 + i * .38, 1.19, .74, .03, .03, c)), ...seq(3, i => B(-4.4 + i * .2, 2.4, 1.19, .03, 3.4, .03, c)), ...porch(-4.2, 1.16), B(-4.2, 4.45, 0, 1.4, .12, 2.5, 0x7f8790), ...ends(1, k => k < 0 ? B(-4.82, 2.6, 0, .04, 2.6, .8, 0xa8584a) : B(4.7, 2.2, 0, .04, 2.6, .8, 0xa8584a)), ...aerial(1.5, 4.05, 0), ...aerial(3.6, 4.05, -.3), { g: cyl(.3, .26, .1, 9), p: [2.6, 2.7, 1.3], r: [1.2, 0, 0], c: WHITE }]; },
  // башня-«свечка» 4×4: один подъезд, балконы по углам
  svechka: () => { const c = 0xc8c5bc; return [B(0, .08, 0, 3.8, .16, 3.8, CONC2), B(0, 3.3, 0, 3.0, 6.4, 3.0, 0, { team: 1 }), B(0, 6.56, 0, 3.4, .14, 3.4, c), B(0, 6.64, 0, 3.1, .03, 3.1, 0x5c5e60), B(-.3, 6.95, -.2, 1.4, .7, 1.3, 0x94928c), B(-.3, 7.33, -.2, 1.55, .08, 1.45, 0x6f7276), ...aerial(.9, 6.6, .4), ...aerial(-1.1, 6.6, .8),
    ...seq(11, f => { const y = .62 + f * .55; return [...[-.38, .38].map((x, i) => f || i ? win(x, y, 1.52, .4, .32, 0, f * 4 + i) : null).filter(Boolean), ...[-1, 1].flatMap(k => [win(k * 1.52, y, 0, .4, .32, 1, f * 4 + 2 + (k > 0)), ...(f ? [B(k * 1.3, y - .22, 1.4, .82, .06, .82, c), B(k * 1.3, y - .07, 1.8, .84, .28, .05, f % 3 ? c : 0xb0683a), B(k * 1.7, y - .07, 1.4, .05, .28, .84, f % 3 ? c : 0xb0683a), win(k * 1.12, y + .06, 1.52, .4, .4, 0, f * 4 + 3)] : [])])]; }), ...porch(-.38, 1.5)]; },
  // деревянный барак 7×3: два этажа из досок, печные трубы, крыльцо и дрова
  barak: () => { const w = 0xc9c2b0; return [B(0, .1, 0, 6.8, .2, 2.6, 0x7a756c), B(0, 1.2, 0, 6.6, 2.1, 2.3, 0, { team: 1 }), ...seq(8, i => B(0, .35 + i * .25, 0, 6.63, .025, 2.33, 0x4a3a30)), B(0, 1.24, 0, 6.66, .08, 2.36, 0x5a4636), roofX(7.1, .95, 2.9, 2.22, 0x7a4a3c), ...seq(3, i => { const q = roofX(.7, .95, 2.9, 2.24, [0x8f5a44, 0x6c6e6c, 0x8a6a50][i]); q.p[0] = [-2.6, .9, 2.9][i]; return q; }), ...[-2.2, 0, 2.2].map(x => B(x, 3.0, -.2, .3, .8, .34, 0x9a5a46)), ...[-3.3, 3.3].flatMap(x => [-1.16, 1.16].map(z => B(x, 1.2, z, .12, 2.1, .12, w))),
    ...seq(2, f => seq(6, i => !f && i === 2 ? [] : [B(-2.75 + i * 1.1, .72 + f * .98, 1.15, .6, .6, .06, w), win(-2.75 + i * 1.1, .72 + f * .98, 1.17, .42, .44, 0, i + f * 6), ...[-1, 1].map(k => B(-2.75 + i * 1.1 + k * .39, .72 + f * .98, 1.17, .14, .58, .05, [0x4f7a86, 0x5f7a55][f]))])),
    B(-.55, .62, 1.17, .5, .9, .06, 0x5a4030), B(-.55, 1.25, 1.42, 1.0, .06, .6, 0x5a4a40, { r: [.15, 0, 0] }), ...[-1, .0].map(x => B(x + -.05, .65, 1.65, .06, 1.15, .06, WOOD)), B(-.55, .12, 1.4, 1.0, .16, .5, WOOD), ...seq(9, i => ({ g: cyl(.08, .08, .4, 6), p: [2.0 + (i % 5) * .17 + (i > 4 ? .08 : 0), .14 + (i > 4 ? .15 : 0), 1.38], r: [H, 0, 0], c: i % 2 ? 0x9a7248 : 0xb08a5a })),
    ...ends(2, (k, f) => [B(k * 3.31, .72 + f * .98, 0, .05, .6, .6, w), win(k * 3.33, .72 + f * .98, 0, .42, .44, 1, f)]), { g: cyl(.2, .2, .05, 10), p: [3.36, 2.5, 0], r: [0, 0, H], c: 0x2c2a28 }]; },
});
// --- Грузия и бетонные громадины ---
Object.assign(PROPS, {
  // министерство автодорог в Тбилиси, 8×6: длинные этажи-брусья лежат крест-накрест на двух башнях
  avtodor: () => { const c = 0xcfc3a8, d = 0x3a3e42, u = 0xa89c84; let n = 0;
    const strip = (x, y, z, w, side) => [B(x, y, z, side ? .06 : w, .26, side ? w : .06, d), ...seq(Math.max(1, Math.round(w / .6)), i => { const k = Math.max(1, Math.round(w / .6)), q = -w / 2 + (i + .5) * w / k; return win(side ? x + Math.sign(x) * .02 : x + q, y, side ? z + q : z + .02, w / k - .14, .19, side, n++); })];
    // брус: середина, размеры; снизу тёмное брюхо, на гранях по две ленты окон
    const bar = (x, y, z, w, dp) => [B(x, y, z, w, 1.06, dp, c), B(x, y - .55, z, w - .16, .06, dp - .16, u), B(x, y + .55, z, w - .1, .05, dp - .1, 0x8f8878), ...[-.23, .23].flatMap(q => [...(w > 2 ? [-1, 1].flatMap(k => strip(x + k * w * .25, y + q, z + dp / 2, w * .4)) : strip(x, y + q, z + dp / 2, w * .55)), ...[-1, 1].flatMap(k => { const X = x + k * (w / 2); return dp > 2 ? [B(X, y + q, z, .06, .26, dp * .75, d), ...seq(4, i => win(X + k * .02, y + q, z + (i - 1.5) * dp * .18, dp * .13, .19, 1, n++))] : [B(X, y + q, z, .06, .26, dp * .5, d)]; })])];
    const core = (x, h) => [B(x, h / 2, -1.1, 1.25, h, 1.5, c), ...[-.16, .16].map(q => B(x + q, h / 2 + .1, -.34, .07, h, .1, 0x6a6458)), ...seq(Math.floor(h / .5), i => win(x, .5 + i * .5, -.34, .16, .3, 0, 60 + i))];
    return [B(0, .1, 0, 7.8, .2, 5.8, 0x8b887f), { g: ball(1.6), p: [-2.6, 0, -1.6], s: [1.2, .45, 1], c: 0x5f6a4a }, { g: ball(1.3), p: [2.4, 0, -1.8], s: [1.4, .4, .9], c: 0x667050 },
      ...core(-1.9, 7.2), ...core(1.9, 6.6), ...bar(-.5, 6.1, -1.1, 6.6, 1.5), ...bar(-1.9, 4.95, .25, 1.7, 4.4), ...bar(1.9, 4.5, .1, 1.7, 4.2), ...bar(.7, 3.35, -1.1, 6.0, 1.5), ...bar(1.9, 2.2, .35, 1.7, 4.2),
      ...[[-1.05, 6.9, .7], [2.7, 6.9, -.7]].map(([x, y, r]) => B(x, y, -1.1, .08, .9, .08, c, { r: [0, 0, r] })),
      { g: ball(.5), p: [-2.1, 1.0, -.4], s: [1, 2.2, .5], c: 0x55633f }, { g: ball(.4), p: [-1.6, 2.2, -.36], s: [1, 1.7, .4], c: 0x5f6d47 }, // плющ
      ...seq(4, i => [{ g: cyl(.025, .03, 1.7, 5), p: [-1.2 + i * .5, .95, 2.4], c: WHITE }, B(-1.02 + i * .5, 1.6, 2.4, .32, .22, .02, i % 2 ? 0xc8553a : WHITE), ...(i % 2 ? [] : [B(-1.02 + i * .5, 1.6, 2.4, .33, .05, .03, RED), B(-1.02 + i * .5, 1.6, 2.4, .05, .23, .03, RED)])])]; },
  // дом с круглой дырой, 10×5: слева стеклянная лестница и бурая стена с проёмом, справа два ряда бетонных рёбер, на углу хинкальная
  dyrka: () => { const c = 0xc6bba6, br = 0x6f5c54, k = 0x2a2624, stone = 0x5c605e; const s = new THREE.Shape([[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]].map(p => new THREE.Vector2(...p))), h = new THREE.Path(); h.absarc(0, .1, .84, 0, Math.PI * 2, true); s.holes.push(h);
    return [B(0, .08, 0, 9.8, .16, 4.8, CONC2), B(-4.15, 2.75, -.4, 1.2, 5.3, 3.4, c), B(-4.15, 2.5, 1.32, .76, 4.2, .05, 0x9fb8bc), ...seq(8, i => win(-4.33 + (i % 2) * .36, .8 + (i >> 1) * 1.0, 1.35, .32, .85, 0, 50 + i)), ...seq(9, i => B(-4.15, .5 + i * .5, 1.38, .78, .04, .03, 0x55595a)),
      B(-1.9, .75, -.4, 3.2, 1.4, 3.2, stone), B(-1.9, 3.3, -.55, 3.2, 3.2, 3.3, br), { g: new THREE.ExtrudeGeometry(s, { depth: .75, bevelEnabled: false, curveSegments: 18 }), p: [-1.9, 3.3, 1.1], c: br }, B(-1.9, 3.4, 1.12, 1.75, 1.75, .04, k), { g: ring(.9, .1, 22, 6), p: [-1.9, 3.4, 1.84], c: 0x84706a }, B(-1.9, 1.62, .5, 3.3, .22, 2.4, c),
      B(2.2, 1.0, -.6, 5.1, 1.9, 2.9, 0xa89f90), B(2.2, 3.4, -.7, 5.1, 3.0, 2.8, 0x4c423e), ...[1.95, 3.45, 4.95].map((y, i) => B(2.2, y, .1, 5.1, i > 1 ? .24 : .36, 2.7, c)), B(4.82, 3.4, .1, .2, 3.2, 2.7, c),
      ...seq(2, f => seq(9, i => [B(.1 + i * .53, 2.66 + f * 1.5, 1.3, .36, 1.15, .1, i % 2 ? 0xb5a994 : 0xa99d8a, { r: [f ? .42 : -.38, .25, 0] }), win(-.02 + i * .53, 2.68 + f * 1.5, .72, .2, .8, 0, i + f * 9)])), ...seq(5, i => B(.75 + i * .95, 1.15, 1.35, .22, 2.0, .5, c)),
      B(1.0, 5.3, -.8, 1.8, .7, 1.4, 0xa89f90), B(3.4, 5.2, -.8, .9, .5, 1.0, 0xa89f90), ...aerial(1.4, 5.6, -.6), ...[[-.8, 5.2], [2.4, 5.2], [4.4, 5.2]].map(([x, y]) => ({ g: ball(.2, 0), p: [x, y, .6], c: 0x66704a })), // на крыше выросли кусты
      B(-.35, .72, 1.72, 2.5, 1.2, .9, 0x3c4a4e), ...seq(4, i => win(-1.22 + i * .58, .66, 2.19, .46, .9, 0, 80 + i)), ...seq(5, i => B(-1.51 + i * .58, .72, 2.2, .07, 1.2, .06, WHITE)), B(-.35, 1.42, 1.75, 2.8, .26, 1.25, 0xb08a4a), B(-3.3, .62, 1.22, .5, 1.0, .06, 0x4a4038)]; },
  // институт робототехники, 5×5: круглая башня из острых белых рёбер и красно-белая антенна
  robot: () => { const w = 0xe6e4dc, fin = h => { const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-.34, 0], [.34, 0], [.34, h], [.12, h + .95], [-.02, h + 1.0], [-.34, h - .1]].map(p => new THREE.Vector2(...p))), { depth: .26, bevelEnabled: false }); g.translate(0, 0, 1.42); return g; };
    return [{ g: cyl(2.3, 2.4, .2, 16), p: [0, .1, 0], c: CONC2 }, { g: cyl(1.4, 1.4, 5.6, 16), p: [0, 2.9, 0], c: 0x5f7f98 }, { g: cyl(1.45, 1.45, .3, 16), p: [0, 5.75, 0], c: 0xb8b6ae }, ...seq(12, i => { const a = (i + .5) * Math.PI / 6; return [{ g: fin(5.3 + (i % 3) * .22), p: [0, .5, 0], r: [0, a, 0], c: i % 2 ? w : 0xd8d6ce }, { g: cone(.3, .8, 4), p: [Math.sin(a) * 1.85, .5, Math.cos(a) * 1.85], r: [0, a, 0], c: 0x3a3c40 }]; }),
      ...seq(9, f => seq(3, i => { const a = (i - 1) * Math.PI / 6; return { ...win(0, 0, 0, .1, .34, 0, f * 3 + i), p: [Math.sin(a) * 1.44, 1.2 + f * .52, Math.cos(a) * 1.44], r: [0, a, 0] }; })),
      ...seq(6, i => ({ g: cyl(.24 - i * .03, .27 - i * .03, .5, 6), p: [0, 6.1 + i * .5, 0], c: i % 2 ? w : 0xc03a2e })), { g: cyl(.42, .3, .14, 8), p: [0, 7.6, 0], c: 0xc03a2e }, { g: cyl(.03, .03, .8, 5), p: [0, 9.3, 0], c: 0xc03a2e }, { g: ball(.08, 0), p: [0, 9.72, 0], c: 0xff2a20, glow: 1 }]; },
  // элеватор, 9×5: две бетонные банки с зубчатым верхом, между ними стеклянная шахта
  silos: () => { const c = 0xb5b1a6, d = 0x98948a, br = 0x9a6244, k = 0x2c3034; return [B(0, .06, 0, 8.8, .12, 4.8, 0x8a857a), ...[-2.35, 2.35].flatMap((x, j) => [{ g: cyl(1.7, 1.75, 5.4, 20), p: [x, 2.75, -.5], c }, { g: cyl(1.78, 1.72, .5, 20), p: [x, 5.6, -.5], c: k }, { g: cyl(1.98, 1.8, .55, 20), p: [x, 6.1, -.5], c }, { g: cyl(1.8, 1.8, .06, 20), p: [x, 6.4, -.5], c: 0x7a776f },
      ...seq(16, i => { const a = i * Math.PI / 8; return B(x + Math.sin(a) * 1.92, 5.95, -.5 + Math.cos(a) * 1.92, .13, 1.4, .34, c, { r: [0, a, 0] }); }), ...seq(5, i => { const a = -1 + i * .5; return B(x + Math.sin(a) * 1.735, 2.8, -.5 + Math.cos(a) * 1.735, .05, 5.2, .04, d, { r: [0, a, 0] }); }), ...seq(4, i => { const a = -.8 + i * .47 + j * .2; return B(x + Math.sin(a) * 1.74, 4.3 - i % 2 * 1.4, -.5 + Math.cos(a) * 1.74, .34, 1.5 + i % 3 * .4, .03, 0x87827a, { r: [0, a, 0] }); })]), // подтёки
    B(0, 3.6, -.4, 1.5, 7.1, 1.5, d), B(0, 3.6, .37, 1.0, 6.7, .06, k), ...seq(15, f => seq(3, i => (f * 5 + i * 7) % 4 ? [win(-.31 + i * .31, .6 + f * .44, .41, .25, .36, 0, f * 3 + i)] : [B(-.31 + i * .31, .6 + f * .44, .41, .25, .36, .04, 0x8fa4a8)])), B(0, 7.22, -.4, 1.7, .12, 1.7, 0x6f6c66), ...aerial(.3, 7.25, -.4),
    B(-2.2, .6, 1.95, 1.5, 1.1, .8, br), B(-2.2, 1.2, 1.95, 1.7, .1, 1.0, 0x5a5652), win(-1.9, .7, 2.36, .5, .4, 0, 5), B(-2.55, .55, 2.36, .4, .85, .05, 0xd8d2c0), ...[[-3.7, 1.3], [.1, 2.9]].map(([x, w]) => B(x, .42, 2.1, w, .8, .16, br)), ...[-4.3, -3.1, -1.35, 0, 1.5].map(x => B(x, .5, 2.1, .24, 1.0, .24, 0x84523a)), B(2.0, .5, 2.1, .8, .9, .06, 0x6f8894), B(2.9, .5, 2.1, .8, .9, .06, 0x6f8894), B(3.9, .42, 2.1, .9, .8, .16, br)]; },
});
export const MODELS = Object.fromEntries(Object.entries({ ...UNITS, ...HOUSES, ...PROPS }).map(([k, f]) => [k, () => build(f())]));

// Вывески: настоящий текст на картинке. [текст, фон, цвет, ширина, высота, x, y, z]
const SIGNS = {
  gop_base: ['ГАРАЖ №13', '#3a3843', '#f4f1ea', 1.5, .3, 0, 1.72, .93], gop_eco: ['ЛАРЁК', '#d8262e', '#ffffff', 1.5, .32, 0, 1.78, .84], gop_army: ['КАЧАЛКА', '#1d1a22', '#ffc93a', 2.0, .42, 0, 1.72, .78],
  goth_base: ['КЛУБ ТЬМА', '#14111a', '#d98bff', 1.7, .34, 0, 1.86, .87], goth_eco: ['ЯГУАР', '#14111a', '#d98bff', 1.5, .4, 0, 1.75, .86],
  marketgate: ['РЫНОК', '#b8382f', '#fff4d8', 2.6, .42, 0, 2.21, .07, 0], gaspumps: ['БЕНЗИН', '#d8262e', '#ffffff', 2.0, .3, 0, 2.42, 1.43, 0], gashouse: ['АЗС', '#f4f1ea', '#b8261e', 1.0, .24, 0, 1.68, 1.12, 0], dk: ['ДОМ КУЛЬТУРЫ', '#d9cfae', '#8a2a22', 4.0, .3, 0, 3.1, 2.47, 0], station: ['АВТОСТАНЦИЯ', '#4a7a94', '#ffffff', 2.8, .34, 1.4, 2.12, 1.45], factory: ['ЗАВОД «ПРОГРЕСС»', '#85604e', '#fff0d0', 3.6, .4, -2.4, 2.62, 2.56, 0], boiler: ['КОТЕЛЬНАЯ №2', '#6f6a64', '#f4f1ea', 1.9, .26, -1, 2.18, 1.52, 0],
  dyrka: ['ხინკალი  ХИНКАЛИ', '#b8382f', '#ffffff', 2.6, .3, -.35, 1.44, 2.42, 0], silos: ['ЭЛЕВАТОР', '#9a6244', '#fff0d0', 1.7, .3, -2.2, 1.42, 2.2],
  school: ['ШКОЛА №3', '#e8e2d2', '#7a2a26', 2.4, .36, 0, 2.02, 1.44], hotel: ['СТАВРОПОЛЬЕ', '#4a4c50', '#ffffff', 2.9, .6, 0, 5.98, 1.52, 0], tramstop: ['ТРАМВАЙ', '#d8262e', '#ffffff', 1.5, .24, 0, 1.84, .5],
  alco_base: ['ОСТАНОВКА', '#2f5f94', '#ffffff', 1.9, .32, 0, 1.98, .55], alco_eco: ['РАЗЛИВНУШКА', '#2f5f94', '#ffd880', 2.2, .4, 0, 1.78, .78],
};
// Роспись на торцах панельки: «Слава труду», серп и молот
function mural() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#c9ad62'; g.fillRect(0, 0, 384, 512); g.fillStyle = '#cfccc2'; g.fillRect(78, 0, 228, 400); g.fillStyle = '#b8705a'; g.fillRect(0, 400, 384, 112);
  g.strokeStyle = 'rgb(90 84 76 / .35)'; g.lineWidth = 2; for (const y of [128, 256, 400]) { g.beginPath(); g.moveTo(0, y); g.lineTo(384, y); g.stroke(); }
  g.fillStyle = '#8f4a34'; g.font = '900 62px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...'СЛАВА'].forEach((l, i) => g.fillText(l, 39, 48 + i * 76)); [...'ТРУДУ'].forEach((l, i) => g.fillText(l, 345, 48 + i * 76));
  const red = '#a3302a'; g.save(); g.translate(192, 205); g.strokeStyle = g.fillStyle = red; g.lineCap = 'round';
  // серп: полумесяц из двух дуг и ручка
  g.beginPath(); g.arc(0, 0, 88, -Math.PI * .62, Math.PI * .72); g.arc(-16, -8, 70, Math.PI * .7, -Math.PI * .56, true); g.closePath(); g.fill();
  g.lineWidth = 20; g.beginPath(); g.moveTo(-50, 62); g.lineTo(-84, 98); g.stroke();
  // молот поверх, ручкой вниз направо
  g.rotate(-Math.PI / 4); g.fillRect(-9, -52, 18, 158); g.fillRect(-42, -82, 76, 36); g.restore();
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgb(${i % 2 ? '235 230 218' : '88 80 70'} / .1)`; g.fillRect((i * 97) % 384, (i * 151) % 512, 8 + i % 23, 14 + i % 41); } // облезло
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = new THREE.BufferGeometry(), P = [], U = [], n = [];
  for (const k of [-1, 1]) { const q = new THREE.PlaneGeometry(2.46, 3.36).toNonIndexed(); q.rotateY(k * H); q.translate(k * 4.835, 1.71, 0); P.push(...q.attributes.position.array); U.push(...q.attributes.uv.array); n.push(...q.attributes.normal.array); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return { geo, mat: new THREE.MeshLambertMaterial({ map: t }) };
}
// Надписи бара: белой краской от руки прямо по доскам, рядом фанерка «24ч»
function pubSign() {
  const c = document.createElement('canvas'), S = 220, W = 4.2, T = 1.34; c.width = Math.round(W * S); c.height = Math.round(T * S); const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  // буквы вытянуты вверх: камера смотрит сверху и сплющивает их
  const paint = (text, x, y, size, step, col, tall = 1.3) => [...text].forEach((l, i) => { const k = Math.sin(i * 5.3 + x); g.save(); g.translate(x + i * step, y + k * 4); g.rotate(k * .04); g.font = `900 ${size + k * 3}px Arial, sans-serif`; g.fillStyle = g.strokeStyle = col; g.lineWidth = 2; g.lineJoin = 'round'; g.scale(.86, tall); g.fillText(l, 0, 0); g.strokeText(l, 0, 0); g.restore(); });
  paint('БАР', 250, 74, 104, 92, '#f6f4ee'); paint('БАБЬИ', 42, 222, 86, 68, '#f6f4ee'); paint('СЛЁЗЫ', 440, 222, 86, 68, '#f6f4ee', 1.18);
  g.save(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 26; i++) g.fillRect(i * 131 % c.width, i * 67 % c.height, 2, 8 + i * 7 % 16); for (let x = 38; x < c.width; x += 38) g.fillRect(x, 0, 1.5, c.height); g.restore(); // облезло, видны щели
  g.fillStyle = '#eceae2'; g.fillRect(712, 14, 200, 126); g.strokeStyle = '#8a8780'; g.lineWidth = 5; g.strokeRect(712, 14, 200, 126); paint('24ч', 758, 80, 88, 54, '#5f86ac', 1.15);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(W, T); geo.translate(.14, 2.03, .9);
  return { geo, mat: new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: .3, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .25 }) };
}
export function makeSign(type) {
  if (type === 'soviet') return mural();
  if (type === 'pub') return pubSign();
  const d = SIGNS[type]; if (!d) return null;
  const [text, bg, fg, w, h, x, y, z, tilt = -.35] = d, c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = c.height * .72;
  do g.font = `900 ${s}px "Arial Narrow", Arial, sans-serif`; while (g.measureText(text).width > c.width - 40 && --s);
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(w, h); geo.rotateX(tilt); geo.translate(x, y, z);
  return { geo, mat: new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }) };
}

// grey — насколько приглушить цвета (для декораций; юниты и постройки остаются яркими)
// Общее для всех моделей: time — часы для окон, lit — доля горящих окон, snow — снег на крышах, lift — подсветка юнитов ночью
export const WORLD = { uTime: { value: 0 }, uLit: { value: .3 }, uSnow: { value: 0 }, uLift: { value: 0 } };
export function makeMaterial(extra = {}, grey = 0) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, WORLD);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uLit, uSnow; attribute vec3 aTG; attribute vec3 aLimb; attribute vec4 aA; attribute vec4 aB; attribute float aC; attribute vec3 aTeam; varying float vGlow;
        vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = mix(color.rgb, aTeam, aTG.x); vColor.rgb = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(.3, .59, .11))), ${grey.toFixed(2)}); vGlow = aTG.y;
        ${grey ? `if (uSnow > 0.0 && aTG.y < .05) vColor.rgb = mix(vColor.rgb, vec3(.86, .9, .96), uSnow * smoothstep(.45, .75, normal.y));` : ''}
        #ifdef USE_INSTANCING
        if (aTG.z > .5) { // окно: своё число у каждого, по нему оно горит, гаснет или мигает
          float h = fract(sin(dot(vec3(aTG.z, instanceMatrix[3].x, instanceMatrix[3].z), vec3(12.9898, 7.233, 3.137))) * 43758.5453), q = fract(h * 91.7), on;
          if (aTG.z > 39.5 && aTG.y > .5) on = step(.4, fract(uTime * .7 + aTG.z * .37)); // гирлянда
          else {
            on = step(fract(h + floor(uTime / (14.0 + q * 30.0) + q) * .377), uLit);
            if (q < .035) on = step(.35, fract(sin(floor(uTime * 9.0 + h * 50.0) * 12.99) * 437.5)) * step(.3, fract(uTime * .13 + h)); // лампочка барахлит
            else if (q < .1) { on *= .65 + .35 * sin(uTime * 7.0 + sin(uTime * 3.1 + h * 9.0) * 4.0); vColor.rgb = mix(vColor.rgb, vec3(.35, .55, 1.0), .75); } // телевизор
          }
          vGlow = max(aTG.y, .6) * on; vColor.rgb = mix(vec3(.12, .17, .22), vColor.rgb, on);
        }
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float part = aLimb.x;
          if (part > .5) {
            float a = part < 1.5 ? aA.x : part < 2.5 ? aA.y : part < 3.5 ? aA.z : part < 4.5 ? aA.w : part < 5.5 ? aC : 0.0;
            transformed.yz = rot2(transformed.yz - vec2(aLimb.y, 0.0), a) + vec2(aLimb.y, 0.0);
            if (part > 2.5) {
              transformed.yz = rot2(transformed.yz - vec2(aLimb.z, 0.0), aB.x) + vec2(aLimb.z, 0.0);
              transformed.xz = rot2(transformed.xz, -aB.z);
            }
            transformed.xy = rot2(transformed.xy, aB.y);
            transformed.y += aB.w;
          } }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uLift;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * (vGlow' + (grey ? '' : ' + uLift') + ');');
  };
  m.customProgramCacheKey = () => 'g' + grey;
  return m;
}

// Пачка одинаковых моделей, которая рисуется одним вызовом видеокарты.
export class Batch {
  constructor(name, cap, mat, shadow = true, sign = false) {
    const g = MODELS[name](), at = (k, n, v = 0) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n).fill(v), n); g.setAttribute(k, a); return a; };
    this.team = at('aTeam', 3, 1); this.A = at('aA', 4); this.B = at('aB', 4); this.C = at('aC', 1);
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
    this.obj = new THREE.Group(); this.obj.add(this.mesh);
    const s = sign && makeSign(name);
    if (s) { this.sign = new THREE.InstancedMesh(s.geo, s.mat, cap); this.sign.instanceMatrix = this.mesh.instanceMatrix; this.sign.frustumCulled = false; this.obj.add(this.sign); }
    this.cap = cap; this.n = 0; this.d = new THREE.Object3D(); this.d.rotation.order = 'YXZ';
  }
  begin() { this.n = 0; }
  // pose: [ногаЛ, ногаП, рукаЛ, рукаП, наклон, крен, поворот, высота, голова]
  add(x, y, z, ry, sc, team, pose, sy = sc, rx = 0, rz = 0) {
    if (this.n >= this.cap) return;
    const d = this.d, i = this.n++;
    d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.scale.set(sc, sy, sc); d.updateMatrix();
    d.matrix.toArray(this.mesh.instanceMatrix.array, i * 16);
    if (team) { this.team.array[i * 3] = team.r; this.team.array[i * 3 + 1] = team.g; this.team.array[i * 3 + 2] = team.b; }
    if (pose) { for (let k = 0; k < 4; k++) { this.A.array[i * 4 + k] = pose[k]; this.B.array[i * 4 + k] = pose[4 + k]; } this.C.array[i] = pose[8]; }
  }
  end() {
    this.mesh.count = this.n; if (this.sign) this.sign.count = this.n;
    for (const a of [this.mesh.instanceMatrix, this.team, this.A, this.B, this.C]) a.needsUpdate = true;
  }
}
