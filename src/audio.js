// Звук: голоса, шумы и музыка. У каждого игрока свой, на симуляцию и сеть не влияет. Что и откуда играть, говорит sounds.js.
// Короткие звуки лежат пачками (системные, шумы, фракция, местные) и качаются в фоне, музыка — отдельными файлами, по одной песне вперёд.
import { DEF, FX, TYPES, WORDS } from './defs.js';
import { SOUNDS } from './sounds.js';

const WEB = 'https://sankovskij.github.io/dve-dyuny/sound/'; // игру открыли файлом с диска — звук берём с сайта
const BASE = /^https?:$/.test(location.protocol) ? 'sound/' : WEB;
const TINY = 'T2dnUwACAAAAAAAAAABTMGO/AAAAAABM7CMBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAFMwY78BAAAATD90fwE+T3B1c1RhZ3MNAAAATGF2ZjYwLjE2LjEwMAEAAAAdAAAAZW5jb2Rlcj1MYXZjNjAuMzEuMTAyIGxpYm9wdXNPZ2dTAAT4BAAAAAAAAFMwY78CAAAAJ3gKmgIHBggL5jsjq2AICKyzDsY='; // пустой opus: проверяем, понимает ли его браузер, иначе берём mp3
const MUSIC = .5, FADE = 1.5; // музыка вдвое тише голосов при одинаковых ползунках; секунд на затухание
const MAX = 10; // звуков одновременно
// Чтобы драка не превращалась в кашу: сколько ударов и бросков звучит разом, сколько из них одинаковых, секунд между любыми двумя и между одинаковыми
const BRAWL = { all: 3, same: 1, gap: .13, again: .3 }, DUCK = .45; // DUCK — насколько тише шумы, пока кто-то говорит
const FIGHT = new Set(['bat', 'bottle', 'punch', 'brick', 'throw', 'card', 'magic', 'shot', 'fall'].map(k => 'fx.' + k));
// Уведомления игры, у которых есть системный голос
const SAY = [[/^На вас напали/, 'alarm'], [/^На районе появился дошик/, 'bonus'], [/^Дошик ваш/, 'bonus_mine'], [/^Дошик достался/, 'bonus_lost'], [/^Гадалка/, 'thief'],
  [/^Подмога разбита|^(Трамвай|Поезд) снёс/, 'squad_beaten'], [/переехал трамвай/, 'tram'], [/выбывает|сдаётся/, 'out'], [/^Здесь строить нельзя|нет места/, 'no_place'], [/^Построек уже|^Очередь заполнена|^Больше .* нельзя/, 'limit'], [/не может дойти|^Некуда нести/, 'stuck']];
const HIT = { gop_melee: 'bat', alco_melee: 'bottle', pal2: 'bottle' }, THROW = { goth_ranged: 'card', swat: 'shot', lesnik: 'shot' }, LAND = { gop_ranged: 'brick', alco_ranged: 'bottle', goth_ranged: 'magic' };
const HORN = { ahead: 17, side: 1.6, gap: 6 }; // за сколько клеток до человека звонит трамвай (едет 6 клеток в секунду), как далеко человек от рельсов, секунд между звонками
const pickOne = (l, last) => l.length < 2 ? l[0] : (l = l.filter(x => x !== last))[Math.random() * l.length | 0];

