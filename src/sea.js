// Море на экране: дно, вода, пена у берега, забор земли за картой со стороны берега. Клетки карты море не меняет, см. water.js.
import * as THREE from 'three';
import { BEACH, coast, seaPlace } from './water.js';

const FAR = 200, WAVES = 3;
const steps = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + (b - a) * i / Math.round((b - a) / d));
// Высота земли: s — на сколько клеток точка зашла в воду (меньше нуля — суша). Вода стоит на −0.2, и дно пересекает её ровно при s = 0
export const bed = s => s < -.4 ? 0 : -Math.min(.8, .2 + s * .5);

// Сетка в осях моря: us и ts — линии сетки, put(u, t) — место точки [высота, …цвет]
function sheet(sea, N, us, ts, put, uv) {
  const at = seaPlace(sea, N), P = [], C = [], U = [], I = [], w = ts.length, flip = sea.side === 'l'; // чтобы лицо всегда было вверх
  for (const u of us) for (const t of ts) { const [x, z] = at(u, t), [y, ...c] = put(u, t); P.push(x, y, z); C.push(...c); if (uv) U.push(...uv(x, z)); }
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + w; I.push(...(flip ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (C.length) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I); g.computeVertexNormals(); return g;
}

// Песок на картинке земли: K — точек на клетку, X — на сколько клеток картинка начинается раньше карты
export function paintBeach(g, sea, N, K, X, W, nz) {
  const at = seaPlace(sea, N), edge = (f, c) => { g.fillStyle = c; g.beginPath(); for (const [u, t] of [[-X, -X], ...steps(-X, W - X, .5).map(t => [f(t), t]), [-X, W - X]]) { const [x, y] = at(u, t); g.lineTo((x + X) * K, (y + X) * K); } g.fill(); };
  const wavy = (t, u) => u + (nz(t / 3 + 40, 7) - .5) * 1.6 + (nz(t / .8, 90) - .5) * .5;
  edge(t => wavy(t, BEACH + .35), 'rgb(205 186 142 / .45)'); edge(t => wavy(t, BEACH), '#cdb98e'); edge(t => wavy(t + 300, BEACH - 1.6), '#d6c49b'); // у травы песок реже
  edge(t => coast(sea, t) + 1.0 + (nz(t / 2, 20) - .5) * .5, '#bda578'); edge(t => coast(sea, t) + .45, '#a48c62'); // мокрый песок
}
// Ямки, ракушки и следы; только внутри карты
export function dotBeach(g, sea, N, K, R) {
  const at = seaPlace(sea, N), dot = (u, t, r, c) => { const [x, y] = at(u, t); g.fillStyle = c; g.beginPath(); g.arc(x * K, y * K, r * K, 0, 7); g.fill(); };
  for (let i = 0; i < N * 26; i++) { const t = R() * N, u = coast(sea, t) + .9 + R() * (BEACH - 2.4), q = R(); q < .75 ? (dot(u, t, .1 + R() * .12, 'rgb(160 138 98 / .35)'), dot(u + .04, t + .05, .07, 'rgb(236 222 186 / .5)')) : dot(u, t, .035, q < .9 ? '#f3ead2' : '#b98d6a'); }
}

// Всё море сразу. mat — материал земли за картой, uv — его раскладка, wrap — обёртка тумана войны, look — цвета [у берега, глубина, пена]
export function buildSea(scene, sea, N, mat, uv, wrap, look) {
  const land = (us, ts) => { const m = new THREE.Mesh(sheet(sea, N, us, ts, (u, t) => [bed(coast(sea, t) - u)], uv), mat); m.receiveShadow = true; scene.add(m); };
  const side = [[-FAR, -90, -50, ...steps(-30, 0, .5)], steps(0, N, 1 / 3), [...steps(N, N + 30, .5), N + 50, N + 90, N + FAR]], all = [...side[0].slice(0, -1), ...side[1], ...side[2].slice(1)];
  land(steps(-3, 0, .5), all); for (const ts of [side[0], side[2]]) land([...steps(0, 3, .5), N + FAR], ts); // дно перед картой и берег по бокам от неё
  const us = steps(0, N, 1); land([N, N + FAR], [us[0], N]);
  const [a, b] = look.map(c => new THREE.Color(c)), c = new THREE.Color();
  const water = new THREE.Mesh(sheet(sea, N, [-FAR, -60, -30, -20, -14, -10, -7, -5, -3.5, -2.5, -1.5, -.75, 0, .75, 1.5, 2.25, 3], all, (u, t) => {
    const s = Math.max(0, coast(sea, t) - u), k = Math.min(1, s / 11); c.copy(a).lerp(b, k ** .7); return [0, c.r, c.g, c.b, s > 3 ? 1 : .5 + s / 6];
  }), wrap(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true })));
  water.position.y = -.2; scene.add(water);
  // пена: полоски вдоль берега, по очереди набегают на песок и тают
  const at = seaPlace(sea, N), dir = at(1, 0).map((v, i) => v - at(0, 0)[i]), foam = Array.from({ length: WAVES }, (_, i) => {
    const wob = t => .22 * Math.sin(t * .8 + i * 2) + .12 * Math.sin(t * 2.1 + i), m = new THREE.Mesh(sheet(sea, N, [0, 1, 2], all, () => [0, 1, 1, 1, 1]), wrap(new THREE.MeshBasicMaterial({ color: look[2], vertexColors: true, transparent: true, depthWrite: false })));
    const p = m.geometry.attributes.position, q = m.geometry.attributes.color, n = all.length;
    for (let k = 0; k < 3; k++) all.forEach((t, j) => { const w = .16 + .1 * Math.sin(t * 1.3 + i * 3), [x, z] = at(coast(sea, t) + wob(t) - .1 + (k - 2) * w * (k ? 1 : 2.2), t); p.setX(k * n + j, x); p.setZ(k * n + j, z); q.setW(k * n + j, k === 1 ? 1 : k ? .75 : 0); });
    m.frustumCulled = false; scene.add(m); return m;
  });
  return { water, move(t) {
    water.position.y = -.2 + Math.sin(t * 1.1) * .025;
    foam.forEach((m, i) => { const p = (t * .11 + i / WAVES) % 1, o = -3.4 * (1 - p) ** 1.5 + .1; m.position.set(dir[0] * o, water.position.y + .03, dir[1] * o); m.material.opacity = Math.sin(Math.PI * p ** .8) * .8; });
  } };
}
