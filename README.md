# Разборки в ПГТ

Браузерная стратегия для двоих. Играть: https://sankovskij.github.io/dve-dyuny/

Один игрок создаёт игру и отправляет код, второй входит по этому коду. Игроки соединяются напрямую (WebRTC), игру считает компьютер создателя.

## Разработка

```
npm install
npm test
npm run build
```

Сборка кладёт игру одним файлом в `docs/index.html` (его показывает GitHub Pages) и в `dve-dyuny.html`. Числа баланса лежат в `src/defs.js`. Как всё устроено: [CLAUDE.md](CLAUDE.md).
