// Обучение в тренировке: короткие подсказки по одной, каждая закрывается сама, когда игрок сделал то, о чём она говорит.
// Рассказывает только, как развиваться и драться. Про местных, поезд, лёд и прочие порядки мира молчит: владелец просил, чтобы их узнавали сами.
import { DEF, FACTIONS, INCOME, NONE, START_CREW } from './defs.js';
import { keys } from './keys.js';

const $ = s => document.querySelector(s);
let kept = null; // если браузер не даёт sessionStorage, помним хотя бы до перезагрузки
const memo = { get() { try { return sessionStorage.teach || kept; } catch { return kept; } }, set(v) { kept = v; try { sessionStorage.teach = v; } catch {} } };
// Что сейчас есть у игрока. list — сущности с экрана (view.list)
export function survey(list, me, fac, sel = [], food = 0) {
  const own = list.filter(e => e.o === me), by = r => own.filter(e => e.role === r), t = r => `${fac}_${r}`;
  const base = by('base'), army = by('army'), eco = by('eco'), done = l => l.filter(b => b.prog >= 100), queue = army.reduce((n, e) => n + e.q.length, 0);
  return { t, food, base, army, eco, done, queue, workers: by('worker'), troops: [...by('melee'), ...by('ranged')], picked: r => sel.some(e => e.o === me && e.role === r), dumps: list.filter(e => e.type === 'dump'), foes: list.filter(e => e.s && e.o < NONE && e.o !== me) };
}
const nm = (s, r) => `«${DEF[s.t(r)].name}»`, near = (l, p) => p && [...l].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
// Поставить здание: сначала выделить рабочего, потом нажать кнопку, потом указать место
const raise = (r, why) => ({
  text: s => s[r].length ? `${nm(s, r)} строится. Рабочие всё сделают сами` : `${why(s)} ${s.food < DEF[s.t(r)].cost ? `Накопите ${DEF[s.t(r)].cost}, рабочие уже носят` : s.picked('worker') ? 'Нажмите кнопку здания внизу и щёлкните по свободному месту рядом с базой' : 'Выделите рабочего, он умеет строить'}`,
  aim: s => s[r].length ? s[r][0] : s.picked('worker') || s.food < DEF[s.t(r)].cost ? null : s.workers[0], press: s => s[r].length || s.food < DEF[s.t(r)].cost ? null : s.t(r), done: s => s.done(s[r]).length > 0,
});
// text — подсказка, aim — над кем стрелка, press — какую кнопку подсветить, done — сделано ли, hold — столько секунд подсказка висит и без дела
export const STEPS = [
  { text: s => `Это ваша база, ${nm(s, 'base')}. Тут нанимают рабочих. ${s.picked('base') ? 'Нажмите кнопку найма внизу' : 'Щёлкните по ней'}`, aim: s => s.picked('base') ? null : s.base[0], press: s => s.t('worker'), done: s => s.workers.length > START_CREW || s.base.some(b => b.q.length) },
  { text: (s, f) => `Рабочие сами ходят на свалку и приносят ${f.cur === 'Водка' ? 'бутылки' : f.cur.toLowerCase().replace('ягуар', 'Ягуар')}. На это вы и живёте, счёт вверху слева`, aim: s => near(s.dumps, s.base[0]), hold: 9 },
  raise('army', s => `${nm(s, 'army')}: тут нанимают бойцов.`),
  { text: s => s.picked('army') ? `Наймите трёх бойцов. Сейчас их ${s.troops.length}, в очереди ${s.queue}` : `Здание ${nm(s, 'army')} готово. Щёлкните по нему и наймите трёх бойцов`, aim: s => s.picked('army') ? null : s.done(s.army)[0], press: s => s.t('melee'), done: s => s.troops.length >= 3 },
  raise('eco', s => `${nm(s, 'eco')}: зарабатывает без рабочих, по ${INCOME.give} каждые ${INCOME.every} секунд.`),
  { text: () => `Соперник будет присылать небольшие отряды. Наберите бойцов побольше, выделите их рамкой, нажмите ${keys.binds.attack.length ? keys.name('attack') : 'кнопку «В атаку»'} и щёлкните по его зданию`, aim: s => near(s.foes, s.base[0]), done: (s, g) => g.attacked, hold: 40 },
  { text: () => 'Снесёте все его здания — победа. Остальное про район узнаете сами', hold: 9 },
];

