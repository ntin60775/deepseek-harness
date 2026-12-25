# Первый проход: инварианты корпуса — session-tabs-management

- Маршрут: модель `qwen4-max` (из системного контекста). Провайдер и effort в контексте не названы.
- Роль: `critic`.
- Проекция: корпус инвариантов (первый проход).
- Статус: завершён.

## Пробелы источников корпуса

- Локатор `docs/reference/critic-corpus.md` отсутствует. Проверка `ls` даёт «Нет такого файла или каталога».
- Единый файл канона-арбитра OntoShip в проекте отсутствует.
- Вместо локатора прочитаны живьём приказы: `AGENTS.md`, `docs/AGENTS.md`, `packages/AGENTS.md`, `packages/client/AGENTS.md`.
- Контрактные страницы: `docs/subsystems/slots.md`, `docs/subsystems/web-client.md`, `docs/defensive-patterns/client-components.md`, `docs/defensive-patterns/conversation-and-session.md`.
- Онтология: `docs/ontology.md`, инварианты I1–I10.
- Маркеры тестов: поиск `invariant:` по `packages/client/ui-workspace/tests`, `packages/client/ui-layout/tests`, `apps/web/tests`. В `ui-layout/tests` маркеров `invariant:` нет.
- Закрытые спеки: `docs/plans/session-tabs.md` целиком; `docs/plans/workspace-groups.md` по действующим фрагментам. Список `unit: done` получен через grep. Прочие закрытые спеки пересечений по вкладкам и слоту не несут.
- Код-основания: `navigation.ts`, `shortcuts.ts` пакета ui-workspace; `ui-sidebar-right/src/client/shortcuts.ts`; `shortcuts/src/client/registry.ts`; `shortcuts/src/binding.ts`; `AppFrame.tsx`; тесты ui-layout и ui-workspace; e2e `workspace-groups-active-strip.e2e.ts`.

## Вердикт

инварианты задеты

## Находки

### P1-1. Дефолт закрытия вкладки конфликтует с page.close на web

- Место: Г5, решение 9, Контекст.
- Утверждение спеки: команда закрытия активной вкладки получает дефолт `code: KeyW, modifiers: ['primary', 'alt']`. Контекст заявляет: существующие дефолты `KeyW` идут `primary` без `alt` и не конфликтуют. Критерий доказательства Г5: ни одна регистрация не бросает `Conflicting shortcut defaults`.
- Утверждение корпуса: реестр отвергает пересекающиеся дефолты на каждом профиле. Команда `page.close` уже держит `web:windows` и `web:macos` = `KeyW` + `primary+alt`.
- Источник корпуса: `packages/client/shortcuts/README.md` строка 30; `packages/client/shortcuts/src/client/registry.ts:95-99`; `packages/client/ui-sidebar-right/src/client/shortcuts.ts:66-71`.
- Доказательство: `normalizeBinding` разворачивает `primary` в `control` на windows и в `meta` на macos. Дефолт новой команды на `web:windows` и `web:macos` совпадает с дефолтом `page.close`. Функция `overlappingBindings` даёт true. Регистрация бросает `Conflicting shortcut defaults`. Критерий Г5 падает на базовом коде. Утверждение Контекста «`KeyW` `primary` без `alt`» верно только для desktop.
- Что править: выберите дефолт закрытия вкладки без пересечения с `page.close` на web. Либо измените web-дефолт `page.close`.
- Форма снятия: решение оператора о правке спеки. Спека утверждена на план-гейте; правки идут только решением оператора. Замена дефолта закрытия вкладки — правка спеки. Изменение web-дефолта `page.close` — решение оператора об изменении контракта ui-sidebar-right с правкой его тестов. Путь «принять риск» не применяется.

### P1-2. Состояние точки unread не заявлено как отмена фрагмента Г3

