# Сырой отчёт члена консилиума: проекция «окружение»

- Маршрут: не виден члену (спавн из пачки ролей; провайдер/модель задаёт раскладка).
- Уровень: не виден члену.
- Проекция: окружение — предположения о хосте, версиях, провайдерах, плагинах и путях.
- Статус: найдены (3 находки: P2 — 1, P3 — 2).

## Проверено и подтверждено (находок нет)

- Все 11 локальных путей из frontmatter `links.documents` существуют: три макета в `tickets/session-tabs/mockups/`, шесть файлов `src/client` пакета `ui-workspace`, `tests/active-tabs.client.spec.tsx`, `apps/web/tests/workspace-groups-active-strip.e2e.ts`. Пути `docs/plans/workspace-groups.md`, `docs/subsystems/web-client.md`, `packages/client/ui-workspace/README.md` на месте.
- Все семь именованных прогонов Г4 — скрипты корневой `package.json`: `test:gui:changed`, `build`, `test:docs`, `verify-client-ui-i18n`, `check:ci:static`, `fork:invariants`; `pnpm exec vitest run packages/client/ui-workspace` — штатный фильтр vitest. KB-линт: `.agents/skills/kb-search/gitmark.py` существует.
- «Восемь словарей `workspace`» — ровно восемь: экспорты `locales.ts` (zh, en, ja, es, fr, de, ru, pt) и восемь JSON в `locale/`. Ключ `tab.aria` есть и называет активные сессии («Active sessions»); ключей пустой полосы и кнопки закрытия нет — требование новых typed-строк верно.
- Формат данных: union `origin` в `packages/session/session-format/src/types.ts` — `subagent | side | rewind | mission`; скрытие `subagent/side/mission` и видимость `rewind` совпадают с `groups.ts:37`. `workspaceGroups` namespace существует. Ключ хранилища `dsh.sessions.current` — `navigation.ts:198`.
- Утверждения раздела «Контекст» верны: `activeTabEntries` отбирает running/pendingInteraction и сортирует по `updatedAt` и порядку раскладки (`groups.ts:416–477`); `main.tabs` смонтирован в `AppFrame.tsx` безусловно; полоса держится отступами (`.strip` padding, фиксированной высоты нет); плашка статуса рендерится; `selectSpace` передаёт первую сессию в `openSessionPanel` (`GroupsBrowser.tsx:426`).
- Геометрия макета совпадает со спекой: полоса 56 px, карточка 244×46 px, точка статуса 10 px, линия активной вкладки `color-mix(... 55%, #fff)`. `empty-preview.png` показывает пустую полосу с текстом.
- Статусы локализованы (`status.*` в словарях). Цвета синтетики `#6e6e76`/`#8f7f6a` — константа `SYNTHETIC_GROUP_COLORS` (`packages/util/workspace-path/src/index.ts`). Маркер `invariant:` в `active-tabs.client.spec.tsx` есть. Имена `apply` и `UiWorkspaceService` соответствуют существующим спекам и сервису.
- Частичная замена: `workspace-groups.md` имеет `unit: done`, пункты Г4 и Г6 несут пометку «Заменено.» со ссылкой на `session-tabs.md` — формулировка спеки согласована с текстом закрытой спеки.
- Desktop: `apps/desktop/package.json` зависит от `@deepseek-ai/dsh-host-webserver` — общий web-бандл подтверждён. Страницы «Плагины» и задач (`ui-schedule`, «Задачи автоматизации`) существуют.

## Находки

### Н1 (P2) — светлая тема: правило линии активной вкладки задано только для тёмной
- Проекция: окружение (предположение о темах хоста).
- Место: Г3 — «Линия и рамка используют цвет группы; линия ярче рамки. В макете линия — 55% цвета группы и 45% белого»; там же «визуальный осмотр в тёмной и светлой темах».
- Утверждение спеки: один состав цвета линии (смесь с белым) годится для обеих тем.
- Доказательство: `tickets/session-tabs/mockups/index.html:1738` — `color-mix(in srgb, var(--gc) 55%, #fff)` на тёмном фоне (`--bg-sidebar` тёмный); в макете нет светлой темы и второго правила (поиск `light`/`prefers-color-scheme` пуст). Смесь с белым на светлом фоне теряет контраст — линия перестанет быть «ярче рамки».
- Что править: добавить в Г3 правило светлой темы (например, смесь с чёрным при светлой теме) или явно указать, что осмотр проверяет один и тот же состав; источник — тема, а не макет.

### Н2 (P3) — «вариант B из макета» отсутствует в макете
- Проекция: окружение (ссылка на артефакт).
- Место: цель и Г3 — «Карточка соответствует варианту B из макета»; решение 4 — «Выбран вариант B».
- Утверждение спеки: макет содержит различимый «вариант B».
- Доказательство: в `tickets/session-tabs/mockups/index.html` нет ни одной метки «вариант/variant B» (поиск пуст); макет реализует один дизайн карточки (`.active-tab`, 244×46, точка 10 px, две строки). Варианты выбирались на интервью, в файл не легли.
- Что править: заменить «вариант B из макета» на ссылку на секцию/класс макета или убрать метку — геометрия в Г3 уже описана полностью.

### Н3 (P3) — «focused web-сценарий» без точной команды
- Проекция: окружение (команды прогонов).
- Место: Г4 — перечень прогонов: «focused web-сценарий».
- Утверждение спеки: прогон keyless web-сценария назван как команда.
- Доказательство: `apps/web/tests/*.e2e.ts` исключены из `vitest.e2e.config.ts` (include только `packages/*/*/tests`, `apps/cli`, `apps/desktop`); комментарий конфига: они идут под `vitest.web.config.ts` после сборки фронта — `pnpm run test:web:built` (или `test:web`, сам включающий build). `test:gui:changed` эти файлы не запускает.
- Что править: в Г4 назвать команду прогона focused-сценария, например `pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/workspace-groups-active-strip.e2e.ts`, с оговоркой о предварительной сборке.
