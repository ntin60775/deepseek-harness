# Член консилиума: зависимости — session-tabs-management

- Маршрут: унаследован от родительской сессии (`subagent`, модель qwen3.8-flash). Отдельной роли `spawn_role` и уровня рассуждения не видно.
- Проекция: зависимости.
- Статус: завершён.

## Карта предпосылок и возможных рёбер

### Предпосылки на уровне типов и сервиса

- Тип `UiWorkspace` и класс `UiWorkspaceService` лежат в одном файле [navigation.ts](../../../packages/client/ui-workspace/src/client/navigation.ts). Файл [src/types.ts](../../../packages/client/ui-workspace/src/types.ts) содержит только `WorkspaceNavigationConfig` и к срезам не относится.
- Интерфейс `UiWorkspace` не объявляет `openTabs`, `closeTab`. Это публичные члены класса. `ensureOpenTab` — `private` (`navigation.ts:623`). Г4 и Г5 правят один интерфейс в одном файле.
- Тип `ActiveTabsInjected` живёт в [contract/slots.ts](../../../packages/client/ui-workspace/src/client/contract/slots.ts), сборка `activeTabsInjected()` — в [index.ts](../../../packages/client/ui-workspace/src/client/index.ts). Это два разных файла, каждый тикет правит их вместе. Это вертикальный срез, а не цикл.
- `ActiveTabsProps` не включает `PropsRenderFactories` (`contract/slots.ts:465`). Без неё Г2 не вызовет `renderFactorySlot('contextMenu.button', ...)`. Правка внутри тикета Г2.
- Словари: восемь JSON в `packages/client/ui-workspace/locale/` правят Г2, Г3, Г4, Г5. Ключи не пересекаются. Отдельный тикет для словарей не нужен.

### Предпосылки на уровне DOM и CSS

- Переменная `--dsh-frame-leading-clearance` объявлена на `.frame` ([AppFrame.module.css](../../../packages/client/ui-layout/src/client/AppFrame.module.css):225–395). Custom-свойство наследуется в DOM. Перенос `data-main-tabs` из `.centerCol` в прямой потомок `.frame` (Г6) не ломает отступ полосы в `ActiveTabs.module.css:7`. Порядок Г1–Г4 и Г6 свободен по CSS.
- Карточка вне `.centerCol` при Г1 не ломает ничего: полоса остаётся в centerCol до тикета Г6.
- Предикат перетаскивания Г4 (`closest('[data-tab-main]')`, кнопки вне `data-tab-main`) существует только после Г2. Кнопки архива, удаления и меню создаёт Г2.

### Предпосылки на уровне тестов

- Тест `app-frame.client.spec.tsx` («mounts the main.tabs strip ... in the center column») рендерит заглушку слота `main.tabs-content`. Он не читает разметку и CSS `ActiveTabs`. Тикет Г1 его не ломает. Тикет Г6 переписывает его в своём срезе — это предписано самой Г6.
- `active-tabs.client.spec.tsx` и `ActiveTabs.module.css` правят Г1, Г2, Г3, Г4. Одна цепочка файлов, нужен линейный порядок.
- Общий файл пересечения: `apps/web/tests/workspace-groups-active-strip.e2e.ts` содержит ожидания 244 px (строки 158, 183) и геометрию полосы. Г1 меняет ширину, Г6 меняет размещение. Оба правят один файл.
- Г3 показывает в меню `▾` подсказки клавиш из каталога сочетаний. Команды регистрирует Г5. Это семантическое ребро Г5→Г3.

### Ацикличность и предлагаемый порядок

Циклов нет: все рёбра направлены от типов, DOM-носителей и сервисных методов к потребителям. Рабочий порядок нарезки:

```
Г6 (независим) → Г1 → Г2 → Г5 → Г3 → Г4 → Г7 (гейты и pairing)
```

- Г2→Г4 — обязательное ребро: предикат и кнопки.
- Г5→Г3 — обязательное ребро, если критерий подсказок остаётся в Г3.
- Г4 и Г5 правят `navigation.ts`: нужен линейный порядок (Г5→Г4 или Г4→Г5), это конфликт файла, не цикл.
- Г7 — последний: сводные прогоны, pairing, маркеры `invariant:`.
- Каждый тикет оставляет ветку собираемой: правки интерфейсов и аддитивны, тесты тикета обновляет сам тикет.

## Находки

