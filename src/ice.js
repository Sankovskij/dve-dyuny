// Ледяной пруд на зимней карте: форма берега (нужна и генератору, и экрану) и всё, что видно: лёд, трещины, льдины, полынья.
// Правила (когда трещит, кто тонет) — stepIce в sim.js, числа — ICE в defs.js.
import * as THREE from 'three';
import { rng } from './map.js';
import { shore, shoreK } from './shore.js';

const RIM = 72, PX = 640; // точек на берег, пикселей картинки льда
const wave = (g, l, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [x, y] of l) g.lineTo(x, y); g.stroke(); };
const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

export class Ice {
  // ponds — пруды карты, veiled — обёртка материалов для тумана войны
  constructor(ponds, seed, veiled) {
    this.obj = new THREE.Group(); this.state = []; this.l = ponds.map((p, i) => this.make(p, rng(seed + 77 + i * 13), veiled));
  }
  make(p, R, veiled) {
    const [cx, cy, rx, ry] = p, W = Math.max(rx, ry) * 2.7, uv = (x, y) => [(x - cx) / W + .5, .5 - (y - cy) / W], at = (x, y) => [((x - cx) / W + .5) * PX, ((y - cy) / W + .5) * PX], K = PX / W;
    const rim = Array.from({ length: RIM }, (_, i) => shore(p, i / RIM * Math.PI * 2));
    // лёд, вода под ним: веер треугольников от середины
    const fan = (k, y) => {
      const v = [cx, y, cy], t = [...uv(cx, cy)], n = [0, 1, 0], ix = [];
      rim.forEach(([a, b], i) => { const x = cx + (a - cx) * k, z = cy + (b - cy) * k; v.push(x, y, z); t.push(...uv(x, z)); n.push(0, 1, 0); ix.push(0, (i + 1) % RIM + 1, i + 1); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g;
    };
    const base = this.draw(p, rim, R, at, K), cv = document.createElement('canvas'); cv.width = cv.height = PX; cv.getContext('2d').drawImage(base, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const water = new THREE.Mesh(fan(1.02, -.13), veiled(new THREE.MeshLambertMaterial({ color: 0x24475a, emissive: 0x07131a }))); water.receiveShadow = true;
    const ice = new THREE.Mesh(fan(1.01, -.02), veiled(new THREE.MeshLambertMaterial({ map: tex, transparent: true }))); ice.renderOrder = .5; ice.receiveShadow = true;
    // снежный вал по берегу: закрывает стык льда с землёй, под которой сетка грубая
    const bank = new THREE.BufferGeometry(), v = [], ix = [], LINE = [[.955, -.3], [.975, .03], [1.01, .09], [1.05, .07], [1.1, -.02]], n = LINE.length;
    rim.forEach(([a, b], i) => { const lump = 1 + .35 * Math.sin(i * 1.7) * Math.sin(i * .61); LINE.forEach(([k, h], j) => v.push(cx + (a - cx) * k, h > 0 ? h * lump : h, cy + (b - cy) * k)); for (let j = 0; j < n - 1; j++) { const s = i * n + j, e = (i + 1) % RIM * n + j; ix.push(s, e, s + 1, e, e + 1, s + 1); } });
    bank.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); bank.setIndex(ix); bank.computeVertexNormals();
    const snow = new THREE.Mesh(bank, veiled(new THREE.MeshLambertMaterial({ color: 0xe9eff4, side: THREE.DoubleSide }))); snow.receiveShadow = true;
    // льдины: лёд, разрезанный на куски вокруг случайных точек
    const pts = [], floes = new THREE.Group(); floes.visible = false;
    for (let k = 0; k < 900 && pts.length < 44; k++) { const x = cx + (R() * 2 - 1) * rx * 1.1, y = cy + (R() * 2 - 1) * ry * 1.1; if (shoreK(p, x, y) < .97 && pts.every(q => Math.hypot(q[0] - x, q[1] - y) > 1.05)) pts.push([x, y]); }
    const top = veiled(new THREE.MeshLambertMaterial({ map: tex })), side = veiled(new THREE.MeshLambertMaterial({ color: 0x9fc3d4 }));
    const list = pts.map(([x, y], i) => {
      let c = [[x - 3, y - 3], [x + 3, y - 3], [x + 3, y + 3], [x - 3, y + 3]];
      pts.forEach(([a, b], j) => { if (i === j || Math.hypot(a - x, b - y) > 6) return; const nx = a - x, ny = b - y, d = (a * a + b * b - x * x - y * y) / 2, f = q => q[0] * nx + q[1] * ny - d; // срезаем всё, что ближе к соседу
        c = c.flatMap((q, k) => { const r = c[(k + 1) % c.length], u = f(q), w = f(r), l = u <= 0 ? [q] : []; if (u * w < 0) { const t = u / (u - w); l.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]); } return l; }); });
      c = c.map(([a, b]) => { const k = shoreK(p, a, b); return k > .98 ? [cx + (a - cx) * .98 / k, cy + (b - cy) * .98 / k] : [a, b]; });
      const s = new THREE.Shape(c.map(([a, b]) => new THREE.Vector2((a - x) * .95, -(b - y) * .95))), g = new THREE.ExtrudeGeometry(s, { depth: .14, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, -.14, 0);
      const q = g.attributes.position, t = g.attributes.uv; for (let k = 0; k < q.count; k++) t.setXY(k, ...uv(x + q.getX(k), y + q.getZ(k)));
      const m = new THREE.Mesh(g, [top, side]), a = Math.atan2(y - cy, x - cx); m.receiveShadow = true; floes.add(m);
      return { m, x, y, dx: Math.cos(a) * (.1 + R() * .25), dy: Math.sin(a) * (.1 + R() * .25), r: R() * 6.3, turn: (R() - .5) * 1.2, stay: R() < .45, late: R() }; // stay — плавает, пока пруд не замёрзнет, остальные тонут
    });
    this.obj.add(water, ice, floes, snow);
    return { p, base, cv, tex, ice, floes, list, cracks: this.cracks(p, R, at, K), step: 0, since: 0 };
  }
  // Лёд сверху: голубой, к середине темнее, с заметённым краем, царапинами, пузырями и лункой
  draw(p, rim, R, at, K) {
    const [cx, cy, rx, ry] = p, cv = document.createElement('canvas'); cv.width = cv.height = PX; const g = cv.getContext('2d'), [mx, my] = at(cx, cy); g.lineCap = g.lineJoin = 'round';
    const path = k => { g.beginPath(); for (const [x, y] of rim) g.lineTo(...at(cx + (x - cx) * k, cy + (y - cy) * k)); g.closePath(); }, any = k => { const [x, y] = shore(p, R() * 6.283), q = Math.sqrt(R()) * k; return [cx + (x - cx) * q, cy + (y - cy) * q]; };
    g.fillStyle = '#dfeaf2'; g.fillRect(0, 0, PX, PX);
    const f = g.createRadialGradient(mx, my, 0, mx, my, Math.max(rx, ry) * K); f.addColorStop(0, '#6fa6c2'); f.addColorStop(.6, '#86b8cf'); f.addColorStop(1, '#a9cfdf'); path(.99); g.fillStyle = f; g.fill(); g.save(); path(1); g.clip();
    for (let i = 0; i < 26; i++) { const [x, y] = at(...any(1)), r = (.5 + R() * 1.2) * K, q = g.createRadialGradient(x, y, 0, x, y, r), c = R() < .55 ? '74 128 158' : '196 224 236'; q.addColorStop(0, `rgb(${c} / .3)`); q.addColorStop(1, `rgb(${c} / 0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 70; i++) { // следы коньков
      let [x, y] = at(...any(.92)), a = R() * 6.3; const b = (R() - .5) * .16, l = [[x, y]]; for (let k = 0; k < 14; k++) l.push([x += Math.cos(a) * K * .16, y += Math.sin(a += b) * K * .16]); wave(g, l, 1.1, `rgb(236 247 252 / ${.25 + R() * .35})`);
    }
    for (let i = 0; i < 60; i++) { const [x, y] = at(...any(.9)); g.strokeStyle = 'rgb(226 242 250 / .5)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 1.2 + R() * 2.6, 0, 7); g.stroke(); }
    for (let i = 0; i < 7; i++) { const [x, y] = any(.8); for (let k = 0; k < 12; k++) { const [a, b] = at(x + (R() - .5) * 1.8, y + (R() - .5) * .9), r = (.15 + R() * .4) * K, q = g.createRadialGradient(a, b, 0, a, b, r); q.addColorStop(0, 'rgb(240 246 250 / .5)'); q.addColorStop(1, 'rgb(240 246 250 / 0)'); g.fillStyle = q; g.fillRect(a - r, b - r, r * 2, r * 2); } } // намело снега
    { const [x, y] = at(...any(.55)); g.fillStyle = '#e9f2f7'; g.beginPath(); g.arc(x, y, .34 * K, 0, 7); g.fill(); g.fillStyle = '#17323f'; g.beginPath(); g.arc(x, y, .2 * K, 0, 7); g.fill(); } // лунка
    for (let k = 0; k < 9; k++) { path(1.03 - k * .022); g.strokeStyle = `rgb(240 246 251 / ${.5 - k * .05})`; g.lineWidth = .3 * K; g.stroke(); }
    g.restore(); return cv;
  }
  // Трещины от случайной точки к берегу и поперёк. Лежат в порядке появления: первыми ближние к середине
  cracks(p, R, at, K) {
    const [cx, cy, rx, ry] = p, ox = cx + (R() - .5) * rx * .5, oy = cy + (R() - .5) * ry * .5, l = [], n = 9;
    const grow = (x, y, a, far, w) => { while (shoreK(p, x, y) < .97 && far > 0) { const u = x, v = y, s = .22 + R() * .35; a += (R() - .5) * .75; x += Math.cos(a) * s; y += Math.sin(a) * s; far -= s; l.push([Math.hypot(u - ox, v - oy), at(u, v), at(x, y), w]); if (w > .6 && R() < .16) grow(x, y, a + (R() < .5 ? -1 : 1) * (.5 + R() * .6), 1 + R() * 2.2, w * .55); } };
    for (let i = 0; i < n; i++) grow(ox, oy, (i + R() * .6) / n * 6.283, 99, 1);
    for (const r of [1.1, 2.3, 3.7]) { let q = null; for (let i = 0; i <= 26; i++) { const a = i / 26 * 6.283, d = r * (.85 + R() * .3), x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d; if (q && R() < .72 && shoreK(p, x, y) < .97 && shoreK(p, ...q) < .97) l.push([r + .8, at(...q), at(x, y), .5]); q = [x, y]; } }
    return l.sort((a, b) => a[0] - b[0]);
  }
  free() { for (const q of this.l) q.tex.dispose(); this.obj.traverse(m => { m.geometry?.dispose(); }); }
  // Номер пруда, если точка на нём, иначе -1
  at(x, y) { return this.l.findIndex(q => shoreK(q.p, x, y) < 1.02); }
  open(x, y) { const i = this.at(x, y); return i >= 0 && this.state[i] < 0; }
  // state — по числу на пруд: 0 целый лёд, до 100 трещит, от -100 до 0 полынья замерзает обратно
  update(state, t, dt, puff) {
    this.state = state || [];
    this.l.forEach((q, i) => {
      const v = this.state[i] || 0, broken = v < 0, step = broken ? 14 : Math.ceil(v / 100 * 14);
      if (step !== q.step) {
        const g = q.cv.getContext('2d'), l = q.cracks.slice(0, Math.ceil(q.cracks.length * step / 14)); g.lineCap = 'round'; g.drawImage(q.base, 0, 0);
        for (const [w, c] of [[5, 'rgb(240 249 253 / .75)'], [1.9, '#1d4254']]) for (const [, a, b, k] of l) wave(g, [a, b], w * k, c);
        if (!broken && step > q.step) for (const [, , b] of l.slice(-6)) { const [cx, cy, rx, ry] = q.p, W = Math.max(rx, ry) * 2.7; puff(cx + (b[0] / PX - .5) * W, .05, cy + (b[1] / PX - .5) * W, 2, .5, 0xf2fafe); }
        q.tex.needsUpdate = true; q.step = step;
      }
      q.since = broken ? q.was || q.since > 0 ? q.since + dt : v < -98 ? .001 : 9 : 0; q.was = broken; // проломился только что или мы увидели уже полынью
      const back = broken ? smooth(-18, -1, v) : 1; q.ice.visible = back > 0; q.ice.material.opacity = broken ? back : 1; q.floes.visible = broken;
      if (broken && back > 0 && step === 14 && !q.clean) { q.cv.getContext('2d').drawImage(q.base, 0, 0); q.tex.needsUpdate = true; q.clean = true; } else if (!broken) q.clean = false; // новый лёд без трещин
      if (broken) for (const f of q.list) {
        const s = q.since, k = smooth(0, 1.2, s), sink = f.stay ? smooth(-14, -4, v) * .5 : smooth(1.5 + f.late * 5, 4 + f.late * 6, s), tilt = k * (Math.max(0, 1 - s / 4) * .35 + .05);
        f.m.visible = sink < 1; f.m.position.set(f.x + f.dx * k, -.04 - sink * .5 + Math.sin(t * 1.3 + f.r) * .025 * k - Math.sin(Math.min(1, s * 2.5) * Math.PI) * .12, f.y + f.dy * k);
        f.m.rotation.set(Math.sin(t * 1.1 + f.r) * tilt, f.turn * smooth(0, 14, s) * .5, Math.cos(t * .9 + f.r * 2) * tilt); f.m.scale.setScalar(1 - k * .12);
      }
    });
  }
}