export class Sound {
  constructor() {
    this.set = { sfx: .8, music: .6 };
    try { const s = JSON.parse(localStorage.sound); for (const k of ['sfx', 'music']) if (s[k] >= 0 && s[k] <= 1) this.set[k] = s[k]; } catch {}
    this.bytes = {}; this.bufs = new Map(); this.last = {}; this.at = {}; this.live = new Set(); this.loops = {}; this.queue = []; this.seen = null; this.where = 'menu'; this.fac = null; this.music = new Music(this);
    const go = () => this.unlock(); // касание браузер засчитывает, только когда палец отпустили
    for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, go, { capture: true });
  }
  get empty() { return !Object.keys(SOUNDS.list).length && !SOUNDS.music.play.length && !SOUNDS.music.menu.length; }
  // Браузер разрешает звук только после первого щелчка или клавиши
  unlock() {
    if (!this.ctx) {
      if (this.empty) return; const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      this.ctx = new C(); this.out = this.ctx.createGain(); this.fx = this.ctx.createGain(); this.fx.connect(this.out);
      const e = this.end = this.ctx.createDynamicsCompressor(); e.threshold.value = -9; e.knee.value = 4; e.ratio.value = 14; e.attack.value = .003; e.release.value = .18; this.out.connect(e); e.connect(this.ctx.destination); // не даёт сумме звуков хрипеть
      this.music.ready = true; this.apply(); this.load();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume(); this.music.kick();
  }
  change(d) { Object.assign(this.set, d); try { localStorage.sound = JSON.stringify(this.set); } catch {} this.apply(); }
  apply() { if (this.ctx) this.out.gain.setTargetAtTime(this.set.sfx ** 2, this.ctx.currentTime, .03); this.music.level(); }
  hush() { for (const s of [...this.live]) if (!s.sys) s.stop(); for (const k in this.loops) this.loop(k, null); this.rumble(0); }

  // --- загрузка: системные, шумы, своя фракция, местные; одна пачка за раз ---
  async load() {
    if (this.loading || !this.ctx) return; this.loading = true;
    try {
      if (this.ext === undefined) { const u = Uint8Array.from(atob(TINY), c => c.charCodeAt(0)); try { await this.ctx.decodeAudioData(u.buffer); this.ext = 'opus'; } catch { this.ext = 'mp3'; } }
      for (let p; (p = ['sys', 'fx', this.fac, 'local'].find(k => k && SOUNDS.packs[k] && !(k in this.bytes)));) {
        this.bytes[p] = null; for (let i = 0; i < 3 && !this.bytes[p]; i++) try { const r = await fetch(`${BASE}${SOUNDS.packs[p]}.${this.ext}`); if (!r.ok) throw r.status; this.bytes[p] = await r.arrayBuffer(); } catch { await new Promise(f => setTimeout(f, 1500 * (i + 1))); }
      }
    } finally { this.loading = false; }
  }
  async buf(v) { // распаковываем при первом проигрывании
    if (this.bufs.has(v)) return this.bufs.get(v);
    const b = this.bytes[v[0]]; if (!b) return null; const [o, n] = this.ext === 'opus' ? [v[1], v[2]] : [v[3], v[4]];
    const p = this.ctx.decodeAudioData(b.slice(o, o + n)).catch(() => null); this.bufs.set(v, p); return p;
  }
  has(id) { return !!SOUNDS.list[id]; }
  // Кто-то говорит: шумы и музыка тише
  duck() { const v = [...this.live].some(s => !s.fx); if (v === !!this.ducked) return; this.ducked = v; this.fx.gain.setTargetAtTime(v ? DUCK : 1, this.ctx.currentTime, v ? .04 : .25); this.music.level(); }
  crowded(id, now) { if (now - (this.hitAt ?? -9) < BRAWL.gap) return true; let n = 0, m = 0; for (const s of this.live) if (FIGHT.has(s.id)) { n++; if (s.id === id) m++; } return n >= BRAWL.all || m >= BRAWL.same; }

  // --- проиграть ---
  // o: x, y — место на карте (дальше от камеры тише), vol, gap — не чаще, чем раз в столько секунд, text — запись именно этой реплики
  play(id, o = {}) {
    const sys = id.startsWith('sys.'), l = SOUNDS.list[id]; if (!l || !this.ctx || this.ctx.state !== 'running' || !this.set.sfx) return null;
    const now = this.ctx.currentTime, fight = FIGHT.has(id); if (now - (this.at[id] ?? -99) < (o.gap ?? (fight ? BRAWL.again : .07)) || fight && this.crowded(id, now)) return null;
    const pos = o.x === undefined ? { v: 1, p: 0 } : this.spot(o.x, o.y); if (pos.v < .03 || !sys && this.live.size >= MAX) return null;
    const v = o.text ? l.find(q => q[6] === o.text) : pickOne(l, this.last[id]); if (!v || !this.bytes[v[0]]) return null;
    this.at[id] = now; this.last[id] = v; if (fight) this.hitAt = now;
    const s = { sys, id, fx: id.startsWith('fx.'), loop: !!(o.loop && v[5]), stop: () => { s.dead = true; this.live.delete(s); this.duck(); if (s.n) { s.g.gain.setTargetAtTime(0, this.ctx.currentTime, .03); try { s.n.stop(this.ctx.currentTime + .15); } catch {} } o.end?.(); o.end = null; } };
    this.live.add(s); this.duck(); const bus = s.fx ? this.fx : this.out;
    this.buf(v).then(b => {
      if (s.dead) return; if (!b) return s.stop();
      const n = s.n = this.ctx.createBufferSource(), g = s.g = this.ctx.createGain(); n.buffer = b; n.loop = s.loop; g.gain.value = pos.v * (o.vol ?? 1); n.connect(g);
      if (this.ctx.createStereoPanner) { s.p = this.ctx.createStereoPanner(); s.p.pan.value = pos.p; g.connect(s.p); s.p.connect(bus); } else g.connect(bus);
      n.onended = () => { this.live.delete(s); this.duck(); o.end?.(); o.end = null; }; n.start();
    });
    return s;
  }
  spot(x, y) { const c = this.cam || { x, z: y, d: 30 }, dx = x - c.x, d = Math.hypot(dx, y - c.z) / c.d; return { v: Math.max(0, 1 - d / 1.25) ** 1.4, p: Math.max(-.8, Math.min(.8, dx / c.d)) }; }
  // Два голоса разом не звучат никогда: ответ на приказ обрывает прежний ответ, крики и системный голос ждут или пропускаются.
  // Свой человек отвечает на щелчок или приказ: новый ответ перебивает прошлый
  reply(role, gap = .25) {
    const id = `${this.fac}.${role}`; if (!this.has(id) || this.voice || this.ctx?.currentTime - this.said < gap) return; const s = this.play(id, { gap, end: () => this.after() }); if (!s) return;
    const old = this.talk; this.talk = s; old?.stop(); this.hushLocal(); this.said = this.ctx.currentTime;
  }
  // Крик своих сам по себе: не перебивает ответ и не частит
  shout(role, gap) {
    if (!this.ctx || this.ctx.currentTime - (this.cried ?? -9) < 2.5 || this.voice || this.live.has(this.talk)) return; const s = this.play(`${this.fac}.${role}`, { gap, end: () => this.after() }); if (s) { this.cried = this.ctx.currentTime; this.talk = s; this.hushLocal(); }
  }
  hushLocal() { for (const s of [...this.live]) if (s.id.startsWith('local.')) s.stop(); }
  after() { setTimeout(() => this.nextSys(), 150); }
  // Системный голос: по одному, остальные ждут, устаревшие пропускаем
  sys(k) { const id = 'sys.' + k; if (!this.has(id) || !this.ctx || this.queue.some(q => q.id === id)) return; this.queue.push({ id, t: performance.now() }); if (this.queue.length > 3) this.queue.shift(); this.nextSys(); }
  nextSys() {
    if (this.voice || this.live.has(this.talk)) return; let q; while ((q = this.queue.shift()) && performance.now() - q.t > 6000); if (!q) return;
    this.voice = this.play(q.id, { gap: 2, end: () => { this.voice = null; this.music.level(); setTimeout(() => this.nextSys(), 150); } }); if (this.voice) { this.hushLocal(); this.music.level(); }
  }
  // seen — это место сейчас на экране: о нападении, которое и так видно, не кричим
  notice(m, seen) {
    const k = SAY.find(([r]) => r.test(m))?.[1]; if (k === 'alarm' && seen) return; if (k) this.sys(k);
    if (k === 'alarm') this.play('fx.attack', { gap: 5 }); else if (k === 'tram' || /сбил поезд|сбила машина/.test(m)) this.play('fx.thud'); else if (['no_place', 'limit', 'stuck'].includes(k)) this.play('fx.error');
    if (/^Не хватает/.test(m)) { this.play('fx.error'); this.reply('poor', 1); }
  }
  // Приказ отряду: отвечает один случайный из выделенных. Добывать и строить идут только рабочие, за них и ответ
  order(kind, us) {
    const u = us[Math.random() * us.length | 0]; if (!u) return;
    if (kind === 'attack') this.reply(u.role === 'worker' ? 'worker_attack' : u.role === 'ranged' ? 'ranged_attack' : 'attack', .6); else if (kind === 'go') this.reply(u.role === 'worker' ? 'worker_go' : 'army_go', .6); else this.reply(kind, .6);
  }
  picked(l) { const us = l.filter(e => e.kind === 'unit'), u = us[Math.random() * us.length | 0]; if (u) this.reply(u.role + '_pick', .4); }

  enter(fac, kind) { this.fac = fac; this.kind = kind; this.seen = null; this.queue.length = 0; this.since = performance.now(); this.where = 'play'; this.load(); this.sys('start'); this.music.kick(); }
  leave() { this.where = 'menu'; this.seen = null; this.hush(); this.queue.length = 0; this.music.kick(); }

  // Звук, который тянется, пока рядом едет машина или трамвай. Не помеченный «по кругу» повторяется с паузами
  // rest — сколько секунд тишины между повторами: у поезда и звонка её почти нет
  loop(id, at, vol = 1, rest = 5) {
    const L = this.loops[id]; if (!at || !this.has(id)) { if (L) { delete this.loops[id]; L.s?.stop(); } return; }
    const pos = this.spot(...at), l = L || (this.loops[id] = { next: 0 }), now = this.ctx.currentTime;
    if (l.s && this.live.has(l.s)) { if (l.s.g) { l.s.g.gain.setTargetAtTime(pos.v * vol, now, .08); l.s.p?.pan.setTargetAtTime(pos.p, now, .08); } if (pos.v < .02) { l.s.stop(); l.s = null; } }
    else if (now > l.next) { l.s = this.play(id, { x: at[0], y: at[1], vol, loop: true, gap: 0 }); if (l.s && !l.s.loop) l.next = now + rest * (1 + Math.random() * .6); }
  }
  // Каждый кадр партии: по тому, что изменилось на экране, решаем, что слышно
  frame(g, list, fx, gone, drops) {
    if (!this.ctx || this.ctx.state !== 'running' || g.mode === 'lobby') return;
    const r = g.r, me = g.me, now = performance.now(), t = this.ctx.currentTime, first = !this.seen || now - this.since < 1200, seen = new Map(), near = (x, y) => Math.hypot(x - r.look.x, y - r.look.z) < r.dist;
    this.cam = { x: r.look.x, z: r.look.z, d: r.dist }; let bobik, ded, auto, fight = 0; const work = [], down = [];
    for (const e of list) {
      const was = this.seen?.get(e.id), mine = e.o === me;
      if (e.type === 'bobik') bobik = e; else if (e.type === 'ded') ded = e; else if (DEF[e.type].hw) { if (!auto || this.away(e) < this.away(auto)) auto = e; if (e.st === 6 && was && was.st !== 6) this.beep(e); }
      if (e.kind === 'unit') { if (e.st === 4 && near(e.x, e.y)) fight++; if ((e.st === 2 || e.st === 3) && near(e.x, e.y)) work.push(e); if (e.st === 5 && was && was.st !== 5) this.play('fx.radio', { x: e.x, y: e.y }); }
      if (e.kind === 'unit' || e.kind === 'building') seen.set(e.id, { hp: e.hp, lost: e.lost, prog: e.prog, st: e.st, stun: e.fx & FX.stun, limp: e.fx & FX.limp });
      if (e.type === 'cop' && was && !was.limp && e.fx & FX.limp && near(e.x, e.y)) this.sys('cop_runs');
      if (!mine || first || e.fx & FX.ghost && e.kind === 'unit') continue;
      if (!was) { if (e.kind === 'unit') this.shout(e.role + '_new', .8); }
      else {
        if ((e.s ? e.lost > was.lost : e.hp < was.hp) && !r.sees(e.s ? e.x + e.s / 2 : e.x, e.s ? e.y + e.s / 2 : e.y)) this.shout(e.kind === 'building' ? 'base_hurt' : e.role === 'worker' ? 'worker_hurt' : 'army_hurt', e.kind === 'building' ? 12 : 9);
        if (e.kind === 'building' && was.prog < 100 && e.prog >= 100) { this.play('fx.done'); this.shout('built', 3); }
        if (e.kind === 'unit' && e.fx & FX.stun && !was.stun) down.push(e);
      }
    }
    this.seen = seen; // машина в списке бывает и после человека, поэтому наезды разбираем в конце
    for (const e of down) if (list.some(m => (m.type === 'ded' || DEF[m.type].hw) && Math.hypot(m.x - e.x, m.y - e.y) < 3)) { this.play('fx.thud', { x: e.x, y: e.y }); this.play('fx.brakes', { x: e.x, y: e.y, vol: .7, gap: 2 }); }
    for (const f of fx) {
      if (f[1] === 'h') { let b = null, bd = 2.2; for (const e of list) if (e.kind === 'unit' && e.st === 4) { const d = Math.hypot(e.x - f[2], e.y - f[3]); if (d < bd && DEF[e.type].range < 2) { bd = d; b = e; } } this.play('fx.' + (HIT[b?.type] || 'punch'), { x: f[2], y: f[3] }); }
      else if (f[1] === 's') { const type = TYPES[f[2]]; this.play('fx.' + (THROW[type] || 'throw'), { x: f[5], y: f[6], vol: .7 }); const l = LAND[type]; if (l) setTimeout(() => this.play('fx.' + l, { x: f[5], y: f[6] }), f[7] * 50); }
      else if (f[1] === 'k') { this.play('fx.fire', { x: f[2], y: f[3], vol: .7, gap: .5 }); setTimeout(() => this.play('fx.brick', { x: f[2], y: f[3] }), f[4] * 50); } // камень с неба
      else if (f[1] === 'i') { for (const k of this.has('fx.ice') ? ['ice'] : ['brick', 'bottle']) this.play('fx.' + k, { x: f[2], y: f[3], gap: 0 }); this.play('fx.splash', { x: f[2], y: f[3] }); } // лёд проломился
      else if (f[1] === 'm') this.play('fx.magic', { x: f[2], y: f[3] });
      else if (f[1] === 'b' && f[4] === me) this.play('fx.doshik');
      else if (f[1] === 'e' && f[4] === me) this.play('fx.income', { x: f[2], y: f[3], vol: .5 });
      else if (f[1] === 'z' && f[4] === me && f[5] < 0) this.play('fx.steal', { x: f[2], y: f[3] }); // обокрали
      else if (f[1] === 'w') this.word(list.find(e => e.id === f[2]), WORDS[f[3]]);
    }
    for (const e of gone) if (!(e.fx & 32)) { if (e.kind === 'building') { if (e.hp > 0 || e.prog > 0) this.play('fx.crash', { x: e.x, y: e.y }); } else if (e.kind === 'unit') { this.play('fx.fall', { x: e.x, y: e.y, vol: .8 }); if (e.o === me) this.shout('death', 6); } }
    if (this.fac === 'alco') for (const d of drops) if (d.o === me) this.play('fx.clink', { x: d.x, y: d.y, vol: .5, gap: .5 });
    if (work.length && t > (this.workAt || 0)) { this.workAt = t + .7 + Math.random() * .8; const e = work[Math.random() * work.length | 0]; this.play(e.st === 3 ? 'fx.build' : 'fx.dig', { x: e.x, y: e.y, vol: .4 }); }
    const close = l => l.reduce((a, b) => !a || Math.hypot(b[0] - r.look.x, b[1] - r.look.z) < Math.hypot(a[0] - r.look.x, a[1] - r.look.z) ? b : a, null), tram = close(r.tramCars.map(c => [c.x, c.y]));
    this.loop('fx.siren', bobik && [bobik.x, bobik.y], .7); this.motor(ded, auto); this.loop('fx.tram', tram, .5);
    this.loop('fx.brawl', fight > 7 ? [r.look.x, r.look.z] : null, .4); this.loop('fx.night', this.kind === 'night' ? [r.look.x, r.look.z] : null, .3); this.loop('fx.wind', this.kind === 'winter' ? [r.look.x, r.look.z] : null, .3); this.loop('fx.sea', this.kind === 'sea' ? [r.look.x, r.look.z] : null, .3, 1);
    this.railway(r, t, g.paused); this.horn(r, list.filter(e => e.kind === 'unit' && e.o === me && !(e.fx & FX.ghost)));
    if (ded && list.some(e => e.kind === 'unit' && e.o === me && Math.hypot(e.x - ded.x, e.y - ded.y) < 3.5)) this.play('fx.car', { x: ded.x, y: ded.y, gap: 7 });
    if (t > (this.airAt ||= t + 15)) { this.airAt = t + 25 + Math.random() * 35; const c = g.map.props.find(p => p[0] === 'church' && near(p[1], p[2]));
      if (c && Math.random() < .6) this.play('fx.church', { x: c[1], y: c[2], vol: .7 }); else this.air(g.map.props, near); }
  }
  // Что слышно вокруг, когда тихо: собаки, вороны, кошка, а у моря, речки, леса и качелей своё. Чего не записали, того не ждём
  air(props, near) {
    const tree = props.some(p => ['sosna', 'el', 'bereza'].includes(p[0]) && near(p[1], p[2])), sw = props.find(p => p[0] === 'swing' && near(p[1], p[2]));
    const l = ['dogs', 'crows', 'cat', this.kind === 'sea' && 'gulls', this.kind === 'river' && 'frogs', tree && this.kind !== 'winter' && 'kukushka', sw && 'swing'].filter(k => k && this.has('fx.' + k)), k = l[Math.random() * l.length | 0];
    if (k === 'swing') this.play('fx.swing', { x: sw[1], y: sw[2], vol: .5 }); else if (k) this.play('fx.' + k, { vol: .25 });
  }
  // Мотор слышно один, ближайший: «Запорожец», автобус или обычная машина. Своей записи нет — гудит «Запорожец»
  motor(ded, auto) {
    const e = !auto || ded && this.away(ded) < this.away(auto) ? ded : auto, id = !e ? null : [e.type === 'pazik' && 'fx.bus', e !== ded && 'fx.auto'].find(k => k && this.has(k)) || 'fx.engine';
    for (const k of ['fx.engine', 'fx.bus', 'fx.auto']) this.loop(k, k === id ? [e.x, e.y] : null, .4, id === 'fx.engine' ? 5 : 1);
  }
  away(e) { return Math.hypot(e.x - this.cam.x, e.y - this.cam.z); }
  // Машина сигналит толпе на дороге. Пока это никто не записал, у каждой свой тон
  beep(e) { if (this.has('fx.beep')) return void this.play('fx.beep', { x: e.x, y: e.y, vol: .7, gap: .8 }); const t = this.ctx.currentTime, p = this.spot(e.x, e.y), f = 340 + e.id * 37 % 120; if (p.v > .03) for (const at of [0, .3]) for (const k of [1, 1.26]) this.tone('square', f * k, t + at, at ? .4 : .14, p, .03, 1500, true); }
  // --- поезд и переезд: чего не записали, складываем из простых тонов ---
  railway(r, t, paused) {
    const near = r.gates.filter(g => g.on && !paused).map(g => [this.spot(g.x, g.y), g]).sort((a, b) => b[0].v - a[0].v)[0];
    const ding = this.has('fx.crossing'); this.loop('fx.crossing', ding && near ? [near[1].x, near[1].y] : null, .4, .1);
    for (const g of r.gates) { const on = !!g.on; if (!paused && this.shut && this.shut.has(g) !== on) this.play('fx.gates', { x: g.x, y: g.y, vol: .6, gap: 1 }); } this.shut = new Set(r.gates.filter(g => g.on));
    if (!ding && near && near[0].v > .05 && t > (this.dingAt || 0)) { this.dingAt = t + .55; for (const [f, v] of [[1180, .1], [2790, .035]]) this.tone('sine', f, t, .45, near[0], v); } // звонок переезда
    // гудок: тепловоз подъезжает к переезду
    for (const c of r.trainCars) if (!c.i && !paused) for (const g of r.gates) if (g.line === c.line) { const d = (g.x - c.x) * c.dx + (g.y - c.y) * c.dy; if (d > 22 && d < 30 && t > (this.hornAt || 0)) { const p = this.spot(g.x, g.y); this.hornAt = t + 6; if (this.has('fx.train_horn')) this.play('fx.train_horn', { x: g.x, y: g.y }); else if (p.v > .03) for (const [at, n] of [[0, .9], [1.15, .5]]) for (const f of [311, 370, 466]) this.tone('sawtooth', f, t + at, n, p, .05, 1100, true); } }
    const c = paused || !r.trainCars.length ? null : r.trainCars.reduce((a, b) => this.away(b) < this.away(a) ? b : a), v = c && this.spot(c.x, c.y), own = this.has('fx.train');
    this.loop('fx.train', own && c ? [c.x, c.y] : null, .6, .05); this.rumble(v && !own ? v.v * .5 : 0, v?.p);
  }
  tone(type, f, at, len, pos, vol, cut, hold) { // hold — держит ровно, иначе затухает, как колокол
    if (!this.set.sfx) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * pos.v, at + (hold ? .06 : .004)); let n = g;
    if (hold) { g.gain.setValueAtTime(vol * pos.v, at + len); g.gain.linearRampToValueAtTime(0, at + len + .15); } else g.gain.exponentialRampToValueAtTime(.0001, at + len);
    if (cut) { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = cut; g.connect(q); n = q; }
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pos.p; n.connect(p); n = p; } o.connect(g); n.connect(this.fx); o.start(at); o.stop(at + len + .2);
  }
  // Стук колёс: глухой шум, который каждые полсекунды дважды усиливается
  rumble(v, p = 0) {
    if (!this.ctx || !v && !this.roll) return; const c = this.ctx, t = c.currentTime;
    if (!this.roll) {
      const n = c.sampleRate, b = c.createBuffer(1, n, n), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const k = i / n % .5; d[i] = (Math.random() * 2 - 1) * (.35 + Math.exp(-k * 38) + (k > .13 ? Math.exp(-(k - .13) * 38) : 0)); }
      const s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(), w = c.createStereoPanner?.(); s.buffer = b; s.loop = true; q.type = 'lowpass'; q.frequency.value = 260; g.gain.value = 0; s.connect(q); q.connect(g); if (w) { g.connect(w); w.connect(this.fx); } else g.connect(this.fx); s.start(); this.roll = { s, g, w };
    }
    this.roll.g.gain.setTargetAtTime(v, t, .08); this.roll.w?.pan.setTargetAtTime(p, t, .08); if (!v) { this.roll.s.stop(t + .5); this.roll = null; }
  }
  // Звонок трамвая — предупреждение: звонит, пока состав ещё едет к нашему человеку у рельсов, а не когда проехал
  horn(r, mine) {
    const s = r.tramS, L = r.tramL, p = r.tramPts; if (s === null || !p) { this.tramWas = null; return; }
    const t = this.ctx.currentTime, was = this.tramWas; if (was && t - was.t < .15) return; this.tramWas = { s, t };
    if (!was || !this.has('fx.tram_horn')) return; const go = ((s - was.s) % L + L) % L / (t - was.t); if (go < .5 || go > 20) return; // стоит на остановке
    const near = []; for (const u of mine) { let b = HORN.side, at = -1; for (let i = 0; i < p.length; i++) { const d = Math.hypot(p[i][0] - u.x, p[i][1] - u.y); if (d < b) { b = d; at = i; } } if (at >= 0) near.push([u, at / p.length * L]); }
    let best = null, bd = HORN.ahead; for (const [u, q] of near) for (const o of r.map.tram.n > 1 ? [0, L / 2] : [0]) { const d = ((q - s - o) % L + L) % L; if (d > .5 && d < bd) { bd = d; best = u; } }
    if (best) this.play('fx.tram_horn', { x: best.x, y: best.y, gap: HORN.gap });
  }
  // Реплика из облачка: голос есть, только если записали именно её
  word(e, text) { if (!e || !text || [...this.live].some(s => !s.fx)) return; for (const id of this.lines(e.type)) if (this.play(id, { x: e.x, y: e.y, text, gap: 0 })) return; }
  lines(type) { return (this.lineOf ||= {})[type] ||= Object.keys(SOUNDS.list).filter(k => k.startsWith(`local.${type}.`) || type === 'granny' && k.startsWith('local.grave.')); }
}

