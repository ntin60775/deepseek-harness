# Первый проход: инварианты корпуса — session-tabs-management (повтор №1)

- Маршрут: модель qwen4-max; провайдер и effort не видны в контексте.
- Роль: critic.
- Проекция: корпус инвариантов (первый проход).
- Статус: завершён.
- Входная спека: `docs/plans/session-tabs-management.md`, `unit: open`, `upgrade: none`, ревизия после консилиума (решение 11).
- Прогон независимый: прежние отчёты консилиума не читал, выводы строю только по спеке и первоисточникам.

## Пробелы источников корпуса

- Локатор `docs/reference/critic-corpus.md` отсутствует. Проверил наличие прямым просмотром каталога `docs/reference/`.
- Файл канона-арбитра OntoShip в проекте отсутствует. Поиск по `docs/reference/` и `docs/README.md` документа-арбитра не нашёл.
- Источники читаю живьём по путям задания. Прочитал:
  - Канон и приказы: корневой `AGENTS.md`, `docs/AGENTS.md`, `packages/AGENTS.md`, `packages/client/AGENTS.md`.
  - Контрактные страницы: `docs/subsystems/slots.md`, `docs/subsystems/web-client.md`, `docs/defensive-patterns/client-components.md`, `docs/defensive-patterns/conversation-and-session.md`.
  - Онтология: `docs/ontology.md` целиком, инварианты I1–I10.
  - Закрытые спеки `unit: done`: `docs/plans/session-tabs.md` целиком, `docs/plans/workspace-groups.md` целиком, `docs/plans/gui-test-loop-policy.md` целиком. Остальные закрытые просмотрел поиском пересечений по клавишам, панелям, слотам и ширине: `mermaid-fence-render.md`, `mermaid-shipped-default.md`, `mermaid-viewer-scale-zoom.md`, `transcript-readability.md`, `subagent-route-visibility.md`, `upstream-sync-030-rc2.md`, `upstream-sync-rc3.md`, `upstream-sync-rc5.md`.
  - `docs/plans/interrupt-agent-presets.md` имеет `unit: open` и в корпус не входит.
  - Код и тесты: пакет `shortcuts` (`registry.ts`, `binding.ts`, `configuration.ts`, `dom.ts`, `native.ts`, тесты).
  - Код и тесты: `ui-sidebar-right/src/client/shortcuts.ts`, `ui-layout/src/client/index.ts`, `AppFrame.tsx`, `AppFrame.module.css`, тесты `ui-layout`.
  - Код и тесты: `ui-workspace` (`ActiveTabs.tsx`, `ActiveTabs.module.css`, `SessionPanel.tsx`, `navigation.ts`, `shortcuts.ts`, `contract/slots.ts`, `index.ts`, `locales.ts`, `toast/register.ts`, тесты).
  - Код и тесты: `ui-context-menu` (`Button.tsx`, `types.ts`, `index.ts`), `ui-primitives` (`Menu.tsx`, `StateDot.tsx`, иконки), `ui-session` и `ui-session-status` (declaration merges).
  - Код и тесты: `ui-model-selection`, `ui-conversation/apply.ts`, `scripts/test-dom-environment.ts`, `apps/web/tests/support.ts`, `scripts/translation-pairing.manifest.json`, `scripts/run-gates.ts`, `lefthook.yml`, манифесты `package.json`, `packages/client/web/src/platform.ts`.
  - Маркеры `invariant:` собрал grep по `packages` и `apps` с фильтром затронутых областей.
- Отчёты `first-pass-1.md`, `chairman.md`, `member-*.md` и `00-logic-spec.md` не читал по запрету задания.

## Вердикт

инварианты сохранены

## Находки

P1 нет. Ниже три находки P2 и две находки P3. Отдельно названо расхождение корпуса.

### Находка 1 — P2: утверждение о терминале против контракта dispatch

