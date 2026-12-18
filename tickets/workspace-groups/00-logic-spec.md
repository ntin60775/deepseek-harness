# 00-logic-spec — формальная вычитка спеки

## Прогон

- Дата: 2026-12-18.
- Предмет: `docs/plans/workspace-groups.md` (draft, до план-гейта).
- Исполнитель: основная сессия, модель `deepseek-flash` (текущая сессия), effort default; скилл `logika` (режим «ревью»: проверка формы, терминов, противоречий, условий и разрешимости носителей).
- Вход: утверждённый оператором макет [index.html](../../tickets/workspace-groups/mockups/index.html) с разделом «Контракт API для бэкенда» и решения интервью.

## Находки

| № | Место | Тип | Находка | Действие |
|---|---|---|---|---|
| 1 | Г1 | неполное условие | Для успешного переноса на текущее место (`no-op`) одновременно требовались «успешный no-op» и «ответ возвращает тот же layout, что кадр изменения», хотя изменения состояния и кадра может не быть. | Уточнено: успешное изменение состояния возвращает layout кадра; успешный no-op возвращает текущий layout без кадра. |
| 2 | Г1 | неполное условие | «Старые установки открываются с пустыми группами» и «явно сохранённая раскладка проверяется» не разделяли отсутствие поля раскладки и его наличие; без этой границы нельзя было решить, когда выводить раскладку, а когда падать громко. | Разделено: отсутствие сохранённой раскладки — вывод из `workspaceIds`; наличие — валидация и громкий отказ при расхождении. |
| 3 | Г6 | неоднозначность поведения | Клик по активной вкладке открывает пространство и сессию, но не сказано, раскрывает ли он панель сессий; Г4 требует закрывать панель кликом вне неё — возможное противоречие. | Явно названо: панель этим действием не раскрывается; Г4 по-прежнему закрывает её кликом вне панели. |
| 4 | Контекст | подмена субъекта | «`session/search` с лимитом 20 и задержкой 250 мс» приписывал задержку хосту: лимит 20 — серверный, 250 мс — клиентский debounce в `ui-workspace`. | Формулировка разделяет лимит результатов хоста и клиентскую задержку запроса. |

## Триаж

Все четыре находки исправлены в спеке до план-гейта; находка 1 — устранение противоречия, 2 и 3 — неполные условия, 4 — неточная атрибуция носителя. Спорных выводов, требующих решения оператора, нет.

## Принятые риски

- Двойной порядок пространств (существующий `workspaceIds`/`workspace/insertBefore` и новая раскладка) сохранён сознательно как совместимый шов; hero-пикер пока читает существующий `workspace/follow`, это названо в «Рамках».
- Фильтрация раскладки для не-owner опускает группы без видимых пространств; их названия не раскрываются. Поведение для не-owner-интерфейсов проверяется отдельной спекой доступа.
- Большая часть существующих web-ожиданий сайдбара изменится; refresh ограничен механическим критерием и вынесен в отдельный блокирующий тикет нарезки.

## Сверка фактов

