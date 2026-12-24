import * as THREE from 'three';
import { Batch, makeMaterial, MODELS } from './models.js';
import { DEF, TYPES } from './defs.js';
import { noise2, rng } from './map.js';

export const TEAM_CSS = ['#3f8cff', '#e8324a', '#8fae4e'];
const TEAM = TEAM_CSS.map(c => new THREE.Color(c));
export const UNIT_SCALE = 1.12;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.mat = makeMaterial();
    this.cam = new THREE.PerspectiveCamera(32, 1, 1, 260);
    this.look = { x: 40, z: 40 }; this.dist = 34;
    this.icons = this.makeIcons();
    r.setClearColor(0xc98a5c, 1);
    this.ray = new THREE.Raycaster(); this.v = new THREE.Vector3();
    this.phase = new Map(); this.slow = 0; this.frames = 0; this.acc = 0;
    addEventListener('resize', () => this.resize());
    this.resize();
  }
  resize() {
    this.w = innerWidth; this.h = innerHeight;
    this.r.setPixelRatio(this.ratio); this.r.setSize(this.w, this.h, false);
    this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
  }
  lights(scene) {
    scene.add(new THREE.HemisphereLight(0xfff0dc, 0x9a5a48, 1.5));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
    scene.add(sun, sun.target);
    return sun;
  }
  // Портреты для кнопок рисуем теми же моделями.
  makeIcons() {
    const out = {}, S = 144, r = this.r;
    r.setPixelRatio(1); r.setSize(S, S, false); r.setClearColor(0, 0);
    for (const t of TYPES) for (const o of [0, 1]) {
      const sc = new THREE.Scene(), sun = this.lights(sc), b = new Batch(t, 1, this.mat);
      sun.position.set(4, 7, 6);
      b.add(0, 0, 0, DEF[t].kind === 'unit' ? .5 : .55, 1, TEAM[o]); b.end(); sc.add(b.mesh);
      const c = new THREE.PerspectiveCamera(28, 1, .1, 60), u = DEF[t].kind === 'unit';
      const k = { worker: 2.7, knight: 3.6, ranger: 3.5, town: 8.6, hall: 12, farm: 8, berries: 9.5 }[t], y = { worker: .56, knight: .72, ranger: .74, town: .9, hall: 1.35, farm: .3, berries: .3 }[t];
      c.position.set(0, y + k * (u ? .25 : .55), k * (u ? .97 : .84)); c.lookAt(0, y, 0);
      r.render(sc, c);
      out[t + o] = this.canvas.toDataURL();
      b.mesh.geometry.dispose(); b.mesh.dispose();
    }
    return out;
  }

  setMap(map) {
    const { N, grid, seed } = map;
    this.N = N; this.map = map;
    const sc = this.scene = new THREE.Scene();
    sc.fog = new THREE.Fog(0xc98a5c, 70, 130);
    this.sun = this.lights(sc);
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -.0006; s.shadow.normalBias = .04;
    const nz = noise2(seed + 3), R = rng(seed + 9);
    const at = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 1 : grid[y * N + x];

    // Высота: 0 на проходимых клетках, столовые горы внутри скал, впадины под водой.
    const M = N * 2 + 1, hs = new Float32Array(M * M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const x = i / 2, y = j / 2, cx = Math.min(N - 1, Math.floor(x)), cy = Math.min(N - 1, Math.floor(y)), k = at(cx, cy);
      if (!k) continue;
      let d = 3;
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (at(cx + a, cy + b) !== k)
        d = Math.min(d, Math.hypot(Math.max(cx + a - x, x - cx - a - 1, 0), Math.max(cy + b - y, y - cy - b - 1, 0)));
      hs[j * M + i] = k === 1 ? Math.min(1, d * 1.5) * (1.3 + nz(x / 5, y / 5) * 1.7) + Math.max(0, d - 1) * .5 * nz(x, y) : -Math.min(1, d * 1.2) * .9;
    }
    const g = new THREE.BufferGeometry(), P = [], C = [], c = new THREE.Color(), c2 = new THREE.Color();
    const sand = new THREE.Color(0xe3b57c), sand2 = new THREE.Color(0xcf9560), rust = new THREE.Color(0xb8683f), rock = new THREE.Color(0xa2523a), rock2 = new THREE.Color(0xc9764a), top = new THREE.Color(0xd99463), wet = new THREE.Color(0x8c7a55);
    const tri = (...v) => {
      let hi = -9, lo = 9, mx = 0, my = 0;
      for (const [i, j] of v) { const h = hs[j * M + i]; hi = Math.max(hi, h); lo = Math.min(lo, h); mx += i / 6; my += j / 6; }
      const steep = hi - lo;
      if (hi > .05) { // скала: слоистые склоны, светлый верх
        if (steep > .45) c.copy(Math.floor((hi + lo) * 1.6 + nz(mx / 4, my / 4) * 2) % 2 ? rock : rock2); else c.copy(top).lerp(rock2, nz(mx, my) * .7);
      } else if (lo < -.05) c.copy(wet);
      else {
        c.copy(sand).lerp(sand2, nz(mx / 6, my / 6));
        const p = nz(mx / 9 + 40, my / 9 + 9); if (p > .56) c.lerp(rust, Math.min(.75, (p - .56) * 5));
        c.multiplyScalar(.96 + nz(mx * 1.7, my * 1.7) * .09);
      }
      for (const [i, j] of v) { P.push(i / 2, hs[j * M + i], j / 2); C.push(c.r, c.g, c.b); }
    };
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) {
      if ((i + j) % 2) { tri([i, j], [i, j + 1], [i + 1, j + 1]); tri([i, j], [i + 1, j + 1], [i + 1, j]); }
      else { tri([i, j], [i, j + 1], [i + 1, j]); tri([i + 1, j], [i, j + 1], [i + 1, j + 1]); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    ground.receiveShadow = ground.castShadow = true; sc.add(ground);
    const out = new THREE.Mesh(undefined, new THREE.MeshLambertMaterial({ color: 0xc07a50, side: THREE.DoubleSide }));
    const sh = new THREE.Shape([[-200, -200], [280, -200], [280, 280], [-200, 280]].map(p => new THREE.Vector2(...p)));
    sh.holes.push(new THREE.Path([[.6, .6], [.6, N - .6], [N - .6, N - .6], [N - .6, .6]].map(p => new THREE.Vector2(...p))));
    out.geometry = new THREE.ShapeGeometry(sh); out.rotation.x = Math.PI / 2; out.position.y = 1.4; sc.add(out);
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(N - 2, N - 2), new THREE.MeshLambertMaterial({ color: 0x2fb8b0, emissive: 0x0c5a5c, transparent: true, opacity: .86 }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(N / 2, -.28, N / 2); sc.add(this.water);

    // Украшения
    const rocks = new Batch('rock', 700, this.mat), tufts = new Batch('tuft', 900, this.mat, false), cry = new Batch('crystal', 160, this.mat);
    const tint = [0xb8683f, 0xc9764a, 0x9c5a44, 0xd49a68];
    for (let i = 0; i < 5200; i++) {
      const x = 1 + R() * (N - 2), y = 1 + R() * (N - 2), k = at(x | 0, y | 0), h = hs[Math.round(y * 2) * M + Math.round(x * 2)], a = R() * 6.3, z = R();
      if (k === 1 && h > 1.1) { if (z < .07) cry.add(x, h - .12, y, a, .7 + R() * .9); else if (z < .3) rocks.add(x, h, y, a, .4 + R() * .9, null); }
      else if (k === 0) { if (z < .09) rocks.add(x, .02, y, a, .1 + R() * .22, null); else if (z < .3 && nz(x / 7 + 9, y / 7) > .45) tufts.add(x, 0, y, a, .7 + R() * .8); }
    }
    // камни белые, цвет задаётся атрибутом цвета экземпляра
    for (let i = 0; i < rocks.n; i++) rocks.mesh.setColorAt(i, c2.set(tint[i % 4]));
    rocks.mesh.material = makeMaterial();
    rocks.mesh.material.customProgramCacheKey = () => 'rock';
    const base = rocks.mesh.material.onBeforeCompile;
    rocks.mesh.material.onBeforeCompile = sh2 => { base(sh2); sh2.vertexShader = sh2.vertexShader.replace('mix(color.rgb, aTeam, aTG.x)', 'color.rgb * instanceColor.rgb'); };
    for (const b of [rocks, tufts, cry]) { b.end(); sc.add(b.mesh); }

    // Подвижные объекты
    this.b = {};
    for (const [t, n] of [['worker', 110], ['knight', 110], ['ranger', 110], ['town', 90], ['hall', 90], ['farm', 90], ['berries', 24], ['sack', 110], ['scaffold', 60]]) sc.add((this.b[t] = new Batch(t, n, this.mat)).mesh);

    const rg = new THREE.RingGeometry(.86, 1, 28); rg.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false }), 160);
    this.rings.frustumCulled = false; this.rings.renderOrder = 2; this.rings.setColorAt(0, c2.set(0xffffff)); sc.add(this.rings);

    this.marks = [0, 1, 2].map(() => { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; sc.add(m); return m; });
    this.flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.5, 5), new THREE.MeshLambertMaterial({ color: 0x4a3640 })); pole.position.y = .75;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(.6, .36, .04), new THREE.MeshLambertMaterial({ color: 0xffd27a })); cloth.position.set(.32, 1.28, 0);
    this.flag.add(pole, cloth); this.flag.visible = false; sc.add(this.flag);

    // Призрак здания при выборе места
    this.ghost = {}; this.ghostMat = new THREE.MeshLambertMaterial({ transparent: true, opacity: .6, depthWrite: false });
    for (const t of ['town', 'hall', 'farm']) {
      const m = this.ghost[t] = new THREE.Group(), body = new THREE.Mesh(MODELS[t](), this.ghostMat), s = DEF[t].size;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ transparent: true, opacity: .45, depthWrite: false })); plate.rotation.x = -Math.PI / 2; plate.position.y = .04;
      m.add(body, plate); m.userData.plate = plate; m.visible = false; sc.add(m);
    }
    // Пыль
    const DN = this.dustN = 160;
    this.dust = { p: new Float32Array(DN * 3).fill(-50), v: new Float32Array(DN * 3), l: new Float32Array(DN), i: 0 };
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(this.dust.p, 3));
    this.dust.o = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xf0d0a0, size: .22, transparent: true, opacity: .7, depthWrite: false })); this.dust.o.frustumCulled = false; sc.add(this.dust.o);
    this.phase.clear();
  }
  puff(x, y, z, n = 1, sp = 1) {
    const d = this.dust;
    while (n--) {
      const i = d.i = (d.i + 1) % this.dustN, a = Math.random() * 6.3;
      d.p.set([x, y, z], i * 3); d.v.set([Math.cos(a) * sp * .6, .6 + Math.random() * .8, Math.sin(a) * sp * .6], i * 3); d.l[i] = .7;
    }
  }
  mark(x, z, color) {
    const m = this.marks.find(q => !q.visible) || this.marks[0];
    m.position.set(x, .06, z); m.material.color.set(color); m.userData.t = 0; m.visible = true;
  }

  // --- камера и выбор мышью ---
  moveCam(x, z) { this.look.x = Math.min(this.N - 6, Math.max(6, x)); this.look.z = Math.min(this.N - 4, Math.max(5, z)); }
  zoom(k) { this.dist = Math.min(58, Math.max(15, this.dist * k)); }
  placeCam() {
    const a = .95, d = this.dist;
    this.cam.position.set(this.look.x, Math.sin(a) * d, this.look.z + Math.cos(a) * d);
    this.cam.lookAt(this.look.x, 0, this.look.z); this.cam.updateMatrixWorld();
  }
  ground(sx, sy, h = 0) {
    this.ray.setFromCamera({ x: sx / this.w * 2 - 1, y: 1 - sy / this.h * 2 }, this.cam);
    const { origin: o, direction: d } = this.ray.ray, t = (h - o.y) / d.y;
    return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
  }
  screen(x, y, z) { const v = this.v.set(x, y, z).project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h }; }
  pick(sx, sy, ents) {
    let best = null, bd = 1;
    for (const e of ents) if (e.kind === 'unit') {
      const a = this.screen(e.x, .6, e.y), r = this.h / this.dist * 1.15, d = Math.hypot(a.x - sx, (a.y - sy) * .8) / Math.max(13, r);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) return best;
    for (const h of [1.6, .8, 0]) {
      const g = this.ground(sx, sy, h); if (!g) continue;
      for (const e of ents) if (e.s && (h === 0 || (e.type === 'town' || e.type === 'hall') && e.prog > h * 40)) {
        const m = h ? .5 : 0;
        if (g.x >= e.x + m && g.z >= e.y + m && g.x < e.x + e.s - m && g.z < e.y + e.s - m) return e;
      }
    }
    return null;
  }

  // --- кадр ---
  draw(ents, sel, dt, now, me) {
    const B = this.b, t = now / 1000;
    for (const k in B) B[k].begin();
    let rn = 0; const d = this.v2 || (this.v2 = new THREE.Object3D()), col = this.c || (this.c = new THREE.Color());
    for (const e of ents) {
      if (e.kind === 'unit') {
        let p = this.phase.get(e.id); if (!p) this.phase.set(e.id, p = { ph: Math.random() * 6, w: 0, k: 0, a: e.a });
        p.w += ((e.st === 1 ? 1 : 0) - p.w) * Math.min(1, dt * 12); p.k += ((e.st > 1 ? 1 : 0) - p.k) * Math.min(1, dt * 10);
        p.ph += dt * (e.st === 1 ? DEF[e.type].speed * 3.9 : 7);
        let da = e.a - p.a; da = Math.atan2(Math.sin(da), Math.cos(da)); p.a += da * Math.min(1, dt * 14);
        const ry = Math.PI / 2 - p.a;
        B[e.type].add(e.x, 0, e.y, ry, UNIT_SCALE, TEAM[e.o], p.ph, p.w, p.k);
        if (e.carry) B.sack.add(e.x, Math.abs(Math.cos(p.ph)) * .06 * p.w, e.y, ry, UNIT_SCALE);
        if (e.st === 3 && Math.random() < dt * 3) this.puff(e.x + Math.cos(e.a) * .6, .3, e.y + Math.sin(e.a) * .6, 2);
        if (e.st === 1 && Math.random() < dt * 1.5) this.puff(e.x, .05, e.y, 1, .4);
      } else {
        const cx = e.x + e.s / 2, cy = e.y + e.s / 2;
        if (e.type === 'berries') { const k = .5 + .5 * Math.min(1, e.amount / 1500); B.berries.add(cx, 0, cy, e.id, 1, null, 0, 0, 0, k); }
        else {
          const k = e.prog / 100, busy = e.q.length ? Math.sin(t * 6) * .012 : 0;
          const H = { town: 2.3, hall: 3.5, farm: 1.2 }[e.type];
          B[e.type].add(cx, -(1 - k) * H, cy, 0, 1 - busy * .4, TEAM[e.o], 0, 0, 0, 1 + busy);
          if (k < 1) B.scaffold.add(cx, 0, cy, 0, e.s, null, 0, 0, 0, e.type === 'farm' ? .5 : 1.2);
        }
      }
      if (sel.has(e.id) && rn < 160) {
        const big = e.s ? e.s * .68 : .52;
        d.position.set(e.s ? e.x + e.s / 2 : e.x, .07, e.s ? e.y + e.s / 2 : e.y); d.scale.set(big, 1, big); d.updateMatrix();
        this.rings.setMatrixAt(rn, d.matrix); this.rings.setColorAt(rn, col.set(e.o === me ? 0x8dff7a : e.o === 2 ? 0xffe27a : 0xff6a5a)); rn++;
      }
    }
    this.rings.count = rn; this.rings.instanceMatrix.needsUpdate = this.rings.instanceColor.needsUpdate = true;
    for (const k in B) B[k].end();

    for (const m of this.marks) if (m.visible) { const q = m.userData.t += dt * 2.6; if (q >= 1) m.visible = false; const s = .9 - q * .6; m.scale.set(s, 1, s); m.material.opacity = 1 - q; }
    const u = this.dust;
    for (let i = 0; i < this.dustN; i++) if (u.l[i] > 0) { u.l[i] -= dt; for (let k = 0; k < 3; k++) u.p[i * 3 + k] += u.v[i * 3 + k] * dt; u.v[i * 3 + 1] -= dt * 1.5; if (u.l[i] <= 0) u.p[i * 3 + 1] = -50; }
    u.o.geometry.attributes.position.needsUpdate = true;
    this.water.position.y = -.28 + Math.sin(t * 1.1) * .03;

    this.placeCam();
    const s = this.sun, e = Math.min(46, this.dist * .78), stp = e / 256; // шаг, чтобы тени не дрожали
    const sx = Math.round(this.look.x / stp) * stp, sz = Math.round((this.look.z - 2) / stp) * stp;
    s.target.position.set(sx, 0, sz); s.position.set(sx - 22, 38, sz + 14);
    const c = s.shadow.camera; if (c.right !== e) { c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = 110; c.updateProjectionMatrix(); }
    this.r.render(this.scene, this.cam);
    this.adapt(dt);
  }
  // Если компьютер не справляется, сами снижаем качество.
  adapt(dt) {
    if (dt > .2 || document.hidden) { this.acc = this.frames = 0; return; }
    this.acc += dt; this.frames++;
    if (this.acc < 2) return;
    this.fps = Math.round(this.frames / this.acc); this.acc = this.frames = 0;
    this.slow = this.fps < 38 ? this.slow + 1 : 0;
    if (this.slow < 2) return;
    this.slow = 0;
    if (this.ratio > 1) { this.ratio = Math.max(1, this.ratio - .5); this.resize(); }
    else if (this.sun.castShadow) this.sun.castShadow = false;
  }
}
