import * as THREE from 'three';
import { Batch, makeMaterial, makeSign, MODELS, WORLD } from './models.js';
import { STELA } from './sights3.js';
import { phone, pose } from './poses.js';
import { paintWood, thicket } from './les.js';
import { FROST, ICE_SURF, EDGE, WALK_SURF, WOOD_SURF, DEF, HOMES, TYPES, FACS, FX, CARDS, builtHp, STORM, TRAIN, MAX_PLAYERS, NONE } from './defs.js';
import { noise2, rng } from './map.js';
import { look, lampsOf, awake } from './fog.js';
import { BEACH, coast, seaAxes, seaPlace, shoreField } from './water.js';
import { bed, buildSea, dotBeach, paintBeach } from './sea.js';
import { Haze } from './haze.js';
import { Ice } from './ice.js';
import { lineOf, nearing, place, trainOf } from './train.js';
import { signal } from './traffic.js';
import { LINK, links, paved, roadField } from './roads.js';
import { LENS } from './autos.js';
import { iceList, shore, shoreK } from './shore.js';

export const TEAM_CSS = ['#3f8cff', '#e8324a', '#33d45c', '#c45cff', '#8fae4e', '#f4f1ea']; // четыре игрока, ничьё, местные
const TEAM = TEAM_CSS.map(c => new THREE.Color(c));
export const UNIT_SCALE = 1.22;
// здание бьют: красный кружок мигает, пока удары идут, и ещё две с половиной секунды
export const raided = (e, now) => e.kind === 'building' && now - (e.hitAt ?? -1e9) < 2500, blinkOn = now => now % 500 < 300;
// Цвета машин на дорогах: какой у кого, решает номер машины
const AUTO_COL = { zhiguli: [0xa8382e, 0xd8d2c0, 0x3f6a94, 0x5a7a4c, 0xc8a040, 0x6a4a6a, 0xe0dcd0], volga: [0xe0b02c], gazel: [0xe8e4d8, 0xe0b840, 0xd8dcde], zil: [0x3f78a8, 0x5a7050, 0x7a8a94], pazik: [0x3f7aa4, 0x3f7aa4, 0xa8483a, 0x5a7a4c] };
for (const k in AUTO_COL) AUTO_COL[k] = AUTO_COL[k].map(c => new THREE.Color(c));
const tint = e => AUTO_COL[e.type]?.[e.id * 5 % AUTO_COL[e.type].length] || TEAM[e.o];
const CARD_COL = [0xff8a2c, 0xe8f0e0, 0xff2c4a, 0x6fb4ff].map(c => new THREE.Color(c));
// Вид карты: небо и дымка, рассеянный свет [сверху, снизу, сила], солнце или луна [цвет, сила], lit — доля горящих окон,
// lamp — сила фонарей, lift — подсветка юнитов, чтобы ночью их было видно, water — цвет воды
const LOOK = {
  day:    { sky: 0x8d9296, hemi: [0xe2e8f0, 0x6c6862, 1.95], sun: [0xf2e6d6, 1.75], lit: .25, lamp: 1, lift: 0, water: 0x56676c },
  winter: { sky: 0xb9c3cc, hemi: [0xe6eefa, 0x8d97a4, 1.75], sun: [0xffeed8, 1.5], lit: .35, lamp: .9, lift: 0, water: 0x24475a, snow: 1 },
  night:  { sky: 0x0d1220, hemi: [0x8ea2d8, 0x1d2236, .95], sun: [0xa9bcff, .6], lit: .55, lamp: 1.9, lift: .16, water: 0x1c2c40, veil: .55 }, // veil — насколько темнее туман войны, 1 — как днём
  prom:   { sky: 0x8f8877, hemi: [0xeae2d0, 0x6a6052, 1.85], sun: [0xf6dcb8, 1.7], lit: .3, lamp: 1.1, lift: 0, water: 0x5e6450 },
  river:  { sky: 0x97a5ac, hemi: [0xe6eef2, 0x6a7060, 2.0], sun: [0xf8ead2, 1.9], lit: .22, lamp: 1, lift: 0, water: 0x4d6a76 },
  sea:    { sky: 0xa9c3d0, hemi: [0xecf4fa, 0x8a8064, 2.05], sun: [0xffeccb, 2.2], lit: .18, lamp: .9, lift: 0, water: 0x4d6a76, sea: [0x5fb0ae, 0x1f5f7e, 0xf2f8f6] }, // sea — цвет моря у берега, на глубине и пены
};
const LAMP_DIM = .4; // яркость фонаря ночью, пока рядом нет своих
const ROAD_EDGE = 2.15; // от середины дороги до воды и перил
const DECK = 2.2; // полуширина моста: полотно ложится поверх земли, поэтому край у него ровный
const ST = { stun: 0xffe23a, slow: 0x58c8ff, weak: 0xb060ff, charm: 0xff3a6a };

// Цвет газона вперемешку с голой землёй; координаты в половинах клетки
const grass = (nz, x, y, kind) => {
  const k = nz(x / 11, y / 11), q = nz(x / 2.3 + 70, y / 2.3), dirt = Math.max(0, Math.min(1, (k * .65 + q * .35 - .42) * 4));
  if (kind === 'winter') return `hsl(${212 - dirt * 8} ${16 - dirt * 5}% ${83 + q * 7 - dirt * 5}%)`;
  if (kind === 'prom') return `hsl(${48 - dirt * 18} ${10}% ${31 + q * 6 + dirt * 4}%)`;
  if (kind === 'sea') return `hsl(${70 - dirt * 26} ${19 - dirt * 3}% ${37 + q * 6 + dirt * 5}%)`;
  if (kind === 'river') return `hsl(${74 - dirt * 34} ${15 - dirt * 5}% ${34 + q * 6 + dirt * 4}%)`;
  return `hsl(${64 - dirt * 30} ${8 - dirt}% ${35 + q * 6 + dirt * 4}%)`;
};

