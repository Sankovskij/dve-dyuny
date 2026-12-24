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
      C.push(col.r, col.g, col.b); T.push(p.team || 0, p.glow || 0); L.push(...(p.l || [0, 0, 0]));
    }
  }
  const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
  g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(Nn, 3)); g.setAttribute('color', f(C, 3));
  g.setAttribute('aTG', f(T, 2)); g.setAttribute('aLimb', f(L, 3));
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

// --- люди ---
const SKIN = 0xf0b58a, PALE = 0xf3e2dd, RUDDY = 0xe59a78, BLACK = 0x2b2833, WHITE = 0xf4f1ea, RED = 0xd8262e, GOLD = 0xffc93a;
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
  goth_worker() {
    const h = human({ hip: .42, gap: .1, leg: .1, th: .42, top: [.16, .17], head: .2, arm: .075, armLen: .4, skin: PALE, pants: 0x25222e, shirt: 0x312c3d, shoe: 0x17151c, shoeS: 1.35 });
    return [...h.parts,
      ...h.H({ g: ball(.225), p: [0, h.hy + .06, -.05], c: 0x1b1822 }, B(.07, h.hy + .06, .19, .24, .2, .06, 0x1b1822, { r: [0, 0, .5] }), B(-.13, h.hy - .1, -.02, .08, .34, .16, 0x1b1822), B(.14, h.hy - .08, -.02, .08, .3, .16, 0x1b1822), { g: ring(.03, .01, 6, 3), p: [.03, h.hy - .1, .2], c: 0xc9ced6 }),
      ...h.T({ g: ring(.12, .018, 10, 3), p: [.13, .42, .13], r: [0, .4, 0], c: 0xc9ced6 }, { g: ring(.13, .02, 10, 4), p: [0, .8, .02], r: [H, 0, 0], c: 0x8a1f3a }, B(0, .64, .15, .13, .13, .02, WHITE), B(-.03, .65, .165, .03, .04, .01, BLACK), B(.03, .65, .165, .03, .04, .01, BLACK)),
      ...h.R(B(h.ax, h.hand[1] + .09, 0, .1, .04, .1, 0x8a1f3a))];
  },
  goth_melee() {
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
      ...h.T(B(0, .56, .215, .03, .4, .02, 0xd9dde0), B(.12, .46, .22, .13, .12, .02, 0x8a6a4a), { g: cyl(.3, .31, .07, 8), p: [0, .37, 0], s: [1, 1, .82], c: 0x33587f }),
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

// --- здания ---
const CONC = 0xb9b3a6, CONC2 = 0x99948a, RUST = 0x9c5a34, WOOD = 0xa87444, STEEL = 0x8f98a3;
const pad = (s, c = CONC2) => [B(0, .04, 0, s - .06, .1, s - .06, c), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => B(x * (s / 2 - .14), .14, z * (s / 2 - .14), .22, .26, .22, 0, { team: 1 }))];
const flag = (x, y, z) => [{ g: cyl(.025, .03, 1.1, 5), p: [x, y + .55, z], c: STEEL }, B(x + .28, y + .92, z, .52, .32, .03, 0, { team: 1 })];
const tyre = (x, y, z, r = .24, flat = true) => ({ g: ring(r * .72, r * .34, 10), p: [x, y, z], r: flat ? [H, 0, 0] : [0, 0, 0], c: 0x33313a });
const gable = (w, h, d, y, c, z = 0) => { // двускатная крыша
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2); return { g, p: [0, y, z], c };
};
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
    ...seq(4, f => seq(10, i => { const x = -4.32 + i * .96, y = .5 + f * .85, lit = (i * 7 + f * 5) % 4 === 0; if (f === 0 && (i === 2 || i === 7)) return [B(x, .42, 1.27, .5, .8, .06, 0x5a4636), B(x, .9, 1.5, .8, .07, .55, 0x7f8790)]; const w = B(x, y, 1.26, .5, .46, .05, lit ? 0xffdf8a : 0x6f98b8, lit ? { glow: .5 } : {}); return (i % 5 === 0 || i % 5 === 4) && f ? [w, B(x, y - .16, 1.45, .8, .34, .4, [0xd8c9a8, 0x8fb0c4, 0xc98a6a][(i + f) % 3])] : [w]; })),
    B(-2, 3.75, -.3, .8, .45, .8, 0x8f8a80), B(2.6, 3.75, -.3, .8, .45, .8, 0x8f8a80), ...[-3.6, .4, 3.9].flatMap(x => [B(x, 3.95, .4, .04, .9, .04, STEEL), B(x, 4.3, .4, .6, .04, .04, STEEL), B(x, 4.15, .4, .45, .04, .04, STEEL)]), { g: cyl(.32, .28, .1, 9), p: [3.6, 2.4, 1.6], r: [1.2, 0, 0], c: WHITE }],
  birch: () => [{ g: cyl(.07, .1, 1.7, 6), p: [0, .85, 0], c: 0xf1eee4 }, ...seq(4, i => B(0, .3 + i * .36, .06, .1, .05, .08, 0x33313a)), foliage(1.75, .5, { s: [1, 1.15, 1] }), foliage(2.3, .34), foliage(1.45, .3, { p: [.32, 1.45, .12] })],
  poplar: () => [{ g: cyl(.09, .13, .9, 6), p: [0, .45, 0], c: 0x7a5a40 }, foliage(1.3, .46, { s: [1, 1.2, 1] }), foliage(2.0, .4, { s: [1, 1.35, 1] }), foliage(2.65, .26, { s: [1, 1.5, 1] })],
  apple: () => [{ g: cyl(.1, .14, .8, 6), p: [0, .4, 0], c: 0x6f5038 }, foliage(1.2, .58), foliage(1.05, .38, { p: [.42, 1.05, .15] }), foliage(1.15, .36, { p: [-.38, 1.15, -.12] }), ...seq(5, i => ({ g: ball(.08, 0), p: [Math.cos(i * 1.3) * .55, 1.15 + (i % 3) * .18, Math.sin(i * 1.3) * .5 + .05], c: 0xe0342e }))],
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
  tuft: () => seq(4, i => ({ g: cone(.04, .24, 3), p: [Math.cos(i * 1.7) * .07, .1, Math.sin(i * 1.7) * .07], r: [Math.sin(i * 1.7) * .4, 0, -Math.cos(i * 1.7) * .4], c: 0x86b84a })),
  flower: () => [{ g: cyl(.012, .012, .2, 3), p: [0, .1, 0], c: 0x5a9a3a }, { g: ball(.06, 0), p: [0, .21, 0], c: 0, team: 1 }],
  scaffold: () => [...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => B(x * .47, .75, z * .47, .045, 1.5, .045, 0x9c6b45)), ...[.5, 1.1].flatMap(y => [-1, 1].flatMap(k => [B(0, y, k * .47, .98, .05, .03, 0xb98554), B(k * .47, y, 0, .03, .05, .98, 0xb98554)]))],
  spark: () => [{ g: new THREE.OctahedronGeometry(.09), c: 0, team: 1, glow: .8 }],
  // то, что носят рабочие (на спине), и то, что летает
  gop_carry: () => [B(0, 0, 0, .3, .38, .16, WHITE), B(0, -.05, 0, .31, .2, .17, RED), ...seq(3, i => ({ g: cyl(.028, .028, .14, 5), p: [-.08 + i * .08, .24, 0], c: 0xffb066 }))],
  goth_carry: () => [{ g: cyl(.13, .13, .36, 10), c: 0x17141e }, { g: cyl(.134, .134, .15, 10), c: 0xb04dff, glow: .5 }, { g: cyl(.1, .13, .04, 10), p: [0, .2, 0], c: 0xd5d9de }],
  alco_carry: () => [...bottle(-.06, -.2, 0, 0xbfe9f5, 1.35, [0, 0, .12]), ...bottle(.1, -.2, 0, 0xbfe9f5, 1.35, [0, 0, -.15]), B(-.07, -.06, .06, .09, .1, .04, WHITE), B(.1, -.06, .06, .09, .1, .04, 0x2f66c4)],
  brick: () => [B(0, 0, 0, .34, .15, .18, 0xc4552f)],
  card: () => [B(0, 0, 0, .26, .4, .03, 0xfff0c0, { glow: .4 }), B(0, 0, 0, .19, .32, .045, 0, { team: 1, glow: .7 })],
  flask: () => bottle(0, -.2, 0, 0x3f9a4a, 1.4, [0, 0, 0]),
};
export const MODELS = Object.fromEntries(Object.entries({ ...UNITS, ...HOUSES, ...PROPS }).map(([k, f]) => [k, () => build(f())]));