export class Teach {
  constructor(g) {
    this.g = g; this.on = false;
    this.arrow = document.createElement('i'); this.arrow.className = 'point'; this.arrow.hidden = true; $('#over').append(this.arrow);
    $('#teachoff').onclick = () => this.stop(true);
    $('#teachagain').onclick = () => { g.ui.toggleHelp(false); this.start(); };
  }
  // Перед тренировкой спрашиваем, нужно ли обучение, партия пока стоит. Ответ помним, пока открыта вкладка (sessionStorage: выход в меню перезагружает страницу).
  // Согласился — включаем и в следующих партиях, пока не пройдёт или не пропустит
  begin() {
    const v = memo.get(); if (v === 'no') return false; if (v === 'yes') { this.start(); return true; }
    const g = this.g, answer = yes => { $('#teachask').hidden = true; g.asking = false; memo.set(yes ? 'yes' : 'no'); if (yes) this.start(); };
    g.asking = true; $('#teachask').hidden = false; $('#teachyes').onclick = () => answer(true); $('#teachno').onclick = () => answer(false); $('#teachyes').focus();
    return true;
  }
  start() { this.on = true; this.i = 0; this.t = 0; this.g.attacked = false; this.said = ''; $('#teach').hidden = false; }
  stop(learnt) {
    this.on = false; this.arrow.hidden = true; $('#teach').hidden = true; for (const a of this.g.ui?.acts || []) a.el.classList.remove('tip');
    if (learnt) memo.set('no');
  }
  frame(dt) {
    if (!this.on) return;
    const { g } = this, f = g.facs[g.me], s = survey(g.view.list, g.me, f, g.sel, g.view.food[g.me]); if (g.ended) return this.stop(false);
    if (!s.base.length && this.i < 5) { this.arrow.hidden = true; return; } // базу снесли: пусть отбивается, не до уроков
    this.t += dt;
    while (this.i < STEPS.length && (STEPS[this.i].done?.(s, g) || this.t > STEPS[this.i].hold)) { this.i++; this.t = 0; }
    const p = STEPS[this.i]; if (!p) return this.stop(true);
    const text = p.text(s, FACTIONS[f]); if (text !== this.said) { this.said = text; $('#teachtext').textContent = text; $('#teachn').textContent = `${this.i + 1} из ${STEPS.length}`; }
    const want = p.press?.(s); for (const a of g.ui.acts || []) a.el.classList.toggle('tip', !!want && a.icon === want);
    this.point(p.aim?.(s));
  }
  // Стрелка над целью. Цель за краем экрана — стрелка у края, в её сторону
  point(e) {
    const a = this.arrow, r = this.g.r; a.hidden = !e || !!this.g.place; if (a.hidden) return;
    const h = (e.s || 0) / 2, p = r.screen(e.x + h, e.role === 'dump' ? 1.6 : e.s ? 5.2 : 2.3, e.y + h), x = Math.max(40, Math.min(r.w - 40, p.x)), y = Math.max(130, Math.min(r.h - 250, p.y));
    const off = Math.abs(x - p.x) + Math.abs(y - p.y) > 60, turn = off ? Math.atan2(p.y - y, p.x - x) - Math.PI / 2 : 0;
    a.style.transform = `translate(${x}px,${y - (off ? 0 : 8 + Math.abs(Math.sin(performance.now() / 260)) * 12)}px) rotate(${turn}rad)`;
  }
}