// Туман войны: одна общая картинка «где видно», каждый материал сам притемняет себя по ней
const FOG = { tVeil: { value: null }, veilOn: { value: 0 }, veilN: { value: 80 }, veilDim: { value: 1 }, veilSea: { value: new THREE.Vector3() } };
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
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vVeil; uniform sampler2D tVeil; uniform float veilOn, veilN, veilDim; uniform vec3 veilSea;')
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        { vec2 p = vVeil - veilN * .5, q = abs(p) - veilN * .5; // за забором видно хуже, а море почти не темнеет: прятаться там некому
          float off = max(max(-p.x * veilSea.x, p.x * veilSea.y), -p.y * veilSea.z) - veilN * .5, open = smoothstep(-3.0, 1.0, off); // дальше кромки моря
          if (p.x < 0.0 ? veilSea.x > .5 : veilSea.y > .5) q.x = 0.0; if (p.y < 0.0 && veilSea.z > .5) q.y = 0.0;
          float k = veilOn * (1.0 - texture2D(tVeil, vVeil / veilN).r * (1.0 - clamp(max(q.x, q.y) / 6.0, 0.0, 1.0))) * (1.0 - open * .85);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(.3, .59, .11))) * vec3(.36, .39, .46) * veilDim, k * .92); }`);
  };
  return m;
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.mat = veiled(makeMaterial()); this.matG = veiled(makeMaterial({}, .45)); this.matW = veiled(makeMaterial({ transparent: true }, .3, .52)); // кроны леса: сквозь них видно людей
    this.cam = new THREE.PerspectiveCamera(32, 1, 1, 260);
    this.look = { x: 40, z: 40 }; this.dist = 34;
    this.icons = this.makeIcons();
    r.setClearColor(LOOK.day.sky, 1);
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
  lights(scene, dull) { // dull — вид карты из LOOK, без него яркий свет для портретов
    scene.add(dull ? new THREE.HemisphereLight(...dull.hemi) : new THREE.HemisphereLight(0xf4f6ff, 0x7a8a58, 1.65));
    const sun = dull ? new THREE.DirectionalLight(...dull.sun) : new THREE.DirectionalLight(0xffe2b8, 2.6);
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
      b.add(0, 0, 0, u ? .5 : .45, 1, tint({ type: t, o, id: 0 }), u ? pose(t, 0, 1.2, 0, 0, -1) : null); b.end(); sc.add(b.obj);
      const c = new THREE.PerspectiveCamera(28, 1, .1, 60);
      const [k, y] = DEF[t]?.drives ? [DEF[t].len > 3 ? 6 : 5, .55] : { worker: [2.9, .6], melee: [3.1, .64], ranged: [3.2, .7], local: [3.1, .68], base: [8.6, 1.05], eco: [9.2, 1.35], army: [11, 1.2], dump: [8.6, .35], carry: [1.35, 0], bonus: [3, .3] }[role];
      c.position.set(0, y + k * (u ? .25 : .5), k * (u ? .97 : .86)); c.lookAt(0, y, 0);
      r.render(sc, c);
      const url = this.canvas.toDataURL();
      b.mesh.geometry.dispose(); b.mesh.dispose();
      return url;
    };
    for (const t of TYPES) for (const o of DEF[t].f ? [...Array(MAX_PLAYERS).keys()] : [0]) out[t + o] = shot(t, o, DEF[t].kind === 'unit');
    for (const f of FACS) out[f] = shot(`${f}_carry`, 0, false);
    return out;
  }

  setMap(map) {
    map = { ...map, links: links(map) }; // заезды на парковки: только для вида
    const { N, grid, surf, props, seed, sea, wood, kind = 'day' } = map, V = LOOK[kind], snow = kind === 'winter';
    WORLD.uLit.value = V.lit; WORLD.uSalt.value = Math.random() * 97; WORLD.uSnow.value = V.snow || 0; WORLD.uLift.value = V.lift; this.r.setClearColor(V.sky, 1);
    this.N = N; this.map = map;
    FOG.tVeil.value?.dispose(); this.lit = new Uint8Array(N * N); this.litK = new Float32Array(N * N); this.litAt = 0;
    FOG.tVeil.value = new THREE.DataTexture(new Uint8Array(N * N * 4), N, N); FOG.tVeil.value.magFilter = FOG.tVeil.value.minFilter = THREE.LinearFilter; FOG.veilN.value = N; FOG.veilOn.value = 0; FOG.veilDim.value = V.veil || 1; FOG.veilSea.value.set(+(sea?.side === 'l'), +(sea?.side === 'r'), +(sea?.side === 't'));
    const sc = this.scene = new THREE.Scene();
    sc.fog = new THREE.Fog(V.sky, 62, 125);
    this.sun = this.lights(sc, V);
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -.0006; s.shadow.normalBias = .04;
    const nz = noise2(seed + 3), R = rng(seed + 9), c = new THREE.Color();
    const at = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 1 : grid[y * N + x], sf = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? 0 : surf[y * N + x];
    const shore = sea && seaAxes(sea, N), dry = (x, y) => { if (!shore) return true; const [u, t] = shore(x, y); return u > coast(sea, t) + .3; }; // не в море ли точка, для всего, что стоит за картой
    const deep = wood ? seaAxes(wood, N) : () => [99]; // [0] — далеко ли до лесного края карты

    // Земля: плоскость с нарисованной картинкой, впадины там, где вода. Берег гладкий: дно считаем по форме воды, а не по клеткам
    const Q = map.water?.length || sea || map.ponds?.length ? 3 : 1, M = N * Q + 1, wet = map.water?.length && shoreField(map.water, N, Q), near = new Float32Array(wet ? M * M : 0).fill(9); // near — расстояние до середины ближайшей дороги: на мостах вода идёт ровно вдоль неё
    if (wet) for (const r of map.roads) for (const [x, y] of r) for (let j = Math.max(0, Math.ceil((y - 4) * Q)); j <= Math.min(M - 1, (y + 4) * Q); j++) for (let i = Math.max(0, Math.ceil((x - 4) * Q)); i <= Math.min(M - 1, (x + 4) * Q); i++) near[j * M + i] = Math.min(near[j * M + i], Math.hypot(i / Q - x, j / Q - y));
    const geo = new THREE.PlaneGeometry(N, N, M - 1, M - 1); geo.rotateX(-Math.PI / 2); geo.translate(N / 2, 0, N / 2);
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const px = gp.getX(i), py = gp.getZ(i), pond = map.ponds?.find(p => shoreK(p, px, py) < 1.03); if (pond) { gp.setY(i, -Math.min(.8, (1.03 - shoreK(pond, px, py)) * 4)); continue; }
      let s = wet ? Math.min(wet[i] - .15, near[i] - ROAD_EDGE) : -9; // чуть уже клеток, чтобы люди у берега не стояли в воде
      if (sea) { const [u, t] = shore(gp.getX(i), gp.getZ(i)); s = Math.max(s, coast(sea, t) - u); }
      gp.setY(i, bed(s));
    }
    geo.computeVertexNormals();
    this.tex?.dispose(); this.pave?.forEach(p => p.free());
    const field = roadField(map, 0, N, 6, [1, 5, 6, 7, WALK_SURF]);
    const tex = this.tex = new THREE.CanvasTexture(this.paint(map, nz, R, field)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const inside = paved(new THREE.MeshLambertMaterial({ map: tex }), map, field, snow), ground = new THREE.Mesh(geo, veiled(inside.m)); ground.receiveShadow = true; sc.add(ground);
    if (wet) for (const r of map.roads) { // полотно мостов: лента вдоль дороги с той же картинкой, что у земли
      const v = [], uv = [], ix = [], over = r.map(([x, y]) => x >= 0 && y >= 0 && x <= N && y <= N && wet[Math.round(y * Q) * M + Math.round(x * Q)] > -2.9);
      r.forEach(([x, y], i) => {
        const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        for (const w of [-DECK, DECK]) { const u = Math.min(N, Math.max(0, x - (b[1] - a[1]) / L * w)), t = Math.min(N, Math.max(0, y + (b[0] - a[0]) / L * w)); v.push(u, .008, t); uv.push(u / N, 1 - t / N); }
        if (i && over[i] && over[i - 1]) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
      });
      if (!ix.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, k) => +(k % 3 === 1)), 3)); g.setIndex(ix);
      const deck = new THREE.Mesh(g, ground.material); deck.receiveShadow = true; sc.add(deck);
    }
    // Земля за забором: та же трава, что внутри, и на ней лежат тени
    const X = 60, W = N + X * 2; this.texOut?.dispose();
    const to = this.texOut = new THREE.CanvasTexture(this.paintOut(map, nz, rng(seed + 21), X)); to.colorSpace = THREE.SRGBColorSpace; to.anisotropy = 8; to.wrapS = to.wrapT = THREE.MirroredRepeatWrapping;
    const outside = paved(new THREE.MeshLambertMaterial({ map: to }), map, roadField(map, -X, W, 2), snow); this.pave = [inside, outside]; // за забором дороги прямые, хватает редкой таблицы
    const om = veiled(outside.m), F = 200, outUV = (x, z) => [(x + X) / W, 1 - (z + X) / W];
    this.sea = sea && buildSea(sc, sea, N, om, outUV, veiled, V.sea);
    if (!sea) for (const [x, y, w, h] of [[-F, -F, N + F * 2, F], [-F, N, N + F * 2, F], [-F, 0, F, N], [N, 0, F, N]]) {
      const g = new THREE.PlaneGeometry(w, h); g.rotateX(-Math.PI / 2); g.translate(x + w / 2, 0, y + h / 2);
      const p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, ...outUV(p.getX(k), p.getZ(k)));
      const m = new THREE.Mesh(g, om); m.receiveShadow = true; sc.add(m);
    }
    this.water = null;
    if (wet) { this.water = new THREE.Mesh(new THREE.PlaneGeometry(N, N), veiled(new THREE.MeshLambertMaterial({ color: V.water, emissive: kind === 'night' ? 0x060a12 : 0x0e1416, transparent: true, opacity: snow ? .97 : .85 })));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(N / 2, -.2, N / 2); sc.add(this.water); }

    this.ice?.free(); { const l = iceList(map, FROST.len); this.ice = l.length ? new Ice(map, l, veiled) : null; } this.quake = 0; if (this.ice) sc.add(this.ice.obj);

    // Посёлок: дачи, панельки, деревья, заборы
    const list = {}, put = (t, x, z, ry, k, col, sy) => (list[t] ||= []).push([x, z, ry, k, col, sy]);
    const pick = a => a[Math.floor(R() * a.length)];
    const GAY = [0xe8432f, 0x2f8fd8, 0xf0a828, 0x2fa86a, 0xd84a8a]; // зонтики и лежаки
    const COL = { dacha: [0x6f8791, 0x9c8a5e, 0x71806a, 0x94705f, 0x8a8494, 0xa39d90], panel: [0xa9a6a0, 0x989da2, 0xaaa08f, 0x9c8a86, 0x8d9499], hrush: [0xa8705a, 0xb09a78, 0x9a8f84, 0xa88a6a], korabl: [0xc4c8ca, 0xb8c0c4, 0xc8c2b4], brezhnevka: [0xb4b6b4, 0xa8b0b4, 0xbcb09a], stalinka: [0xd0a868, 0xc89078, 0xb8a888, 0xa8b098], nozhki: [0xa8aaa8, 0xb4aa9a, 0x9aa4a8], malosem: [0xa89a86, 0x98a49a, 0xb08a74], svechka: [0xb8b4a8, 0xa8b0b4, 0xb09484], barak: [0x7a6048, 0x6a6a58, 0x84705a, 0x5f6c70],
      fence: [0x5f7480, 0x6b7560, 0x8b8069], car: [0x8d3a32, 0xb4b0a6, 0x46607c, 0x56684a, 0x9c8a4a, 0x3a3c40, 0x7d8286], wall: [0x8f8e8a, 0x86857f, 0x98958f], school: [0xb58d6a, 0xa99a7c, 0x9aa39a], soviet: [0xb9a46a, 0xa99c74, 0xb0a58c], video: [0x8f86a0, 0xa09890, 0x7f9098], garage: [0x6d7168, 0x7a6a5c, 0x5e6970, 0x77736d], shell: [0x7d8a90, 0x8a7a5c, 0x6a7a68], stall: [0xb8382f, 0x3f6fb0, 0x4a8a5a, 0xc8963a], container: [0x8a4a38, 0x3f6078, 0x5a6f50, 0xa07a3a], tank: [0xa8aaa6, 0x8f9a9e, 0xb09a78], wagon: [0x7a4434, 0x5a4a3e, 0x4f6058, 0x8a5a3a], fir: [0x4a6350, 0x3f5a4a, 0x55705a], sosna: [0x4f7048, 0x5a7a4a, 0x486a4c], el: [0x3a5c46, 0x34543f, 0x446650], bereza: [0x9c9a4e, 0x8a9450, 0xb09a4a],
      umbrella: GAY, lounger: GAY, towel: GAY, cabin: [0x3f8fd0, 0x2fa39a, 0xe0a83a], boat: [0x2f6fa8, 0xb8382f, 0x3f8a6a], icecream: [0x3f8fd0], buoy: [0xe8432f] };
    const LEAF = { birch: [0x8b8c58, 0x7f8456, 0x978c56], poplar: [0x58654c, 0x626c50, 0x515e4a], apple: [0x6e7550, 0x7a7650, 0x656d4e], bush: [0x666c4e, 0x72704e] };
    const lamps = [], puffs = []; this.cars = []; this.alarms = new Map(); let reds = 0;
    const GLASS = new Set(['sosna', 'el', 'bereza']), grove = (t, x, y) => { const k = t.replace('T', ''); if (k === 'bereza' && snow) t = 'bare'; put(t, x, y, R() * 6.3, .85 + R() * .35, t !== 'bare' && pick(COL[k]), .8 + R() * .5); };
    const TREE = { birch: 1, poplar: 1, apple: 1 }, bald = t => snow && TREE[t] ? R() < .5 ? 'bare' : 'fir' : t;
    // Ограды стоят посередине клеток, поэтому на углах кусок делится на половинки, каждая тянется к своему соседу. link — есть ли в той стороне продолжение: хоть один из двух кусков должен смотреть вдоль
    const FENCE = new Set(['fence', 'wall', 'railing2']), rail = new Map(props.filter(p => FENCE.has(p[0])).map(p => [p[2] * N + p[1], p]));
    const link = (p, i, j) => { const q = rail.get((p[2] + j) * N + p[1] + i); return !!q && q[0] === p[0] && (p[5] % 2 === (j ? 1 : 0) || q[5] % 2 === (j ? 1 : 0)); };
    const fences = p => {
      const [t, x, y, , , rot] = p, X = x + .5, Y = y + .5, cl = COL[t] && pick(COL[t]), E = link(p, 1, 0), W = link(p, -1, 0), S = link(p, 0, 1), U = link(p, 0, -1), up = Math.PI / 2;
      if (!(E || W) || !(S || U)) return put(t, X, Y, (E || W ? 0 : S || U ? 1 : rot % 2) * up, 1, cl);
      if (E) put(t + 'R', X, Y, 0, 1, cl); if (W) put(t + 'L', X, Y, 0, 1, cl); if (U) put(t + 'R', X, Y, up, 1, cl); if (S) put(t + 'L', X, Y, up, 1, cl); put(t + 'P', X, Y, 0, 1, cl);
    };
    for (let [t, x, y, w, h, rot] of props) {
      if (FENCE.has(t)) { fences([t, x, y, w, h, rot]); continue; }
      const X = x + w / 2, Y = y + h / 2; t = bald(t); if (snow && t === 'flowerbed') t = 'elka'; if (t === 'stela') t += seed % STELA.length; // название района одно на всю карту
      if (GLASS.has(t)) { grove(t, X + (R() - .5) * .5, Y + (R() - .5) * .5); continue; }
      if (t === 'fir') { put(t, X, Y, R() * 6, .9 + R() * .5, pick(COL.fir)); continue; }
      // откуда идёт пар и дым: [x, высота, y, вид]
      if (t === 'boiler') puffs.push([X + 2.2, 7.3, Y - .5, 'smoke']); else if (t === 'factory') puffs.push([X + 4.6, 6.8, Y - 1.6, 'smoke'], [X + 4.7, 5.4, Y + .6, 'smoke']);
      else if (t === 'storozhka') puffs.push([X + .8, 2.8, Y - .25, 'stove']); else if (t === 'dacha' && R() < (snow ? .9 : .4)) puffs.push([X + .68, 2.9, Y - .52, 'stove']); else if (t === 'pipe' && R() < .1 || t === 'arch' && R() < .18 || t === 'trench') puffs.push([X, t === 'arch' ? 2.2 : .5, Y, 'steam']);
      else if (t === 'fontan' && !snow) put('jets', X, Y, 0, 1);
      else if (t === 'car') this.cars.push([X, Y, rot * Math.PI / 2]);
      if (t === 'lamp') lamps.push([x + .5 + Math.sin(rot * Math.PI / 2) * .55, y + .5 + Math.cos(rot * Math.PI / 2) * .55]);
      // серп и молот чаще там, где торец смотрит на игрока
      if (t === 'panel' && (R() < (rot % 2 ? .65 : .3) || !reds && rot % 2)) { t = 'soviet'; reds++; }
      if (LEAF[t] || t === 'bare') put(t, x + .5 + (R() - .5) * .3, y + .5 + (R() - .5) * .3, R() * 6.3, .85 + R() * .4, LEAF[t] && pick(LEAF[t]));
      else put(t, x + w / 2, y + h / 2, (rot + (t === 'car' && R() < .5 ? 2 : 0)) * Math.PI / 2, t === 'dacha' ? 1.05 : 1, COL[t] && pick(COL[t]), t === 'panel' || t === 'soviet' ? pick([1, 1, 1.22]) : undefined);
    }
    // перила там, где мост или дорога граничат с водой, и доски пешеходных мостов
    const flood = map.water?.length > 0, lie = (x, y) => at(x, y) === 2 || snow && sf(x, y) === ICE_SURF && !map.ponds.some(p => shoreK(p, x + .5, y + .5) < 1.1); // клетка речки, зимой — под льдом
    const along = (x, y) => { let n = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (sf(x + i, y + j) === 10) n += lie(x + i, y + j - 1) + lie(x + i, y + j + 1) - lie(x + i - 1, y + j) - lie(x + i + 1, y + j); return n > 0; }; // мост идёт вдоль x
    if (flood) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      if (sf(x, y) === 10) put('deck', x + .5, y + .5, along(x, y) ? Math.PI / 2 : 0, 1);
      if (sf(x, y) === 10) for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (lie(x + i, y + j)) put('railing', x + .5 + i * .46, y + .5 + j * .46, i ? Math.PI / 2 : 0, 1);
    }
    if (flood) for (const r of map.roads) for (const s of [-1, 1]) { // перила мостов: по одной секции на клетку вдоль края дороги
      const side = w => r.map(([x, y], i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x - (b[1] - a[1]) / L * w * s, y + (b[0] - a[0]) / L * w * s]; });
      const edge = side(ROAD_EDGE + .05), out = [2.8, 3.3].map(side), swim = r.map(([x, y]) => x > 0 && y > 0 && x < N && y < N && wet[Math.round(y * Q) * M + Math.round(x * Q)] > 0); // swim — вода прямо под дорогой: где речка просто рядом, перил нет
      const over = edge.map((p, i) => out.some(o => lie(Math.floor(o[i][0]), Math.floor(o[i][1]))) && swim.slice(Math.max(0, i - 8), i + 9).some(Boolean));
      let p = null; // конец прошлой секции
      edge.forEach((q, i) => {
        if (!over[i] && !over[i - 1] && !over[i + 1] || map.roads.some(o => o !== r && o.some(c => Math.hypot(c[0] - q[0], c[1] - q[1]) < 2))) { p = null; return; }
        if (!p) { p = q; return; }
        const dx = q[0] - p[0], dy = q[1] - p[1]; if (Math.hypot(dx, dy) < .95) return;
        put('railing', (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, -Math.atan2(dy, dx), 1); p = q;
      });
    }
    // выезды: по ним машины приезжают из-за края карты. out — насколько точка близко к дороге за забором
    const exits = map.roads.flatMap(r => [[r[0], r[3]], [r.at(-1), r.at(-4)]]).filter(([p]) => Math.min(p[0], p[1], N - p[0], N - p[1]) < 0).map(([p, q]) => { const L = Math.hypot(p[0] - q[0], p[1] - q[1]); return [...p, (p[0] - q[0]) / L, (p[1] - q[1]) / L]; });
    const wayOut = (x, y) => Math.min(99, ...exits.map(([a, b, dx, dy]) => (x - a) * dx + (y - b) * dy < -4 ? 99 : Math.abs((x - a) * dy - (y - b) * dx)));
    // дома за границей карты, чтобы посёлок не обрывался
    const outer = [];
    for (let i = 0; i < 60 && outer.length < 16; i++) {
      const k = R() * (N + 20) - 10, d = 5 + R() * 9, [x, y] = [[k, -d], [k, N + d], [-d - 3, k], [N + d + 3, k]][i % 4];
      if (!dry(x, y) || sea && shore(x, y)[0] < BEACH + 3 || deep(x, y)[0] < 3) continue;
      if ([-5, 0, 5].some(i => [-1.6, 1.6].some(j => wayOut(x + i, y + j) < 3))) continue; // не на дороге
      if (outer.some(q => Math.abs(q[0] - x) < 11 && Math.abs(q[1] - y) < 5)) continue;
      if ((map.rails || []).some(l => { const { h, q } = lineOf(l); return Math.abs((h ? y : x) - q) < (h ? 4 : 8); })) continue; // не на путях
      outer.push([x, y]); const o = pick([...HOMES, 'soviet', 'svechka', 'hotel', 'brutal']); put(o, x, y, 0, o === 'hotel' || o === 'brutal' ? 1.25 : 1, COL[o] && pick(COL[o]), pick([1, 1.22, 1.7]));
    }
    // бетонный забор по краю карты, на выездах дорог — распахнутые ворота, там, где проходит поезд, — просвет
    for (let i = 0; i < N; i += 2) for (const [x, y, ry, a, b] of [[i + 1, -.1, 0, [i, 0], [i + 1, 0]], [i + 1, N + .1, 0, [i, N - 1], [i + 1, N - 1]], [-.1, i + 1, 1, [0, i], [0, i + 1]], [N + .1, i + 1, 1, [N - 1, i], [N - 1, i + 1]]])
      if (dry(x, y) && (!sea || shore(x, y)[0] > .5) && sf(...a) !== 13 && sf(...b) !== 13 && sf(...a) !== 9 && sf(...b) !== 9 && deep(x, y)[0] > .5) put('border', x, y, ry * Math.PI / 2, 1); // вдоль леса забора нет, только ворота
    for (const [x, y, dx, dy] of exits) { const h = Math.abs(dx) > Math.abs(dy), k = h ? x < 0 ? x : x - N : y < 0 ? y : y - N, t = k / (h ? dx : dy) - 1.1; for (const w of [-2.75, 2.75]) put('gate', x - dx * t - dy * w, y - dy * t + dx * w, -Math.atan2(dy, dx), 1); }
    // на воде: пирс, буйки, теплоход вдалеке
    if (sea) {
      const on = seaPlace(sea, N), face = { l: 3, r: 1, t: 2 }[sea.side] * Math.PI / 2, out = (type, u, t, ry = face, cl) => put(type, ...on(u, t), ry, 1, cl);
      const taken = t => props.some(p => ['boat', 'rescue', 'cabin', 'lounger'].includes(p[0]) && Math.abs(shore(p[1] + p[3] / 2, p[2] + p[4] / 2)[1] - t) < 1.6);
      for (let k = 0, n = 0, t; k < 60 && n < 2; k++) if ((t = N * (n ? .55 + R() * .33 : .12 + R() * .33)) && !taken(t)) { out('pier', -3.6, t); n++; }
      for (let t = 4; t < N - 3; t += 2.6) out('buoy', -13 + Math.sin(t * .3) * .5, t, 0, pick(COL.buoy));
      out('ship', -24 - R() * 8, N * (.25 + R() * .5), face + Math.PI / 2 + (R() - .5) * .5);
    }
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
    this.lampM = []; this.eyes = lampsOf(map); this.lampK = lamps.map(() => 0); this.lampOn = lamps.map(() => false); this.lampAt = lamps; this.badLamps = lamps.map((_, i) => i).filter(() => R() < .13);
    for (const [size, h, tilt, color, opacity] of [[kind === 'night' ? 9 : 6.4, .05, -Math.PI / 2, 0xffb95a, .5], [1.7, 2.44, -.95, 0xffdc98, .8]]) {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), veiled(new THREE.MeshBasicMaterial({ map: this.glowTex, color, opacity: Math.min(1, opacity * V.lamp), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), Math.max(1, lamps.length)), o = new THREE.Object3D();
      lamps.forEach(([x, z], i) => { o.position.set(x, h, z); o.rotation.set(tilt, 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setScalar(kind === 'night' ? LAMP_DIM : 1)); }); this.lampM.push(m); m.count = lamps.length; m.frustumCulled = false; m.renderOrder = 1; sc.add(m);
    }
    // переезды: шлагбаумы и красные фонари. up — насколько поднята стрела, on — сколько секунд горят фонари (0 — путь открыт)
    this.tracks = (map.rails || []).map(lineOf); this.gates = (map.gates || []).map(([x, y, rot, len, line]) => ({ x, y, a: rot * Math.PI / 2, len, line, up: 1, on: 0 })); this.wagonCol = COL.wagon.map(v => new THREE.Color(v)); this.trainCars = [];
    // вспышки: фары при сигнализации и мигалки на переездах
    this.blink = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 160);
    this.blink.setColorAt(0, c.set(0xffffff)); this.blink.count = 0; this.blink.frustumCulled = false; this.blink.renderOrder = 3; sc.add(this.blink); this.nextAlarm = 6;
    // пар идёт и из люков на дороге
    for (const q of map.roads) for (let i = 20; i < q.length; i += 46) if (R() < .35 && sf(q[i][0] | 0, q[i][1] | 0) === 9) puffs.push([q[i][0] + .9, .1, q[i][1] + .3, 'steam']);
    this.haze = new Haze(puffs, snow, kind === 'night'); sc.add(this.haze.obj);
    // чаща за лесным краем карты
    if (wood) for (const [x, y] of thicket(map, R)) { if (x > 0 && y > 0 && x < N && y < N && [9, 12, 13].includes(sf(x | 0, y | 0)) || !dry(x, y) || wayOut(x, y) < 3.2) continue; const q = R(); grove(q < .45 ? 'sosnaT' : q < .85 ? 'elT' : 'berezaT', x, y); }
    // деревья вокруг посёлка
    for (let y = -9; y < N + 9; y += 1.5) for (let x = -9; x < N + 9; x += 1.5) {
      const d = Math.max(-x, -y, x - N, y - N); if (d < -2 || R() < .62) continue;
      const px = x + R(), py = y + R(); if (px > 1.7 && py > 1.7 && px < N - 1.7 && py < N - 1.7) continue;
      const edge = Math.max(-px, -py, px - N, py - N); if (edge > -1 && edge < 1) continue; // не сквозь забор
      if (sf(Math.min(N - 1, Math.max(0, px | 0)), Math.min(N - 1, Math.max(0, py | 0))) === 9 || deep(px, py)[0] < 1.6 || (map.rails || []).some(l => { const { h, q } = lineOf(l); return Math.abs((h ? py : px) - q) < 2; }) || !dry(px, py) || wayOut(px, py) < 3 || sea && shore(px, py)[0] < BEACH || outer.some(q => Math.abs(q[0] - px) < 5.6 && Math.abs(q[1] - py) < 2.2)) continue;
      const t = bald(pick(['birch', 'poplar', 'bare', 'bare', 'apple'])); put(t, px, py, R() * 6.3, .95 + R() * .6, t === 'fir' ? pick(COL.fir) : LEAF[t] && pick(LEAF[t]));
    }
    for (let i = 0; i < (snow ? 500 : 2600); i++) { const x = -14 + R() * (N + 28), y = -14 + R() * (N + 28); if (Math.max(-x, -y, x - N, y - N) > .4 && wayOut(x, y) > 2.4 && (!sea || shore(x, y)[0] > BEACH + .5)) put('tuft', x, y, R() * 6, .8 + R() * .9); }
    for (let i = 0; i < .8125 * N * N; i++) {
      const x = 1 + R() * (N - 2), y = 1 + R() * (N - 2);
      if (field.edge(x, y) < .25) continue; // на заездах трава не растёт
      if (sf(x | 0, y | 0) === WOOD_SURF || !sf(x | 0, y | 0) && !at(x | 0, y | 0) && deep(x, y)[0] < EDGE) { if (!snow || R() < .12) { const q = R(); if (q < .5) put('fern', x, y, R() * 6, .7 + R() * .6); else if (q < .6 && !snow) put('muhomor', x, y, R() * 6, .8 + R() * .7); } continue; } // папоротник и мухоморы
      if (at(x | 0, y | 0) || sf(x | 0, y | 0)) continue;
      const k = nz(x / 6 + 9, y / 6); if (snow && R() < .85) continue; if (!snow && k > .72 && R() < .3) put('flower', x, y, 0, .8 + R() * .5, pick([0xd8d6cc, 0xc4b45c])); else if (k > .35 && R() < .5) put('tuft', x, y, R() * 6, .7 + R() * .8);
    }
    // Делим на квадраты, чтобы видеокарта рисовала только то, что в кадре
    for (const t in list) for (const part of Object.values(list[t].reduce((m, q) => { (m[`${q[0] / 20 | 0},${q[1] / 20 | 0}`] ||= []).push(q); return m; }, {}))) {
      const b = new Batch(t, part.length, GLASS.has(t) ? this.matW : this.matG, !['tuft', 'flower', 'fern', 'muhomor'].includes(t), true); if (GLASS.has(t)) b.mesh.renderOrder = 4; // после людей и кругов под ними
      for (const [x, z, ry, k, cl, sy] of part) b.add(x, 0, z, ry, k, cl === undefined ? null : c.set(cl), null, sy ?? k);
      b.end(); b.mesh.computeBoundingSphere(); b.mesh.frustumCulled = true; if (b.sign) veiled(b.sign.material); sc.add(b.obj);
    }

    // Подвижные объекты
    this.b = {};
    for (const t of TYPES) sc.add((this.b[t] = new Batch(t, DEF[t].kind === 'unit' ? 260 : t === 'dump' ? 24 : 164, this.mat, true, DEF[t].kind === 'building')).obj);
    for (const [t, n] of [['gop_carry', 210], ['goth_carry', 210], ['alco_carry', 210], ['scaffold', 80], ['spark', 300], ['brick', 80], ['card', 80], ['flask', 80], ['orb', 40], ['meteor', 60], ['bullet', 60], ['dot', 400], ['tram', 4]]) sc.add((this.b[t] = new Batch(t, n, this.mat)).obj);
    for (const k in this.b) if (this.b[k].sign) veiled(this.b[k].sign.material);
    for (const [t, n] of [['arm', 400], ['loco', 4], ['wagon', 160]]) sc.add((this.b[t] = new Batch(t, n, this.matG)).obj);
    this.dead = []; this.shots = []; this.sky = []; this.sirens = []; this.autos = []; this.flashes = new Map(); this.ordered = 0;

    const flat = (g, m, n, ord) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.renderOrder = ord; q.count = 0; q.setColorAt(0, c.set(0xffffff)); sc.add(q); return q; };
    const disc = new THREE.CircleGeometry(.44, 18); disc.rotateX(-Math.PI / 2);
    this.discs = flat(disc, new THREE.MeshBasicMaterial({ transparent: true, opacity: .62, depthWrite: false }), 420, 1);
    const bg = new THREE.PlaneGeometry(1, 1), bm = () => new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true });
    this.hpB = flat(bg, bm(), 420, 8); this.hpF = flat(bg, bm(), 420, 9);

    const rg = new THREE.RingGeometry(.86, 1, 28); rg.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false }), 160);
    this.rings.frustumCulled = false; this.rings.renderOrder = 2; this.rings.setColorAt(0, c.set(0xffffff)); sc.add(this.rings);

    const thin = new THREE.RingGeometry(.955, 1, 48); thin.rotateX(-Math.PI / 2);
    this.pulse = flat(thin, new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false }), 60, 3);

    this.marks = [0, 1, 2].map(() => { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; sc.add(m); return m; });
    this.flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.5, 5), new THREE.MeshLambertMaterial({ color: 0x4a3640 })); pole.position.y = .75;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(.6, .36, .04), new THREE.MeshLambertMaterial({ color: 0xffd27a })); cloth.position.set(.32, 1.28, 0);
    this.flag.add(pole, cloth); this.flag.visible = false; sc.add(this.flag); this.flags = [this.flag];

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
    if (f[1] === 'h') { this.puff(f[2], .9, f[3], 5, 1.4, 0xfff2b0); const i = this.cars.findIndex(q => Math.hypot(q[0] - f[2], q[1] - f[3]) < 2.6); if (i >= 0) this.alarm(i); } // подрались у машины — она орёт
    else if (f[1] === 'z') { this.puff(f[2], .8, f[3], 14, 1.5, 0xc08aff); this.onLoot?.(f[2], f[3], f[4], f[5]); }
    else if (f[1] === 'k') this.sky.push({ x: f[2], y: f[3], d: f[4] * .05, t: 0, r: Math.random() * 6 });
    else if (f[1] === 'i') { this.quake = .7; for (let i = 0; i < 90; i++) { const a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * 4.5; this.puff(f[2] + Math.cos(a) * r, .1, f[3] + Math.sin(a) * r, 1, 1.6, i % 3 ? 0xeaf6fb : 0x5f93ab); } } // лёд проломился
    else if (f[1] === 'm') this.puff(f[2], .8, f[3], 16, 1.6, 0x6fb4ff);
    else if (f[1] === 'w') this.onWord?.(f[2], f[3]);
    else if (f[1] === 'b') { this.puff(f[2], .5, f[3], 22, 1.8, 0xffd24a); this.onBonus?.(f[2], f[3], f[4]); }
    else if (f[1] === 'e') this.onIncome?.(f[2], f[3], f[4]);
    else if (f[1] === 's') {
      const [, , ti, from, to, x, y, n, card] = f, a = ents.get(from), type = TYPES[ti];
      const kind = type === 'goth_ranged' ? 'card' : type === 'alco_ranged' ? 'flask' : type === 'priest' ? 'orb' : type === 'swat' || type === 'lesnik' ? 'bullet' : 'brick', wait = kind === 'bullet' ? .02 : .2;
      if (kind === 'bullet' && a) { const L = Math.hypot(x - a.x, y - a.y) || 1; this.puff(a.x + (x - a.x) / L * .8, 1.05, a.y + (y - a.y) / L * .8, 3, .5, 0xffd86a); } // вспышка выстрела
      if (a) this.shots.push({ kind, card, to, x0: a.x, y0: a.y, x1: x, y1: y, t: -wait, d: Math.max(.12, n * .05 - wait), r: Math.random() * 6 });
    }
  }
  alarm(i) { if (this.alarms.has(i)) return; this.alarms.set(i, 0); this.onAlarm?.(this.cars[i][0], this.cars[i][1]); }
  // Мелочи для вида: у каждого игрока свои, на игру не влияют
  ambience(dt, t) {
    WORLD.uTime.value = t % 3600; const o = this.o3 ||= new THREE.Object3D(), c = this.c3 ||= new THREE.Color(), b = this.blink; let n = 0;
    const near = (x, y) => Math.hypot(x - this.look.x, y - this.look.z) < this.dist * 1.1;
    const spot = (x, y, z, k, col) => { if (n >= 160) return; o.position.set(x, y, z); o.rotation.set(-.95, 0, 0); o.scale.setScalar(k); o.updateMatrix(); b.setMatrixAt(n, o.matrix); b.setColorAt(n, c.set(col)); n++; };
    if ((this.nextAlarm -= dt) < 0) { this.nextAlarm = 14 + Math.random() * 22; const l = this.cars.map((q, i) => i).filter(i => near(...this.cars[i]) && this.seen(...this.cars[i])); if (l.length) this.alarm(l[Math.random() * l.length | 0]); }
    for (const [i, a] of this.alarms) {
      if (a > 7) { this.alarms.delete(i); continue; }
      this.alarms.set(i, a + dt); if (a % .5 > .27) continue;
      const [x, y, r] = this.cars[i], C = Math.cos(r), S = Math.sin(r); for (const [p, q] of [[.88, .33], [.88, -.33], [-.88, .33], [-.88, -.33]]) spot(x + C * p + S * q, .42, y - S * p + C * q, 1.5, 0xffa01e);
    }
    for (const g of this.gates) if (g.on) { const k = Math.sin(t * 6) > 0 ? .2 : -.2, x = g.x + Math.cos(g.a) * k, y = g.y - Math.sin(g.a) * k; spot(x, 1.25, y + .14, 1.1, 0xff2a18); spot(x, 1.25, y + .15, .4, 0xffb0a0); } // красные горят по очереди
    for (const [x, y, , j, g] of this.map.lights || []) { // светофоры
      if (!near(x, y)) continue; const s = signal(j, g, this.tick || 0), on = [s === 0 || s === 3, s === 1 || s === 3, s === 2];
      on.forEach((v, i) => { if (!v) return; const c = [0xff2a18, 0xffb01c, 0x2cff6a][i]; spot(x, LENS[i], y + .13, 1.1, c); spot(x, LENS[i], y + .14, .36, [0xffb0a0, 0xfff0b0, 0xc0ffd0][i]); });
    }
    for (const [x, y, a, l, st] of this.autos) { // фары, стоп-сигналы; сигналит — мигает дальним
      const C = Math.cos(a), S = Math.sin(a), h = l / 2, flash = st === 6 && t * 5 % 1 < .5, dark = this.map.kind === 'night';
      if (dark || flash) { for (const k of [-.33, .33]) spot(x + C * h - S * k, .5, y + S * h + C * k, flash ? 1.6 : 1, 0xffe9b0); if (dark) spot(x + C * (h + 1.5), 1, y + S * (h + 1.5) + .7, 3.2, 0x8a7440); } // пятно приподнято, чтобы не уходило под асфальт
      if (st !== 1) for (const k of [-.36, .36]) spot(x - C * h - S * k, .5, y - S * h + C * k, .9, 0xff2a18);
    }
    this.autos.length = 0;
    for (const c of this.trainCars) if (!c.i) { const x = c.x + c.dx * 1.9, y = c.y + c.dy * 1.9; spot(x, 1.45, y, 2, 0xffe9b0); spot(x + c.dx * 2.5, .3, y + c.dy * 2.5, 4.5, 0x8a7440); } // прожектор тепловоза
    for (const [x, y, a] of this.sirens) { // мигалка бобика: огни загораются по очереди, отсвет падает на землю рядом
      const s = Math.sin(t * 13) > 0 ? 1 : -1, on = Math.sin(t * 40) > -.4 ? 1 : .35, px = x + Math.cos(a) * .12 - Math.sin(a) * .25 * s, py = y + Math.sin(a) * .12 + Math.cos(a) * .25 * s;
      spot(px, 1.42, py, 2.6 * on, 0x3f74ff); spot(px, 1.42, py, 1 * on, 0xcfdcff); spot(x - Math.sin(a) * 1.5 * s, 1, y + Math.cos(a) * 1.5 * s, 3.2 * on, 0x1c3cc0);
    }
    this.sirens.length = 0;
    b.count = n; b.instanceMatrix.needsUpdate = b.instanceColor.needsUpdate = true;
    // ночью фонарь тусклый, пока рядом нет своих, а с ними разгорается и светит шире
    if (this.eyes.length) for (const [i, on] of this.lampOn.entries()) {
      const k = this.lampK[i], to = +on; if (k === to) continue;
      const q = this.lampK[i] = Math.abs(to - k) < .01 ? to : k + (to - k) * Math.min(1, dt * 4), o = this.lampO || (this.lampO = new THREE.Object3D()), [x, z] = this.lampAt[i];
      o.position.set(x, .05, z); o.rotation.set(-Math.PI / 2, 0, 0); o.scale.setScalar(1 + q * 1.1); o.updateMatrix(); this.lampM[0].setMatrixAt(i, o.matrix); this.lampM[0].instanceMatrix.needsUpdate = true;
      for (const m of this.lampM) { m.setColorAt(i, c.setScalar(LAMP_DIM + (1.15 - LAMP_DIM) * q)); m.instanceColor.needsUpdate = true; }
    }
    for (const i of this.badLamps) { const k = (this.eyes.length ? LAMP_DIM + (1.15 - LAMP_DIM) * this.lampK[i] : 1) * (Math.sin(i * 7 + t * .7) > .2 ? 1 : Math.sin(t * 37 + i) * Math.sin(t * 23 + i * 3) > -.1 ? .9 : .08); for (const m of this.lampM) m.setColorAt(i, c.setScalar(k)); }
    if (this.badLamps.length) for (const m of this.lampM) m.instanceColor.needsUpdate = true;
    this.haze.update(t, this.look, this.dist, this.h * this.ratio, (x, y) => this.seen(x, y));
  }
  seen(x, y) { return !this.veilOn || this.litK[Math.min(this.N - 1, Math.max(0, y | 0)) * this.N + Math.min(this.N - 1, Math.max(0, x | 0))] > .5; }
  impact(q) {
    const c = q.kind === 'card' ? CARD_COL[q.card].getHex() : q.kind === 'flask' ? 0x7fe08a : q.kind === 'orb' ? 0xffd84a : q.kind === 'bullet' ? 0xfff0b0 : 0xd06a40;
    this.puff(q.x1, .8, q.y1, q.card === 0 ? 26 : q.kind === 'orb' ? 18 : 7, q.card === 0 ? 3 : 1.5, c);
    if (q.card >= 0) this.onCard?.(q.x1, q.y1, CARDS[q.card], '#' + c.toString(16).padStart(6, '0'));
  }
  // Рисуем землю: вытоптанная трава, тропинки, асфальт с заплатками, стоянки, плитка, лужи и мусор
  paint(map, nz, R, field) {
    const { N, grid, surf, tracks, tram, rails, kind, sea, wood, water = [] } = map, roads = [...map.roads, ...(map.depots || []).map(d => d.drive)], lanes = map.links;
    const snow = kind === 'winter';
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
      lg.fillStyle = grass(nz, x, y, kind); lg.fillRect(x, y, 1, 1);
    }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lo, 0, 0, S, S);
    if (sea) { paintBeach(g, sea, N, K, 0, N, nz); dotBeach(g, sea, N, K, R); }
    if (wood) paintWood(g, wood, N, K, 0, N, nz, snow);
    cells(WOOD_SURF, (x, y) => blob(x + .5, y + .5, 1, snow ? 'rgb(140 152 160 / .14)' : 'rgb(70 72 46 / .3)')); cells(WOOD_SURF, (x, y) => { blob(x + .5, y + .5, .72, snow ? 'rgb(196 206 214 / .5)' : 'rgb(62 64 40 / .75)'); if (!snow) for (let i = 0; i < 4; i++) blob(x + R(), y + R(), .05 + R() * .07, i % 2 ? '#7a5f3c' : '#4c5a34'); }); // хвоя и мох
    for (const t of tracks) { line(t, 1.5, snow ? 'rgb(176 180 186 / .5)' : 'rgb(112 102 90 / .45)'); line(t, .9, snow ? 'rgb(160 160 162 / .7)' : 'rgb(126 116 102 / .7)'); }
    for (const p of map.ponds || []) for (const [k, c] of [[1.12, 'rgb(244 248 252 / .55)'], [1.07, '#eef4f8'], [1, '#6f7f86'], [.9, '#33505c']]) { g.fillStyle = c; g.beginPath(); for (let a = 0; a < 6.28; a += .08) { const [x, y] = shore(p, a); g.lineTo((p[0] + (x - p[0]) * k) * K, (p[1] + (y - p[1]) * k) * K); } g.fill(); } // снежный берег и дно пруда
    cells(8, (x, y) => blob(x + .5, y + .5, .8, '#5d5349')); cells(8, (x, y) => { for (let i = 0; i < 3; i++) blob(x + R(), y + R(), .08 + R() * .1, i % 2 ? '#6f6357' : '#4c433b'); });
    cells(4, (x, y) => blob(x + .5, y + .5, .78, '#958b76')); cells(4, (x, y) => { for (let i = 0; i < 4; i++) blob(x + R(), y + R(), .05, '#857b67'); });
    cells(2, (x, y) => blob(x + .5, y + .5, .72, '#7e7a73')); cells(2, (x, y, X, Y) => { g.fillStyle = (x + y) % 2 ? '#84817a' : '#8f8c85'; g.fillRect(X + 1, Y + 1, K - 2, K - 2); });
    cells(3, (x, y, X, Y) => { g.fillStyle = '#544538'; g.fillRect(X - 1, Y - 1, K + 2, K + 2); for (let i = 0; i < 3; i++) { g.fillStyle = '#43372d'; g.fillRect(X, Y + 3 + i * K / 3, K, 3); blob(x + .25 + R() * .1, y + .2 + i * .33, .11, '#65704a'); blob(x + .75 + R() * .1, y + .2 + i * .33, .11, '#737048'); } });
    // поле стадиона: полосы скошенной травы
    cells(11, (x, y, X, Y) => { g.fillStyle = x >> 1 & 1 ? '#4f6a42' : '#58744a'; g.fillRect(X - .5, Y - .5, K + 1, K + 1); });
    cells(11, (x, y) => { for (let i = 0; i < 5; i++) blob(x + R(), y + R(), .06, i % 2 ? '#64804f' : '#4a603e'); });
    for (const l of rails || []) { line(l, 3, 'rgb(107 100 92 / .5)'); line(l, 2.3, '#6b645c'); if (snow) line(l, 3, 'rgb(232 238 244 / .5)'); }
    for (const [w, c] of snow ? [[1.1, 'rgb(244 248 252 / .55)'], [.75, '#eef4f8'], [-.1, '#33505c']] : [[.75, 'rgb(112 104 86 / .5)'], [.45, '#6b6355']]) for (const l of water) for (let i = 1; i < l.length; i++) for (const k of [0, .5]) { const [x, y, r] = l[i - 1], q = l[i]; blob(x + (q[0] - x) * k, y + (q[1] - y) * k, r + (q[2] - r) * k + w, c); } // сырая земля вдоль берега, зимой снег и тёмное дно
    const ring = tram && [...tram.pts, ...tram.pts.slice(0, 2)];
    if (ring) { line(ring, 2.7, 'rgb(92 84 76 / .45)'); line(ring, 2, '#665f57'); if (snow) line(ring, 2.7, 'rgb(232 238 244 / .4)'); } // земля под насыпью, щебень, шпалы и рельсы рисует roads.js
    // тротуар у жилых домов: бордюр, старый асфальт со швами и заплатками
    cells(WALK_SURF, (x, y, X, Y) => { g.fillStyle = '#a8a6a0'; g.fillRect(X - 3, Y - 3, K + 6, K + 6); });
    cells(WALK_SURF, (x, y, X, Y) => { g.fillStyle = grey(110 + nz(x / 2 + 5, y / 2) * 16 | 0); g.fillRect(X - .5, Y - .5, K + 1, K + 1); });
    cells(WALK_SURF, (x, y, X, Y) => { g.fillStyle = 'rgb(78 78 80 / .5)'; if (sf(x - 1, y) === WALK_SURF && x % 2) g.fillRect(X - .5, Y, 1, K); if (sf(x, y - 1) === WALK_SURF && y % 2) g.fillRect(X, Y - .5, K, 1); if (R() < .14) { g.fillStyle = 'rgb(84 85 88 / .7)'; g.fillRect(X + R() * K * .4, Y + R() * K * .4, K * (.3 + R() * .3), K * (.25 + R() * .3)); } });
    // асфальт: сначала обочины, потом полотно; бордюры, разметку и зерно рисует roads.js
    const flat = [1, 5, 6];
    for (const s of flat) cells(s, (x, y, X, Y) => { g.fillStyle = '#9a9893'; g.fillRect(X - 3, Y - 3, K + 6, K + 6); });
    for (const r of roads) line(r, 4.7, 'rgb(98 91 82 / .6)');
    for (const r of lanes) line(r, LINK * 2 + .8, 'rgb(98 91 82 / .6)');
    for (const s of flat) cells(s, (x, y, X, Y) => { g.fillStyle = grey(88); g.fillRect(X - .5, Y - .5, K + 1, K + 1); });
    for (const r of roads) line(r, 4, '#5a5b5f');
    for (const r of lanes) line(r, LINK * 2 + .2, '#5a5b5f');
    const round = (a, b, r) => { for (let y = b - r; y < b + r; y += .06) for (let x = a - r; x < a + r; x += .06) if (field.edge(x, y) < .1) { g.fillStyle = '#5a5b5f'; g.fillRect(x * K, y * K, 2.5, 2.5); } }; // скруглённые углы
    for (const c of map.crosses || []) round(...c, 5); for (const l of [...lanes, ...(map.depots || []).map(d => d.drive)]) round(...l.at(-1), 4.5);
    const onRoad = (x, y) => sf(x | 0, y | 0) === 9;
    for (const r of roads) for (const [x, y] of r) { // пятна и заплатки
      const px = x + (R() - .5) * 2.8, py = y + (R() - .5) * 2.8; if (!onRoad(px, py)) continue;
      const q = R();
      if (q < .3) { g.globalAlpha = .22; blob(px, py, .3 + R() * .5, R() < .5 ? '#6d6e71' : '#48494d'); g.globalAlpha = 1; }
      else if (q < .38) { g.fillStyle = '#46474b'; g.save(); g.translate(px * K, py * K); g.rotate(R() * .4); g.fillRect(-.45 * K, -.3 * K, (.6 + R() * .6) * K, (.4 + R() * .4) * K); g.restore(); }
    }
    cells(5, (x, y, X, Y) => { g.fillStyle = '#b5b3aa'; g.fillRect(X - 1, Y, 2, K); });
    cells(6, (x, y, X, Y) => { g.fillStyle = '#b5b3aa'; g.fillRect(X, Y - 1, K, 2); });
    cells(7, (x, y, X, Y) => { g.fillStyle = '#6f6d69'; g.fillRect(X - 2, Y - 2, K + 4, K + 4); });
    cells(7, (x, y, X, Y) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { g.fillStyle = grey(124 + R() * 16 | 0); g.fillRect(X + i * K / 2 + .8, Y + j * K / 2 + .8, K / 2 - 1.6, K / 2 - 1.6); } });
    if (snow) { // на асфальте снежная каша, по краям сугробы
      const M2 = N * 3, sl = document.createElement('canvas'); sl.width = sl.height = M2; const q2 = sl.getContext('2d'), im = q2.createImageData(M2, M2); // рисуем мелко и растягиваем: края мягкие
      for (let y = 0; y < M2; y++) for (let x = 0; x < M2; x++) { const s = sf(x / 3 | 0, y / 3 | 0); const soft = [2, 3, 4, 7, 8, 11, WALK_SURF].includes(s); if (s === 9 || soft || flat.includes(s) || field.edge(x / 3, y / 3) < 0) im.data.set([232, 238, 244, Math.min(235, Math.max(0, nz(x / 5 + 30, y / 5) * .7 + nz(x / 1.7, y / 1.7 + 50) * .5 - (soft ? .1 : .42)) * 230)], (y * M2 + x) * 4); }
      q2.putImageData(im, 0, 0); g.drawImage(sl, 0, 0, S, S);
      for (const q of roads) for (const w of [-2.05, 2.05]) for (let i = 1; i < q.length; i++) { const [x, y] = q[i], dx = x - q[i - 1][0], dy = y - q[i - 1][1], L = Math.hypot(dx, dy) || 1, a = x - dy / L * w, b = y + dx / L * w; if (sf(a | 0, b | 0) === 7) continue; g.globalAlpha = .16; for (let k = 0; k < 7; k++) blob(a + (R() - .5) * .9, b + (R() - .5) * .9, .08 + R() * .3, '#eef3f8'); }
      g.globalAlpha = 1;
    }
    // лужи, люки, окурки и бумажки
    for (let i = 0; i < 70; i++) {
      const x = 2 + R() * (N - 4), y = 2 + R() * (N - 4); if (grid[(y | 0) * N + (x | 0)] === 1 || [10, 12, 14].includes(sf(x | 0, y | 0))) continue;
      const w = .3 + R() * .6, l = Array.from({ length: 4 }, () => [x + (R() - .5) * w * 1.7, y + (R() - .5) * w * 1.1, w * (.4 + R() * .5)]);
      for (const [a, b, r] of l) blob(a, b, r + .13, 'rgb(62 57 52 / .3)');
      for (const [a, b, r] of l) blob(a, b, r, snow ? '#a9bccb' : '#666e74');
      for (const [a, b, r] of l) blob(a - r * .1, b - r * .15, r * .55, snow ? '#c4d4e0' : '#79828a');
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
  paintOut({ N, roads, rails, kind, sea, wood }, nz, R, X) {
    const S = 2048, W = N + X * 2, K = S / W, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const M = W * 2, lo = document.createElement('canvas'); lo.width = lo.height = M; const lg = lo.getContext('2d');
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { lg.fillStyle = grass(nz, x - X * 2, y - X * 2, kind); lg.fillRect(x, y, 1, 1); }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lo, 0, 0, S, S);
    if (sea) paintBeach(g, sea, N, K, X, W, nz);
    if (wood) paintWood(g, wood, N, K, X, W, nz, kind === 'winter');
    // дороги и рельсы продолжаются за воротами
    g.lineCap = 'butt';
    for (const [a, b] of rails || []) { const h = a[1] === b[1]; g.fillStyle = '#6b645c'; if (h) g.fillRect(0, (a[1] + X - 1.1) * K, S, 2.2 * K); else g.fillRect((a[0] + X - 1.1) * K, 0, 2.2 * K, S); }
    for (const [w, c] of [[4.7, 'rgb(98 91 82 / .6)'], [4, '#5a5b5f']]) for (const r of roads) for (const [p, q] of [[r[0], r[3]], [r.at(-1), r.at(-4)]]) {
      if (Math.min(p[0], p[1], N - p[0], N - p[1]) > 0) continue; // этот конец внутри посёлка
      const L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, dx = (p[0] - q[0]) / L, dy = (p[1] - q[1]) / L;
      g.strokeStyle = c; g.lineWidth = w * K; g.beginPath(); g.moveTo((q[0] - dx * 4 + X) * K, (q[1] - dy * 4 + X) * K); g.lineTo((p[0] + dx * X + X) * K, (p[1] + dy * X + X) * K); g.stroke();
    }
    for (let i = 0; i < (kind === 'winter' ? 300 : 2600); i++) { g.fillStyle = ['#5d5349', '#55593f', '#777262'][i % 3]; g.globalAlpha = .35; g.beginPath(); g.arc(R() * S, R() * S, (.08 + R() * .3) * K, 0, 7); g.fill(); }
    g.globalAlpha = 1; return cv;
  }
  // Флажки точек сбора: у выделенных зданий с общей точкой флажок один
  rallyAt(pts) {
    const at = [...new Map(pts.map(p => [p.join(), p])).values()];
    while (this.flags.length < at.length) { const f = this.flag.clone(); this.flags.push(f); this.flag.parent.add(f); }
    this.flags.forEach((f, i) => { f.visible = i < at.length; if (f.visible) f.position.set(at[i][0], 0, at[i][1]); });
  }
  mark(x, z, color) {
    const m = this.marks.find(q => !q.visible) || this.marks[0];
    m.position.set(x, .06, z); m.material.color.set(color); m.userData.t = 0; m.visible = true;
  }

  // --- камера и выбор мышью ---
  moveCam(x, z) { // в сторону моря камера уходит дальше, чтобы были видны пирс и буйки, в сторону леса тоже, но меньше
    const s = this.map?.sea?.side, more = 7, w = this.map?.wood?.side, m = 4;
    this.look.x = Math.min(this.N - 6 + (s === 'r') * more + (w === 'r') * m, Math.max(6 - (s === 'l') * more - (w === 'l') * m, x)); this.look.z = Math.min(this.N - 4, Math.max(5 - (s === 't') * more - (w === 't') * m, z));
  }
  zoom(k) { this.dist = Math.min(58, Math.max(15, this.dist * k)); }
  placeCam() {
    const a = .95, d = this.dist;
    this.cam.position.set(this.look.x, Math.sin(a) * d, this.look.z + Math.cos(a) * d);
    this.cam.lookAt(this.look.x, 0, this.look.z); if (this.quake > 0) { this.cam.position.x += Math.sin(this.quake * 70) * this.quake * .3; this.cam.position.y += Math.cos(this.quake * 90) * this.quake * .3; } this.cam.updateMatrixWorld(); // лёд проломился — всё вздрагивает
  }
  ground(sx, sy, h = 0) {
    this.ray.setFromCamera({ x: sx / this.w * 2 - 1, y: 1 - sy / this.h * 2 }, this.cam);
    const { origin: o, direction: d } = this.ray.ray, t = (h - o.y) / d.y;
    return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
  }
  screen(x, y, z) { const v = this.v.set(x, y, z).project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h }; }
  sees(x, y) { const p = this.screen(x, .5, y); return p.x > 0 && p.y > 0 && p.x < this.w && p.y < this.h; } // место на экране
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
  // friend(o) — я или союзник: видят они одно и то же
  veil(on, ents, friend, dt) {
    const first = !FOG.veilOn.value; FOG.veilOn.value = on ? 1 : 0;
    if (on && first || (this.litAt -= dt) <= 0) {
      this.litAt = .15; const own = ents.filter(e => friend(e.o) && !(e.kind === 'building' && e.prog < 100));
      this.eyes.forEach((l, i) => { this.lampOn[i] = awake(l, own); });
      if (on) look(this.map, this.lit, own, this.eyes);
    }
    if (!on) return;
    const px = FOG.tVeil.value.image.data, k = first ? 1 : Math.min(1, dt * 5);
    for (let i = 0; i < this.lit.length; i++) px[i * 4] = (this.litK[i] += (this.lit[i] - this.litK[i]) * k) * 255;
    FOG.tVeil.value.needsUpdate = true;
  }
  get veilOn() { return FOG.veilOn.value > 0; }

  // --- кадр ---
  draw(ents, sel, dt, now, me, friend) {
    const B = this.b, t = now / 1000;
    for (const k in B) B[k].begin();
    let rn = 0, dn = 0, hn = 0; const d = this.v2 || (this.v2 = new THREE.Object3D()), col = this.c || (this.c = new THREE.Color());
    const face = -.95; // полоски смотрят в камеру
    const life = (x, y, z, k, w, o) => {
      if (hn >= 420) return;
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
        const stun = e.fx & FX.stun, sp = DEF[e.type].speed * (e.type === 'ded' ? 1.3 : 1) * (e.fx & FX.limp ? .5 : 1) * (e.fx & FX.slow ? .6 : 1) * (e.fx & FX.rush ? 1.25 : 1) * (e.fx & FX.stroll ? .5 : 1);
        if (p.q !== e.seq) { p.q = e.seq; p.s = 0; }
        p.s += dt / .55; p.i = e.st || p.s < 1 ? 0 : p.i + dt;
        p.w += ((e.st === 1 ? 1 : 0) - p.w) * Math.min(1, dt * 12); p.k += ((e.st === 2 || e.st === 3 ? 1 : 0) - p.k) * Math.min(1, dt * 10);
        p.ph += dt * (e.st === 1 ? sp * 3.7 : 7);
        let da = e.a - p.a; da = Math.atan2(Math.sin(da), Math.cos(da)); p.a += da * Math.min(1, dt * 14);
        const ry = Math.PI / 2 - p.a; let q = pose(e.type, p.ph, stun ? .01 : p.i, p.w, p.k, p.s);
        if (e.st === 5) q = phone(q, t); else if (e.fx & FX.limp) { q[4] += .3; q[5] += Math.sin(p.ph) * .16; } // звонит или хромает
        if (e.type === 'bobik') this.sirens.push([e.x, e.y, p.a]); else if (AUTO_COL[e.type]) this.autos.push([e.x, e.y, p.a, DEF[e.type].len, e.st]);
        if (stun) q[5] += Math.sin(t * 14) * .16;
        if (e.fx & FX.charm) q[6] += t * 5 % 6.283;
        const ghost = e.fx & FX.ghost && e.o === me; // свои иллюзии чуть парят
        B[e.type].add(e.x, ghost ? .15 + Math.sin(t * 4) * .08 : 0, e.y, ry, UNIT_SCALE, tint(e), q);
        if (dn < 420 && !AUTO_COL[e.type]) { d.position.set(e.x, .035, e.y); const ds = e.type === 'ded' ? 2.6 : e.type === 'bobik' ? 3 : e.type === 'goth_ranged' ? 1.7 : 1.25; d.scale.set(ds, 1, ds); d.updateMatrix(); this.discs.setMatrixAt(dn, d.matrix); this.discs.setColorAt(dn, TEAM[e.o]); dn++; }
        if (e.carry) B[DEF[e.type].f + '_carry'].add(e.x - Math.cos(p.a) * .36, .78, e.y - Math.sin(p.a) * .36, ry, 1.15, null, null, 1.15, 0, Math.sin(p.ph) * .12 * p.w);
        let sn = 0; for (const k in ST) if (e.fx & FX[k]) { const h = 1.75 + sn * .2; sn++; for (let i = 0; i < 3; i++) B.spark.add(e.x + Math.cos(t * 5 + i * 2.1) * .32, h, e.y + Math.sin(t * 5 + i * 2.1) * .32, t * 3, 1, col.set(ST[k])); }
        const m = DEF[e.type].hp; if (e.hp < m || sel.has(e.id)) life(e.x, 2.0, e.y, e.hp / m, .8);
        if (e.st === 3 && Math.random() < dt * 3) this.puff(e.x + Math.cos(e.a) * .6, .3, e.y + Math.sin(e.a) * .6, 2);
        if (e.st === 1 && Math.random() < dt * (e.fx & FX.rush ? 5 : 1)) this.puff(e.x, .05, e.y, 1, .4);
      } else {
        const cx = e.x + e.s / 2, cy = e.y + e.s / 2;
        if (e.type === 'dump') { const k = .45 + .55 * Math.min(1, e.amount / 1500); B.dump.add(cx, 0, cy, e.id, 1, null, null, k * (1 + hop(e.id))); }
        else {
          const k = e.prog / 100, busy = e.q.length ? Math.sin(t * 6) * .012 : 0, H = 3.6, m = DEF[e.type].hp, whole = builtHp(e.type, k); // whole — сколько здоровья у целого здания на этом шаге стройки
          B[e.type].add(cx, -(1 - k) * H, cy, 0, 1 - busy * .4, TEAM[e.o], null, 1 + busy + hop(e.id));
          if (raided(e, now) && blinkOn(now) && rn < 160) { d.rotation.set(0, 0, 0); d.position.set(cx, .09, cy); d.scale.set(e.s * .8, 1, e.s * .8); d.updateMatrix(); this.rings.setMatrixAt(rn, d.matrix); this.rings.setColorAt(rn, col.set(0xff2f2f)); rn++; }
          if (k < 1) B.scaffold.add(cx, 0, cy, 0, e.s, null, null, 1.2);
          if (e.hp < whole || sel.has(e.id)) life(cx, 3.4, cy, e.hp / m, 2);
          if (e.hp < whole * .5 && Math.random() < dt * 5) this.puff(cx + Math.random() * 1.6 - .8, 1.6, cy + Math.random() - .5, 1, .5, Math.random() < .4 ? 0xff8a2c : 0x55505a);
        }
      }
      if (sel.has(e.id) && rn < 160) {
        const big = e.s ? e.s * .68 : .55;
        d.position.set(e.s ? e.x + e.s / 2 : e.x, .07, e.s ? e.y + e.s / 2 : e.y); d.scale.set(big, 1, big); d.updateMatrix();
        this.rings.setMatrixAt(rn, d.matrix); this.rings.setColorAt(rn, col.set(e.o === me ? 0xd8ff5a : e.o === NONE ? 0xffe27a : friend(e.o) ? 0x5ff0ff : 0xff6a5a)); rn++;
      }
    }
    // трамваи: у каждого вагона две тележки на рельсах
    this.tramCars.length = 0; this.tramS = null;
    if (this.tramAt && this.tramPts) {
      const [a, b, k] = this.tramAt, L = this.tramL, p = this.tramPts, n = p.length, df = b - a, s = this.tramS = a + (df < -L / 2 ? df + L : df) * k;
      const pos = q => { const f = ((q % L + L) % L) / L * n, i = Math.floor(f) % n, j = (i + 1) % n, w = f - Math.floor(f); return [p[i][0] + (p[j][0] - p[i][0]) * w, p[i][1] + (p[j][1] - p[i][1]) * w]; };
      for (const o of this.map.tram.n > 1 ? [0, L / 2] : [0]) for (const c of [1.7, 5.4]) {
        const f = pos(s + o - c + 1.05), r = pos(s + o - c - 1.05), dx = f[0] - r[0], dy = f[1] - r[1], l = Math.hypot(dx, dy) || 1, car = { x: (f[0] + r[0]) / 2, y: (f[1] + r[1]) / 2, dx: dx / l, dy: dy / l };
        this.tramCars.push(car); B.tram.add(car.x, 0, car.y, -Math.atan2(dy, dx), 1);
      }
    }
    // поезд: тепловоз впереди, за ним вагоны
    this.trainCars.length = 0; const speed = trainOf(this.map.kind).speed;
    this.trainAt?.forEach((q, line) => {
      const l = this.tracks[line]; if (!q || !l) return; q.speed = speed;
      for (let i = 0; i <= q.n; i++) {
        const a = place(q, this.N, 2 + i * 4); if (i && (a < -60 || a > this.N + 60)) continue; // товарняк длиннее карты: хвост в дымке не рисуем
        const x = l.h ? a : l.q, y = l.h ? l.q : a, dx = l.h ? q.dir : 0, dy = l.h ? 0 : q.dir; this.trainCars.push({ x, y, dx, dy, i, line });
        B[i ? 'wagon' : 'loco'].add(x, .02 + Math.abs(Math.sin(q.s * 1.6 + i)) * .025, y, -Math.atan2(dy, dx), 1, i ? this.wagonCol[(i * 7 + q.n) % this.wagonCol.length] : null);
        if (!i && Math.random() < dt * 14) this.puff(x + dx, 2.1, y + dy, 1, .5, 0x55525a);
      }
    });
    // шлагбаумы: сначала загораются фонари, потом опускается стрела
    for (const g of this.gates) {
      const q = this.trainAt?.[g.line], l = this.tracks[g.line], shut = nearing(q, this.N, l.h ? g.x : g.y); g.on = shut ? g.on + dt : 0;
      g.up = Math.min(1, Math.max(0, g.up + (g.on > TRAIN.lower ? -dt : dt) / 2)); const f = g.up * g.up * (3 - 2 * g.up) * 1.36, C = Math.cos(f), S = Math.sin(f);
      for (let r = .25, i = 0; r < g.len; r += .5, i++) B.arm.add(g.x + Math.cos(g.a) * r * C, .85 + r * S, g.y - Math.sin(g.a) * r * C, g.a, 1, col.set(i % 2 ? 0xf4f1ea : 0xd8262e), null, 1, 0, f);
    }
    // павшие: боец падает, дом оседает
    this.ice?.update(this.iceNow, t, dt, (x, y, z, n, sp, c) => this.puff(x, y, z, n, sp, c));
    for (const q of this.dead) if (!q.s && !q.wet && this.ice?.open(q.x, q.y)) { q.wet = true; q.t = 0; this.puff(q.x, .1, q.y, 6, 1.5, 0xcfe6f0); }
    this.dead = this.dead.filter(q => (q.t += dt) < (q.wet ? 3.2 : 1.4));
    for (const q of this.dead) {
      const k = Math.min(1, q.t / .45), sink = Math.max(0, q.t - .8);
      if (q.wet) { // тонет: барахтается по грудь в воде и уходит под лёд
        const car = q.type === 'bobik', w = Math.sin(q.t * 15 + q.x * 9), deep = car ? .25 + q.t * .7 : .62 + Math.max(0, q.t - 1.8) * 1.2 + Math.sin(q.t * 6) * .07;
        B[q.type].add(q.x, -deep, q.y, Math.PI / 2 - q.a + (car ? 0 : w * .15), UNIT_SCALE, TEAM[q.o], [w * .5, -w * .5, -2.7 + w * .5, -2.7 - w * .5, 0, 0, 0, 0, 0], UNIT_SCALE, car ? q.t * .25 : 0); if (Math.random() < dt * 14) this.puff(q.x, -.05, q.y, 2, .9, 0xcfe6f0);
      } else if (q.s) { B[q.type].add(q.x + q.s / 2 + Math.sin(q.t * 50) * .04, -q.t * 2.6, q.y + q.s / 2, 0, 1, TEAM[q.o]); if (Math.random() < .5) this.puff(q.x + Math.random() * q.s, .4, q.y + Math.random() * q.s, 2, 2); }
      else B[q.type].add(q.x, .12 * k - sink * .8, q.y, Math.PI / 2 - q.a, UNIT_SCALE, tint(q), [-.3, .3, -2 * k, -1.6 * k, 0, 0, 0, 0, -.3], UNIT_SCALE, -k * k * 1.5);
    }
    // летящие кирпичи, бутылки и карты
    this.shots = this.shots.filter(q => (q.t += dt) < q.d || (this.impact(q), false));
    for (const q of this.shots) {
      const g = q.to && this.live?.get(q.to); if (g && !g.s) { q.x1 = g.x; q.y1 = g.y; }
      const k = q.t / q.d; if (k < 0) continue;
      const x = q.x0 + (q.x1 - q.x0) * k, y = q.y0 + (q.y1 - q.y0) * k, h = 1 + Math.sin(k * Math.PI) * (q.kind === 'bullet' ? 0 : q.kind === 'card' || q.kind === 'orb' ? .4 : 1.5);
      B[q.kind].add(x, h, y, q.kind === 'card' ? t * 16 : q.kind === 'bullet' ? Math.atan2(q.x1 - q.x0, q.y1 - q.y0) : q.r, 1.2, q.card >= 0 ? CARD_COL[q.card] : null, null, 1.2, q.kind === 'card' ? .3 : q.kind === 'bullet' ? 0 : t * 13);
      if (q.kind === 'orb') this.puff(x, h, y, 1, .25, 0xffe27a);
      if (q.kind === 'card' && Math.random() < .5) this.puff(x, h, y, 1, .2, CARD_COL[q.card].getHex());
    }
    // огненный дождь: на земле сжимается круг, в него сверху и наискосок летит камень
    this.sky = this.sky.filter(q => (q.t += dt) < q.d || (this.puff(q.x, .3, q.y, 16, 3, 0xff8a2c), this.puff(q.x, .3, q.y, 8, 1.6, 0x5a4a42), false));
    for (const q of this.sky) {
      const k = q.t / q.d, h = (1 - k) * 15; ring(q.x, q.y, STORM.splash, 0xff3a1e); ring(q.x, q.y, STORM.splash * (1 - k), 0xffb02e);
      const x = q.x - h * .35, z = q.y - h * .2; B.meteor.add(x, h + .2, z, q.r, 1.3, null, null, 1.3, t * 9); this.puff(x, h + .3, z, 1, .5, Math.random() < .6 ? 0xff9a2c : 0xffd25a);
    }
    for (const [m, n] of [[this.rings, rn], [this.pulse, pn], [this.discs, dn], [this.hpB, hn], [this.hpF, hn]]) { m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
    for (const k in B) B[k].end();

    for (const m of this.marks) if (m.visible) { const q = m.userData.t += dt * 2.6; if (q >= 1) m.visible = false; const s = .9 - q * .6; m.scale.set(s, 1, s); m.material.opacity = 1 - q; }
    const u = this.dust;
    for (let i = 0; i < this.dustN; i++) if (u.l[i] > 0) { u.l[i] -= dt; for (let k = 0; k < 3; k++) u.p[i * 3 + k] += u.v[i * 3 + k] * dt; u.v[i * 3 + 1] -= dt * 1.5; if (u.l[i] <= 0) u.p[i * 3 + 1] = -50; }
    u.o.geometry.attributes.position.needsUpdate = u.o.geometry.attributes.color.needsUpdate = true;
    if (this.water) this.water.position.y = -.2 + Math.sin(t * 1.1) * .03;
    this.sea?.move(t);

    this.quake = Math.max(0, this.quake - dt); this.ambience(dt, t);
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