- Место: Г5 (скобка о `regions`), Ограничения (строка о терминале), решение 17.
- Утверждение спеки: команды с `regions: ['page', 'editable']` не перехватывают область терминала; сочетания не действуют в `.xterm`.
- Утверждение корпуса: реестр пропускает проверку `regions` на профилях `desktop:windows` и `desktop:macos` (`packages/client/shortcuts/src/client/registry.ts:161-162`, признак `priority`). README пакета `shortcuts` строка 36: эффективные привязки имеют приоритет над терминалами; строка 50: остальные среды уважают объявленные regions. Тесты `native.client.spec.ts:10` и `registry.client.spec.ts:196-215` закрепляют срабатывание команды в области terminal на этих двух профилях.
- Доказательство: тест `native.client.spec.ts` регистрирует команду с `regions: ['page', 'editable']` и получает `run` при фокусе внутри `.xterm` на desktop macos/windows. Спека задаёт дефолты всех 12 команд на всех шести профилях, включая эти два. На `web:*` и `desktop:linux` проверка regions работает, и утверждение спеки там верно.
- Что править: ограничить утверждение профилями `web:*` и `desktop:linux`. Для `desktop:windows` и `desktop:macos` описать приоритет принятых привязок над терминалом по контракту пакета `shortcuts` либо задать явный terminal-guard в `resolve` (новая логика, решение оператора). Приёмка на Linux-стенде остаётся доказуемой без изменений.
- Форма снятия: правка текста спеки. Изменение инварианта корпуса не требуется: механизм dispatch — контракт пакета, а не инвариант четырёх источников.

### Находка 2 — P2: решение 8 не называет ревизуемый фрагмент Г2 закрытой спеки

- Место: решение 8 («Все остальные контракты `session-tabs.md` сохраняются») против Г4 (обработчики строки `SessionPanel.tsx`).
- Утверждение спеки: решение 8 отменяет четыре названных фрагмента закрытой спеки; остальные контракты сохраняются. Г4 меняет исход клика по строке панели сессий: `Ctrl`/`meta`+клик и средний клик открывают вкладку в фоне.
- Утверждение корпуса: закрытая `docs/plans/session-tabs.md`, Г2: «Нажатие на строку сессии открывает или активирует её вкладку» — без оговорки о модификаторах. Текущий `SessionPanel.tsx:265` вызывает `onOpen` при клике с любыми модификаторами.
- Доказательство: после Г4 `Ctrl`+клик по строке не открывает сессию в основной области, а добавляет фоновую вкладку. Поведение утверждено оператором в решении 7. Однако решение 8 не называет этот фрагмент среди отменяемых, а формула «все остальные сохраняются» противоречит изменяемому условию Г2. Средний клик по строке — добавление нового жеста, ранее обработчика не было.
- Что править: добавить в решение 8 фрагмент (д). Фрагмент (д): Г2 закрытой спеки — клик с `Ctrl`/`meta` и средний клик открывают вкладку в фоне (дом — Г4 и решение 7). Обычный левый клик сохраняется. Перезапись Среза 5 отражает оговорку в действующем тексте.
- Форма снятия: правка спеки (полнота перечня ревизии). Решение о самом поведении оператор уже принял, переспор не требуется.

### Находка 3 — P2: спека не внесена в exclusion парного гейта, объём диффа это запрещает

