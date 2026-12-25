// Лёд на зимней карте, пруды и речка: всё, что видно: лёд, трещины, льдины, полынья.
// Правила (когда трещит, кто тонет) — stepIce в sim.js, числа — ICE и FROST в defs.js, форма берега и куски речки — shore.js.
import * as THREE from 'three';
import { rng } from './map.js';
import { nearest, shore, shoreK } from './shore.js';

const RIM = 72, PX = 640; // точек на берег, пикселей картинки льда
const wave = (g, l, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [x, y] of l) g.lineTo(x, y); g.stroke(); };
const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

// Пруд и кусок речки для показа устроены одинаково: x, y — середина, W — сторона квадрата, куда влезает картинка, rim — край льда,
// k(x, y) — 0 посередине, 1 у берега, pull — сдвинуть точку с берега на лёд, line(offs) — берег на экране, wide — разброс места, откуда идут трещины, ends — где лёд обрезан
function pondBody(p, seed) {
  const [cx, cy, rx, ry] = p, rim = Array.from({ length: RIM }, (_, i) => shore(p, i / RIM * Math.PI * 2)), by = q => rim.map(([a, b]) => [cx + (a - cx) * q, cy + (b - cy) * q]);
  return {
    x: cx, y: cy, W: Math.max(rx, ry) * 2.7, rim: by(1.01), wide: Math.min(rx, ry), ends: [], k: (x, y) => shoreK(p, x, y), pull: (a, b) => { const k = shoreK(p, a, b); return k > .98 ? [cx + (a - cx) * .98 / k, cy + (b - cy) * .98 / k] : [a, b]; },
    under: by(1.02), banks: [{ loop: true, l: by(1).map((q, i) => [.955, .975, 1.01, 1.05, 1.1].map(k => [cx + (q[0] - cx) * k, cy + (q[1] - cy) * k])) }],
    draw: (g, at, K, R) => drawPond(g, p, rim, R, at, K), seed,
  };
}
// Соседние куски речки делят один и тот же зубчатый край, поэтому целый лёд выглядит сплошным. free(x, y) — нет ли тут моста
function pieceBody(q, paint, N, free, seed) {
  const { l, x, y } = q, a = l[0], b = l.at(-1), side = (p, w) => [p[0] + p[3] * w, p[1] + p[4] * w], T = [-1, -.72, -.45, -.2, .1, .36, .66, 1];
  const jag = p => T.map(t => { const [u, v] = side(p, t * (p[2] + .2)), h = t * t === 1 ? 0 : .38 * Math.sin(p[0] * 7.3 + p[1] * 3.1 + t * 23); return [u + p[4] * h, v - p[3] * h]; }); // вдоль русла
  const ends = [[a[0], a[1], a[4], -a[3]], [b[0], b[1], -b[4], b[3]]]; // точка и куда от неё кончается лёд: по течению — (ny, -nx)
  if ((b[0] - a[0]) * a[4] - (b[1] - a[1]) * a[3] > 0) for (const e of ends) { e[2] *= -1; e[3] *= -1; }
  let rim = [...jag(a), ...l.slice(1, -1).map(p => side(p, p[2] + .2)), ...jag(b).reverse(), ...l.slice(1, -1).reverse().map(p => side(p, -p[2] - .2))];
  const box = [[0, 0, -1, 0], [0, 0, 0, -1], [N, N, 1, 0], [N, N, 0, 1]]; for (const e of box) rim = half(rim, ...e); // за край карты лёд не выходит
  const k = (u, v) => { const [p, d] = nearest(l, u, v); return ends.some(e => (u - e[0]) * e[2] + (v - e[1]) * e[3] > .4) || u < 0 || v < 0 || u > N || v > N ? 9 : d / p[2]; };
  const banks = []; for (const s of [-1, 1]) { let run = []; for (const p of l) { const m = side(p, s * (p[2] + .3)); if (m[0] < 0 || m[1] < 0 || m[0] > N || m[1] > N || !free(...m)) { run = []; continue; } if (!run.length) banks.push({ l: run }); run.push([-.15, -.05, .15, .35, .6].map(w => side(p, s * (p[2] + w)))); } }
  const far = Math.max(...l.map(p => Math.hypot(p[0] - x, p[1] - y) + p[2]));
  return {
    x, y, W: far * 2 + 1, rim, wide: 2, k, seed, ends: [...ends, ...box], banks, draw: paint,
    pull: (u, v) => { const [p, d] = nearest(l, u, v), m = p[2] * .98; return d > m ? [p[0] + (u - p[0]) * m / d, p[1] + (v - p[1]) * m / d] : [u, v]; },
  };
}
// Отрезает от многоугольника всё, что дальше прямой через (x, y) в сторону (nx, ny)
const half = (c, x, y, nx, ny) => c.flatMap((q, k) => {
  const f = p => (p[0] - x) * nx + (p[1] - y) * ny, r = c[(k + 1) % c.length], u = f(q), w = f(r), l = u <= 0 ? [q] : []; if (u * w < 0) { const t = u / (u - w); l.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]); } return l;
});

