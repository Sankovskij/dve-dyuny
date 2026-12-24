import * as THREE from 'three';
import { Batch, makeMaterial, makeSign, MODELS } from './models.js';
import { pose } from './poses.js';
import { DEF, TYPES, FACS, FX, CARDS } from './defs.js';
import { noise2, rng } from './map.js';
import { look } from './fog.js';

export const TEAM_CSS = ['#3f8cff', '#e8324a', '#8fae4e', '#f4f1ea']; // последний — местные
const TEAM = TEAM_CSS.map(c => new THREE.Color(c));
export const UNIT_SCALE = 1.22;
const CARD_COL = [0xff8a2c, 0xe8f0e0, 0xff2c4a, 0x6fb4ff].map(c => new THREE.Color(c));
const SKY = 0x8d9296; // пасмурное небо и дымка
const ST = { stun: 0xffe23a, slow: 0x58c8ff, weak: 0xb060ff, charm: 0xff3a6a };

// Цвет газона вперемешку с голой землёй; координаты в половинах клетки
const grass = (nz, x, y) => {
  const k = nz(x / 11, y / 11), q = nz(x / 2.3 + 70, y / 2.3), dirt = Math.max(0, Math.min(1, (k * .65 + q * .35 - .42) * 4));
  return `hsl(${64 - dirt * 30} ${8 - dirt}% ${35 + q * 6 + dirt * 4}%)`;
};