- Место: Рамки (ограничение полного диффа), Г7 (план документации и пар).
- Утверждение спеки: полный дифф юнита ограничен перечисленными путями; каталог `scripts/` не назван. Парные README и sidecar обновляются командой `verify-translation-pairing --write`.
- Утверждение корпуса: `docs/AGENTS.md` — fork-local документы остаются English-only через exclusions, пары обновляются вместе. Все русские спеки-соседи внесены в `scripts/translation-pairing.manifest.json`: `session-tabs.md` строка 33, `workspace-groups.md` строка 40. Закрытая `gui-test-loop-policy.md` (Г3) задаёт тот же образец для fork-local документа. Спека `session-tabs-management.md` в манифест не внесена.
- Доказательство: прогон без записи `pnpm exec tsx scripts/verify-translation-pairing.ts` сообщает: «docs/plans/session-tabs-management.md: in-scope documentation must merge bilingual». Приёмочные команды Г7 (`test:docs`, `check:ci:static`) этот гейт не включают. Pre-commit hook проверяет только staged sidecar. Разрыв тихий внутри объявленного контура, но полный гейт корпуса называет спеку.
- Что править: добавить путь `scripts/translation-pairing.manifest.json` в Рамки и Г7. В финальном документационном срезе внести одну строку exclusion для `docs/plans/session-tabs-management.md` по образцу `session-tabs.md`.
- Форма снятия: правка объёма спеки. Изменение инварианта не требуется.

### Находка 4 — P3: описание типизации словарей неточно для zh и en

- Место: Г7 (скобка о типизации восьми словарей).
- Утверждение спеки: восемь объектов типизированы через `satisfies Record<keyof typeof en, string>`.
- Утверждение корпуса: `locales.ts:188` — `zh` использует `satisfies Record<string, string>`; `locales.ts:374` — `en` использует `satisfies Record<WorkspaceKey, string>`; `locales.ts:191` — `WorkspaceKey = keyof typeof zh`. Остальные шесть словарей используют `Record<keyof typeof en, string>`.
- Доказательство: чтение `packages/client/ui-workspace/src/client/locales.ts`. Цепочка ключей обеспечивает паритет восьми словарей. Требование добавления ключей во все восемь словарей верно, описание формы неточно для двух из восьми.
- Что править: уточнить формулировку одной строкой. Поведение и критерий не меняются.

### Находка 5 — P3: причинная оговорка о null фабрики меню неточна

- Место: Г2 (условие отсутствия пустой рамки контейнера).
- Утверждение спеки: фабрика меню вернула `null` «за отсутствием зарегистрированных пунктов».
- Утверждение корпуса: `packages/client/ui-context-menu/src/client/Button.tsx:35-36` возвращает `null` при отсутствии регистрации вида цели (`useRegisteredKinds`), а не отдельных пунктов меню. Вид `session` регистрирует сам `ui-workspace` (`index.ts`, регистрация `SessionMenu` в `contextMenu.content`).
- Доказательство: чтение `Button.tsx` и `index.ts`. Критерий «контейнер не отображает пустую рамку» реализуем и проверяем. Причинная оговорка описывает уровень вида, а не пунктов.
- Что править: заменить оговорку на «при отсутствии регистрации вида цели» либо убрать её. Условие проверки не меняется.

### Расхождение корпуса (не находка спеки)

- `docs/i18n/README.md:30` и закрытая `gui-test-loop-policy.md` (Г3, Г6) называют `verify-translation-pairing` частью `doc-sync`. Агрегатор `scripts/run-gates.ts` не включает этот гейт в `doc-sync`, `doc-quick` и `ci-static`. Источники корпуса противоречат друг другу. Расхождение называется и решается оператором. Канон-арбитр для приоритета отсутствует.
- Полный гейт пар красен на базе также по двум файлам других юнитов: `docs/plans/interrupt-agent-presets.md` и `docs/reference/fork-standard-preset-interrupt-tool.md`. Это фон, не дефект данной спеки.

## Проверенные совпадения

### Онтология и ссылки

