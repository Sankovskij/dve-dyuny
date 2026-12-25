// Простые фигуры и цвета, из которых собраны все модели.
import * as THREE from 'three';

export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
export const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
export const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
export const dome = (r, n = 10) => new THREE.SphereGeometry(r, n, 4, 0, Math.PI * 2, 0, Math.PI / 2);
export const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
export const ring = (r, t, n = 14, k = 5) => new THREE.TorusGeometry(r, t, k, n);
export const H = Math.PI / 2;
export const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
export const B = (x, y, z, w, h, d, c, o) => ({ g: box(w, h, d), p: [x, y, z], c, ...o }); // коробка: центр, размеры, цвет
export const SKIN = 0xf0b58a, PALE = 0xf3e2dd, RUDDY = 0xe59a78, BLACK = 0x2b2833, WHITE = 0xf4f1ea, RED = 0xd8262e, GOLD = 0xffc93a;
export const CONC = 0xb9b3a6, CONC2 = 0x99948a, RUST = 0x9c5a34, WOOD = 0xa87444, STEEL = 0x8f98a3;
export const tyre = (x, y, z, r = .24, flat = true) => ({ g: ring(r * .72, r * .34, 10), p: [x, y, z], r: flat ? [H, 0, 0] : [0, 0, 0], c: 0x33313a });
export const gable = (w, h, d, y, c, z = 0) => { // двускатная крыша
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2); return { g, p: [0, y, z], c };
};
export const star = (r, t, c, glow, p, rot) => seq(5, i => { const a = i * 4 * Math.PI / 5 + H, b = (i + 1) * 4 * Math.PI / 5 + H, x = (Math.cos(a) + Math.cos(b)) / 2 * r, y = (Math.sin(a) + Math.sin(b)) / 2 * r; return { g: (() => { const g = box(r * 1.9, t, t); g.rotateZ(Math.atan2(Math.sin(b) - Math.sin(a), Math.cos(b) - Math.cos(a))); g.translate(x, y, 0); return g; })(), p, r: rot, c, glow }; });
export const foliage = (y, r, o = {}) => ({ g: ball(r), p: [0, y, 0], c: 0, team: 1, ...o });
// Окно. i — номер: такие окна сами загораются, гаснут и мигают (см. makeMaterial). side — окно на боковой стене
export const win = (x, y, z, w, h, side, i) => B(x, y, z, side ? .05 : w, h, side ? w : .05, 0xffdf8a, { f: 1 + i });
// Стержень от точки a до точки b: r — толщина у a, r2 — у b. Удобно для рук, ног и всего наклонного
export const rod = (a, b, r, c, r2 = r, n = 7) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = cyl(r2, r, d.length(), n), k = new THREE.Vector3(0, 1, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(k, d.normalize()));
  return { g, p: [0, 1, 2].map(i => (a[i] + b[i]) / 2), c };
};
// Случайное на вид число от 0 до 1, у каждого i своё и всегда одно и то же
export const bit = i => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
// Сдвигает, поворачивает и масштабирует готовые части все вместе
export const group = (parts, { p = [0, 0, 0], r = [0, 0, 0], s = 1 }) => {
  const mat = (p, r, s) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(typeof s === 'number' ? [s, s, s] : s))), M = mat(p, r, s);
  return parts.map(q => ({ ...q, g: q.g.clone().applyMatrix4(mat(q.p || [0, 0, 0], q.r || [0, 0, 0], q.s || 1)).applyMatrix4(M), p: undefined, r: undefined, s: undefined }));
};
// Плоская фигура по точкам [x, y] толщиной d, середина на z = 0
export const slab = (pts, d, c, o) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return { g, c, ...o }; };
// Бутылка вдоль оси z, если r не задан
export const bottle = (x, y, z, c, s = 1, r) => {
  const g1 = cyl(.055 * s, .055 * s, .22 * s, 7), g2 = cyl(.022 * s, .05 * s, .12 * s, 7);
  g1.translate(0, .11 * s, 0); g2.translate(0, .28 * s, 0);
  return [{ g: g1, p: [x, y, z], r: r || [H, 0, 0], c, glow: .15 }, { g: g2, p: [x, y, z], r: r || [H, 0, 0], c, glow: .15 }];
};