- Место: Г1, решение 7, решение 8.
- Утверждение спеки: точка показывает четыре состояния: waiting, running, unread, idle. Решение 8 отменяет только порядок первого открытия и ширину 244 px. Решение 8 заявляет: все прочие контракты `session-tabs.md` сохраняются.
- Утверждение корпуса: Г3 закрытой спеки задаёт три состояния точки: выполнение — бизнес-цвет, ожидание — предупреждение, простой — нейтральный цвет.
- Источник корпуса: `docs/plans/session-tabs.md`, Г3 (`unit: done`, `status: active`).
- Доказательство: состояние unread перекрывает idle. При `completionUnread === true` и `!selected` точка показывает unread вместо нейтрального цвета. Перечень состояний растёт до четырёх. Фрагмент Г3 изменён. Решение 8 не называет этот фрагмент. Частичная отмена требует имени фрагмента и нового дома. Заявление «все прочие сохраняются» ложно.
- Что править: дополните решение 8 отменой фрагмента состояний точки Г3. Новый дом: Г1 и решение 7 этой спеки. Перезапишите действующий текст `session-tabs.md` в срезе реализации.
- Форма снятия: решение оператора о расширении перечня отменяемых фрагментов решения 8. Либо правка спеки: уберите unread. Поведение unread уже выбрано оператором в решении 7. Дефект — неполная декларация отмены, а не выбор поведения.

### P1-3. Скрытие времени второй строки при hover не заявлено как отмена фрагмента Г3

- Место: Г1, решение 3, решение 8.
- Утверждение спеки: вторая строка в покое показывает пространство и время. При hover и `:focus-within` хвост `· время` скрывается, справа показываются три кнопки. Решение 8 заявляет сохранение всех прочих контрактов.
- Утверждение корпуса: Г3 закрытой спеки задаёт вторую строку: название пространства и «обновлено …».
- Источник корпуса: `docs/plans/session-tabs.md`, Г3.
- Доказательство: в состоянии hover/focus вторая строка новой карточки не показывает время. Закрытый контракт задаёт время без условия. Фрагмент изменён. Решение 8 не называет его. Заявление о полноте ложно.
- Что править: дополните решение 8 отменой фрагмента второй строки для состояний hover/focus. Новый дом: Г1 и решение 3. Перезапишите текст `session-tabs.md` в срезе.
- Форма снятия: решение оператора о расширении решения 8. Либо правка спеки: время всегда видимо. Поведение hover уже выбрано оператором в решении 3. Дефект — неполная декларация отмены.

### P2-1. Fullscreen правой панели меняет покрытие без правки README ui-sidebar-right

- Место: Г6, Г7, Рамки.
- Утверждение спеки: высота обычной и полноэкранной правой панели уменьшается на высоту строки 1 сетки (60 px). Г7 правит README ui-workspace, `docs/subsystems/web-client.md`, README ui-layout. Рамки меняют только пакеты ui-workspace и ui-layout.
- Утверждение корпуса: README ui-sidebar-right задаёт fullscreen как покрытие всего viewport. Канон требует обновлять README контракты при изменении поведения.
- Источник корпуса: `packages/client/ui-sidebar-right/README.md` строки 39 и 46; `packages/AGENTS.md` (Update package README and JSDoc contracts with behavior changes).
- Доказательство: после Г6 fullscreen покрывает viewport минус полоса 60 px. Формулировка «Covers the entire viewport» становится неверной. Г7 не называет README ui-sidebar-right. Рамки исключают пакет ui-sidebar-right. Контракт пакета затронут без декларации правки.
- Что править: добавьте README ui-sidebar-right в документационный срез Г7. Проверьте тесты ui-sidebar-right на утверждение полного покрытия.
- Форма снятия: решение оператора о правке спеки — расширить перечень документов Г7. Приоритет P2: нет `invariant:`-маркера и закрытой спеки на покрытие; это пробел контракта пакета и документации, а не жёсткий ERR-инвариант.

### P3-1. Г7 называет не все обновляемые маркеры порядка

- Место: Г7, решение 8.
- Утверждение спеки: Г7 уточняет тег `invariant:` в шапке `active-tabs.client.spec.tsx` и комментарий в `workspace-groups-active-strip.e2e.ts`. Решение 8 общим правилом обновляет маркеры и ожидания тестов.
- Утверждение корпуса: маркер `workspaces-service.client.spec.ts:1903` хранит «open tabs stay in first-open order». Тест на строке 1940 проверяет insertion-order.
- Источник корпуса: `packages/client/ui-workspace/tests/workspaces-service.client.spec.ts:1903, 1940`.
- Доказательство: решение 8 отменяет порядок первого открытия. Маркер и тест 1903/1940 тоже кодируют этот порядок. Их обновление нужно в срезе реализации. Г7 не называет файл. Общее правило решения 8 покрывает норму, но перечень Г7 неполон.
- Что править: назовите `workspaces-service.client.spec.ts` в перечне обновляемых маркеров Г7.
- Форма снятия: правка спеки решением оператора. Приоритет P3: отмена нормы уже заявлена решением 8.