- I1 и I2: frontmatter спеки несёт `node_type: plan` (строка таблицы онтологии), `service: _platform`, `status: active`, `unit: open`, `upgrade: none`. Словари не нарушены.
- I3: спека имеет типизированные ссылки и запись в индексе `docs/plans/README.md:29`. Сиротой не является.
- I4: все 17 целей `links` существуют из каталога документа (проверил наличие каждого пути). Ссылок в теле нет; пути в backticks ссылками не являются. `verify-md-links` разрешим.
- I5 и I10: индекс `docs/plans/README.md` существует и достижим ссылкой из `docs/README.md:69`. Цепочка индексов замкнута.
- I6: `supersedes` в спеке нет. Закрытая `session-tabs.md` сохраняет `unit: done` и `status: active`. Ревизия действующего текста назначена решением оператора 8 в Срезе 5 без «приписок» — механизм ревизии закрытой спеки корректен.
- I8 и I9: спека не меняет онтологию и не является схемой карточек; инварианты не затронуты.
- Формат: один физический абзац — одна строка (`verify-md-wrap`), правило `docs/AGENTS.md` соблюдено.

### Вытеснение и закрытые контракты

- Четыре отменяемых фрагмента решения 8 объявлены с новым домом. Каждый фрагмент имеет решение оператора и явную замену в Г-критериях:
  - (а) порядок первого открытия Г1 → ручной порядок Г4;
  - (б) ширина 244 px Г3 → 220 px Г1;
  - (в) три состояния точки Г3 → четыре состояния Г1 и решение 7;
  - (г) безусловная вторая строка Г3 → поведение hover/`:focus-within` Г1 и решение 3.
- Сохраняемые контракты закрытой `session-tabs.md` сверены с Г1–Г6 и не противоречат им:
  - жизнь вкладки до закрытия;
  - независимость порядка от активности, `updatedAt`, pin и прочтения (Г4 явно сохраняет);
  - отсутствие автовыбора при открытии панели;
  - выбор соседа при закрытии активной вкладки (существующий `removeTabs`);
  - ключ `dsh.sessionTabs.v1`;
  - цвет рамки и линии активной вкладки от цвета группы (CSS `.tab` border `var(--gc)` и `.tabSelected` box-shadow не меняются);
  - подпись `tab.empty` при нуле вкладок (ключ существует, решение 8 сохраняет);
  - видимость полосы 60 px на страницах плагинов и задач (Г6 сохраняет монтирование);
  - клавиатурная навигация ArrowLeft/ArrowRight/Home/End/Enter/Space (Г1 явно сохраняет и объединяет с `getTriggerProps`);
  - подпись `tab.close` у кнопки закрытия (Г2 явно сохраняет различие ключей `tab.close`/`menu.close`/`page.close`);
  - средний клик по карточке закрывает вкладку (Г2 сохраняет).
- Цветовая модель точки: токены `waiting`/`running`/`idle` не меняются; `unread` добавляет токен `--dsw-alias-state-success-primary` (существует в `ui-theme/src/styles/design-platform.css:294,449`, используется `StateDot` для `done`). Конфликта с закрытой цветовой моделью нет: расширение объявлено фрагментом (в).
- `workspace-groups.md`: частичные пометки «Заменено.» (шапка, Г4, Г6) называют заменённые фрагменты и дом. Спека остаётся в корпусе. Действующие контракты не нарушены:
  - полоса быстрых действий строки панели сессий видна всегда (Г5); контейнер кнопок карточки вкладки — другая поверхность;
  - сортировка панели не меняется;
  - кнопка новой сессии отсутствует в панели «Разгруппированные»; кнопка `+` полосы живёт вне панели и переиспользует `startSession`;
  - фоновое открытие не меняет основную сессию и выбор.
- Остальные закрытые спеки пересечений по клавишам, полосе, слотам и ширине не имеют. `gui-test-loop-policy.md` соблюдена: `test:gui:changed` как dev-loop, полные лейны явно названы в критериях, снапшоты сессий не трогаются.

### Маркеры invariant: и тесты

