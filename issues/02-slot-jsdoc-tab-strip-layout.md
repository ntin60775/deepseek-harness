# 02 — JSDoc слотов `main.tabs` и `rightbar` описывает старую геометрию полосы вкладок

Статус: open
Источник: юнит `session-tabs-management`, тикет 01 (К1.4, К1.6), замечание воркера начального раунда и проверка оркестратора.

## Симптом

JSDoc слотов в `packages/client/ui-layout/src/client/index.ts` описывает прежнее размещение:

- строки 74–75 для `'main.tabs'`: «Horizontal strip inside the central column above the selected main panel» — после тикета 01 элемент `data-main-tabs` является прямым потомком `.frame`, занимает `grid-column: 2 / -1` и `grid-row: 1` и располагается над центральной колонкой и правой панелью, а не внутри центральной колонки;
- строки 92–95 для `'rightbar'`: «covers the viewport in fullscreen» — после тикета 01 правый панель в режиме fullscreen начинается под полосой вкладок (строка 2 сетки) и покрывает область от нижней границы полосы вкладок до низа окна.

Сгенерированный файл `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` переносит эти формулировки в каталог слотов.

## Доказательства

- `packages/client/ui-layout/src/client/index.ts:74-79` и `:91-95` на ветке `session-tabs-management-01`.
- `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` содержит ту же фразу про покрытие viewport.
- README пакетов `ui-layout` и `ui-sidebar-right` в тикете 01 обновлены (К1.6), но JSDoc `index.ts` и каталог слотов лежат вне «Рамок» тикета 01 (каталог относится к пакету `cordis-client-runner`).

## Решение

Обновить текст JSDoc слотов `'main.tabs'` и `'rightbar'` в `packages/client/ui-layout/src/client/index.ts` под сетку из трёх строк (полоса `main.tabs` в строке 1 колонок `2 / -1`, правый панель в fullscreen начинается ниже полосы вкладок). Перегенерировать `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` командой `pnpm run gen-client-catalog` и прогнать проверку `pnpm run verify-client-catalog`. Правку удобно выполнить в тикете 02 или отдельным маленьким тикетом с явным включением двух файлов в рамки.
