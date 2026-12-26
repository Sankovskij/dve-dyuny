// Поезд на переезде: общее для симуляции и экрана. Состояние поезда на пути — s и dir, len — длина состава, speed — скорость.
// s — сколько клеток нос проехал от края карты (сначала отрицательное: поезд ещё за забором), dir — в какую сторону едет: 1 — туда, где координата больше, -1 — обратно.
import { FREIGHT, TRAIN } from './defs.js';

export const trainOf = kind => kind === 'prom' ? { ...TRAIN, ...FREIGHT } : TRAIN; // какие поезда ходят на карте этого вида
export const lineOf = l => { const h = l[0][1] === l[1][1]; return { h, q: h ? l[0][1] : l[0][0] }; }; // h — путь идёт вдоль x, q — вторая координата, посередине между рельсами
export const trainLen = n => 4 + n * 4; // тепловоз и n вагонов
export const place = (t, N, back) => t.dir > 0 ? t.s - back : N - t.s + back; // где точка состава в back клетках от носа
// Закрыт ли путь в месте a (координата вдоль пути): нос будет здесь раньше чем через look секунд, а хвост ещё не проехал
export const nearing = (t, N, a, look = TRAIN.look) => { if (!t) return false; const d = (t.dir > 0 ? a : N - a) - t.s; return d < look * t.speed && d > -t.len - TRAIN.after; };