- Поиск `grep -rn "invariant:" packages apps --include=*.ts --include=*.tsx` с фильтром `ui-workspace`, `ui-layout`, `ui-sidebar-right`, `ui-sidebar`, `apps/web` дал маркеры только в `ui-workspace` и `apps/web`. В тестах `ui-layout`, `ui-sidebar-right`, `ui-sidebar` маркеров нет.
- Проверенные файлы маркеров: `packages/client/ui-workspace/tests/groups-browser.client.spec.tsx` (строки 6, 264, 575, 670), `apply.client.spec.ts` (370, 401, 425), `workspaces-service.client.spec.ts` (1903, 2225), `active-tabs.client.spec.tsx` (5), `session-panel.client.spec.tsx` (6, 243, 274, 292); `apps/web/tests/workspace-groups.e2e.ts` (5), `rail-search-expand.e2e.ts` (5), `workspace-groups-active-strip.e2e.ts` (8), `subagent-conversation.e2e.ts` (2, 380).
- Маркер `workspaces-service.client.spec.ts:1903` «open tabs stay in first-open order...» отменяется фрагментом (а) решения 8; Г7 явно назначает обновление маркера и теста порядка, ссылка `spec:` дополняется новой спекой.
- Шапка `active-tabs.client.spec.tsx:5` («insertion order», 60 px): Г7 явно назначает дополнение маркера ручным порядком и действиями. Высота и жизнь вкладки сохраняются. Ожидания 244→220 обновляются в Срезе 1.
- Маркер `workspace-groups-active-strip.e2e.ts:8` (60 px над основной областью, выбор без открытия панели, панель без автовыбора): сохраняется по сути; Г7 назначает уточнение маркера и замену `.toBe(244)` на `.toBe(220)` единолично в Срезе 1.
- Маркер `apply.client.spec.ts:370` (ordered open-tab list и `closeTab` без открытия панели) сохраняется: Г2/Г4 расширяют inject, но не меняют это поведение. Маркеры 401 и 425 (панель без смены основной сессии) сохраняются: фоновое открытие основную сессию не меняет.
- Маркеры `session-panel.client.spec.tsx` и `groups-browser.client.spec.tsx` сохраняются. Обычный клик строки открывает сессию. Выделение строки — только у активной вкладки. Синтетические группы и поиск не меняются. Тестов модификаторных кликов в этих спеках нет, незаявленных падений не возникает.
- Проверки `inert` в `app-frame.client.spec.tsx:301,849-863` — обычные тесты без маркера; Г6 явно назначает их обновление (полоса получает явный `inert`, `centerCol` сохраняет `inert`). Тесты размещения полосы (`app-frame.client.spec.tsx:249-273`) обновляются в Срезе 1 по Г6.
- `grep -rn "inert" packages/client/ui-layout/tests packages/client/ui-sidebar-right/tests apps/web/tests` выполнен; незаявленных отменяемых охранников не найдено. Golden `sidebar-drawer` и `window-drag-coverage` затрагиваются геометрией; решение 20 и Г6 назначают обновление по фактическому прогону.

### Слоты, пропсы и фабрики

