import * as THREE from 'three';
import { Batch, makeMaterial, makeSign, MODELS } from './models.js';
import { pose } from './poses.js';
import { DEF, TYPES, FACS, FX, CARDS } from './defs.js';
import { noise2, rng } from './map.js';

export const TEAM_CSS = ['#3f8cff', '#e8324a', '#8fae4e'];
const TEAM = TEAM_CSS.map(c => new THREE.Color(c));
export const UNIT_SCALE = 1.22;
const CARD_COL = [0xff8a2c, 0xe8f0e0, 0xff2c4a, 0x6fb4ff].map(c => new THREE.Color(c));
const ST = { stun: 0xffe23a, slow: 0x58c8ff, weak: 0xb060ff, charm: 0xff3a6a };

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
    r.setClearColor(0x9fc48a, 1);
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
    scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x7a8a58, 1.65));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
    scene.add(sun, sun.target);
    return sun;
  }
  // Портреты для кнопок рисуем теми же моделями.
  makeIcons() {
    const out = {}, S = 144, r = this.r;
    r.setPixelRatio(1); r.setSize(S, S, false); r.setClearColor(0, 0);
    const shot = (t, o, u) => {
      const sc = new THREE.Scene(), sun = this.lights(sc), b = new Batch(t, 1, this.mat, false, true), role = DEF[t]?.role || 'carry';
      sun.position.set(4, 7, 6);
      b.add(0, 0, 0, u ? .5 : .45, 1, TEAM[o], u ? pose(t, 0, 1.2, 0, 0, -1) : null); b.end(); sc.add(b.obj);
      const c = new THREE.PerspectiveCamera(28, 1, .1, 60);
      const [k, y] = { worker: [2.9, .6], melee: [3.1, .64], ranged: [3.2, .7], base: [8.6, 1.05], eco: [9.2, 1.35], army: [11, 1.2], dump: [8.6, .35], carry: [1.35, 0] }[role];
      c.position.set(0, y + k * (u ? .25 : .5), k * (u ? .97 : .86)); c.lookAt(0, y, 0);
      r.render(sc, c);
      const url = this.canvas.toDataURL();
      b.mesh.geometry.dispose(); b.mesh.dispose();
      return url;
    };
    for (const t of TYPES) for (const o of DEF[t].kind === 'building' ? [0, 1] : [0]) out[t + o] = shot(t, o, DEF[t].kind === 'unit');
    for (const f of FACS) out[f] = shot(`${f}_carry`, 0, false);
    return out;
  }

  setMap(map) {
    const { N, grid, surf, props, seed } = map;
    this.N = N; this.map = map;
    const sc = this.scene = new THREE.Scene();
    sc.fog = new THREE.Fog(0x9fc48a, 75, 140);
    this.sun = this.lights(sc);
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -.0006; s.shadow.normalBias = .04;
    const nz = noise2(seed + 3), R = rng(seed + 9), c = new THREE.Color();
    const at = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 1 : grid[y * N + x], sf = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 0 : surf[y * N + x];

    // Земля: плоскость с нарисованной картинкой, впадины только под прудом.
    const M = N * 2 + 1, geo = new THREE.PlaneGeometry(N, N, M - 1, M - 1); geo.rotateX(-Math.PI / 2); geo.translate(N / 2, 0, N / 2);
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), y = gp.getZ(i), cx = Math.min(N - 1, Math.floor(x)), cy = Math.min(N - 1, Math.floor(y));
      if (at(cx, cy) !== 2) continue;
      let d = 2; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (at(cx + a, cy + b) !== 2) d = Math.min(d, Math.hypot(Math.max(cx + a - x, x - cx - a - 1, 0), Math.max(cy + b - y, y - cy - b - 1, 0)));
      gp.setY(i, -Math.min(1, d * 1.2) * .8);
    }
    geo.computeVertexNormals();
    this.tex?.dispose();
    const tex = this.tex = new THREE.CanvasTexture(this.paint(N, grid, surf, nz, R)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex })); ground.receiveShadow = true; sc.add(ground);
    const sh = new THREE.Shape([[-200, -200], [280, -200], [280, 280], [-200, 280]].map(p => new THREE.Vector2(...p)));
    sh.holes.push(new THREE.Path([[.05, .05], [.05, N - .05], [N - .05, N - .05], [N - .05, .05]].map(p => new THREE.Vector2(...p))));
    const out = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshLambertMaterial({ color: 0x6f9f45, side: THREE.DoubleSide })); out.rotation.x = Math.PI / 2; sc.add(out);
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(N - 2, N - 2), new THREE.MeshLambertMaterial({ color: 0x4fa6c8, emissive: 0x123c4c, transparent: true, opacity: .85 }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(N / 2, -.2, N / 2); sc.add(this.water);

    // Посёлок: дачи, панельки, деревья, заборы
    const list = {}, put = (t, x, z, ry, k, col, sy) => (list[t] ||= []).push([x, z, ry, k, col, sy]);
    const pick = a => a[Math.floor(R() * a.length)];
    const COL = { dacha: [0x5fa8c8, 0xe8c15a, 0x7cb56a, 0xd98a6a, 0xb7a0d0, 0xe9dcc0], panel: [0xd9d3c6, 0xc6cdd3, 0xe0cfb0], fence: [0x5f93b8, 0x7fae62, 0xc9b48a], car: [0xc8402f, 0xe9e4d6, 0x3f74b0, 0x6d9a4a, 0xe0b23a] };
    const LEAF = { birch: [0x9ccc50, 0xb2d45c, 0x86bf4a], poplar: [0x4f9a45, 0x5caa4c, 0x468a3e], apple: [0x6db548, 0x5da544, 0x7fbf50] };
    for (const [t, x, y, w, h, rot] of props) {
      if (LEAF[t]) put(t, x + .5 + (R() - .5) * .3, y + .5 + (R() - .5) * .3, R() * 6.3, .85 + R() * .4, pick(LEAF[t]));
      else put(t, x + w / 2, y + h / 2, t === 'car' && R() < .5 ? Math.PI : rot * Math.PI / 2, t === 'dacha' ? 1.05 : 1, COL[t] && pick(COL[t]));
    }
    // лес вокруг посёлка
    for (let y = -9; y < N + 9; y += 1.5) for (let x = -9; x < N + 9; x += 1.5) {
      const d = Math.max(-x, -y, x - N, y - N); if (d < -2 || R() < .45) continue;
      const px = x + R(), py = y + R(); if (px > 1.7 && py > 1.7 && px < N - 1.7 && py < N - 1.7) continue;
      if (sf(Math.min(N - 1, Math.max(0, px | 0)), Math.min(N - 1, Math.max(0, py | 0))) === 1) continue;
      const t = pick(['birch', 'poplar', 'poplar', 'apple']); put(t, px, py, R() * 6.3, .95 + R() * .6, pick(LEAF[t]));
    }
    for (let i = 0; i < 5200; i++) {
      const x = 1 + R() * (N - 2), y = 1 + R() * (N - 2);
      if (at(x | 0, y | 0) || sf(x | 0, y | 0)) continue;
      const k = nz(x / 6 + 9, y / 6); if (k > .62 && R() < .5) put('flower', x, y, 0, .8 + R() * .7, pick([0xffffff, 0xffe04a, 0xff8ab8, 0x9fb4ff])); else if (k > .35 && R() < .5) put('tuft', x, y, R() * 6, .7 + R() * .8);
    }
    // Делим на квадраты, чтобы видеокарта рисовала только то, что в кадре
    for (const t in list) for (const part of Object.values(list[t].reduce((m, q) => { (m[`${q[0] / 16 | 0},${q[1] / 16 | 0}`] ||= []).push(q); return m; }, {}))) {
      const b = new Batch(t, part.length, this.mat, !['tuft', 'flower'].includes(t));
      for (const [x, z, ry, k, cl, sy] of part) b.add(x, 0, z, ry, k, cl === undefined ? null : c.set(cl), null, sy ?? k);
      b.end(); b.mesh.computeBoundingSphere(); b.mesh.frustumCulled = true; sc.add(b.obj);
    }

    // Подвижные объекты
    this.b = {};
    for (const t of TYPES) sc.add((this.b[t] = new Batch(t, DEF[t].kind === 'unit' ? 130 : t === 'dump' ? 24 : 84, this.mat, true, DEF[t].kind === 'building')).obj);
    for (const [t, n] of [['gop_carry', 110], ['goth_carry', 110], ['alco_carry', 110], ['scaffold', 60], ['spark', 300], ['brick', 80], ['card', 80], ['flask', 80]]) sc.add((this.b[t] = new Batch(t, n, this.mat)).obj);
    this.dead = []; this.shots = [];

    const flat = (g, m, n, ord) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.renderOrder = ord; q.count = 0; q.setColorAt(0, c.set(0xffffff)); sc.add(q); return q; };
    const disc = new THREE.CircleGeometry(.44, 18); disc.rotateX(-Math.PI / 2);
    this.discs = flat(disc, new THREE.MeshBasicMaterial({ transparent: true, opacity: .62, depthWrite: false }), 260, 1);
    const bg = new THREE.PlaneGeometry(1, 1), bm = () => new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true });
    this.hpB = flat(bg, bm(), 300, 8); this.hpF = flat(bg, bm(), 300, 9);

    const rg = new THREE.RingGeometry(.86, 1, 28); rg.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false }), 160);
    this.rings.frustumCulled = false; this.rings.renderOrder = 2; this.rings.setColorAt(0, c.set(0xffffff)); sc.add(this.rings);

    this.marks = [0, 1, 2].map(() => { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; sc.add(m); return m; });
    this.flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.5, 5), new THREE.MeshLambertMaterial({ color: 0x4a3640 })); pole.position.y = .75;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(.6, .36, .04), new THREE.MeshLambertMaterial({ color: 0xffd27a })); cloth.position.set(.32, 1.28, 0);
    this.flag.add(pole, cloth); this.flag.visible = false; sc.add(this.flag);

    // Призрак здания при выборе места
    this.ghost = {}; this.ghostMat = new THREE.MeshLambertMaterial({ transparent: true, opacity: .6, depthWrite: false });
    for (const t of TYPES) if (DEF[t].kind === 'building') {
      const m = this.ghost[t] = new THREE.Group(), body = new THREE.Mesh(MODELS[t](), this.ghostMat), s = DEF[t].size;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ transparent: true, opacity: .45, depthWrite: false })); plate.rotation.x = -Math.PI / 2; plate.position.y = .04;
      m.add(body, plate); m.userData.plate = plate; m.visible = false; sc.add(m);
    }
    // Пыль
    const DN = this.dustN = 420;
    this.dust = { p: new Float32Array(DN * 3).fill(-50), v: new Float32Array(DN * 3), l: new Float32Array(DN), i: 0 };
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(this.dust.p, 3)); dg.setAttribute('color', new THREE.BufferAttribute(this.dust.c = new Float32Array(DN * 3), 3));
    this.dust.o = new THREE.Points(dg, new THREE.PointsMaterial({ vertexColors: true, size: .24, transparent: true, opacity: .7, depthWrite: false })); this.dust.o.frustumCulled = false; sc.add(this.dust.o);
    this.phase.clear();
  }
  puff(x, y, z, n = 1, sp = 1, color = 0xd8cdb0) {
    const d = this.dust, k = (this.pc ||= new THREE.Color()).set(color);
    while (n--) {
      const i = d.i = (d.i + 1) % this.dustN, a = Math.random() * 6.3;
      d.p.set([x, y, z], i * 3); d.v.set([Math.cos(a) * sp * .6, .6 + Math.random() * .8, Math.sin(a) * sp * .6], i * 3); d.l[i] = .7; d.c.set([k.r, k.g, k.b], i * 3);
    }
  }
  // события боя, пришедшие вместе со снимками
  effect(f, ents) {
    if (f[1] === 'h') this.puff(f[2], .9, f[3], 5, 1.4, 0xfff2b0);
    else if (f[1] === 'm') this.puff(f[2], .8, f[3], 16, 1.6, 0x6fb4ff);
    else if (f[1] === 's') {
      const [, , ti, from, to, x, y, n, card] = f, a = ents.get(from), type = TYPES[ti];
      const kind = type === 'goth_ranged' ? 'card' : type === 'alco_ranged' ? 'flask' : 'brick', wait = .2;
      if (a) this.shots.push({ kind, card, to, x0: a.x, y0: a.y, x1: x, y1: y, t: -wait, d: Math.max(.12, n * .05 - wait), r: Math.random() * 6 });
    }
  }
  impact(q) {
    const c = q.kind === 'card' ? CARD_COL[q.card].getHex() : q.kind === 'flask' ? 0x7fe08a : 0xd06a40;
    this.puff(q.x1, .8, q.y1, q.card === 0 ? 26 : 7, q.card === 0 ? 3 : 1.5, c);
    if (q.card >= 0) this.onCard?.(q.x1, q.y1, CARDS[q.card], '#' + c.toString(16).padStart(6, '0'));
  }
  // Рисуем землю: трава, асфальт с разметкой, дорожки, грядки, песок
  paint(N, grid, surf, nz, R) {
    const K = 25.6, S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const sf = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? -1 : surf[y * N + x];
    for (let y = 0; y < N * 2; y++) for (let x = 0; x < N * 2; x++) {
      const k = nz(x / 11, y / 11), q = nz(x / 2.3 + 70, y / 2.3); g.fillStyle = `hsl(${88 + k * 16} ${44 + q * 8}% ${41 + k * 9 + q * 5}%)`; g.fillRect(x * K / 2, y * K / 2, K / 2 + 1, K / 2 + 1);
    }
    const blob = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x * K, y * K, r * K, 0, 7); g.fill(); };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (sf(x, y) === 2) blob(x + .5, y + .5, .74, '#d9c398'); else if (sf(x, y) === 4) blob(x + .5, y + .5, .78, '#ecd59a');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const s = sf(x, y), X = x * K, Y = y * K;
      if (s === 2) { g.fillStyle = (x + y) % 2 ? '#cfb789' : '#d9c398'; g.fillRect(X + 1, Y + 1, K - 2, K - 2); }
      if (s === 4) for (let i = 0; i < 5; i++) blob(x + R(), y + R(), .05, '#dcc183');
      if (s === 3) { g.fillStyle = '#7a5538'; g.fillRect(X - 1, Y - 1, K + 2, K + 2); for (let i = 0; i < 3; i++) { g.fillStyle = '#62422b'; g.fillRect(X, Y + 3 + i * K / 3, K, 3); blob(x + .25 + R() * .1, y + .2 + i * .33, .13, '#69b03e'); blob(x + .75 + R() * .1, y + .2 + i * .33, .13, i % 2 ? '#8fc94c' : '#e8683a'); } }
      if (grid[y * N + x] === 2) blob(x + .5, y + .5, .95, '#b9a878');
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (sf(x, y) === 1) { g.fillStyle = '#d3cdbf'; g.fillRect(x * K - 5, y * K - 5, K + 10, K + 10); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (sf(x, y) === 1) { const v = 104 + nz(x / 2, y / 2) * 16 | 0; g.fillStyle = `rgb(${v} ${v + 1} ${v + 6})`; g.fillRect(x * K - .5, y * K - .5, K + 1, K + 1); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (sf(x, y) === 1) {
      const V = sf(x - 1, y) === 1 && sf(x + 1, y) === 1 && sf(x - 2, y) !== 1 && sf(x + 2, y) !== 1, Hh = sf(x, y - 1) === 1 && sf(x, y + 1) === 1 && sf(x, y - 2) !== 1 && sf(x, y + 2) !== 1;
      g.fillStyle = '#f2ecd8'; if (V && y % 2) g.fillRect((x + .44) * K, (y + .05) * K, K * .12, K * .9); if (Hh && x % 2) g.fillRect((x + .05) * K, (y + .44) * K, K * .9, K * .12);
      if (R() < .06) { g.globalAlpha = .5; blob(x + R(), y + R(), .2 + R() * .25, '#565860'); g.globalAlpha = 1; } // ямы
    }
    return cv;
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
      for (const e of ents) if (e.s && (h === 0 || e.kind === 'building' && e.prog > h * 40)) {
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
    let rn = 0, dn = 0, hn = 0; const d = this.v2 || (this.v2 = new THREE.Object3D()), col = this.c || (this.c = new THREE.Color());
    const face = -.95; // полоски смотрят в камеру
    const life = (x, y, z, k, w, o) => {
      if (hn >= 300) return;
      d.rotation.set(face, 0, 0); d.position.set(x, y, z); d.scale.set(w + .08, .17, 1); d.updateMatrix(); this.hpB.setMatrixAt(hn, d.matrix); this.hpB.setColorAt(hn, col.set(0x1d1418));
      d.position.x = x - w * (1 - k) / 2; d.scale.set(Math.max(.01, w * k), .1, 1); d.updateMatrix(); this.hpF.setMatrixAt(hn, d.matrix); this.hpF.setColorAt(hn, col.set(k > .6 ? 0x62e04a : k > .3 ? 0xffc62e : 0xff4433)); hn++;
      d.rotation.set(0, 0, 0);
    };
    for (const e of ents) {
      if (e.kind === 'unit') {
        let p = this.phase.get(e.id); if (!p) this.phase.set(e.id, p = { ph: Math.random() * 6, w: 0, k: 0, a: e.a, i: Math.random() * 3, s: 9, q: e.seq });
        const stun = e.fx & FX.stun, sp = DEF[e.type].speed * (e.fx & FX.slow ? .6 : 1) * (e.fx & FX.rush ? 1.25 : 1);
        if (p.q !== e.seq) { p.q = e.seq; p.s = 0; }
        p.s += dt / .55; p.i = e.st || p.s < 1 ? 0 : p.i + dt;
        p.w += ((e.st === 1 ? 1 : 0) - p.w) * Math.min(1, dt * 12); p.k += ((e.st === 2 || e.st === 3 ? 1 : 0) - p.k) * Math.min(1, dt * 10);
        p.ph += dt * (e.st === 1 ? sp * 3.7 : 7);
        let da = e.a - p.a; da = Math.atan2(Math.sin(da), Math.cos(da)); p.a += da * Math.min(1, dt * 14);
        const ry = Math.PI / 2 - p.a, q = pose(e.type, p.ph, stun ? .01 : p.i, p.w, p.k, p.s);
        if (stun) q[5] += Math.sin(t * 14) * .16;
        if (e.fx & FX.charm) q[6] += t * 5 % 6.283;
        const ghost = e.fx & FX.ghost && e.o === me; // свои иллюзии чуть парят
        B[e.type].add(e.x, ghost ? .15 + Math.sin(t * 4) * .08 : 0, e.y, ry, UNIT_SCALE, null, q);
        if (dn < 260) { d.position.set(e.x, .035, e.y); const ds = e.type === 'goth_ranged' ? 1.7 : 1.25; d.scale.set(ds, 1, ds); d.updateMatrix(); this.discs.setMatrixAt(dn, d.matrix); this.discs.setColorAt(dn, TEAM[e.o]); dn++; }
        if (e.carry) B[DEF[e.type].f + '_carry'].add(e.x - Math.cos(p.a) * .36, .78, e.y - Math.sin(p.a) * .36, ry, 1.15, null, null, 1.15, 0, Math.sin(p.ph) * .12 * p.w);
        let sn = 0; for (const k in ST) if (e.fx & FX[k]) { const h = 1.75 + sn * .2; sn++; for (let i = 0; i < 3; i++) B.spark.add(e.x + Math.cos(t * 5 + i * 2.1) * .32, h, e.y + Math.sin(t * 5 + i * 2.1) * .32, t * 3, 1, col.set(ST[k])); }
        const m = DEF[e.type].hp; if (e.hp < m || sel.has(e.id)) life(e.x, 2.0, e.y, e.hp / m, .8);
        if (e.st === 3 && Math.random() < dt * 3) this.puff(e.x + Math.cos(e.a) * .6, .3, e.y + Math.sin(e.a) * .6, 2);
        if (e.st === 1 && Math.random() < dt * (e.fx & FX.rush ? 5 : 1)) this.puff(e.x, .05, e.y, 1, .4);
      } else {
        const cx = e.x + e.s / 2, cy = e.y + e.s / 2;
        if (e.type === 'dump') { const k = .45 + .55 * Math.min(1, e.amount / 1500); B.dump.add(cx, 0, cy, e.id, 1, null, null, k); }
        else {
          const k = e.prog / 100, busy = e.q.length ? Math.sin(t * 6) * .012 : 0, H = 3.6, m = DEF[e.type].hp;
          B[e.type].add(cx, -(1 - k) * H, cy, 0, 1 - busy * .4, TEAM[e.o], null, 1 + busy);
          if (k < 1) B.scaffold.add(cx, 0, cy, 0, e.s, null, null, 1.2);
          if (e.hp < m || sel.has(e.id)) life(cx, 3.4, cy, e.hp / m, 2);
          if (e.hp < m * .5 && Math.random() < dt * 5) this.puff(cx + Math.random() * 1.6 - .8, 1.6, cy + Math.random() - .5, 1, .5, Math.random() < .4 ? 0xff8a2c : 0x55505a);
        }
      }
      if (sel.has(e.id) && rn < 160) {
        const big = e.s ? e.s * .68 : .55;
        d.position.set(e.s ? e.x + e.s / 2 : e.x, .07, e.s ? e.y + e.s / 2 : e.y); d.scale.set(big, 1, big); d.updateMatrix();
        this.rings.setMatrixAt(rn, d.matrix); this.rings.setColorAt(rn, col.set(e.o === me ? 0xd8ff5a : e.o === 2 ? 0xffe27a : 0xff6a5a)); rn++;
      }
    }
    // павшие: боец падает, дом оседает
    this.dead = this.dead.filter(q => (q.t += dt) < 1.4);
    for (const q of this.dead) {
      const k = Math.min(1, q.t / .45), sink = Math.max(0, q.t - .8);
      if (q.s) { B[q.type].add(q.x + q.s / 2 + Math.sin(q.t * 50) * .04, -q.t * 2.6, q.y + q.s / 2, 0, 1, TEAM[q.o]); if (Math.random() < .5) this.puff(q.x + Math.random() * q.s, .4, q.y + Math.random() * q.s, 2, 2); }
      else B[q.type].add(q.x, .12 * k - sink * .8, q.y, Math.PI / 2 - q.a, UNIT_SCALE, null, [-.3, .3, -2 * k, -1.6 * k, 0, 0, 0, 0, -.3], UNIT_SCALE, -k * k * 1.5);
    }
    // летящие кирпичи, бутылки и карты
    this.shots = this.shots.filter(q => (q.t += dt) < q.d || (this.impact(q), false));
    for (const q of this.shots) {
      const g = q.to && this.live?.get(q.to); if (g && !g.s) { q.x1 = g.x; q.y1 = g.y; }
      const k = q.t / q.d; if (k < 0) continue;
      const x = q.x0 + (q.x1 - q.x0) * k, y = q.y0 + (q.y1 - q.y0) * k, h = 1 + Math.sin(k * Math.PI) * (q.kind === 'card' ? .4 : 1.5);
      B[q.kind].add(x, h, y, q.kind === 'card' ? t * 16 : q.r, 1.2, q.card >= 0 ? CARD_COL[q.card] : null, null, 1.2, q.kind === 'card' ? .3 : t * 13);
      if (q.kind === 'card' && Math.random() < .5) this.puff(x, h, y, 1, .2, CARD_COL[q.card].getHex());
    }
    for (const [m, n] of [[this.rings, rn], [this.discs, dn], [this.hpB, hn], [this.hpF, hn]]) { m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
    for (const k in B) B[k].end();

    for (const m of this.marks) if (m.visible) { const q = m.userData.t += dt * 2.6; if (q >= 1) m.visible = false; const s = .9 - q * .6; m.scale.set(s, 1, s); m.material.opacity = 1 - q; }
    const u = this.dust;
    for (let i = 0; i < this.dustN; i++) if (u.l[i] > 0) { u.l[i] -= dt; for (let k = 0; k < 3; k++) u.p[i * 3 + k] += u.v[i * 3 + k] * dt; u.v[i * 3 + 1] -= dt * 1.5; if (u.l[i] <= 0) u.p[i * 3 + 1] = -50; }
    u.o.geometry.attributes.position.needsUpdate = u.o.geometry.attributes.color.needsUpdate = true;
    this.water.position.y = -.2 + Math.sin(t * 1.1) * .03;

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