1. проекция: зависимости; приоритет: P1; место: спека Г3 (меню `▾`, подсказки клавиш) и Г5; утверждение: критерий Г3 требует результат более позднего шага — Г5 регистрирует команды вкладок. Без Г5 в каталоге нет сочетаний, критерий «подсказка клавиши для первых девяти вкладок» не проверяем на срезе Г3; доказательство: `docs/plans/session-tabs-management.md:50` требует подсказку «из каталога сочетаний», `packages/client/ui-workspace/src/client/shortcuts.ts` регистрирует команды, каталог отдаёт `ctx.shortcuts.catalog` (`index.ts:542`); что править: зафиксировать в спеке ребро блокировки Г5→Г3 и порядок нарезки, где Г5 стоит до Г3; альтернатива — перенести критерий подсказок в Г5, а Г3 оставить с нейтральным «если сочетание доступно».
2. проекция: зависимости; приоритет: P2; место: спека Г7; утверждение: Г7 — горизонтальный срез без собственного демо-пути. Словари, README, `web-client.md`, `.zh.md` и правки тестов Г7 относит «в одном срезе» к Г1–Г6. Как отдельный тикет Г7 не проходит правило tracer-bullet нарезки; доказательство: `docs/plans/session-tabs-management.md:54` («документация приводится к новому поведению в одном срезе»), `.agents/skills/to-tickets/SKILL.md`, раздел «Срезы»; что править: разнести критерии Г7 по тикетам Г1–Г6 (каждый тикет правит свои ключи, тесты и свой раздел README), в Г7 оставить финальную приёмку: прогон гейтов, pairing-sidecar, уточнение маркеров `invariant:`. Зафиксировать это в спеке явной строкой, иначе нарезка выпустит несобираемый по духу тикет.
3. проекция: зависимости; приоритет: P2; место: `packages/client/ui-workspace/src/client/navigation.ts`; утверждение: спека говорит «существующий `ensureOpenTab`» и «актуальный `uiWorkspace.openTabs.getSnapshot()`», но `ensureOpenTab` — `private`, а `openTabs` и `closeTab` не объявлены в интерфейсе `UiWorkspace`. Г4 и Г5 правят один блок одного файла: Г4 добавляет `reorderTabs` и публичный путь фонового открытия, Г5 расширяет тип параметра `installWorkspaceShortcuts`; доказательство: `navigation.ts:48–175` (интерфейс без `openTabs`/`closeTab`), `navigation.ts:623` (`private ensureOpenTab`), `shortcuts.ts:61` (`Pick<UiWorkspace, 'startSession' | 'forkSession'>`); что править: зафиксировать в спеке или тикетах, что расширение интерфейса и класса — результат одного тикета (Г4), а Г5 опирается на него ребром Г4→Г5; либо объединить правку `navigation.ts` в одном тикете. Цикла нет, но без явного порядка два worktree дадут конфликт в одном блоке.
4. проекция: зависимости; приоритет: P2; место: `contract/slots.ts` + `index.ts` (`ActiveTabsInjected`, `activeTabsInjected()`); утверждение: Г2, Г3 и Г4 каждый расширяют один тип и одну inject-фабрику: Г2 — колбэки архива/удаления и `contextMenuOpener`, Г3 — `startSession` и хук каталога сочетаний, Г4 — `reorderTabs`. Плюс Г4 требует DOM-носителя Г2 (кнопки вне `data-tab-main`); доказательство: `contract/slots.ts:353–366` (нынешний `ActiveTabsInjected`), `contract/slots.ts:465–469` (`ActiveTabsProps` без `PropsRenderFactories`), спека Г1/Г4 («контейнер трёх кнопок рендерится вне data-tab-main»); что править: зафиксировать в спеке явные рёбра Г1→Г2→Г3→Г4 (цепочка одного файла компонента + последовательное расширение типа) и ребро Г2→Г4 для предиката перетаскивания. Без них нарезка выпустит параллельные тикеты с конфликтами в одном типе.
5. проекция: зависимости; приоритет: P3; место: `packages/client/ui-workspace/package.json` и манифест `dsh.client`; утверждение: для Г1–Г3 менять `package.json` или `dsh.client` не нужно, и правки манифеста вредны. `ui-context-menu`, `ui-primitives`, `ui-slots`, `ui-session` уже в `devDependencies`; `ui-context-menu` и `ui-session` уже в `dsh.client.inject`; `ui-slots` и `ui-primitives` — baseline-модули платформы, их добавление в `dsh.client.external` гейт отвергает; доказательство: `package.json:45,77,80,82,85`, `packages/client/web/src/platform.ts:17–18`, `scripts/verify-client-packages.ts:455` («external repeats baseline module»); `SessionPanel.tsx:226,332` уже вызывает `useContextMenu` и `renderFactorySlot('contextMenu.button')` через стандартные пропсы без value-импорта пакета; что править: добавить в спеку строку «зависимости пакета и манифест `dsh.client` не меняются», чтобы исполнитель тикета Г2 не добавлял `external` или `dependencies` и не падал на гейте.
6. проекция: зависимости; приоритет: P3; место: `apps/web/tests/workspace-groups-active-strip.e2e.ts`; утверждение: файл правят и Г1 (ожидания 244 px → 220 px), и Г6 (размещение полосы). Два тикета без порядка дают конфликт при втором merge; доказательство: `workspace-groups-active-strip.e2e.ts:158,169,183`; что править: зафиксировать в спеке, что rect-доказательства Г6 пишутся в новый `session-tabs-management.e2e.ts`, старый файл правит только тикет ширины (Г1). Альтернатива — явное ребро Г1→Г6.
7. проекция: зависимости; приоритет: P3; место: спека Г1/Г2 (точка статуса `unread`, права `useSessionAccess`); утверждение: ложных предпосылок нет — `useSessionStatus` уже доступен `ActiveTabs` как стандартный хук, `useSessionAccess` слит в `GlobalStandardProps` пакетом `ui-session`, типы `ContextMenuTargetMap` уже смёржены в `contract/slots.ts`. Проверка подтверждена: `ActiveTabs.tsx:41`, `ui-session/src/client/index.ts:145`, `contract/slots.ts:42,65–70`; что править: ничего; строка для исполнителя нарезки — не заводить под эти пункты отдельный тикет-предпосылку, блокирующих рёбер нет.