// Туман войны: одна общая картинка «где видно», каждый материал сам притемняет себя по ней
const FOG = { tVeil: { value: null }, veilOn: { value: 0 }, veilN: { value: 80 } };
const veiled = m => {
  if (m.userData.veil) return m;
  const old = m.onBeforeCompile, key = m.customProgramCacheKey() + 'veil'; m.userData.veil = true;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s, r) => {
    old.call(m, s, r); Object.assign(s.uniforms, FOG);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vVeil;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            w = instanceMatrix * w;
          #endif
          vVeil = (modelMatrix * w).xz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vVeil; uniform sampler2D tVeil; uniform float veilOn, veilN;')
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        { vec2 q = abs(vVeil - veilN * .5) - veilN * .5; // за забором видно хуже
          float k = veilOn * (1.0 - texture2D(tVeil, vVeil / veilN).r * (1.0 - clamp(max(q.x, q.y) / 6.0, 0.0, 1.0)));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(.3, .59, .11))) * vec3(.36, .39, .46), k * .92); }`);
  };
  return m;
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.mat = veiled(makeMaterial()); this.matG = veiled(makeMaterial({}, .45));
    this.cam = new THREE.PerspectiveCamera(32, 1, 1, 260);
    this.look = { x: 40, z: 40 }; this.dist = 34;
    this.icons = this.makeIcons();
    r.setClearColor(SKY, 1);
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
  lights(scene, dull) {
    scene.add(dull ? new THREE.HemisphereLight(0xe2e8f0, 0x6c6862, 1.95) : new THREE.HemisphereLight(0xf4f6ff, 0x7a8a58, 1.65));
    const sun = dull ? new THREE.DirectionalLight(0xf2e6d6, 1.75) : new THREE.DirectionalLight(0xffe2b8, 2.6);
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
      const [k, y] = { worker: [2.9, .6], melee: [3.1, .64], ranged: [3.2, .7], local: [3.1, .68], base: [8.6, 1.05], eco: [9.2, 1.35], army: [11, 1.2], dump: [8.6, .35], carry: [1.35, 0], bonus: [3, .3] }[role];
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
    FOG.tVeil.value?.dispose(); this.lit = new Uint8Array(N * N); this.litK = new Float32Array(N * N); this.litAt = 0;
    FOG.tVeil.value = new THREE.DataTexture(new Uint8Array(N * N * 4), N, N); FOG.tVeil.value.magFilter = FOG.tVeil.value.minFilter = THREE.LinearFilter; FOG.veilN.value = N; FOG.veilOn.value = 0;
    const sc = this.scene = new THREE.Scene();
    sc.fog = new THREE.Fog(SKY, 62, 125);
    this.sun = this.lights(sc, true);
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
    const tex = this.tex = new THREE.CanvasTexture(this.paint(map, nz, R)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const ground = new THREE.Mesh(geo, veiled(new THREE.MeshLambertMaterial({ map: tex }))); ground.receiveShadow = true; sc.add(ground);
    // Земля за забором: та же трава, что внутри, и на ней лежат тени
    const X = 60, W = N + X * 2; this.texOut?.dispose();
    const to = this.texOut = new THREE.CanvasTexture(this.paintOut(map, nz, rng(seed + 21), X)); to.colorSpace = THREE.SRGBColorSpace; to.anisotropy = 8; to.wrapS = to.wrapT = THREE.MirroredRepeatWrapping;
    const om = veiled(new THREE.MeshLambertMaterial({ map: to })), F = 200;
    for (const [x, y, w, h] of [[-F, -F, N + F * 2, F], [-F, N, N + F * 2, F], [-F, 0, F, N], [N, 0, F, N]]) {
      const g = new THREE.PlaneGeometry(w, h); g.rotateX(-Math.PI / 2); g.translate(x + w / 2, 0, y + h / 2);
      const p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) + X) / W, 1 - (p.getZ(k) + X) / W);
      const m = new THREE.Mesh(g, om); m.receiveShadow = true; sc.add(m);
    }
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(N - 2, N - 2), veiled(new THREE.MeshLambertMaterial({ color: 0x56676c, emissive: 0x0e1416, transparent: true, opacity: .85 })));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(N / 2, -.2, N / 2); sc.add(this.water);

    // Посёлок: дачи, панельки, деревья, заборы
    const list = {}, put = (t, x, z, ry, k, col, sy) => (list[t] ||= []).push([x, z, ry, k, col, sy]);
    const pick = a => a[Math.floor(R() * a.length)];
    const COL = { dacha: [0x6f8791, 0x9c8a5e, 0x71806a, 0x94705f, 0x8a8494, 0xa39d90], panel: [0xa9a6a0, 0x989da2, 0xaaa08f, 0x9c8a86, 0x8d9499], fence: [0x5f7480, 0x6b7560, 0x8b8069], car: [0x8d3a32, 0xb4b0a6, 0x46607c, 0x56684a, 0x9c8a4a, 0x3a3c40, 0x7d8286], wall: [0x8f8e8a, 0x86857f, 0x98958f], school: [0xb58d6a, 0xa99a7c, 0x9aa39a], soviet: [0xb9a46a, 0xa99c74, 0xb0a58c], garage: [0x6d7168, 0x7a6a5c, 0x5e6970, 0x77736d] };
    const LEAF = { birch: [0x8b8c58, 0x7f8456, 0x978c56], poplar: [0x58654c, 0x626c50, 0x515e4a], apple: [0x6e7550, 0x7a7650, 0x656d4e], bush: [0x666c4e, 0x72704e] };
    const lamps = []; let reds = 0;
    for (let [t, x, y, w, h, rot] of props) {
      if (t === 'lamp') lamps.push([x + .5 + Math.sin(rot * Math.PI / 2) * .55, y + .5 + Math.cos(rot * Math.PI / 2) * .55]);
      // серп и молот чаще там, где торец смотрит на игрока
      if (t === 'panel' && (R() < (rot % 2 ? .65 : .3) || !reds && rot % 2)) { t = 'soviet'; reds++; }
      if (LEAF[t] || t === 'bare') put(t, x + .5 + (R() - .5) * .3, y + .5 + (R() - .5) * .3, R() * 6.3, .85 + R() * .4, LEAF[t] && pick(LEAF[t]));
      else put(t, x + w / 2, y + h / 2, (rot + (t === 'car' && R() < .5 ? 2 : 0)) * Math.PI / 2, t === 'dacha' ? 1.05 : 1, COL[t] && pick(COL[t]), t === 'panel' || t === 'soviet' ? pick([1, 1, 1.22]) : undefined);
    }
    // дома за границей карты, чтобы посёлок не обрывался
    const outer = [];
    for (let i = 0; i < 60 && outer.length < 16; i++) {
      const k = R() * (N + 20) - 10, d = 5 + R() * 9, [x, y] = [[k, -d], [k, N + d], [-d - 3, k], [N + d + 3, k]][i % 4];
      if (outer.some(q => Math.abs(q[0] - x) < 11 && Math.abs(q[1] - y) < 5)) continue;
      outer.push([x, y]); const o = pick(['panel', 'panel', 'soviet', 'hotel', 'brutal']); put(o, x, y, 0, o === 'hotel' || o === 'brutal' ? 1.25 : 1, COL[o] && pick(COL[o]), pick([1, 1.22, 1.7]));
    }
    // бетонный забор по краю карты, на выездах дорог — запертые ворота
    for (let i = 0; i < N; i += 2) for (const [x, y, ry, a, b] of [[i + 1, -.1, 0, [i, 0], [i + 1, 0]], [i + 1, N + .1, 0, [i, N - 1], [i + 1, N - 1]], [-.1, i + 1, 1, [0, i], [0, i + 1]], [N + .1, i + 1, 1, [N - 1, i], [N - 1, i + 1]]])
      put(sf(...a) === 9 || sf(...b) === 9 ? 'gate' : 'border', x, y, ry * Math.PI / 2, 1);
    // столбы и провод вдоль рельсов
    this.tramPts = map.tram?.pts; this.tramL = map.tram?.L; this.tramCars = [];
    if (map.tram) {
      const p = map.tram.pts, n = p.length;
      for (let i = 0; i < n; i += 18) { // с той стороны, где свободно
        const dx = p[(i + 1) % n][0] - p[i][0], dy = p[(i + 1) % n][1] - p[i][1], L = Math.hypot(dx, dy) || 1;
        for (const s of [1, -1]) { const x = p[i][0] - dy / L * 1.3 * s, y = p[i][1] + dx / L * 1.3 * s; if (sf(x | 0, y | 0) === 9 || at(x | 0, y | 0) === 1 || at(x | 0, y | 0) === 2) continue; put('wirepole', x, y, Math.atan2(p[i][0] - x, p[i][1] - y), 1); break; }
      }
      sc.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(p.map(q => new THREE.Vector3(q[0], 2.66, q[1]))), new THREE.LineBasicMaterial({ color: 0x2a2a2e })));
    }
    // фонари горят: пятно света на земле и ореол у лампы
    if (!this.glowTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), k = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (let q = 0; q <= 1; q += .125) { const v = Math.round(255 * (1 - q) ** 2.6); k.addColorStop(q, `rgb(${v},${v},${v})`); } g.fillStyle = k; g.fillRect(0, 0, 64, 64); this.glowTex = new THREE.CanvasTexture(cv); this.glowTex.colorSpace = THREE.SRGBColorSpace; }
    for (const [size, h, tilt, color, opacity] of [[6.4, .05, -Math.PI / 2, 0xffb95a, .5], [1.7, 2.44, -.95, 0xffdc98, .8]]) {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), veiled(new THREE.MeshBasicMaterial({ map: this.glowTex, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), Math.max(1, lamps.length)), o = new THREE.Object3D();
      lamps.forEach(([x, z], i) => { o.position.set(x, h, z); o.rotation.set(tilt, 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.count = lamps.length; m.frustumCulled = false; m.renderOrder = 1; sc.add(m);
    }
    // лес вокруг посёлка
    for (let y = -9; y < N + 9; y += 1.5) for (let x = -9; x < N + 9; x += 1.5) {
      const d = Math.max(-x, -y, x - N, y - N); if (d < -2 || R() < .62) continue;
      const px = x + R(), py = y + R(); if (px > 1.7 && py > 1.7 && px < N - 1.7 && py < N - 1.7) continue;
      const edge = Math.max(-px, -py, px - N, py - N); if (edge > -1 && edge < 1) continue; // не сквозь забор
      if (sf(Math.min(N - 1, Math.max(0, px | 0)), Math.min(N - 1, Math.max(0, py | 0))) === 9 || outer.some(q => Math.abs(q[0] - px) < 5.6 && Math.abs(q[1] - py) < 2.2)) continue;
      const t = pick(['birch', 'poplar', 'bare', 'bare', 'apple']); put(t, px, py, R() * 6.3, .95 + R() * .6, LEAF[t] && pick(LEAF[t]));
    }
    for (let i = 0; i < 2600; i++) { const x = -14 + R() * (N + 28), y = -14 + R() * (N + 28); if (Math.max(-x, -y, x - N, y - N) > .4) put('tuft', x, y, R() * 6, .8 + R() * .9); }
    for (let i = 0; i < .8125 * N * N; i++) {
      const x = 1 + R() * (N - 2), y = 1 + R() * (N - 2);
      if (at(x | 0, y | 0) || sf(x | 0, y | 0)) continue;
      const k = nz(x / 6 + 9, y / 6); if (k > .72 && R() < .3) put('flower', x, y, 0, .8 + R() * .5, pick([0xd8d6cc, 0xc4b45c])); else if (k > .35 && R() < .5) put('tuft', x, y, R() * 6, .7 + R() * .8);
    }
    // Делим на квадраты, чтобы видеокарта рисовала только то, что в кадре
    for (const t in list) for (const part of Object.values(list[t].reduce((m, q) => { (m[`${q[0] / 20 | 0},${q[1] / 20 | 0}`] ||= []).push(q); return m; }, {}))) {
      const b = new Batch(t, part.length, this.matG, !['tuft', 'flower'].includes(t), true);
      for (const [x, z, ry, k, cl, sy] of part) b.add(x, 0, z, ry, k, cl === undefined ? null : c.set(cl), null, sy ?? k);
      b.end(); b.mesh.computeBoundingSphere(); b.mesh.frustumCulled = true; if (b.sign) veiled(b.sign.material); sc.add(b.obj);
    }

    // Подвижные объекты
    this.b = {};
    for (const t of TYPES) sc.add((this.b[t] = new Batch(t, DEF[t].kind === 'unit' ? 130 : t === 'dump' ? 24 : 84, this.mat, true, DEF[t].kind === 'building')).obj);
    for (const [t, n] of [['gop_carry', 110], ['goth_carry', 110], ['alco_carry', 110], ['scaffold', 60], ['spark', 300], ['brick', 80], ['card', 80], ['flask', 80], ['orb', 40], ['dot', 400], ['tram', 4]]) sc.add((this.b[t] = new Batch(t, n, this.mat)).obj);
    for (const k in this.b) if (this.b[k].sign) veiled(this.b[k].sign.material);
    this.dead = []; this.shots = []; this.flashes = new Map(); this.ordered = 0;

    const flat = (g, m, n, ord) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.renderOrder = ord; q.count = 0; q.setColorAt(0, c.set(0xffffff)); sc.add(q); return q; };
    const disc = new THREE.CircleGeometry(.44, 18); disc.rotateX(-Math.PI / 2);
    this.discs = flat(disc, new THREE.MeshBasicMaterial({ transparent: true, opacity: .62, depthWrite: false }), 260, 1);
    const bg = new THREE.PlaneGeometry(1, 1), bm = () => new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true });
    this.hpB = flat(bg, bm(), 300, 8); this.hpF = flat(bg, bm(), 300, 9);

    const rg = new THREE.RingGeometry(.86, 1, 28); rg.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false }), 160);
    this.rings.frustumCulled = false; this.rings.renderOrder = 2; this.rings.setColorAt(0, c.set(0xffffff)); sc.add(this.rings);

    const thin = new THREE.RingGeometry(.955, 1, 48); thin.rotateX(-Math.PI / 2);
    this.pulse = flat(thin, new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false }), 60, 3);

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
  // Здание или свалка откликается на приказ: подпрыгивает, вокруг сходятся кольца
  flash(id, color) { this.flashes.set(id, { t: 0, color }); this.ordered = performance.now(); }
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
    else if (f[1] === 'w') this.onWord?.(f[2], f[3]);
    else if (f[1] === 'b') { this.puff(f[2], .5, f[3], 22, 1.8, 0xffd24a); this.onBonus?.(f[2], f[3], f[4]); }
    else if (f[1] === 'e') this.onIncome?.(f[2], f[3], f[4]);
    else if (f[1] === 's') {
      const [, , ti, from, to, x, y, n, card] = f, a = ents.get(from), type = TYPES[ti];
      const kind = type === 'goth_ranged' ? 'card' : type === 'alco_ranged' ? 'flask' : type === 'priest' ? 'orb' : 'brick', wait = .2;
      if (a) this.shots.push({ kind, card, to, x0: a.x, y0: a.y, x1: x, y1: y, t: -wait, d: Math.max(.12, n * .05 - wait), r: Math.random() * 6 });
    }
  }
  impact(q) {
    const c = q.kind === 'card' ? CARD_COL[q.card].getHex() : q.kind === 'flask' ? 0x7fe08a : q.kind === 'orb' ? 0xffd84a : 0xd06a40;
    this.puff(q.x1, .8, q.y1, q.card === 0 ? 26 : q.kind === 'orb' ? 18 : 7, q.card === 0 ? 3 : 1.5, c);
    if (q.card >= 0) this.onCard?.(q.x1, q.y1, CARDS[q.card], '#' + c.toString(16).padStart(6, '0'));
  }
  // Рисуем землю: вытоптанная трава, тропинки, асфальт с заплатками, стоянки, плитка, лужи и мусор
  paint({ N, grid, surf, roads, tracks, tram }, nz, R) {
    const S = Math.round(25.6 * N), K = S / N, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const sf = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? -1 : surf[y * N + x];
    const cells = (s, fn) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (surf[y * N + x] === s) fn(x, y, x * K, y * K); };
    const blob = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x * K, y * K, r * K, 0, 7); g.fill(); };
    const line = (l, w, c, dash = []) => { g.strokeStyle = c; g.lineWidth = w * K; g.setLineDash(dash.map(v => v * K)); g.beginPath(); for (const [x, y] of l) g.lineTo(x * K, y * K); g.stroke(); g.setLineDash([]); };
    const grey = (v, a = 1) => `rgb(${v} ${v + 1} ${v + 4} / ${a})`;
    g.lineJoin = 'round'; g.lineCap = 'butt';
    // газон вперемешку с голой землёй: рисуем мелко и растягиваем, чтобы не было квадратов
    const M = N * 2, lo = document.createElement('canvas'); lo.width = lo.height = M; const lg = lo.getContext('2d');
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      lg.fillStyle = grass(nz, x, y); lg.fillRect(x, y, 1, 1);
    }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lo, 0, 0, S, S);
    for (const t of tracks) { line(t, 1.5, 'rgb(112 102 90 / .45)'); line(t, .9, 'rgb(126 116 102 / .7)'); }
    cells(8, (x, y) => blob(x + .5, y + .5, .8, '#5d5349')); cells(8, (x, y) => { for (let i = 0; i < 3; i++) blob(x + R(), y + R(), .08 + R() * .1, i % 2 ? '#6f6357' : '#4c433b'); });
    cells(4, (x, y) => blob(x + .5, y + .5, .78, '#958b76')); cells(4, (x, y) => { for (let i = 0; i < 4; i++) blob(x + R(), y + R(), .05, '#857b67'); });
    cells(2, (x, y) => blob(x + .5, y + .5, .72, '#7e7a73')); cells(2, (x, y, X, Y) => { g.fillStyle = (x + y) % 2 ? '#84817a' : '#8f8c85'; g.fillRect(X + 1, Y + 1, K - 2, K - 2); });
    cells(3, (x, y, X, Y) => { g.fillStyle = '#544538'; g.fillRect(X - 1, Y - 1, K + 2, K + 2); for (let i = 0; i < 3; i++) { g.fillStyle = '#43372d'; g.fillRect(X, Y + 3 + i * K / 3, K, 3); blob(x + .25 + R() * .1, y + .2 + i * .33, .11, '#65704a'); blob(x + .75 + R() * .1, y + .2 + i * .33, .11, '#737048'); } });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (grid[y * N + x] === 2) blob(x + .5, y + .5, .95, '#6b6355');
    const ring = tram && [...tram.pts, ...tram.pts.slice(0, 2)];
    if (ring) { line(ring, 2.3, 'rgb(92 84 76 / .7)'); line(ring, 1.8, '#6e675f'); line(ring, 1.35, '#4a3c32', [.2, .3]); } // насыпь и шпалы
    // асфальт: сначала бордюры, потом полотно
    const flat = [1, 5, 6];
    for (const s of flat) cells(s, (x, y, X, Y) => { g.fillStyle = '#9a9893'; g.fillRect(X - 3, Y - 3, K + 6, K + 6); });
    for (const r of roads) line(r, 4.7, 'rgb(98 91 82 / .6)');
    for (const r of roads) line(r, 4.2, '#94928d');
    for (const s of flat) cells(s, (x, y, X, Y) => { g.fillStyle = grey(84 + nz(x / 2, y / 2) * 12 | 0); g.fillRect(X - .5, Y - .5, K + 1, K + 1); });
    for (const r of roads) line(r, 3.8, '#5a5b5f');
    const onRoad = (x, y) => sf(x | 0, y | 0) === 9;
    for (const r of roads) for (const [x, y] of r) { // пятна, заплатки, трещины
      const px = x + (R() - .5) * 2.8, py = y + (R() - .5) * 2.8; if (!onRoad(px, py)) continue;
      const q = R();
      if (q < .3) { g.globalAlpha = .22; blob(px, py, .3 + R() * .5, R() < .5 ? '#6d6e71' : '#48494d'); g.globalAlpha = 1; }
      else if (q < .38) { g.fillStyle = '#46474b'; g.save(); g.translate(px * K, py * K); g.rotate(R() * .4); g.fillRect(-.45 * K, -.3 * K, (.6 + R() * .6) * K, (.4 + R() * .4) * K); g.restore(); }
      else if (q < .5) { g.strokeStyle = '#3f4044'; g.lineWidth = 1.5; g.beginPath(); let a = px * K, b = py * K; g.moveTo(a, b); for (let i = 0; i < 5; i++) g.lineTo(a += (R() - .5) * 22, b += (R() - .5) * 22); g.stroke(); }
    }
    for (const r of roads) line(r, .11, 'rgb(190 188 178 / .75)', [.9, .8]);
    cells(5, (x, y, X, Y) => { g.fillStyle = '#b5b3aa'; g.fillRect(X - 1, Y, 2, K); });
    cells(6, (x, y, X, Y) => { g.fillStyle = '#b5b3aa'; g.fillRect(X, Y - 1, K, 2); });
    cells(7, (x, y, X, Y) => { g.fillStyle = '#6f6d69'; g.fillRect(X - 2, Y - 2, K + 4, K + 4); });
    cells(7, (x, y, X, Y) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { g.fillStyle = grey(124 + R() * 16 | 0); g.fillRect(X + i * K / 2 + .8, Y + j * K / 2 + .8, K / 2 - 1.6, K / 2 - 1.6); } });
    // лужи, люки, окурки и бумажки
    for (let i = 0; i < 70; i++) {
      const x = 2 + R() * (N - 4), y = 2 + R() * (N - 4); if (grid[(y | 0) * N + (x | 0)] === 1) continue;
      const w = .3 + R() * .6, l = Array.from({ length: 4 }, () => [x + (R() - .5) * w * 1.7, y + (R() - .5) * w * 1.1, w * (.4 + R() * .5)]);
      for (const [a, b, r] of l) blob(a, b, r + .13, 'rgb(62 57 52 / .3)');
      for (const [a, b, r] of l) blob(a, b, r, '#666e74');
      for (const [a, b, r] of l) blob(a - r * .1, b - r * .15, r * .55, '#79828a');
    }
    if (ring) for (const s of [-.42, .42]) { // рельсы поверх всего, и на переездах тоже
      const l = ring.slice(0, -1).map(([x, y], i) => { const dx = ring[i + 1][0] - x, dy = ring[i + 1][1] - y, L = Math.hypot(dx, dy) || 1; return [x - dy / L * s, y + dx / L * s]; });
      line(l, .16, '#2e2b2a'); line(l, .08, '#b9bcc0');
    }
    for (const r of roads) for (let i = 20; i < r.length; i += 46) { const [x, y] = r[i]; blob(x + .9, y + .3, .3, '#3c3d40'); blob(x + .9, y + .3, .22, '#55565a'); }
    for (let i = 0; i < .375 * N * N; i++) {
      const x = 2 + R() * (N - 4), y = 2 + R() * (N - 4); g.save(); g.translate(x * K, y * K); g.rotate(R() * 6);
      if (R() < .75) { g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, 3.4, 1.4); g.fillStyle = '#a8763f'; g.fillRect(3.4, 0, 1.6, 1.4); } else { g.fillStyle = ['#a9aaa8', '#7b8a92', '#8d6b62', '#5f7560'][i % 4]; g.fillRect(0, 0, 2 + R() * 4, 2 + R() * 3); }
      g.restore();
    }
    return cv;
  }
  // Земля за забором: X — на сколько клеток она нарисована вокруг карты, дальше картинка повторяется в тумане
  paintOut({ N, roads }, nz, R, X) {
    const S = 2048, W = N + X * 2, K = S / W, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const M = W * 2, lo = document.createElement('canvas'); lo.width = lo.height = M; const lg = lo.getContext('2d');
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { lg.fillStyle = grass(nz, x - X * 2, y - X * 2); lg.fillRect(x, y, 1, 1); }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lo, 0, 0, S, S);
    // дороги продолжаются за воротами
    g.lineCap = 'butt';
    for (const [w, c] of [[4.7, 'rgb(98 91 82 / .6)'], [4.2, '#94928d'], [3.8, '#5a5b5f']]) for (const r of roads) for (const [p, q] of [[r[0], r[3]], [r.at(-1), r.at(-4)]]) {
      if (Math.min(p[0], p[1], N - p[0], N - p[1]) > 0) continue; // этот конец внутри посёлка
      const L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, dx = (p[0] - q[0]) / L, dy = (p[1] - q[1]) / L;
      g.strokeStyle = c; g.lineWidth = w * K; g.beginPath(); g.moveTo((q[0] - dx * 4 + X) * K, (q[1] - dy * 4 + X) * K); g.lineTo((p[0] + dx * X + X) * K, (p[1] + dy * X + X) * K); g.stroke();
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = ['#5d5349', '#55593f', '#777262'][i % 3]; g.globalAlpha = .35; g.beginPath(); g.arc(R() * S, R() * S, (.08 + R() * .3) * K, 0, 7); g.fill(); }
    g.globalAlpha = 1; return cv;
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

  // --- туман войны: где видно, светлеет и темнеет плавно ---
  veil(on, ents, me, dt) {
    const was = FOG.veilOn.value; FOG.veilOn.value = on ? 1 : 0; if (!on) return;
    const first = !was; if (first || (this.litAt -= dt) <= 0) { this.litAt = .15; look(this.N, this.lit, ents.filter(e => e.o === me)); }
    const px = FOG.tVeil.value.image.data, k = first ? 1 : Math.min(1, dt * 5);
    for (let i = 0; i < this.lit.length; i++) px[i * 4] = (this.litK[i] += (this.lit[i] - this.litK[i]) * k) * 255;
    FOG.tVeil.value.needsUpdate = true;
  }
  get veilOn() { return FOG.veilOn.value > 0; }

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
    let pn = 0;
    const ring = (x, z, k, c) => { if (pn >= 60) return; d.rotation.set(0, 0, 0); d.position.set(x, .08, z); d.scale.set(k, 1, k); d.updateMatrix(); this.pulse.setMatrixAt(pn, d.matrix); this.pulse.setColorAt(pn, col.set(c)); pn++; };
    // выделенные рабочие показывают, куда идут: бегущие точки и пульсирующее кольцо вокруг цели
    const aim = new Map();
    for (const e of ents) if (e.kind === 'unit' && e.o === me && e.to && sel.has(e.id) && (e.build || now - this.ordered < 5000)) {
      const g = this.live?.get(e.to); if (!g?.s) continue;
      const c = e.build ? 0x5ff0ff : 0xffe27a, gx = g.x + g.s / 2, gy = g.y + g.s / 2, L = Math.hypot(gx - e.x, gy - e.y), end = L - g.s * .62;
      aim.set(e.to, [g, c]);
      for (let q = .7 + t * 2.2 % .9; q < end; q += .9) B.dot.add(e.x + (gx - e.x) * q / L, .1, e.y + (gy - e.y) * q / L, 0, 1, col.set(c));
    }
    for (const [g, c] of aim.values()) ring(g.x + g.s / 2, g.y + g.s / 2, g.s * (.78 + Math.sin(t * 6) * .05), c);
    for (const [id, f] of this.flashes) {
      const g = this.live?.get(id); if ((f.t += dt) > 1.1 || !g?.s) { this.flashes.delete(id); continue; }
      for (const o of [0, .18, .36]) { const k = (f.t - o) / .7; if (k > 0 && k < 1) ring(g.x + g.s / 2, g.y + g.s / 2, g.s * (1.2 - k * .45), f.color); }
    }
    const hop = id => { const f = this.flashes.get(id); return f ? Math.abs(Math.sin(f.t * 9)) * Math.max(0, .7 - f.t) * .28 : 0; };
    for (const e of ents) {
      if (e.kind === 'bonus') {
        B.bonus.add(e.x, .12 + Math.abs(Math.sin(t * 2.4 + e.id)) * .22, e.y, t * 1.1 + e.id, 1.25);
        ring(e.x, e.y, .95 + Math.sin(t * 4) * .1, 0xffd24a);
      } else if (e.kind === 'unit') {
        let p = this.phase.get(e.id); if (!p) this.phase.set(e.id, p = { ph: Math.random() * 6, w: 0, k: 0, a: e.a, i: Math.random() * 3, s: 9, q: e.seq });
        const stun = e.fx & FX.stun, sp = DEF[e.type].speed * (e.fx & FX.slow ? .6 : 1) * (e.fx & FX.rush ? 1.25 : 1) * (e.fx & FX.stroll ? .5 : 1);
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
        if (e.type === 'dump') { const k = .45 + .55 * Math.min(1, e.amount / 1500); B.dump.add(cx, 0, cy, e.id, 1, null, null, k * (1 + hop(e.id))); }
        else {
          const k = e.prog / 100, busy = e.q.length ? Math.sin(t * 6) * .012 : 0, H = 3.6, m = DEF[e.type].hp;
          B[e.type].add(cx, -(1 - k) * H, cy, 0, 1 - busy * .4, TEAM[e.o], null, 1 + busy + hop(e.id));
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
    // трамваи: у каждого вагона две тележки на рельсах
    this.tramCars.length = 0;
    if (this.tramAt && this.tramPts) {
      const [a, b, k] = this.tramAt, L = this.tramL, p = this.tramPts, n = p.length, df = b - a, s = a + (df < -L / 2 ? df + L : df) * k;
      const pos = q => { const f = ((q % L + L) % L) / L * n, i = Math.floor(f) % n, j = (i + 1) % n, w = f - Math.floor(f); return [p[i][0] + (p[j][0] - p[i][0]) * w, p[i][1] + (p[j][1] - p[i][1]) * w]; };
      for (const o of this.map.tram.n > 1 ? [0, L / 2] : [0]) for (const c of [1.7, 5.4]) {
        const f = pos(s + o - c + 1.05), r = pos(s + o - c - 1.05), dx = f[0] - r[0], dy = f[1] - r[1], l = Math.hypot(dx, dy) || 1, car = { x: (f[0] + r[0]) / 2, y: (f[1] + r[1]) / 2, dx: dx / l, dy: dy / l };
        this.tramCars.push(car); B.tram.add(car.x, 0, car.y, -Math.atan2(dy, dx), 1);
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
      const x = q.x0 + (q.x1 - q.x0) * k, y = q.y0 + (q.y1 - q.y0) * k, h = 1 + Math.sin(k * Math.PI) * (q.kind === 'card' || q.kind === 'orb' ? .4 : 1.5);
      B[q.kind].add(x, h, y, q.kind === 'card' ? t * 16 : q.r, 1.2, q.card >= 0 ? CARD_COL[q.card] : null, null, 1.2, q.kind === 'card' ? .3 : t * 13);
      if (q.kind === 'orb') this.puff(x, h, y, 1, .25, 0xffe27a);
      if (q.kind === 'card' && Math.random() < .5) this.puff(x, h, y, 1, .2, CARD_COL[q.card].getHex());
    }
    for (const [m, n] of [[this.rings, rn], [this.pulse, pn], [this.discs, dn], [this.hpB, hn], [this.hpF, hn]]) { m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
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