// Пруд сверху: голубой, к середине темнее, с заметённым краем, царапинами, пузырями и лункой
function drawPond(g, p, rim, R, at, K) {
  const [cx, cy, rx, ry] = p, [mx, my] = at(cx, cy); g.lineCap = g.lineJoin = 'round';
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
  g.restore();
}
// Лёд речки сверху. Рисуем в клетках карты, одно и то же для всех кусков, поэтому стыков не видно
function riverPaint(water, R) {
  const pts = water.flat(), any = () => { const [x, y, r] = pts[R() * pts.length | 0], a = R() * 6.283, d = Math.sqrt(R()) * r; return [x + Math.cos(a) * d, y + Math.sin(a) * d]; }, many = (k, f) => Array.from({ length: pts.length * k | 0 }, f);
  const tone = many(.35, () => [...any(), .5 + R() * 1.1, R() < .55 ? '74 128 158' : '196 224 236', .3]), drift = many(.9, () => [...any(), .2 + R() * .6, '240 246 250', .45]), bubbles = many(.8, () => [...any(), .03 + R() * .06]);
  const skate = many(.45, () => { let [x, y] = any(), a = R() * 6.3; const b = (R() - .5) * .16, l = [[x, y]]; for (let k = 0; k < 12; k++) l.push([x += Math.cos(a) * .16, y += Math.sin(a += b) * .16]); return [l, .2 + R() * .3]; });
  return (g, at, K) => {
    const on = (x, y, r) => { const [a, b] = at(x, y); return a > -r * K && b > -r * K && a < PX + r * K && b < PX + r * K; }, near = pts.filter(p => on(p[0], p[1], 4)); g.lineCap = g.lineJoin = 'round'; g.fillStyle = '#eef4f8'; g.fillRect(0, 0, PX, PX);
    for (let i = 0; i <= 16; i++) { // от белого края к тёмной середине
      const k = 1 - i * .05, q = Math.min(1, i / 16) ** .6; g.fillStyle = `rgb(${223 - 110 * q} ${234 - 66 * q} ${242 - 46 * q})`; for (const [x, y, r] of near) { g.beginPath(); g.arc(...at(x, y), r * k * K, 0, 7); g.fill(); }
    }
    for (const [x, y, r, c, o] of [...tone, ...drift]) if (on(x, y, r)) { const [a, b] = at(x, y), q = g.createRadialGradient(a, b, 0, a, b, r * K); q.addColorStop(0, `rgb(${c} / ${o})`); q.addColorStop(1, `rgb(${c} / 0)`); g.fillStyle = q; g.fillRect(a - r * K, b - r * K, r * K * 2, r * K * 2); }
    for (const [l, o] of skate) if (on(...l[0], 2)) wave(g, l.map(p => at(...p)), .022 * K, `rgb(236 247 252 / ${o})`);
    g.lineWidth = .02 * K; g.strokeStyle = 'rgb(226 242 250 / .5)'; for (const [x, y, r] of bubbles) if (on(x, y, 1)) { g.beginPath(); g.arc(...at(x, y), r * K, 0, 7); g.stroke(); }
  };
}

