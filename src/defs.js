// Все числа баланса лежат здесь.
export const TICK = 50;            // мс на шаг симуляции
export const UNIT_CAP = 50;
export const BUILDING_CAP = 40;
export const QUEUE_MAX = 5;
export const START_FOOD = 200;

export const DEF = {
  worker:  { kind: 'unit', name: 'Рабочий', cost: 50, time: 6, speed: 3.2, hint: 'Добывает еду и строит' },
  knight:  { kind: 'unit', name: 'Страж', cost: 120, time: 10, speed: 2.9, hint: 'Герой в тяжёлой броне' },
  ranger:  { kind: 'unit', name: 'Следопыт', cost: 100, time: 9, speed: 4.4, hint: 'Быстрый герой-разведчик' },
  town:    { kind: 'building', name: 'Дом рабочих', size: 3, cost: 150, time: 15, trains: ['worker'], hint: 'Нанимает рабочих, сюда приносят еду' },
  hall:    { kind: 'building', name: 'Зал героев', size: 4, cost: 200, time: 20, trains: ['knight', 'ranger'], hint: 'Нанимает героев' },
  farm:    { kind: 'building', name: 'Ферма', size: 3, cost: 80, time: 8, trains: [], walk: true, slots: 4, gather: 4.5, hint: 'Здесь рабочие добывают еду, она не кончается' },
  berries: { kind: 'resource', name: 'Дикие ягоды', size: 4, walk: true, slots: 6, gather: 3.2, hint: 'Собираются быстрее, чем на ферме, но кончаются' },
};
export const TYPES = Object.keys(DEF);
export const TI = Object.fromEntries(TYPES.map((t, i) => [t, i]));
export const BUILDABLE = ['town', 'hall', 'farm'];
export const CARRY = 10;

// Можно ли поставить здание. occ(x,y) -> true, если клетка занята зданием или ягодами.
// Вокруг построек оставляем проход в одну клетку, чтобы никого не замуровать.
export function canPlace(type, x, y, N, grid, occ) {
  const s = DEF[type].size;
  if (x < 1 || y < 1 || x + s >= N || y + s >= N) return false;
  for (let j = y - 1; j <= y + s; j++) for (let i = x - 1; i <= x + s; i++) {
    const inside = i >= x && j >= y && i < x + s && j < y + s;
    if (inside && grid[j * N + i]) return false;
    if (occ(i, j)) return false;
  }
  return true;
}
