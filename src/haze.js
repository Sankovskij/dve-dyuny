// Пар, дым и снег. Положение каждой частицы считается прямо из времени, поэтому хранить и двигать ничего не нужно.
import * as THREE from 'three';

// n — частиц на источник, h — насколько поднимается, sp — циклов в секунду, size — от и до, a — плотность, c — цвет, drift — снос ветром
const KIND = {
  steam: { n: 9, h: 2.4, sp: .34, size: [.5, 1.7], a: .34, c: [.92, .95, .98], drift: .7 },
  smoke: { n: 16, h: 6.5, sp: .12, size: [.9, 4.2], a: .4, c: [.42, .41, .41], drift: 4.5 },
  stove: { n: 9, h: 3.2, sp: .2, size: [.3, 1.4], a: .3, c: [.75, .76, .78], drift: 1.6 },
};
const FLAKES = 700;

export class Haze {
  constructor(src, snow, night) {
    this.src = src; this.snow = snow; this.dim = night ? .4 : 1;
    const n = this.cap = src.reduce((s, q) => s + KIND[q[3]].n, 0) + (snow ? FLAKES : 0) + 1, g = new THREE.BufferGeometry();
    const at = (k, m) => { const a = new THREE.BufferAttribute(new Float32Array(n * m), m); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.p = at('position', 3); this.v = at('aV', 2); this.col = at('aC', 3); this.g = g;
    this.flakes = snow ? Array.from({ length: FLAKES }, () => [Math.random(), Math.random(), Math.random(), .7 + Math.random() * .6]) : [];
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } },
      vertexShader: 'attribute vec2 aV; attribute vec3 aC; uniform float uH; varying float vA; varying vec3 vC; void main() { vec4 q = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = aV.x * uH * projectionMatrix[1][1] * .5 / -q.z; vA = aV.y; vC = aC; }',
      fragmentShader: 'varying float vA; varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.0; gl_FragColor = vec4(vC, vA * smoothstep(1.0, .1, d)); }',
    });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = 4;
  }
  update(t, look, dist, H, seen) {
    let n = 0; const P = this.p.array, V = this.v.array, C = this.col.array;
    const add = (x, y, z, s, a, c, k) => { P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; V[n * 2] = s; V[n * 2 + 1] = a; for (let i = 0; i < 3; i++) C[n * 3 + i] = c[i] * k; n++; };
    this.src.forEach(([x, y, z, kind], j) => {
      if (Math.hypot(x - look.x, z - look.z) > dist * 1.25 + 6 || !seen(x, z)) return;
      const K = KIND[kind], gust = kind === 'steam' ? .55 + .45 * Math.sin(t * .8 + j * 1.7) : 1; // пар то сильнее, то слабее
      for (let i = 0; i < K.n; i++) {
        const q = t * K.sp + i / K.n + j * .37, f = q % 1, w = Math.sin((q | 0) * 12.9 + i * 78.2) * 43.7 % 1;
        add(x + f * f * K.drift + w * f * .5, y + f * K.h * (.8 + w * .2), z + Math.cos(w * 9) * f * .4, K.size[0] + (K.size[1] - K.size[0]) * f, K.a * gust * Math.min(1, f * 8) * (1 - f), K.c, this.dim);
      }
    });
    const W = dist * 1.7; // снег падает вокруг камеры
    for (const [a, b, c, d] of this.flakes) {
      const x = look.x + (((a * W + t * 1.1 * d - look.x) % W + W) % W) - W / 2, z = look.z + (((b * W + t * .4 - look.z) % W + W) % W) - W / 2, y = 14 * (1 - (c + t * .13 * d) % 1);
      add(x + Math.sin(t * d + a * 20) * .4, y, z, .11 * d, .85, [1, 1, 1], 1);
    }
    this.g.setDrawRange(0, n); for (const a of [this.p, this.v, this.col]) a.needsUpdate = true; this.mat.uniforms.uH.value = H;
  }
}