export class Ice {
  // list — весь лёд карты (iceList), veiled — обёртка материалов для тумана войны
  constructor(map, list, veiled) {
    const { N, surf, water, seed } = map, bridge = (x, y) => { const s = surf[(y | 0) * N + (x | 0)]; return s === 9 || s === 10; }, clear = (x, y) => [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]].every(([a, b]) => !bridge(x + a, y + b));
    const river = list.some(q => q.l) && riverPaint(water, rng(seed + 5)); this.bridge = bridge;
    this.obj = new THREE.Group(); this.state = []; this.l = list.map((q, i) => this.make(q.pond ? pondBody(q.pond, seed + 77 + i * 13) : pieceBody(q, river, N, clear, seed + 77 + i * 13), veiled));
  }
  make(b, veiled) {
    const R = rng(b.seed), { x: cx, y: cy, W } = b, uv = (x, y) => [(x - cx) / W + .5, .5 - (y - cy) / W], at = (x, y) => [((x - cx) / W + .5) * PX, ((y - cy) / W + .5) * PX];
    const flat = (rim, y) => { const g = new THREE.ShapeGeometry(new THREE.Shape(rim.map(([a, b]) => new THREE.Vector2(a, -b)))); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); const p = g.attributes.position, t = g.attributes.uv; for (let i = 0; i < p.count; i++) t.setXY(i, ...uv(p.getX(i), p.getZ(i))); return g; };
    const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = PX; return c; }, base = canvas(), cv = canvas(); b.draw(base.getContext('2d'), at, PX / W, R); cv.getContext('2d').drawImage(base, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const ice = new THREE.Mesh(b.rim.length > 2 ? flat(b.rim, -.02) : new THREE.BufferGeometry(), veiled(new THREE.MeshLambertMaterial({ map: tex, transparent: true }))); ice.renderOrder = .5; ice.receiveShadow = true; this.obj.add(ice);
    if (b.under) { const water = new THREE.Mesh(flat(b.under, -.13), veiled(new THREE.MeshLambertMaterial({ color: 0x24475a, emissive: 0x07131a }))); water.receiveShadow = true; this.obj.add(water); } // у речки вода своя, общая
    // снежный вал по берегу: закрывает стык льда с землёй, под которой сетка грубая
    const bank = new THREE.BufferGeometry(), v = [], ix = [], H = [-.3, .03, .09, .07, -.02], n = H.length;
    for (const { l, loop } of b.banks) { if (l.length < 2) continue; const s0 = v.length / 3, [p, o] = l[0], [e] = l[1], up = (e[1] - p[1]) * (o[0] - p[0]) > (e[0] - p[0]) * (o[1] - p[1]); l.forEach((row, i) => { const [x, y] = row[0], lump = 1 + .35 * Math.sin(loop ? i * 1.7 : x * 2.9 + y) * Math.sin(loop ? i * .61 : y * 1.3 - x); row.forEach(([a, c], j) => v.push(a, H[j] > 0 ? H[j] * lump : H[j], c)); if (!loop && i === l.length - 1) return; for (let j = 0; j < n - 1; j++) { const s = s0 + i * n + j, e = s0 + (i + 1) % l.length * n + j; ix.push(...(up ? [s, e, s + 1, e, e + 1, s + 1] : [s, s + 1, e, e, s + 1, e + 1])); } // лицом вверх на обоих берегах
      }); }
    if (ix.length) { bank.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); bank.setIndex(ix); bank.computeVertexNormals();
      const snow = new THREE.Mesh(bank, veiled(new THREE.MeshLambertMaterial({ color: 0xe9eff4, side: THREE.DoubleSide }))); snow.receiveShadow = true; this.obj.add(snow); }
    const mats = [veiled(new THREE.MeshLambertMaterial({ map: tex })), veiled(new THREE.MeshLambertMaterial({ color: 0x9fc3d4 }))];
    return { b, base, cv, tex, ice, uv, mats, floes: null, cracks: this.cracks(b, R, at), step: 0, since: 0 };
  }
  // Льдины: лёд, разрезанный на куски вокруг случайных точек. Собираем, когда лёд впервые проломился
  split(q) {
    const { b, uv } = q, { x: cx, y: cy, W } = b, R = rng(b.seed + 1), pts = []; q.floes = new THREE.Group(); this.obj.add(q.floes);
    for (let k = 0; k < 1400 && pts.length < 44; k++) { const x = cx + (R() - .5) * W, y = cy + (R() - .5) * W; if (b.k(x, y) < .97 && pts.every(q => Math.hypot(q[0] - x, q[1] - y) > 1.05)) pts.push([x, y]); }
    q.list = pts.flatMap(([x, y], i) => {
      let c = [[x - 3, y - 3], [x + 3, y - 3], [x + 3, y + 3], [x - 3, y + 3]];
      pts.forEach(([a, d], j) => { if (i !== j && Math.hypot(a - x, d - y) < 6) c = half(c, (a + x) / 2, (d + y) / 2, a - x, d - y); }); // срезаем всё, что ближе к соседу
      for (const e of b.ends) if (Math.hypot(e[0] - x, e[1] - y) < 9 || b.ends.indexOf(e) > 1) c = half(c, ...e);
      c = c.map(p => b.pull(...p)); if (c.length < 3) return [];
      const s = new THREE.Shape(c.map(([a, d]) => new THREE.Vector2((a - x) * .95, -(d - y) * .95))), g = new THREE.ExtrudeGeometry(s, { depth: .14, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, -.14, 0);
      const p = g.attributes.position, t = g.attributes.uv; for (let k = 0; k < p.count; k++) t.setXY(k, ...uv(x + p.getX(k), y + p.getZ(k)));
      const m = new THREE.Mesh(g, q.mats), a = Math.atan2(y - cy, x - cx); m.receiveShadow = true; q.floes.add(m);
      return { m, x, y, dx: Math.cos(a) * (.1 + R() * .25), dy: Math.sin(a) * (.1 + R() * .25), r: R() * 6.3, turn: (R() - .5) * 1.2, stay: R() < .45, late: R() }; // stay — плавает, пока лёд не замёрзнет, остальные тонут
    });
  }
  // Трещины от случайной точки к берегу и поперёк. Лежат в порядке появления: первыми ближние к середине
  cracks(b, R, at) {
    const { x: cx, y: cy, k: far0 } = b, ox = cx + (R() - .5) * b.wide * .5, oy = cy + (R() - .5) * b.wide * .5, l = [], n = 9;
    const grow = (x, y, a, far, w) => { while (far0(x, y) < .97 && far > 0) { const u = x, v = y, s = .22 + R() * .35; a += (R() - .5) * .75; x += Math.cos(a) * s; y += Math.sin(a) * s; far -= s; l.push([Math.hypot(u - ox, v - oy), at(u, v), at(x, y), w]); if (w > .6 && R() < .16) grow(x, y, a + (R() < .5 ? -1 : 1) * (.5 + R() * .6), 1 + R() * 2.2, w * .55); } };
    for (let i = 0; i < n; i++) grow(ox, oy, (i + R() * .6) / n * 6.283, 99, 1);
    for (const r of [1.1, 2.3, 3.7]) { let q = null; for (let i = 0; i <= 26; i++) { const a = i / 26 * 6.283, d = r * (.85 + R() * .3), x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d; if (q && R() < .72 && far0(x, y) < .97 && far0(...q) < .97) l.push([r + .8, at(...q), at(x, y), .5]); q = [x, y]; } }
    return l.sort((a, b) => a[0] - b[0]);
  }
  free() { for (const q of this.l) q.tex.dispose(); this.obj.traverse(m => { m.geometry?.dispose(); }); }
  // Номер льда, если точка на нём, иначе -1
  at(x, y) { return this.l.findIndex(q => q.b.k(x, y) < 1.02); }
  open(x, y) { if (this.bridge(x, y)) return false; const i = this.at(x, y); return i >= 0 && this.state[i] < 0; }
  // state — по числу на пруд или кусок речки: 0 целый лёд, до 100 трещит, от -100 до 0 полынья замерзает обратно
  update(state, t, dt, puff) {
    this.state = state || [];
    this.l.forEach((q, i) => {
      const v = this.state[i] || 0, broken = v < 0, step = broken ? 14 : Math.ceil(v / 100 * 14);
      if (step !== q.step) {
        const g = q.cv.getContext('2d'), l = q.cracks.slice(0, Math.ceil(q.cracks.length * step / 14)); g.lineCap = 'round'; g.drawImage(q.base, 0, 0);
        for (const [w, c] of [[5, 'rgb(240 249 253 / .75)'], [1.9, '#1d4254']]) for (const [, a, b, k] of l) wave(g, [a, b], w * k, c);
        if (!broken && step > q.step) for (const [, , b] of l.slice(-6)) { const { x: cx, y: cy, W } = q.b; puff(cx + (b[0] / PX - .5) * W, .05, cy + (b[1] / PX - .5) * W, 2, .5, 0xf2fafe); }
        q.tex.needsUpdate = true; q.step = step;
      }
      q.since = broken ? q.was || q.since > 0 ? q.since + dt : v < -98 ? .001 : 9 : 0; q.was = broken; // проломился только что или мы увидели уже полынью
      const back = broken ? smooth(-18, -1, v) : 1; q.ice.visible = back > 0; q.ice.material.opacity = broken ? back : 1; if (broken && !q.floes) this.split(q); if (q.floes) q.floes.visible = broken;
      if (broken && back > 0 && step === 14 && !q.clean) { q.cv.getContext('2d').drawImage(q.base, 0, 0); q.tex.needsUpdate = true; q.clean = true; } else if (!broken) q.clean = false; // новый лёд без трещин
      if (broken) for (const f of q.list) {
        const s = q.since, k = smooth(0, 1.2, s), sink = f.stay ? smooth(-14, -4, v) * .5 : smooth(1.5 + f.late * 5, 4 + f.late * 6, s), tilt = k * (Math.max(0, 1 - s / 4) * .35 + .05);
        f.m.visible = sink < 1; f.m.position.set(f.x + f.dx * k, -.04 - sink * .5 + Math.sin(t * 1.3 + f.r) * .025 * k - Math.sin(Math.min(1, s * 2.5) * Math.PI) * .12, f.y + f.dy * k);
        f.m.rotation.set(Math.sin(t * 1.1 + f.r) * tilt, f.turn * smooth(0, 14, s) * .5, Math.cos(t * .9 + f.r * 2) * tilt); f.m.scale.setScalar(1 - k * .12);
      }
    });
  }
}