- Владение слотами: `main.tabs` — `single`, `scope: 'root'`, объявлен корневым `AppFrame` (`ui-layout/src/client/index.ts:79,223`). Дочерний слот `sidebar.workspaces.session.row.action` объявлен регистрацией `SessionPanel` (`ui-workspace/src/client/index.ts:575-580`). `ActiveTabs` не объявляет второго владельца; собственные кнопки поверх общих колбэков и фабрика `contextMenu.button` соответствуют правилу одного владельца декларации (`docs/subsystems/slots.md`).
- Стандартные пропсы: `useSessions`, `useSessionRetainInfo`, `useSessionAccess` влиты в `GlobalStandardProps` пакетом `ui-session` (`src/client/index.ts:140-146`); `useSessionStatus` — пакетом `ui-session-status` (`src/client/status.ts:36-38`); `useContextMenu` — пакетом `ui-context-menu` (`src/client/index.ts:31-33`, `provideRoot` строка 151). `PropsRuntime<'main.tabs'>` включает `GlobalStandardProps` (`ui-slots/src/client/index.ts:249-262`). `ActiveTabs.tsx:40-41` получает `useSessions` и `useSessionStatus` как стандартные пропсы, не через inject. Спека отсутствующих пропсов не выдумывает.
- `renderFactorySlot` входит в `PropsRenderFactories` (`ui-slots/src/client/index.ts:532-534`) и доступен каждому компоненту рендера; добавление доли в `ActiveTabsProps` повторяет `SessionPanelProps` (`contract/slots.ts:453,465-468`). Новых `dsh.client.external` не требуется.
- Фабрика `contextMenu.button` зарегистрирована `ui-context-menu` (`index.ts:139-149`); пропсы `target`, `label`, `size: 'sm' | 'row'`, `opener` (`types.ts:49-61`) совпадают с вызовом Г2. Кнопка выводит `button[data-context-menu-trigger]` с `css.row` и сама останавливает `pointerdown`/`click` (`Button.tsx:38-49`). Размер 20×20 px задаётся потомковым селектором без правки `ui-context-menu` — допустимая адаптация в feature-пакете.
- Запрет value-импорта между feature-пакетами соблюдён: `ui-primitives` и `ui-slots` входят в `PLATFORM_MODULES` (`packages/client/web/src/platform.ts:17-19`); `ui-context-menu`, `ui-session`, `ui-session-status` уже в `devDependencies` и `dsh.client.inject` `ui-workspace` (`package.json:42-45,77-85`). Добавление их в `dsh.client.external` запрещено дисциплиной экспорта (`packages/client/AGENTS.md`) и отвергается `verify-client-packages`.
- Дисциплина инъекции: колбэки архивации и удаления идут через `archiveInjected().archiveSession` и `deleteInjected().requestDeleteSession` (`index.ts:308-331`, `contract/slots.ts:618-620`). Права проверяются `useSessionAccess(sessionId, 'workspace/archiveSession')` и `useSessionAccess(sessionId, 'session/delete')`. Это те же действия, что в `DeleteSession.tsx:24` и `context-menus.tsx:82,92`. Компоненты не получают `ctx`. Регистрации идут через `ctx.effect`. Cleanup эффектов и снятие слушателей назначены Г3/Г4/Г5.

### Сочетания клавиш

- Условия ошибок реестра подтверждены: `Duplicate shortcut command` (`registry.ts:51,85`), `Unsupported Web shortcut` (92), `Reserved shortcut default` (94), `Conflicting shortcut defaults` (98). Регистрация проверяет все шесть профилей через `resolveShortcutDefault`.
- Вычислил функции пакета прогоном Node без записи. `KeyW` с `['primary','alt','shift']`, `Digit1`/`Digit9` и `BracketLeft`/`BracketRight` с `['primary','alt']` дают `bindingIssue === null` на всех шести профилях. `isWebBindingAllowed` истинно на web-профилях (fork-patch трёх модификаторов и пары primary+alt). На macOS `KeyW` нормализуется в `alt+shift+meta+KeyW`. `overlappingBindings` с дефолтами `page.close` ложно. Утверждения Контекста спеки точны.
- `page.close` (`ui-sidebar-right/src/client/shortcuts.ts:65-72`): `KeyW`+`primary` на трёх desktop-профилях, `KeyW`+`primary+alt` на `web:windows` и `web:macos`, без `web:linux`. `page.refresh`: `KeyR`+`primary` desktop, `KeyR`+`primary+alt` `web:windows`. Пересечений с предлагаемыми дефолтами нет.
- Занятые сочетания подтверждены:
  - `KeyB`+`primary` desktop и `KeyB`+`primary+alt` web в `ui-layout` (`index.ts:236-241`);
  - `KeyB`+`primary+alt` desktop в `ui-sidebar-right`;
  - `KeyT`+`primary+alt` web в `ui-sidebar-browser`;
  - `Comma`+`primary+alt` web в `ui-settings-general`.
