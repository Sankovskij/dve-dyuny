// Все модели собираются из простых фигур прямо в коде, без внешних файлов.
import * as THREE from 'three';

const col = new THREE.Color();
function build(parts) {
  const P = [], Nn = [], C = [], T = [], L = [], G = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const p of parts) {
    let g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    g.applyMatrix4(m.compose(new THREE.Vector3(...(p.p || [0, 0, 0])), q.setFromEuler(e.set(...(p.r || [0, 0, 0]))), new THREE.Vector3(...(p.s || [1, 1, 1]))));
    g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal;
    col.set(p.c ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); Nn.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      C.push(col.r, col.g, col.b); T.push(p.team || 0, p.glow || 0); L.push(...(p.limb || [0, 0, 0]));
    }
  }
  const g = new THREE.BufferGeometry();
  const f = (a, n) => new THREE.Float32BufferAttribute(a, n);
  g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(Nn, 3)); g.setAttribute('color', f(C, 3));
  g.setAttribute('aTG', f(T, 2)); g.setAttribute('aLimb', f(L, 3));
  return g;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const dome = (r, n = 12) => new THREE.SphereGeometry(r, n, 5, 0, Math.PI * 2, 0, Math.PI / 2);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const ring = (r, t, n = 14) => new THREE.TorusGeometry(r, t, 4, n);

const CLAY = 0xe6c79a, CLAY2 = 0xcfa36c, DARK = 0x4a3640, STEEL = 0x8f98a3, BRONZE = 0xb8793a, PAD = 0xa88a72, PAD2 = 0x8b6f5f, GLOW = 0x4ff0dc, SKIN = 0xd9a071;
const H = Math.PI / 2;

const pad = s => [
  { g: box(s - .08, .14, s - .08), p: [0, .05, 0], c: PAD },
  { g: box(s - .5, .1, s - .5), p: [0, .12, 0], c: PAD2 },
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => ({ g: box(.3, .24, .3), p: [x * (s / 2 - .2), .12, z * (s / 2 - .2)], c: 0, team: 1 })),
];
// ноги и руки: limb = [высота сустава, размах при ходьбе, размах при работе]
const legs = (w, h, t, c, foot) => [-1, 1].flatMap(k => [
  { g: box(t, h, t), p: [k * w, h / 2, 0], c, limb: [h, k * .75, 0] },
  { g: box(t * 1.15, .09, t * 1.7), p: [k * w, .045, .04], c: foot, limb: [h, k * .75, 0] }]);

