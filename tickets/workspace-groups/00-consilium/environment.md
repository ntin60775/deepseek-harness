# Сырой отчёт члена консилиума — проекция «окружение»

- Маршрут: выдан `spawn_role` (роль `critic`, слот `pool`) из пула активной раскладки; точный провайдер/модель/уровень не видны из сессии члена — их вносит председатель/lead из квитанции спавна.
- Уровень (effort): неизвестен изнутри сессии; берётся из той же квитанции.
- Профиль сессии: `web` (env `DSH_PROFILE`).
- Проекция: окружение — предположения о хосте, версиях, провайдерах, плагинах и путях названы.
- Статус: отчёт пригоден, прогон выполнен; спека читана целиком, названные пути/пакеты/команды/контракты сверены с живым деревом репозитория.
- Находок: 4 (2×P2, 2×P3).

## Что сверено и сошлось (без находок)

Все пути из frontmatter и «Контекста» существуют; пакеты `@deepseek-ai/dsh-workspace`, `dsh-api-workspace-controller`, `dsh-client-ui-workspace`, `dsh-client-ui-layout`, расширения `ui-schedule`, `client-ui-forge`, `liveshare`, `ui-open-in-app`, `directory-picker-auto`, `ui-session-status`, `ui-sidebar`, `session-controller` — на месте. Домен `workspace` версии 2 с `workspaceIds`/`archivedSessionIds`/`pinnedSessionIds`/`defaultWorkspaceId`/`pendingMutation` ([spec.ts:60-64,78](../../../packages/workspace/workspace/src/spec.ts)); `create` prepends и `insertBefore` — как в «Контексте» ([index.ts:330,424](../../../packages/workspace/workspace/src/index.ts)). Слоты точны: `sidebar.workspaces` ([ui-sidebar slots.ts:71](../../../packages/client/ui-sidebar/src/client/contract/slots.ts)), `sidebar.workspaces.session.row.action` ([ui-workspace slots.ts:230](../../../packages/client/ui-workspace/src/client/contract/slots.ts)), `sidebar.session.row.leading/trailing/hover` (165-181), `contextMenu`-target `session` ([context-menus.tsx:33](../../../packages/client/ui-workspace/src/client/session-actions/context-menus.tsx)). `ui-layout` — три колонки, слота над `main` нет ([AppFrame.tsx:39,59-62](../../../packages/client/ui-layout/src/client/AppFrame.tsx)). Команды носителей живые: `test:docs`, `doc-sync`, `build:check`, `typecheck`, `verify-client-ui-i18n`, `gitmark.py lint --strict` (package.json:93-230, .agents/skills/kb-search/). `session/search` лимит 20 (`SESSION_SEARCH_RESULT_LIMIT = 20`, [types.ts:121](../../../packages/api/session-controller/src/types.ts)) и задержка 250 мс (`SEARCH_DEBOUNCE_MS = 250`, [WorkspaceBrowser.tsx:55](../../../packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx)) — верны. Палитра макета: ровно 8 цветов, оба зарезервированных (`#6e6e76`, `#8f7f6a`) вне неё ([index.html:1685-1688](../mockups/index.html)); пять кодов ошибок и метод `follow (stream)` в «Контракте API для бэкенда» совпадают с Г2; `GROUP_TITLE_MAX = 40` совпадает. Словарей локализации ровно восемь (packages/client/locale/locale/: en, ru, zh, ja, de, fr, es, pt). Классификация liveshare: `workspace/follow` → `reader-workspace-read`, мутации `workspace/*` → `owner-only` ([endpoint-classification.ts:87,151-158](../../../packages/experimental/liveshare/src/endpoint-classification.ts)); не-owner фильтр по ресурсу `workspace` через `remoteAccess.allows` ([workspace-controller index.ts:223-224](../../../packages/api/workspace-controller/src/index.ts)); `DirectoryPickerController` — отдельный сервис в том же Loader-пакете (index.ts:84). Исключение плана в `scripts/translation-pairing.manifest.json` — штатное место, `docs/plans/*.md` уже перечислены в `excluded`.

## Находки

### E1. P2 — критерий полосы вкладок ссылается на несуществующее представление статусного поля

- Проекция: окружение (предположение о существующем клиентском контракте хоста).
- Место: «Критерии готовности», Г6, первая фраза: «Активной считается сессия с `pendingInteraction !== null` (статус «Ждёт ввода»)».
- Утверждение спеки: у сессии-статуса отсутствие ожидающего взаимодействия обозначено `null`.
- Доказательство: поле объявлено `readonly pendingInteraction: SessionPendingInteraction | undefined` ([status.ts:20](../../../packages/client/ui-session-status/src/client/status.ts)), также в контракте слота ([ui-conversation slots.ts:716](../../../packages/client/ui-conversation/src/client/contract/slots.ts)); тесты проверяют `toBeUndefined()` ([status.client.spec.ts:104,238](../../../packages/client/ui-session-status/tests/status.client.spec.ts)). `null` нигде не производится. Литерал `!== null` истинен для `undefined`, то есть буквально понятый критерий делает активной каждую сессию. Формулировка унаследована из макета ([index.html:1649](../mockups/index.html)), где она корректна только потому, что демо-данные сами нормализуют значение к `null` (`def.pendingInteraction || null`, [index.html:1822](../mockups/index.html)) — мок и живой контракт расходятся.
- Что править: в Г6 заменить предикат на фактический («`pendingInteraction` задано / `!== undefined`» или «ненулевое ожидающее взаимодействие») и в сноске зафиксировать, что нормализация макета `|| null` — артефакт демо; либо объявить `null` новым представлением, если это решение по API (тогда это решение оператора, не тривиальное).