- Ни один регистрирующий пакет не занимает Digit1..9/Bracket/KeyW с предлагаемыми наборами модификаторов. Проверил `ui-model-selection` (KeyM/KeyE), `ui-open-in-app` (KeyO), `ui-sidebar-files` (KeyP), `ui-sidebar-terminal` (Backquote), `ui-shortcuts` (Slash). Также experimental inspector (Period), sidechat (KeyS) и fixed-привязки `ui-conversation` (Digit2+shift).
- Семь существующих команд `ui-workspace` и пятипрофильный помощник без `web:linux` подтверждены (`shortcuts.ts:73-128`); сигнатура `installWorkspaceShortcuts` использует `Pick<UiWorkspace, 'startSession' | 'forkSession'>` (строка 61). Тест `shortcuts.client.spec.ts` хранит точный список id и массив `aria` (строки 91-109). Дефолты старых команд спека не меняет.
- `openTabs` и `closeTab` публичны в классе `UiWorkspace` (`navigation.ts:207,343`) и отсутствуют в объявлении интерфейса (строка 48 и далее). Добавление в интерфейс — чисто типовое изменение, Г5 и Г7 назначают JSDoc.
- AltGraph-guard подтверждён: `dom.ts:78` читает `event.getModifierState('AltGraph')`; риск доставки на Windows описан в Ограничениях без обхода guard. Области terminal на web/Linux уважаются (см. находку 1 для desktop win/mac).

### Навигация и хранилище

- Ключ `dsh.sessionTabs.v1` (`navigation.ts:39`). `ensureOpenTab` приватен (623), проверяет `byId`, `isVisibleSession` и архив, добавляет в конец через `setOpenTabs`. `setOpenTabs` пишет `localStorage` только после `catalogsReady()` (618-621). `writeOpenTabsStorage` пишет напрямую (609-616). Г4 переиспользует эти пути без изменения формата. Немедленная запись ручного порядка не разрушает стартовую защиту (множество id проверяется, автоматические пути не меняются).
- `archiveSession` вызывает `removeTabs` (452-454); `runDelete` вызывает `closeForDelete` → `removeTabs` (703-712); `reconcileOpenTabs` обрабатывает внешние изменения (662). Г2 корректно опирается на существующий код.
- Отказ архивации вне `activeSessionRefusal` сейчас делает только `console.warn` (`index.ts:314-320`). Решение 10 и Г2 добавляют `notify({ kind: 'archiveFailed' })` по образцу `readingFailed` (`toast/register.ts:48-53`, тон `warning`); union `RowToast` и тест списка ключей (`apply.client.spec.ts:492-493`) существуют.

### Геометрия и раскладка

- Текущее состояние подтверждено. `.tab` — `flex: 0 0 244px`, `max-width: 100%`, `height: 55px`. Полоса 60 px с отступами 2 px. `data-tab-main` несёт обе строки, `data-tab-close` — соседняя кнопка. Точка 10 px с тремя состояниями. Средний клик закрывает. `scrollIntoView` эффект с `v8 ignore`. Ключ карточки `session.id`. Контекст спеки точен.
- `AppFrame`: две строки сетки. Размещения сейчас:
  - `sidebarCol` row 1;
  - `centerCol` col 2 row 1, `mainTabs` внутри `CenterColumn`;
  - `mainSessions` absolute `inset: 0; z-index: 12`;
  - `rightbarCol` col 3 row 1, `position: relative; overflow: visible`;
  - `.handle` `grid-area: 1 / 1 / 2 / -1; top: 0; z-index: 11`;
  - `bottomRow` без явной строки.