export const MODELS = {
  worker: () => build([
    ...legs(.1, .3, .12, 0x6b4f43, DARK),
    { g: cyl(.15, .27, .42, 7), p: [0, .48, 0], c: 0, team: 1 },
    { g: ring(.2, .035, 8), p: [0, .42, 0], r: [H, 0, 0], c: 0x5a3d2c },
    { g: ball(.17), p: [0, .82, 0], c: CLAY },
    { g: box(.22, .09, .1), p: [0, .83, .13], c: GLOW, glow: .7 },
    { g: cone(.2, .2, 7), p: [0, .97, -.03], r: [-.25, 0, 0], c: CLAY2 },
    { g: box(.1, .34, .1), p: [-.24, .5, 0], c: SKIN, limb: [.64, .7, .5] },
    { g: box(.1, .34, .1), p: [.24, .5, 0], c: SKIN, limb: [.64, -.7, 1] },
    { g: cyl(.025, .025, .6, 5), p: [.24, .36, .16], r: [H, 0, 0], c: 0x7a5230, limb: [.64, -.7, 1] },
    { g: box(.06, .3, .08), p: [.24, .36, .45], r: [.3, 0, 0], c: STEEL, limb: [.64, -.7, 1] },
  ]),
  knight: () => build([
    ...legs(.17, .42, .2, STEEL, DARK),
    { g: cyl(.36, .25, .5, 8), p: [0, .7, 0], c: 0xc9ced6 },
    { g: box(.34, .3, .1), p: [0, .74, .3], c: 0, team: 1 },
    { g: ball(.075, 0), p: [0, .76, .37], c: GLOW, glow: .9 },
    { g: dome(.24, 8), p: [-.4, .84, 0], c: 0, team: 1 },
    { g: dome(.24, 8), p: [.4, .84, 0], c: 0, team: 1 },
    { g: cyl(.15, .18, .26, 7), p: [0, 1.1, 0], c: 0xc9ced6 },
    { g: box(.22, .06, .1), p: [0, 1.11, .14], c: GLOW, glow: .9 },
    { g: box(.05, .2, .32), p: [0, 1.28, -.04], c: 0, team: 1 },
    { g: box(.56, .7, .05), p: [0, .62, -.29], r: [.14, 0, 0], c: 0, team: 1 },
    { g: box(.14, .44, .14), p: [-.42, .62, 0], c: STEEL, limb: [.84, .5, 0] },
    { g: box(.14, .44, .14), p: [.42, .62, 0], c: STEEL, limb: [.84, -.35, 0] },
    { g: cyl(.32, .32, .07, 6), p: [-.54, .56, .1], r: [0, 0, H], c: BRONZE, limb: [.84, .5, 0] },
    { g: box(.07, 1.0, .15), p: [.44, .86, .42], r: [.5, 0, 0], c: GLOW, glow: .55, limb: [.84, -.35, 0] },
    { g: box(.12, .08, .32), p: [.44, .44, .19], r: [.5, 0, 0], c: BRONZE, limb: [.84, -.35, 0] },
  ]),
  ranger: () => build([
    ...legs(.1, .48, .12, 0x5b4650, DARK),
    { g: cyl(.17, .14, .44, 7), p: [0, .7, 0], c: 0x7b5b48 },
    { g: cone(.36, .62, 7), p: [0, .74, -.06], c: 0, team: 1 },
    { g: ball(.16), p: [0, 1.1, .02], c: SKIN },
    { g: cone(.23, .36, 7), p: [0, 1.22, -.05], r: [-.3, 0, 0], c: 0, team: 1 },
    { g: box(.2, .06, .08), p: [0, 1.11, .15], c: GLOW, glow: .9 },
    { g: box(.09, .4, .09), p: [-.26, .72, .05], c: SKIN, limb: [.9, .7, 0] },
    { g: box(.09, .4, .09), p: [.26, .72, .05], c: SKIN, limb: [.9, -.3, 0] },
    { g: box(.07, .1, 1.05), p: [.28, .58, .3], c: 0x6d5a4a, limb: [.9, -.3, 0] },
    { g: cyl(.03, .03, .4, 5), p: [.28, .6, .95], r: [H, 0, 0], c: GLOW, glow: .6, limb: [.9, -.3, 0] },
    { g: cyl(.09, .09, .5, 6), p: [-.08, .84, -.3], r: [.2, 0, .5], c: BRONZE },
  ]),
  town: () => build([
    ...pad(3),
    { g: cyl(1.05, 1.18, .75, 12), p: [0, .5, -.1], c: CLAY },
    { g: ring(1.08, .07, 16), p: [0, .87, -.1], r: [H, 0, 0], c: 0, team: 1 },
    { g: dome(1.02), p: [0, .86, -.1], c: CLAY2 },
    { g: cyl(.2, .26, .3, 8), p: [0, 1.92, -.1], c: BRONZE },
    { g: ball(.15), p: [0, 2.14, -.1], c: GLOW, glow: .8 },
    { g: box(.72, .75, .5), p: [0, .5, 1.02], c: CLAY2 },
    { g: box(.44, .52, .1), p: [0, .42, 1.25], c: DARK },
    { g: box(.86, .12, .64), p: [0, .92, 1.04], c: 0, team: 1 },
    ...[-.75, .75].map(x => ({ g: box(.26, .26, .1), p: [x, .56, .78], r: [0, x * .9, 0], c: 0xffd27a, glow: .7 })),
    { g: cyl(.32, .36, .62, 8), p: [-1.08, .42, .95], c: 0x9c6b45 }, { g: dome(.34, 8), p: [-1.08, .72, .95], c: BRONZE },
    { g: box(.34, .32, .34), p: [1.12, .3, 1.0], r: [0, .4, 0], c: 0x9c6b45 }, { g: box(.28, .26, .28), p: [1.1, .58, 1.0], r: [0, .1, 0], c: 0xb98554 },
    { g: cyl(.03, .04, 1.2, 5), p: [-.95, 1.5, -.9], c: DARK }, { g: box(.55, .3, .03), p: [-.68, 1.92, -.9], c: 0, team: 1 },
  ]),
  hall: () => build([
    ...pad(4),
    { g: cyl(1.35, 1.6, .9, 6), p: [0, .6, 0], c: CLAY },
    { g: cyl(1.0, 1.3, .8, 6), p: [0, 1.4, 0], c: CLAY2 },
    { g: cyl(1.38, 1.38, .13, 6), p: [0, 1.06, 0], c: 0, team: 1 },
    { g: cone(1.12, 1.0, 6), p: [0, 2.28, 0], c: 0, team: 1 },
    { g: new THREE.OctahedronGeometry(.3), p: [0, 3.02, 0], s: [1, 1.5, 1], c: GLOW, glow: .85 },
    ...[0, 1, 2, 3].flatMap(i => { const a = i * H + H / 2, x = Math.cos(a) * 1.62, z = Math.sin(a) * 1.62; return [
      { g: cyl(.24, .32, 1.7, 7), p: [x, .95, z], c: CLAY },
      { g: cyl(.32, .24, .2, 7), p: [x, 1.85, z], c: BRONZE },
      { g: cone(.3, .6, 7), p: [x, 2.24, z], c: 0, team: 1 }]; }),
    { g: box(1.0, 1.15, .4), p: [0, .72, 1.4], c: CLAY2 },
    { g: box(.64, .86, .1), p: [0, .58, 1.6], c: DARK },
    { g: box(.4, .62, .04), p: [0, .5, 1.66], c: GLOW, glow: .45 },
    ...[-.62, .62].map(x => ({ g: box(.13, .8, .05), p: [x, .75, 1.64], c: 0, team: 1 })),
    { g: box(1.2, .16, .6), p: [0, 1.34, 1.42], c: BRONZE },
  ]),
  farm: () => build([
    { g: box(2.92, .1, 2.92), p: [0, .02, 0], c: 0x7a5238 },
    ...[0, 1, 2, 3].map(i => ({ g: box(2.5, .09, .34), p: [0, .1, -1 + i * .66], c: 0x5d3c2b })),
    ...[0, 1, 2, 3].flatMap(j => [0, 1, 2, 3, 4, 5, 6].flatMap(i => { const x = -1.12 + i * .37, z = -1 + j * .66, k = (i * 7 + j * 5) % 3; return [
      { g: cone(.14, .42 + k * .06, 5), p: [x, .3, z], r: [0, i, 0], c: [0x6fae3c, 0x86c04a, 0x5a9a3a][k] },
      ...(k ? [] : [{ g: ball(.08, 0), p: [x + .05, .42, z + .08], c: 0xff8a3c, glow: .25 }])]; })),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([x, z]) => [{ g: box(.14, .6, .14), p: [x * 1.4, .3, z * 1.4], c: 0x9c6b45 }, { g: box(.2, .12, .2), p: [x * 1.4, .64, z * 1.4], c: 0, team: 1 }]),
    ...[-1.4, 1.4].map(x => ({ g: box(.06, .07, 2.7), p: [x, .42, 0], c: 0xb98554 })),
    { g: box(2.7, .07, .06), p: [0, .42, -1.4], c: 0xb98554 },
    { g: cyl(.3, .3, .7, 9), p: [1.05, .7, -1.08], c: STEEL }, { g: dome(.32, 9), p: [1.05, 1.05, -1.08], c: 0, team: 1 },
    ...[-.18, .18].map(x => ({ g: box(.05, .4, .05), p: [1.05 + x, .2, -1.08], c: DARK })),
  ]),
  berries: () => build([
    { g: cyl(1.95, 2.0, .05, 14), p: [0, .015, 0], c: 0x9aa04e },
    ...[[0, 0, .62], [.75, .35, .42], [-.7, .4, .46], [.2, -.8, .44], [-.55, -.55, .36], [.8, -.5, .33]].flatMap(([x, z, r], n) => [
      { g: ball(r), p: [x, r * .62, z], s: [1, .85, 1], r: [n, n, 0], c: n % 2 ? 0x4f9a52 : 0x3f8a58 },
      ...[0, 1, 2, 3, 4, 5].map(i => { const a = i * 1.05 + n, h = .35 + (i % 3) * .22; return { g: ball(.09, 0), p: [x + Math.cos(a) * r * .9, r * .5 + h * r, z + Math.sin(a) * r * .9], c: 0xff4f9a, glow: .35 }; })]),
  ]),
  sack: () => build([{ g: ball(.19), p: [0, .56, -.27], s: [1, 1.1, .85], c: 0xb98554 }, { g: ball(.06, 0), p: [.06, .76, -.25], c: 0xff4f9a }, { g: ball(.06, 0), p: [-.06, .76, -.3], c: 0xff8a3c }]),
  scaffold: () => build([
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => ({ g: box(.045, 1.5, .045), p: [x * .47, .75, z * .47], c: 0x9c6b45 })),
    ...[.5, 1.1].flatMap(y => [-1, 1].flatMap(k => [{ g: box(.98, .05, .03), p: [0, y, k * .47], c: 0xb98554 }, { g: box(.03, .05, .98), p: [k * .47, y, 0], c: 0xb98554 }])),
  ]),
  rock: () => build([{ g: ball(.5, 0), s: [1, .7, .9], c: 0xffffff }]),
  tuft: () => build([0, 1, 2, 3].map(i => ({ g: cone(.035, .3, 3), p: [Math.cos(i * 1.7) * .07, .12, Math.sin(i * 1.7) * .07], r: [Math.sin(i * 1.7) * .4, 0, -Math.cos(i * 1.7) * .4], c: 0xa9a355 }))),
  crystal: () => build([[0, 0, 1, 0], [.25, .1, .6, .4], [-.22, .12, .7, -.35]].map(([x, z, h, t]) => ({ g: new THREE.OctahedronGeometry(.2), p: [x, h * .35, z], s: [1, h * 2.4, 1], r: [0, 0, -t], c: 0x3fd6cf, glow: .4 }))),
};