### P3-2. Неточное утверждение о README ui-layout

- Место: Г7.
- Утверждение спеки: «при необходимости README ui-layout (там указано место main.tabs в сетке)».
- Утверждение корпуса: README ui-layout не содержит `main.tabs`. Место полосы в сетке проверяют поведенческие тесты `app-frame.client.spec.tsx` без `invariant:`-маркера.
- Источник корпуса: `packages/client/ui-layout/README.md` (поиск `main.tabs` — нет); `packages/client/ui-layout/tests/app-frame.client.spec.tsx:249-273`.
- Доказательство: утверждение спеки о содержимом README неверно. Контракт места полосы лежит в тестах, которые Г6 уже обновляет. Закрытая спека ui-layout отсутствует. Фрагмент workspace-groups Г6 «в центральной колонке» целиком заменён спекой session-tabs.
- Что править: исправьте скобку Г7. Правка README ui-layout необязательна; контракт места полосы — в тестах.
- Форма снятия: правка спеки решением оператора. Это не нарушение инварианта; неточность ссылки на корпус.

## Расхождение корпуса

- `packages/client/shortcuts/README.md` строка 82 описывает Linux Web как принимающий только Mod+Slash, Mod+Shift+Comma, Mod+Shift+Period. Код `isWebBindingAllowed` (fork-patch web-alt-shortcuts) принимает `primary+alt` на любой платформе, включая linux. README описывает более узкий набор, чем код. Это расхождение внутри корпуса, не P1 спеки. Канон и код имеют приоритет. Оператор может решить правку README. На силу спеки расхождение не влияет: `primary+alt` проходит на web:linux.

## Проверенные совпадения (не находки)

