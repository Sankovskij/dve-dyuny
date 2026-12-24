// Все числа баланса лежат здесь.
export const TICK = 50;            // мс на шаг симуляции
export const UNIT_CAP = 50;
export const BUILDING_CAP = 40;
export const QUEUE_MAX = 5;
export const START_FOOD = 100;      // ровно на двух рабочих: на старте юнитов нет
// Запасы свалок. Домашней хватает на здание с бойцами и первых бойцов, дальше надо идти за чужими.
export const DUMP = { home: 500, center: 3000, side: 2000 };
export const CARRY = 10;
export const AGGRO = 7.5;          // с какого расстояния бойцы сами лезут в драку

export const FACTIONS = {
  gop:  { name: 'Гопники',   cur: 'Сигареты', need: 'сигарет',       trait: 'Сила в толпе: когда рядом четверо бойцов, все быстрее бегают и бьют' },
  goth: { name: 'Готы',      cur: 'Ягуар',    need: 'Ягуара',        trait: 'Оглушают ботинками и бросают карты Таро с разными эффектами' },
  alco: { name: 'Алкоголики', cur: 'Водка',   need: 'бутылок водки', trait: 'Бойцы дешевле и нанимаются быстрее, берут числом' },
};
export const FACS = Object.keys(FACTIONS);

// Здоровье и сила зависят только от класса и одинаковы у всех фракций.
const ROLE = {
  worker: { kind: 'unit', hp: 70, dmg: 4, cd: 1, range: .85, speed: 3.2, cost: 50, time: 6 },
  melee:  { kind: 'unit', hp: 110, dmg: 12, cd: 1, range: .85, speed: 3, cost: 90, time: 9 },
  ranged: { kind: 'unit', hp: 45, dmg: 9, cd: 1.5, range: 6.5, speed: 2.9, cost: 100, time: 10 },
  base:   { kind: 'building', hp: 2000, size: 3, cost: 150, time: 15 },
  army:   { kind: 'building', hp: 2000, size: 4, cost: 200, time: 20 },
  eco:    { kind: 'building', hp: 900, size: 3, cost: 80, time: 8, slots: 4, gather: 8 }, // бесконечно, но почти вдвое медленнее свалки с базой рядом: за свалки должно хотеться драться,
};
const LIST = {
  gop: {
    base: ['Гараж', 'Нанимает Адиковых, сюда несут сигареты'], eco: ['Ларёк', 'Здесь рабочие берут сигареты, они не кончаются'], army: ['Качалка', 'Нанимает бойцов'],
    worker: ['Адиковый', 'Собирает сигареты и строит'], melee: ['Биточник', 'Бьёт битой вблизи'], ranged: ['Кирпичник', 'Кидает кирпичи издалека'],
  },
  goth: {
    base: ['Готический клуб', 'Нанимает Альтушек, сюда несут Ягуар'], eco: ['Палатка с Ягуаром', 'Здесь рабочие берут Ягуар, он не кончается'], army: ['Алтарь', 'Нанимает бойцов'],
    worker: ['Альтушка', 'Собирает Ягуар и строит'], melee: ['Гот', 'Быстрый, каждый четвёртый удар ботинком оглушает', { speed: 3.8, cost: 105 }], ranged: ['Таролог', 'Башня бьёт по площади, Смерть ослабляет, Дьявол путает, Луна создаёт двойника', { cost: 125 }],
  },
  alco: {
    base: ['Автобусная остановка', 'Нанимает Бродяг, сюда несут бутылки'], eco: ['Разливнушка', 'Здесь рабочие берут бутылки, они не кончаются'], army: ['Детская площадка', 'Нанимает бойцов'],
    worker: ['Бродяга', 'Собирает бутылки и строит'], melee: ['Бутылочник', 'Дешёвый боец с бутылкой', { cost: 80, time: 7 }], ranged: ['Метатель', 'Кидает бутылки, попадание замедляет', { cost: 90, time: 8 }],
  },
};
export const RUSH = 1.23;         // во сколько раз толпа гопников быстрее бьёт
export const DEF = {};
for (const f of FACS) for (const role in ROLE) {
  const [name, hint, extra] = LIST[f][role];
  DEF[`${f}_${role}`] = { ...ROLE[role], ...extra, f, role, name, hint, trains: role === 'base' ? [`${f}_worker`] : role === 'army' ? [`${f}_melee`, `${f}_ranged`] : [] };
}
DEF.dump = { kind: 'resource', role: 'dump', name: 'Свалка', size: 4, walk: true, slots: 6, gather: 3.2, hp: 1, trains: [], hint: 'Каждый находит тут своё' };

// Дошик: один на карту, достаётся тому, чей юнит первым до него дойдёт. first — когда появится первый, every — через сколько после подобранного новый (секунды).
// fair — насколько равным должен быть путь от баз игроков (1 = одинаковый).
export const BONUS = { give: 200, first: 15, every: 180, fair: .8 };
DEF.bonus = { kind: 'bonus', role: 'bonus', name: 'Дошик', hp: 1, trains: [], hint: 'Ценится у всех' };

export const TYPES = Object.keys(DEF);
export const TI = Object.fromEntries(TYPES.map((t, i) => [t, i]));
export const buildable = f => [`${f}_base`, `${f}_army`, `${f}_eco`];
export const CARDS = ['Башня', 'Смерть', 'Дьявол', 'Луна'];
export const FX = { stun: 1, slow: 2, weak: 4, charm: 8, rush: 16, ghost: 32 };

// Клетки карты: 0 — можно ходить и строить, 1 — занято, 2 — вода, 3 — дорога (ходить можно, строить нельзя).
export const solid = v => v === 1 || v === 2;

// Можно ли поставить здание. occ(x,y) -> true, если клетка занята зданием или свалкой.
// Вокруг построек оставляем проход в одну клетку, чтобы никого не замуровать.
export function canPlace(type, x, y, N, grid, occ) {
  const s = DEF[type].size;
  if (x < 1 || y < 1 || x + s >= N || y + s >= N) return false;
  for (let j = y - 1; j <= y + s; j++) for (let i = x - 1; i <= x + s; i++) {
    const inside = i >= x && j >= y && i < x + s && j < y + s;
    if (inside && grid[j * N + i]) return false;
    // перед окошком точки добычи должно быть место для очереди
    if (j === y + s && DEF[type].role === 'eco' && solid(grid[j * N + i])) return false;
    if (occ(i, j)) return false;
  }
  return true;
}