### E2. P2 — набор «скрытых по origin» назван неполно относительно живой фильтрации

- Проекция: окружение (предположение о существующем контракте видимости сессий).
- Место: «Контекст» → «Статусы дают…»; Г3 (поиск «исключая… скрытые по `origin` сессии»), Г5 («скрытые `subagent`/`side` сессии не показываются»), Г6 («архивные и скрытые по `origin` сессии исключены»), «Ограничения» (скрытые по `origin` (`subagent`, `side`)).
- Утверждение спеки: по `origin` скрыты ровно два значения — `subagent` и `side`.
- Доказательство: `SessionOrigin = 'subagent' | 'side' | 'rewind' | 'mission'` ([packages/core/session/src/types.ts:155](../../../packages/core/session/src/types.ts)); текущая фильтрация строк сайдбара скрывает и `mission`: `if (session.origin === 'subagent' || session.origin === 'side' || session.origin === 'mission') return false` ([tree.ts:258](../../../packages/client/ui-workspace/src/client/tree.ts)); на сервере из поиска исключены только `subagent`/`side`, а `rewind` остаётся строкой ([list.ts:182-183](../../../packages/api/session-controller/src/list.ts)). Ни `mission`, ни `rewind` не упомянуты ни в спеке, ни в макете (проверено grep'ом). При буквальной реализации полоса вкладок, счётчики карточек и «Разгруппированные» покажут `mission`-сессии, которые сегодня в сайдбаре не видны, — тихое поведенческое расширение.
- Что править: в «Ограничениях» и Г3/Г5/Г6 назвать полный набор значений `origin` и обращение с каждым (`subagent`/`side` — скрыть, `mission` — как сегодня или явно иначе, `rewind` — видима); либо обосновать намеренное изменение.

### E3. P3 — не названа плагинная зависимость `session/search`

- Проекция: окружение (предположение о смонтированных плагинах).
- Место: «Контекст» («каталог и поиск — `session-controller` (`session/search` …)»); Г3 (поиск по тексту через `session/search`).
- Утверждение спеки: поиск по тексту обеспечивает `session-controller`.
- Доказательство: `search` делегиет смонтированному провайдеру и падает без него: `const provider = this.ctx.get('sessionQuery'); if (provider === undefined) throw new RemoteError('gateway/internal', 'session search is unavailable: this deployment does not mount @deepseek-ai/dsh-session-query', …)` ([list.ts:170-177](../../../packages/api/session-controller/src/list.ts)). В web-контуре зависимость закрывает бандл: `session-query-sqlite` смонтирован в [packages/bundle/web-app/cordis.patch.yml:27](../../../packages/bundle/web-app/cordis.patch.yml) (и base, строка 166). Спека это предположение не называет; «ошибка оставляет совпадения по названию» гасит симптом, но маскирует тихую деградацию — на профиле без плагина текстовый поиск мёртв, а интерфейс выглядит рабочим.
- Что править: одной строкой в «Контексте»/«Ограничениях» зафиксировать: текстовый поиск работает при смонтированном `session-query` (web-app бандл), в keyless web-сценариях Г3/Г6 профиль обязан его монтировать.

### E4. P3 — носитель «`test:gui` по затронутым пакетам» ссылается на несуществующий способ вызова

- Проекция: окружение (предположение о командах хоста/репозитория).
- Место: «Критерии готовности», Г4, носители: «`test:gui` по затронутым пакетам».
- Утверждение спеки: есть команда `test:gui`, запускаемая по затронутым пакетам.
- Доказательство: скрипт зафиксирован — `"test:gui": "vitest run packages/client packages/host"` ([package.json:93](../../../package.json)); позиционный аргумент пакета к нему не сужает прогон. Регламент форка для scoped- прогонов предписывает другое: `pnpm exec vitest run <file> -t <name>` или `pnpm run test:gui:changed`, а полный `test:gui` «runs only by explicit request» ([docs/reference/fork-gui-test-loop.md:28-32](../../../docs/reference/fork-gui-test-loop.md)). Как написано, критерий либо даёт лишний полный прогон, либо остаётся непроверяемым.
- Что править: заменить носитель на фактические команды: `pnpm exec vitest run packages/client/<pkg>` (или `test:gui:changed` в dev-петле), полный `test:gui` — только явным прогоном приёмки.

## Остаточный пробел проекции

Провайдерные/версионные предположения вне перечисленного (Node floor, версии Cordis/pnpm, LLM-провайдеры) спекой не затрагиваются — новых версионных обещаний в ней нет; отдельной находки нет.