// Музыка: песни в случайном порядке без повторов. Следующую начинаем качать, только когда нынешняя подходит к концу
class Music {
  // Песню меню качаем сразу, не дожидаясь щелчка: щёлкнули — она уже готова
  constructor(s) { this.s = s; this.bag = []; if (s.set.music && s.where === 'menu' && this.list().length) this.hello(); }
  // Пробуем заиграть сразу, без щелчка: браузер разрешает это сайтам, где человек уже слушал звук. Не разрешил — ждём первого щелчка, касания или клавиши
  hello() {
    const a = this.next = this.make(this.take()); a.volume = this.s.set.music ** 2 * MUSIC;
    const go = () => a.play().then(() => { if (this.next !== a || this.el) return; this.ready = true; this.start(); }).catch(() => {});
    if (document.hidden) document.addEventListener('visibilitychange', () => { if (this.next === a) go(); }, { once: true }); else go();
  }
  list() { const m = SOUNDS.music, a = this.s.where === 'menu' ? m.menu : m.play; return a.length ? a : m.play; }
  // Включить, если пора: после первого щелчка, раньше браузер не разрешает
  kick() {
    if (!this.ready || !this.s.set.music) return; const l = this.list();
    if (this.el && !l.includes(this.el.song)) { this.fade(this.el); this.el = null; this.drop(); }
    if (this.next?.error) { this.drop(); this.mp3 = true; } else if (this.next && !l.includes(this.next.song)) this.drop();
    if (this.el) { if (this.el.paused) this.el.play().catch(() => {}); return; }
    if (l.length) this.start();
  }
  take() { const l = this.list(); this.bag = this.bag.filter(x => l.includes(x)); if (!this.bag.length) { this.bag = [...l].sort(() => Math.random() - .5); if (l.length > 1 && this.bag[0] === this.was) this.bag.push(this.bag.shift()); } return this.was = this.bag.shift(); }
  make(song) { const a = new Audio(); a.preload = 'auto'; a.song = song; a.src = `${BASE}${song.f}.${!this.mp3 && a.canPlayType('audio/ogg; codecs=opus') ? 'opus' : 'mp3'}`; return a; }
  drop() { if (this.next) { this.next.removeAttribute('src'); this.next.load(); this.next = null; } }
  start() {
    const a = this.el = this.next || this.make(this.take()); this.next = null; a.k = 1; this.level();
    a.ontimeupdate = () => { if (this.el === a && !this.next && a.duration - a.currentTime < 40) this.next = this.make(this.take()); };
    a.onended = () => { if (this.el === a) { this.el = null; this.bad = 0; this.kick(); } };
    a.onerror = () => { if (this.el === a) { this.el = null; this.drop(); if (!this.mp3) this.mp3 = true; else this.bad = (this.bad || 0) + 1; setTimeout(() => this.kick(), (this.bad ? Math.min(60, 3 * 2 ** this.bad) : .1) * 1000); } };
    a.play().catch(() => {});
  }
  level() { const v = (this.s.set.music ** 2) * MUSIC * (this.s.ducked ? .5 : 1); if (this.el) { this.el.volume = v; if (!v) this.el.pause(); else if (this.el.paused && this.ready) this.el.play().catch(() => {}); } else if (v) this.kick(); }
  fade(a) { const v = a.volume; let i = 0; a.ontimeupdate = a.onended = a.onerror = null; const h = setInterval(() => { if (++i >= 20) { clearInterval(h); a.pause(); a.removeAttribute('src'); a.load(); } else a.volume = v * (1 - i / 20); }, FADE * 50); }
}