- Г6 переносит полосу в строку 1 и назначает явные размещения. Вынос из `CenterColumn` снимает наследуемый `inert`. Явный `inertProps(drawerOpen)` на `data-main-tabs` это компенсирует.
- Правая панель: `.panel` absolute `top: 0; right: 0; bottom: 0` внутри `.rightbarCol`. Fullscreen-ширина `calc(100vw + 1px)` (`SidebarRight.tsx:354`). `autoFullscreen = viewportWidth < 768` (409). Порог drawer 768 (`columns.ts:21`). Вспомогательные кнопки сидят в chrome seat dockkit в правом конце верхней полосы (`SidebarRight.tsx:17-20,277-293`). Геометрическое разнесение строк не закрывает кнопки панели. Выбор решения 5 обоснован.
- `fullscreenBox` возвращает `x: -1, y: 0, width + 1, height` (`support.ts:836-838`); Г6 назначает пересчёт и обновление связанных сценариев и golden.
- `--dsh-frame-leading-clearance` наследуется от `.frame[data-sidebar-drawer]` (`AppFrame.module.css:321-328`); `.strip` читает его в `padding-left` (`ActiveTabs.module.css:7`).
- `fork:invariants` прогоняет тесты `ui-theme` и `ui-sidebar` (`package.json:253`); юнит их не меняет, рейл и хайрлайн сохраняются.

### Словари, документация, тестовая среда

- Восемь словарей `zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt` экспортируются из `locales.ts`. `locale/*.json` содержат только `meta`. Ключи `status.unread`, `tab.empty`, `tab.close`, `tab.aria`, `tab.updated` существуют. Г7 добавляет ключи только в восемь словарей. Требование совместимо с типизацией (уточнение формы — находка 4).
- `groups-locales.client.spec.ts`, `session-actions.client.spec.tsx`, `browser-styles.client.spec.ts` (ожидание `0 0 244px` строка 261) существуют; Г7 назначает их обновление в функциональных срезах.
- Пары и sidecar существуют для `ui-layout`, `ui-sidebar-right`, `ui-workspace` README и `docs/subsystems/web-client.md`. README `ui-layout` описывает трёхколоночную раскладку; README `ui-sidebar-right` содержит «Covers the entire viewport» (строка 46). Правки Г7 соответствуют фактическому тексту.
- Golden-каталоги `expected/shortcuts/`, `shortcuts-desktop/`, `shortcuts-workspace/`, `layout-bottom/` существуют; подписи локализованы («Edit shortcut for…», «修改…快捷键»), id `page.close` в них отсутствует. Утверждение Контекста точно.
- Тестовый харнесс ставит глобальный `TestResizeObserver` с синхронным колбэком по `observe` и рабочим `disconnect()` (`scripts/test-dom-environment.ts:7-26`). Образец опционального `matchMedia` существует в `ui-attachment/src/AttachmentRail.tsx:33-36`. Помощник `cssRule` существует в `active-tabs.client.spec.tsx:131`.
- Поставляемый Chromium: `apps/web` резолвит playwright 1.61.1 с Chromium 149.0.7827.55; прецедент `animation-timeline: scroll(self inline)` через `@supports` есть в `ui-dockkit` (`dockkit.module.css:323-329`). Утверждение Контекста точно.
- `Menu` из `ui-primitives` поддерживает `open`, `anchor`, `onClose`, `portal`, `align: 'end'`, `selectedId`, `maxVisibleRows`, `MenuItem.icon`, `MenuItem.shortcut` (`Menu.tsx:208-242,25-27`). `MarqueeText` и `useHoverMarquee` экспортируются (`ui-primitives/src/client/index.ts:31`). Иконки `IconArchiveOutlineRegular` и `IconTrashOutlineRegular` существуют (`icons/index.tsx:538,262`) и уже импортируются `ui-workspace`. `StateDot` рисует спиннер для `ongoing` и галочку для `done` в appearance `step`; сохранение собственного круга `statusDot` обосновано.
- Правила тестов и снапшотов соблюдены. Keyless e2e на `launchWebScaffold`. `snapshots/` не меняется. Replay-лейна названа. Golden обновляются осознанно. `test:gui:changed` соответствует политике форка. Модель-видимые поверхности, `SessionEventMap`, серверный код, `package.json` и манифесты `dsh.client` не меняются. `upgrade: none` обоснован.
