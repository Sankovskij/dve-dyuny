# Мой район

Браузерная стратегия на двоих, троих или четверых. Играть: https://sankovskij.github.io/dve-dyuny/

Озвучить персонажей своим голосом: https://sankovskij.github.io/dve-dyuny/ozvuchka/

Один игрок создаёт игру и отправляет код или ссылку, остальные входят, и создатель жмёт «Старт». Игроки соединяются напрямую (WebRTC), игру считает компьютер создателя.

## Разработка

```
npm install
npm test
npm run build
```

Сборка кладёт игру одним файлом в `docs/index.html` (его показывает GitHub Pages) и в `dve-dyuny.html`. Числа баланса лежат в `src/defs.js`. Как всё устроено: [CLAUDE.md](CLAUDE.md).