export const uniforms = { uTime: { value: 0 } };
export function makeMaterial(extra = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aTG; attribute vec3 aLimb; attribute vec3 aAnim; attribute vec3 aTeam; varying float vGlow;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = mix(color.rgb, aTeam, aTG.x); vGlow = aTG.y;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float sw = sin(aAnim.x);
          float a = aLimb.y * sw * aAnim.y - aLimb.z * (1.0 + .75 * sw) * aAnim.z;
          float c = cos(a), s = sin(a), y = transformed.y - aLimb.x, z = transformed.z;
          if (aLimb.x > 0.0) { transformed.y = aLimb.x + y * c - z * s; transformed.z = y * s + z * c; }
          transformed.y += abs(cos(aAnim.x)) * .06 * aAnim.y; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  return m;
}

// Пачка одинаковых моделей, которая рисуется одним вызовом видеокарты.
export class Batch {
  constructor(name, cap, mat, shadow = true) {
    const g = MODELS[name]();
    this.team = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    g.setAttribute('aTeam', this.team); g.setAttribute('aAnim', this.anim);
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
    this.cap = cap; this.n = 0; this.mesh.count = 0;
    this.d = new THREE.Object3D();
  }
  begin() { this.n = 0; }
  add(x, y, z, ry, sc, team, ph = 0, walk = 0, work = 0, sy = sc) {
    if (this.n >= this.cap) return;
    const d = this.d, i = this.n++;
    d.position.set(x, y, z); d.rotation.y = ry; d.scale.set(sc, sy, sc); d.updateMatrix();
    d.matrix.toArray(this.mesh.instanceMatrix.array, i * 16);
    if (team) { this.team.array[i * 3] = team.r; this.team.array[i * 3 + 1] = team.g; this.team.array[i * 3 + 2] = team.b; }
    this.anim.array[i * 3] = ph; this.anim.array[i * 3 + 1] = walk; this.anim.array[i * 3 + 2] = work;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = this.team.needsUpdate = this.anim.needsUpdate = true;
  }
}