// Вывески: настоящий текст на картинке. [текст, фон, цвет, ширина, высота, x, y, z]
const SIGNS = {
  gop_base: ['ГАРАЖ №13', '#3a3843', '#f4f1ea', 1.5, .3, 0, 1.72, .93], gop_eco: ['ЛАРЁК', '#d8262e', '#ffffff', 1.5, .32, 0, 1.78, .84], gop_army: ['КАЧАЛКА', '#1d1a22', '#ffc93a', 2.0, .42, 0, 1.72, .78],
  goth_base: ['КЛУБ ТЬМА', '#14111a', '#d98bff', 1.7, .34, 0, 1.86, .87], goth_eco: ['ЯГУАР', '#14111a', '#d98bff', 1.5, .4, 0, 1.75, .86],
  alco_base: ['ОСТАНОВКА', '#2f5f94', '#ffffff', 1.9, .32, 0, 1.98, .55], alco_eco: ['РАЗЛИВНУШКА', '#2f5f94', '#ffd880', 2.2, .4, 0, 1.78, .78],
};
export function makeSign(type) {
  const d = SIGNS[type]; if (!d) return null;
  const [text, bg, fg, w, h, x, y, z] = d, c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = c.height * .72;
  do g.font = `900 ${s}px "Arial Narrow", Arial, sans-serif`; while (g.measureText(text).width > c.width - 40 && --s);
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(w, h); geo.rotateX(-.35); geo.translate(x, y, z);
  return { geo, mat: new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }) };
}

export function makeMaterial(extra = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aTG; attribute vec3 aLimb; attribute vec4 aA; attribute vec4 aB; attribute float aC; attribute vec3 aTeam; varying float vGlow;
        vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = mix(color.rgb, aTeam, aTG.x); vGlow = aTG.y;`)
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
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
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
