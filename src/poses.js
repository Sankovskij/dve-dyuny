// Анимации: у каждого персонажа свои ожидание, ходьба и удар.
// Углы конечностей: минус — вперёд и вверх. На выходе [ногаЛ, ногаП, рукаЛ, рукаП, наклон, крен, поворот, высота, голова].
const { sin, cos, abs, max, min, PI } = Math;
const bump = (t, a, b) => t < a || t > b ? 0 : sin((t - a) / (b - a) * PI);      // плавный всплеск
const ease = (t, a, b) => { const k = min(1, max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const swing = (s, up, down) => s < .35 ? up * ease(s, 0, .35) : up + (down - up) * ease(s, .35, .55) - down * ease(s, .7, 1); // замах, удар, возврат
const walk = (p, k, arms = k) => [sin(p) * k, -sin(p) * k, -sin(p) * arms, sin(p) * arms];

const STYLE = {
  gop_worker: {
    idle(t) { // сидит на корточках и щёлкает семечки
      const q = ease(t, 2.5, 3.1), c = t % 1.5, eat = bump(c, 0, .7);
      return [-1.45 * q, -1.45 * q, -.5 - .3 * q, -.4 - 1.9 * eat, .1 + .25 * q, 0, sin(t * .7) * .15, -.2 * q, -.12 * eat + bump(c, .8, 1.1) * .25];
    },
    walk(p) { const w = walk(p, .75, .9); return [...w, -.08, sin(p) * .09, sin(p) * .28, abs(cos(p)) * .05, 0]; }, // вразвалочку
    hit(s) { return [.3, -.3, -.9, swing(s, .7, -1.9), .1, 0, swing(s, .5, -.5), 0, 0]; },
  },
  gop_melee: {
    idle(t) { const b = abs(sin(t * 3)); return [0, 0, .15, -2.35 + b * .22, -.04, 0, sin(t * .8) * .12, 0, sin(t * 1.6) * .06]; }, // постукивает битой по плечу
    walk(p) { const w = walk(p, .7, .5); return [w[0], w[1], w[2], -2.2 + sin(p) * .15, .12, sin(p) * .07, sin(p) * .2, abs(cos(p)) * .06, -.08]; },
    hit(s) { return [-.35, .45, -.6, s < .35 ? -2.2 - ease(s, 0, .35) * .8 : -3 + 3.1 * ease(s, .35, .55) - 2.3 * ease(s, .7, 1), swing(s, -.35, .55), 0, swing(s, .7, -.7), 0, 0]; },
  },
  gop_ranged: {
    idle(t) { const c = t % 1.2; return [0, 0, -.1, -1.1 - bump(c, 0, .35) * .6, 0, sin(t * 1.2) * .03, 0, 0, -bump(c, .2, .9) * .35]; }, // подбрасывает кирпич
    walk(p) { const w = walk(p, .95, .7); return [...w, .22, 0, sin(p) * .12, abs(cos(p)) * .08, -.15]; },
    hit(s) { return [.5, -.5, -1.2, swing(s, 1.2, -2.7), swing(s, -.4, .5), 0, swing(s, .9, -.6), bump(s, .3, .6) * .08, 0]; },
  },
  goth_worker: { // Альтушка
    idle(t) { const b = sin(t * 5); return [0, 0, -.5, -.5, .05, b * .05, b * .12, abs(b) * .04, abs(b) * .55]; }, // трясёт головой под музыку
    walk(p) { const w = walk(p, .95, 1.1); return [...w, .2, 0, sin(p) * .15, abs(cos(p)) * .1, -.1]; },
    hit(s) { return [0, 0, swing(s, .4, -1.8), swing(1 - s, .4, -1.8), .2, 0, sin(s * PI * 4) * .2, 0, -.3]; }, // машет руками зажмурившись
  },
  goth_melee: { // Гот
    idle(t) { return [0, 0, .05, .05, .22 + sin(t * 1.1) * .04, sin(t * .6) * .05, 0, 0, .4 + bump(t % 5, 3.6, 4.2) * -.5]; }, // вздыхает, глядя в пол
    walk(p) { const w = walk(p, .95, .35); return [w[0], w[1], w[2], w[3], .34, sin(p) * .05, sin(p) * .12, abs(cos(p)) * .06, .15]; }, // бежит, ссутулившись
    hit(s) { const k = s < .3 ? .7 * ease(s, 0, .3) : .7 - 2.6 * ease(s, .3, .5) + 1.9 * ease(s, .7, 1); return [.1, k, -1.2 * bump(s, 0, 1), .9 * bump(s, 0, 1), -.55 * bump(s, .2, .95), 0, 0, .1 * bump(s, .3, .7), .1]; }, // удар ботинком
  },
  goth_ranged: {
    idle(t) { return [0, 0, -1.1 + sin(t * 1.5) * .15, -.9 + sin(t * 1.5 + 1) * .15, 0, 0, sin(t * .8) * .25, .08 + sin(t * 1.7) * .05, 0]; }, // парит с картами
    walk(p) { return [0, 0, .35, .35, .24, sin(p * .5) * .06, 0, .1 + sin(p * .6) * .03, -.15]; },
    hit(s) { return [0, 0, -2.4 * bump(s, 0, .9), swing(s, .5, -2.0), swing(s, -.25, .25), 0, swing(s, .9, -.5), .12 + bump(s, .1, .8) * .15, 0]; },
  },
  alco_worker: {
    idle(t) { return [0, 0, .05, .1 - bump(t % 4, 1, 2) * 2.1, .08 + sin(t * .9) * .1, sin(t * 1.3) * .13, sin(t * .5) * .2, 0, sin(t * .9 + 1) * .2]; }, // покачивается и чешет голову
    walk(p) { const w = walk(p, .45, .3); return [...w, .2, sin(p * .5) * .17, sin(p) * .1, 0, .1]; },
    hit(s) { return [0, 0, swing(s, .9, -2), -.3, .15, sin(s * PI * 2) * .15, swing(s, -.8, .8), 0, 0]; }, // бьёт пакетом
  },
  alco_melee: {
    idle(t) { const c = bump(t % 4.5, 1, 3.2); return [0, 0, .1, -.2 - c * 2.1, -.05 - c * .18, sin(t * 1.5) * .09, 0, 0, -c * .5]; }, // прикладывается к бутылке
    walk(p) { const w = walk(p, .65, .5); return [w[0], w[1], w[2], -1.5 + sin(p) * .25, .1, sin(p * .5) * .2, sin(p) * .15, abs(cos(p)) * .04, 0]; },
    hit(s) { return [-.2, .3, .6, swing(s, -2.8, .1), swing(s, -.25, .5), .12 * sin(s * PI * 2), 0, 0, 0]; },
  },
  alco_ranged: {
    idle(t) { const j = sin(t * 2.2); return [0, 0, -.4 + j * .3, -.4 - j * .3, 0, sin(t * 1.1) * .1, sin(t * 1.1) * .15, 0, j * .08]; }, // взвешивает бутылки в руках
    walk(p) { const w = walk(p, .8, .35); return [w[0], w[1], -.5 + w[2], -.5 + w[3], .15, sin(p * .5) * .12, 0, abs(cos(p)) * .06, 0]; },
    hit(s) { return [.3, -.4, 1.1 * bump(s, 0, 1), swing(s, 1.7, -2.3), swing(s, -.2, .45), .18 * bump(s, .3, 1), s < .3 ? s * 3 : .9 - 7.18 * ease(s, .3, .85) + (s > .85 ? 2 * PI : 0), 0, 0]; }, // бросок с разворотом
  },
};
// местные
STYLE.cop = {
  idle(t) { return [0, 0, .25, .25 - bump(t % 3, 1, 1.8) * .7, -.05, 0, sin(t * .9) * .35, 0, 0]; }, // озирается, помахивает дубинкой
  walk(p) { const w = walk(p, .6, .4); return [w[0], w[1], w[2], w[3], -.05, sin(p) * .05, sin(p) * .1, abs(cos(p)) * .04, 0]; },
  hit(s) { return [-.3, .4, -.5, swing(s, -2.9, .2), swing(s, -.25, .45), 0, swing(s, .5, -.5), 0, 0]; },
};
STYLE.builder = {
  idle(t) { return [0, 0, -.4, -.5, .1, 0, sin(t * .7) * .2, 0, bump(t % 4, 2, 3) * .3]; },
  walk(p) { const w = walk(p, .65, .5); return [w[0], w[1], w[2], -.5 + w[3] * .3, .1, sin(p) * .06, sin(p) * .12, abs(cos(p)) * .04, 0]; },
  hit(s) { return [-.35, .45, swing(s, -2, .1), swing(s, -2.6, .1), swing(s, -.35, .55), 0, swing(s, .6, -.5), 0, 0]; }, // лопатой сверху
};
STYLE.granny = {
  idle(t) { const k = bump(t % 3.4, .4, 2.4); return [0, 0, .1, -.35 - k * (1.5 + sin(t * 16) * .3), .3 - k * .12, 0, sin(t * .8) * .2, 0, -.2 - k * .1]; }, // грозит палкой
  walk(p) { const w = walk(p, .5, .5); return [w[0], w[1], w[2] - .4, -1.9 + sin(p) * .5, .38, sin(p) * .12, sin(p) * .18, abs(cos(p)) * .06, -.3]; },
  hit(s) { return [0, .2, -1, swing(s, -2.8, .1), swing(s, .05, .6), 0, swing(s, .6, -.6), 0, -.2]; },
};
STYLE.priest = {
  idle(t) { return [0, 0, .1, -.5 + sin(t * 2.4) * .55, .04, 0, sin(t * .8) * .25, 0, bump(t % 5, 3, 4.4) * .3]; }, // машет кадилом
  walk(p) { return [0, 0, sin(p) * .3, -.4 + sin(p * .8) * .6, .08, sin(p) * .1, sin(p) * .1, abs(cos(p)) * .04, 0]; }, // переваливается
  hit(s) { return [0, 0, swing(s, .5, -2.1), -1.9 * bump(s, 0, .95), swing(s, -.3, .3), 0, swing(s, -.6, .4), bump(s, .1, .8) * .14, -.15]; }, // выпускает магию из руки
};
STYLE.guard = { ...STYLE.cop, idle(t) { return [0, 0, .1, .1, .12 + sin(t * 1.1) * .05, sin(t * .5) * .05, 0, 0, .55 + sin(t * 1.1) * .12 - bump(t % 6, 4.6, 5.4) * .6]; } }; // клюёт носом и вздрагивает
STYLE.gadalka = {
  idle(t) { return [0, 0, -.9 - sin(t * 2.2) * .3, -1.2 + sin(t * 2.2) * .35, .1, sin(t * 1.4) * .08, sin(t * 1.1) * .35, 0, -.1]; }, // водит руками
  walk(p) { const w = walk(p, .8, .8); return [w[0], w[1], -1.1 + w[2] * .4, -1.1 + w[3] * .4, .22, sin(p) * .08, sin(p) * .2, abs(cos(p)) * .07, -.15]; },
  hit(s) { return [0, 0, swing(s, .4, -1.8), swing(s, .4, -1.8), .1, 0, 0, 0, 0]; },
};
STYLE.fizruk = {
  idle(t) { const q = bump(t % 2, 0, 2); return t % 9 < 5 ? [-q * .7, -q * .7, -1.5, -1.5, .1, 0, 0, -q * .13, 0] : [0, 0, .1, -2.1 * bump(t % 9, 5, 7.6), 0, 0, 0, 0, -.15]; }, // приседает и свистит
  walk(p) { const w = walk(p, 1, 1); return [w[0], w[1], -.6 + w[2] * .6, -.6 + w[3] * .6, .12, 0, sin(p) * .12, abs(cos(p)) * .1, 0]; },
  hit(s) { return [-.3, .4, swing(1 - s, .3, -1.6), swing(s, .5, -1.7), .12, 0, swing(s, .8, -.8), 0, 0]; },
};
STYLE.fan = {
  idle(t) { const j = max(0, sin(t * 6)) * (t % 5 < 3 ? 1 : 0); return [0, 0, -2.6 + sin(t * 6) * .3, -2.6 - sin(t * 6) * .3, 0, 0, sin(t * 1.3) * .3, j * .16, -.2]; }, // прыгает с шарфом
  walk(p) { const w = walk(p, .8, .5); return [w[0], w[1], -2.3 + w[2] * .4, w[3], .1, sin(p) * .1, sin(p) * .2, abs(cos(p)) * .07, 0]; },
  hit(s) { return [.3, -.3, -.8, swing(s, .8, -2), swing(s, -.2, .35), 0, swing(s, .8, -.7), 0, 0]; },
};
STYLE.mechanic = { ...STYLE.builder, idle(t) { return [0, 0, .1, -.7 + sin(t * 4) * .25 * bump(t % 5, 0, 3), .05, 0, sin(t * .8) * .25, 0, bump(t % 4, 1, 3) * .3]; } };
STYLE.loader = {
  idle(t) { return [0, 0, .1, .1, .12 + sin(t * 1.3) * .05, sin(t * .7) * .04, sin(t * .6) * .15, 0, .1]; },
  walk(p) { const w = walk(p, .5, .3); return [w[0], w[1], -2.4, -2.4, .3, sin(p) * .1, sin(p) * .1, abs(cos(p)) * .04, .1]; }, // баул на плечах
  hit(s) { return [-.3, .4, swing(s, -2.8, .1), swing(s, -2.8, .1), swing(s, -.3, .5), 0, 0, 0, 0]; },
};
STYLE.groom = {
  idle(t) { const c = bump(t % 5, 1, 3); return [0, 0, .25, -.3 - c * 2.1, -c * .15, sin(t * 1.4) * .08, sin(t * .8) * .2, 0, -c * .35]; }, // пьёт из горла
  walk(p) { const w = walk(p, .65, .6); return [...w, .02, sin(p * .5) * .12, sin(p) * .14, abs(cos(p)) * .05, 0]; },
  hit(s) { return [-.3, .4, -.5, swing(s, .7, -1.9), swing(s, -.2, .35), 0, swing(s, .8, -.7), 0, 0]; },
};
STYLE.bride = {
  idle(t) { return [0, 0, -.7, -.9 + sin(t * 1.7) * .15, 0, sin(t * 1.7) * .06, sin(t * .9) * .4, 0, 0]; }, // кружится с букетом
  walk(p) { return [0, 0, sin(p) * .3 - .3, -.8, .1, sin(p) * .08, sin(p) * .18, abs(cos(p)) * .06, 0]; },
  hit(s) { return [0, 0, -.5, swing(s, -2.7, .1), swing(s, -.2, .45), 0, swing(s, .7, -.6), 0, 0]; },
};
STYLE.seller = {
  idle(t) { const c = t % 1.6, e = bump(c, 0, .8); return [0, 0, -.6, -.5 - e * 1.6, .03, 0, sin(t * .7) * .25, 0, -e * .1]; }, // семечки
  walk(p) { const w = walk(p, .5, .5); return [...w, .1, sin(p) * .12, sin(p) * .2, abs(cos(p)) * .04, 0]; },
  hit(s) { return [0, .2, -1, swing(s, -2.6, .1), swing(s, 0, .5), 0, swing(s, .7, -.7), 0, 0]; },
};
STYLE.railman = { ...STYLE.builder, idle(t) { return [0, 0, .1, -.6 - bump(t % 1.7, 0, .7) * .7, .18, 0, sin(t * .5) * .1, 0, .25]; } }; // простукивает рельс
STYLE.ded = { idle(t) { return [0, 0, 0, 0, 0, sin(t * 30) * .008, 0, abs(sin(t * 24)) * .012, 0]; }, walk(p) { return [0, 0, 0, 0, sin(p * .7) * .02, sin(p * .5) * .025, 0, abs(sin(p)) * .03, 0]; }, hit() { return [0, 0, 0, 0, 0, 0, 0, 0, 0]; } }; // машина трясётся
STYLE.drunk = {
  idle(t) { const c = bump(t % 6, 2, 4.4), a = sin(t * 1.2); return [a * .12, -a * .12, -.35 + a * .4, -.35 - c * 2, .1 + sin(t * .8) * .2 - c * .3, a * .26, sin(t * .55) * .4, 0, .3 - c * .7]; }, // еле стоит, пьёт из горла
  walk(p) { const w = walk(p, .5, .4); return [w[0], w[1], -.7 + w[2], -.5 + w[3], .22 + sin(p * .5) * .18, sin(p * .5) * .34, sin(p * .5 + 1) * .4, 0, .2]; }, // его мотает из стороны в сторону
  hit(s) { return [.2, -.3, swing(1 - s, .4, -1.7), swing(s, .6, -1.9), swing(s, -.2, .5), .3 * sin(s * PI * 2), swing(s, .9, -1), 0, 0]; },
};
STYLE.pal = {
  idle(t) { return [0, 0, .1, -.5 + sin(t * 2) * .1, .05, sin(t * 1.3) * .12, sin(t * .8) * .3, 0, bump(t % 4, 1, 2) * .3]; },
  walk(p) { const w = walk(p, .75, .4); return [w[0], w[1], w[2], -2.3 + sin(p) * .2, .14, sin(p * .5) * .16, sin(p) * .15, abs(cos(p)) * .05, 0]; }, // бежит с табуреткой над головой
  hit(s) { return [-.3, .4, -.7, swing(s, -2.9, .1), swing(s, -.3, .5), .1 * sin(s * PI * 2), swing(s, .5, -.5), 0, 0]; },
};
STYLE.pal2 = { ...STYLE.alco_melee, idle(t) { return [0, 0, -1.9 * bump(t % 5, 1, 3.4), -.3, .04, sin(t * 1.4) * .14, sin(t * .9) * .25, 0, -.4 * bump(t % 5, 1, 3.4)]; } }; // допивает кружку на ходу
STYLE.swat = {
  idle(t) { return [.1, -.1, -.5, -.7, .06, 0, sin(t * 1.3) * .5, 0, 0]; }, // держит пистолет и осматривается
  walk(p) { const w = walk(p, .9, .3); return [w[0], w[1], -.7 + w[2], -.9 + w[3], .16, 0, sin(p) * .08, abs(cos(p)) * .06, 0]; },
  hit(s) { const r = bump(s, 0, .35); return [.15, -.2, -1.35, -1.55 - r * .45, -r * .1, 0, 0, 0, 0]; }, // целится с двух рук, ствол подбрасывает
};
STYLE.lesnik = {
  idle(t) { const c = t % 9, pat = bump(c, 5, 8); return [0, 0, .1 - bump(c, .5, 4.5) * .5, -.15 - pat * (1.1 + sin(t * 5) * .25), -.06 - bump(c, .5, 4.5) * .1 + pat * .12, 0, sin(t * .6) * .15, 0, -.38 * bump(c, .5, 4.5)]; }, // задирает голову на верхушку, потом гладит ствол
  walk(p) { const w = walk(p, .6, .4); return [w[0], w[1], w[2], -.25 + w[3] * .3, .05, sin(p) * .06, sin(p) * .12, abs(cos(p)) * .04, 0]; },
  hit(s) { const r = bump(s, 0, .35); return [.2, -.25, -1.3, -1.55 - r * .5, -r * .16, 0, .12, 0, .08]; }, // с двух рук, отдача сильная
};
for (const k of ['bobik', 'zhiguli', 'volga', 'gazel', 'zil', 'pazik']) STYLE[k] = STYLE.ded;
const work = t => [0, 0, -.7 - .5 * sin(t * 7), -1.3 - .9 * sin(t * 7), .22, 0, sin(t * 7) * .1, 0, .15]; // добыча и стройка
const mix = (a, b, k) => k <= 0 ? a : k >= 1 ? b : a.map((v, i) => v + (b[i] - v) * k);

// Звонит: левая рука с телефоном у уха, правая машет, сам переминается
export const phone = (q, t) => [q[0], q[1], -2.55, -.4 - .5 * abs(sin(t * 3)), .12, sin(t * 2.2) * .06, sin(t * 1.1) * .3, 0, .15 + bump(t % 1.6, 0, .5) * .2];
export function pose(type, p, idleT, w, k, s) {
  const S = STYLE[type];
  let r = S.idle(idleT);
  r = mix(r, S.walk(p), w); r = mix(r, work(p / 7), k);
  if (s >= 0 && s < 1) r = mix(r, S.hit(s), min(1, s * 10, (1 - s) * 8));
  return r;
}