| Утверждение | Первоисточник | Команда/вывод | Коммит | Вердикт |
|---|---|---|---|---|
| Домен `workspace` версии 2 хранит `workspaceIds`, `archivedSessionIds`, `pinnedSessionIds`, `defaultWorkspaceId`, `pendingMutation`; таблица `workspaces` | `packages/workspace/workspace/src/spec.ts` | чтение файла: `defineDomain({ name: 'workspace', version: 2, ... })` и `workspaceDomainState` | рабочее дерево до коммита юнита | подтверждено |
| `workspaceRegistry.create` prepends в `workspaceIds`; `delete` убирает запись и порядок; `insertBefore` меняет только `workspaceIds` | `packages/workspace/workspace/src/index.ts` | чтение файла: `workspaceIds: [id, ...state.workspaceIds]`, фильтрация в delete, `setState({ ...state, workspaceIds })` в insertBefore | рабочее дерево до коммита юнита | подтверждено |
| `workspace-controller` владеет namespace `workspace` и монтирует дочерний `DirectoryPickerController` | `packages/api/workspace-controller/src/index.ts` | чтение файла: `super(ctx, 'workspaceController', { namespace: 'workspace' })`, `ctx.plugin(DirectoryPickerController)` | рабочее дерево до коммита юнита | подтверждено |
| `WorkspaceFeed` наблюдает `domain/changed` и публикует baseline + upsert/remove/order/archived/pinned; не-owner фильтрация идёт через `ctx.remoteAccess.allows()` | `packages/api/workspace-controller/src/feed.ts`, `packages/api/workspace-controller/src/index.ts` | чтение файлов: `changed()` публикует эти типы; `access.allows({ kind: 'workspace', id })` в follow | рабочее дерево до коммита юнита | подтверждено |
| Слот `sidebar.workspaces` и старый браузер с деревом/плоским списком, watermarks, поиском, drag и меню принадлежат `ui-workspace`; `Rows.tsx` регистрирует слоты строки и контекстные меню | `packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx`, `packages/client/ui-workspace/src/client/rows/Rows.tsx`, `packages/client/ui-workspace/src/client/contract/slots.ts` | чтение файлов; `grep` по `sidebar.workspaces.session.row.action`, `sidebar.session.row.*`, `contextMenu` | рабочее дерево до коммита юнита | подтверждено |
| Расширения строки и меню регистрируют `ui-schedule`, `client-ui-forge`, `liveshare`, `ui-open-in-app`, `directory-picker-auto` | `packages/client/ui-schedule/src/client/SessionScheduleMark.tsx`, `packages/experimental/client-ui-forge/src/client/SessionRowForge.tsx`, `packages/experimental/liveshare/src/client/viewer-session-row.tsx`, `packages/client/ui-open-in-app/src/client/context-menus.tsx`, `packages/host/directory-picker-auto/src/client/index.ts` | `grep` по имени слота/контекстного меню в перечисленных пакетах | рабочее дерево до коммита юнита | подтверждено |
| `ui-layout` держит три колонки и `main`-слот, слота над основной панелью нет | `packages/client/ui-layout/src/client/AppFrame.tsx` | чтение файла: `renderSlot('main', {}, { entryKey: panelId ?? 'conversation' })` внутри `MainPanel` | рабочее дерево до коммита юнита | подтверждено |
| `ui-session-status` отдаёт `running`, `pendingInteraction`, `completionUnread`, `completionFailed`; `ui-session-status` не входит в `session-controller` | `packages/client/ui-session-status/src/client/status.ts` | чтение файла: поля `SessionStatus` | рабочее дерево до коммита юнита | подтверждено |
| `session/search` возвращает не более 20 результатов; клиент ждёт 250 мс и отменяет предыдущий запрос | `packages/api/session-controller/src/types.ts`, `packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx` | чтение файлов: `SESSION_SEARCH_RESULT_LIMIT = 20`, `SEARCH_DEBOUNCE_MS = 250` | рабочее дерево до коммита юнита | подтверждено |
| Классификация `liveshare` перечисляет Remote-endpoint'ы; `workspace/follow` читательский и выдаётся viewer-политикой | `packages/experimental/liveshare/src/endpoint-classification.ts`, `packages/experimental/liveshare/src/host/viewer-access-policy.ts` | чтение файлов: `'workspace/follow': 'reader-workspace-read'`, `workspace/follow` в списках действий ролей | рабочее дерево до коммита юнита | подтверждено |
| Контракт `workspaceGroups` и правила раскладки зафиксированы в макете | `tickets/workspace-groups/mockups/index.html` | чтение раздела «Контракт API для бэкенда»: методы, типы, инварианты, коды ошибок | рабочее дерево до коммита юнита | подтверждено |

## Вердикт

Логика спеки корректна после правок: цель, критерии, рамки и ограничения согласованы с решениями оператора и фактами репозитория, противоречий между разделами нет, каждый критерий несёт названный носитель. Спека допускается к план-гейту.