- Полоса 60 px при любом числе вкладок, включая ноль; отступы 2 px. Г1 сохраняет. Источники: session-tabs Г3 и решение 13; маркер `active-tabs.client.spec.tsx:5`; e2e строки 8, 82, 167.
- Слот `main.tabs` смонтирован всегда; полоса видна на страницах плагинов и задач. Г6 переносит полосу в строку 1 сетки, но не размонтирует её. Источники: session-tabs Г3; e2e строки 8-11, 225-237; `app-frame.client.spec.tsx:262`.
- Место `main.tabs` внутри центральной колонки — не действующий инвариант корпуса. workspace-groups Г6 целиком заменён session-tabs; session-tabs и web-client.md колонку не фиксируют. Поведенческие тесты ui-layout фиксируют sibling-структуру; Г6 объявляет их обновление. Маркеров `invariant:` в ui-layout/tests нет.
- Жизнь вкладки до закрытия; активность, `updatedAt`, pin и прочтение не меняют порядок и состав. Г4 сохраняет. Источники: session-tabs Г1 и решение 1; web-client.md строка 54; маркер `workspaces-service.client.spec.ts:1903` в части жизни вкладки.
- Закрытие вкладки не архивирует и не удаляет сессию; выбор правого соседа, затем левого; очистка main при последней вкладке. Г2 и Ограничения сохраняют. Источники: session-tabs Г1 и решение 7; `navigation.ts` `removeTabs:633-660`; e2e строки 251-266.
- Ключ `dsh.sessionTabs.v1`, массив строк, невалидная форма равна пустому списку; запись после ready. Решение 10 сохраняет. Источники: session-tabs Г1; `navigation.ts` `setOpenTabs:618-621`, `writeOpenTabsStorage:609`.
- Скрытые по `origin` и архивные сессии вкладку не получают; скрытая main-сессия не даёт активной вкладки. Ограничения сохраняют. Источники: session-tabs Г1; web-client.md строка 54; `navigation.ts` `ensureOpenTab:626`, `reconcileOpenTabs:684`.
- Открытие панели сессий не меняет main, активную вкладку и список; панель не выбирает первую строку. Спека не меняет это. Источники: session-tabs Г2 и решение 3; маркеры `groups-browser:264,575`, `apply:401,425`, `session-panel:243`; e2e строки 89-97.
- Пустая полоса не схлопывается; при нуле вкладок после ready видна локализованная подпись «Нет открытых сессий» (`tab.empty`). Спека не отменяет и не нарушает: Г1 держит 60 px при нуле; закреплённый правый блок совместим с подписью. Источники: session-tabs Г3 и решение 2; e2e строка 260; web-client.md строка 54.
- Цвет рамки — цвет группы; «Разгруппированные» `#8f7f6a`; линия активной вкладки — производный оттенок, контрастнее рамки; тёмная тема 55% группы + 45% белого, светлая 55% + 45% чёрного. Спека цвета не меняет. Источники: session-tabs Г3, решения 5 и 11, Ограничения; workspace-groups Г7.
- Плашек статуса нет; полный статус в подсказке; точка 10 px. Г1 сохраняет. Источники: session-tabs Г3; маркер `active-tabs.client.spec.tsx:5`; e2e строки 160-162.
- Атрибуты доступности: `tab.aria` называет открытые вкладки; `role="tab"`, `aria-selected`. Спека не отменяет. Источники: session-tabs Г4; e2e строки 242-246.
- Клавиатурная навигация ArrowLeft, ArrowRight, Home, End, Enter, Space на `data-tab-main`. Г1 сохраняет. Источник: session-tabs Г3.
- Средняя кнопка мыши закрывает вкладку без архивации и удаления. Г2 сохраняет. Источник: session-tabs Г3.
- Действия сессии идут через существующие колбэки и подтверждения; права `useSessionAccess` `workspace/archiveSession` и `session/delete`. Г2 сохраняет. Источники: workspace-groups Г4 и Г5; `session-actions/ArchiveSession.tsx:29`, `DeleteSession.tsx:24`, `context-menus.tsx:82,92`; `navigation.ts` `archiveSession:452`, `runDelete:709`.
- Меню сессии — общий `contextMenu`-target `session`; фабрика `contextMenu.button` с `size: 'row'`; локальный потомковый селектор по образцу `SessionPanel.module.css`. Решения 4 и 13 сохраняют контракт ui-context-menu. Источники: slots.md строка 128; `SessionPanel.module.css:378`; `ui-context-menu/Button.tsx:51`.
- Запрет value-импорта между feature-пакетами: `AttachmentRail` не импортируется, логика повторяется локально. Контекст соблюдает. Источники: packages/client/AGENTS.md (Export discipline 3); client-components.md (shared layer isolation).
- `Menu`, `MarqueeText`, `useHoverMarquee` из ui-primitives; props `portal`, `selectedId`, `maxVisibleRows` существуют. Г3 использует каталожные контролы. Источники: `ui-primitives/src/client/index.ts:31`; `Menu.tsx:208,235-242`; packages/client/AGENTS.md (Menus use Menu).
- Кнопка `+` вызывает `startSession()` без дублирования логики. Г3 совпадает с кодом. Источник: `navigation.ts` `startSession:407-438`.
- Фоновое открытие через `ensureOpenTab` добавляет вкладку в конец без активации и без дубля. Стандартный путь `openSession` по-прежнему активирует вкладку. Г4 аддитивен; правило «повторное открытие активирует» сохранено для стандартного пути. Источники: `navigation.ts` `ensureOpenTab:623-630`, `replaceMain:752`; session-tabs Г1.
- Сочетания действуют в regions `['page', 'editable']`; терминал не перехватывается. `bindingIssue` и `isWebBindingAllowed` для `primary+alt` проходят на всех платформах. Г5 соблюдает контракт реестра, кроме конфликта P1-1. Источники: shortcuts README строка 30; `binding.ts` `isWebBindingAllowed`; `registry.ts:91-94`.
- `upgrade: none`; модель-видимые данные, `SessionEventMap` и формат сессии не меняются; прогон `DSH_SNAPSHOT=replay pnpm run test:web`. Г7 и решение 14 соблюдают канон. Источники: AGENTS.md (testing policy); session-tabs Г4.
- Новые строки идут в восьми словарях `workspace`; английский sentence case, русский по УТР; `tab.close` и `page.close` различны. Г7 соблюдает. Источники: AGENTS.md (locale-owned copy); packages/client/AGENTS.md (Styling and localization).
- Frontmatter: I1 — `node_type: plan` объявлен; I2 — `plan` в таблице, `service: _platform` и `status: active` в словарях; I4 — все ссылки разрешаются (проверено); I6 — `supersedes` нет; I9 — схем карточек в docs/plans нет; `unit: open` и `upgrade: none` корректны; `status: active` при `unit: open` допустим. I10 — цепочка индексов замкнута: docs/README.md → plans/README.md → спека. Источники: docs/ontology.md; docs/plans/README.md:29; docs/README.md:69.
- Рамки: сервер, хост-сервисы, домен workspace и формат сессии не меняются; новые пакеты не создаются. Совпадает с каноном и session-tabs Г4.
