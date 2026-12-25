# Член консилиума: окружение — session-tabs-management

- Маршрут: субагент `critic-env` сессии lead; модель qwen3.8-flash; роль-роут раскладки не передан явно.
- Уровень: критик, проекционная валидация спеки, первый проход консилиума.
- Проектция: окружение — допущения спеки о хосте, браузере, DOM API, версиях и путях.
- Статус: завершён.

## Находки

### 1. Г4 не подавляет клик после завершённого перетаскивания

- Проектция: окружение (поведение браузера).
- Приоритет: P1.
- Место: Г4 (строка 51), «Перестановка не меняет основную сессию»; ActiveTabs.tsx:167.
- Утверждение спеки: перетаскивание карточки через `setPointerCapture` не активирует сессию; e2e проверяет «активная сессия не переключилась».
- Доказательство: `packages/client/ui-workspace/src/client/groups/ActiveTabs.tsx:167` — `onClick={() => { activate(spaceId, session.id) }}` на `data-tab-main`. Браузер шлёт `click` после `mousedown`+`mousemove`+`mouseup`. Спека нигде не называет suppressor: поиск `suppress`/`trailing` по `docs/plans/session-tabs-management.md` пуст. Текст `docs/plans/session-tabs-management.md:51` задаёт только предикат старта `element.closest('[data-tab-main]')`. Ретаргет `click` на элемент захвата зависит от реализации браузера и непредсказуем как контракт. В jsdom `vi`-диспанс `click` идёт прямо на кнопку, `activate` срабатывает гарантированно.
- Что править: добавить в Г4 явный пункт: после закоммиченного или отменённого драга следующий `click` по карточке игнорируется (флаг-подавитель на одно событие). Добавить проверку в спеку `active-tabs.client.spec.tsx` и в keyless e2e Г4.

### 2. Г3 ошибочно описывает ResizeObserver в jsdom

- Проектция: окружение ( тестовый хост).
- Приоритет: P2.
- Место: Г3 (строка 50), «отсутствие ResizeObserver в jsdom обрабатывается условной проверкой typeof ResizeObserver !== 'undefined'».
- Утверждение спеки: в тестовом jsdom `ResizeObserver` отсутствует, нужен `typeof`-guard.
- Доказательство: чистый jsdom 29.1.1 не имеет `ResizeObserver` — проба `node_modules/.pnpm/jsdom@29.1.1.../lib/api.js`: значение `undefined`. Но харнесс репо ставит заглушку до каждого jsdom-теста: `scripts/test-dom-environment.ts:29-35` определяет `TestResizeObserver` глобально. Значит в лэйне юнитов `typeof ResizeObserver !== 'undefined'` всегда `true`, false-ветка guard недостижим, гейт покрытия требует `v8 ignore`. Заглушка вызывает колбэк синхронно при `observe` с нулевыми размерами (`offsetWidth` jsdom равен 0): `scripts/test-dom-environment.ts:12-21`.
- Что править: переформулировать пункт Г3: ссылаться на `scripts/test-dom-environment.ts`; описать нулевую первую поставку и обязательство тестов подменять геометрию через `Object.defineProperty` (образец `packages/client/ui-attachment/tests/attachment-rail.client.spec.tsx:41-53`).

### 3. Спека не называет остальные отсутствующие в jsdom API, на которые опираются Г3 и Г4

- Проектция: окружение (тестовый хост).
- Приоритет: P2.
- Место: Г1–Г4 (строки 48–51), разделы «Доказательство» компонентных спек.
- Утверждение спеки: компонентные спеки проверяют стрелки, колесо, меню, драг и автоскролл в jsdom.
- Доказательство: прямые пробы jsdom 29.1.1 (`/tmp/jsdom-probe.mjs`, `/tmp/jsdom-probe3.mjs`): `Element.prototype.scrollBy`, `scrollTo`, `scrollIntoView`, `setPointerCapture`, `hasPointerCapture`, `releasePointerCapture` — `undefined`; `window.matchMedia` — `undefined`; `window.CSS` — `undefined`; присваивание `scrollLeft` не генерирует событие `scroll` (проба 2). Репо уже решает это: guard `typeof selected.scrollIntoView === 'function'` в `ActiveTabs.tsx:83-84`; ленивый `matchMedia` с optional chaining в `ui-attachment/src/AttachmentRail.tsx:33-36`; стабы `scrollBy`/геометрии в `attachment-rail.client.spec.tsx:41-53`; стаб `handle.setPointerCapture` в `ui-workspace/tests/session-panel.client.spec.tsx:344`.
- Что править: в Контекст или Г3/Г4 добавить явный перечень: реализация обязана защищать `setPointerCapture` и `scrollIntoView` через `typeof`, читать `prefers-reduced-motion` через опциональный `matchMedia`; компонентные спеки Г3–Г4 обязаны стабить `Element.scrollBy/scrollTo`, геометрию и `setPointerCapture` по образцу `attachment-rail.client.spec.tsx`. Иначе тесты падают по чужой причине (`TypeError`), а не по дефекту.

### 4. Г6 смешивает ширину окна браузера и ширину `.frame`

- Проектция: окружение (источник размера).
- Приоритет: P3.
- Место: Г6 (строка 53), «ширина окна 720 px (autoFullscreen, drawer сайдбара)» и условие `viewportWidth < 768`.
- Утверждение спеки: e2e выставляет ширину окна, панель уходит в autoFullscreen по порогу 768.
- Доказательство: `viewportWidth` — ширина элемента `.frame`, а не `window.innerWidth`: `packages/client/ui-layout/src/client/AppFrame.tsx:160` читает `layoutInfo.viewportWidth`, `AppFrame.tsx:171-173` пишет `el.getBoundingClientRect().width` с `frameRef`. `autoFullscreen` считается от пропса: `packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:409` — `viewportWidth < 768`; `SIDEBAR_DRAWER_BREAKPOINT = 768` лежит отдельно в `ui-layout/src/client/columns.ts:21`. В веб-стенде значения совпадают: `packages/client/web/src/base.css:5-9` задаёт `html, body, #root { height: 100%; margin: 0 }` без паддингов; `.frame` занимает всю ширину (`AppFrame.module.css:1-8`); у e2e нет OS-рамок. На десктопе Windows caption добавляет только вертикальный паддинг (`AppFrame.module.css:27-31`).
- Что править: в Г6 назвать источник размера — измеренная ширина `.frame`; указать, что равенство окну верно для web-стенда без OS-рамок.

### 5. Г3 не оговаривает асинхронность smooth-прокрутки в e2e

- Проектция: окружение (браузер).
- Приоритет: P3.
- Место: Г3 (строка 50), e2e-доказательство «клики по ‹ и › меняют scrollLeft», «mouse.wheel … меняет scrollLeft».
- Утверждение спека: клики и колесо сразу меняют `scrollLeft`.
- Доказательство: реализация прокручивает с `behavior: 'smooth'` (Г3, кроме reduced-motion); Chromium анимирует прокрутку, `scrollLeft` растёт несколько кадров. Мгновенное чтение после `page.mouse.wheel` даёт переходное значение, assert может быть нестабильным. Прецедент ожиданий: `apps/web/tests/support.ts:268` создаёт страницу без подавления анимаций; `prefers-reduced-motion` в e2e не эмулируется.
- Что править: в доказательство Г3 добавить: читатель `scrollLeft` стабилизация через `expect.poll`/`waitForFunction`, либо явная эмуляция `reducedMotion: 'reduce'` для детерминизма.

### 6. Г5 не называет риск guard'а AltGraph для `Control+Alt` на Windows

- Проектция: окружение (браузер).
- Приоритет: P3.
- Место: Г5 (строка 52), «Control+Alt+2 при фокусе в поле ввода композера».
- Утверждение спеки: встроенный guard `getModifierState('AltGraph')` защищает только текстовый ввод, сочетания работают в редактируемых полях.
- Доказательство: `packages/client/shortcuts/src/client/dom.ts:77-93` — любое истинное `getModifierState('AltGraph')` помечает жест `composing` и отбраковывает команду. На Linux-стенде Playwright (us-раскладка, левые Control+Alt) AltGraph неактивен, e2e пройдёт. В Chromium на Windows Ctrl+Alt трактуется как AltGr для ряда раскладок, команда в композере может не сработать; спека это не называет. Прецедент риска уже живёт в проде: веб-профили `web:windows` регистрируют `primary+alt` (например KeyP в `ui-sidebar-files`).
- Что править: в Г5 или Контекст явно записать допущение: guard отсекает только AltGraph-ввод; поведение `Control+Alt` на Windows проверить на реальном профиле или зафиксировать как известное ограничение.

## Проверенные допущения без правок

- Chromium e2e: `playwright` резолвится в 1.61.1 (`pnpm-lock.yaml:32245`), браузер `chromium-1228` = Chrome for Testing 149.0.7827.55 (проба `chrome --version`). `animation-timeline: scroll(self inline)` стабилен с Chrome 115, `@property` с 111, CSS anchor positioning с 125. Претензия Г3 корректна.
- Прецедент в проде: `ui-dockkit/src/client/components/dockkit.module.css:264-277` объявляет `@property`, `dockkit.module.css:323-330` использует `@supports (animation-timeline: scroll(self inline))`. E2e-сценарии (`apps/web/tests/support.ts:268`, `chromium.launch()` без флагов) запускают панель dockkit без падений. Особые флаги браузера не нужны.
- `Menu` с `portal: true`: `Menu.tsx:683` рендерит список в `document.body`; `Menu.module.css:44-56` задаёт `left: max(12px, anchor(left))`, `max-width` наследуется из `Menu.module.css:35`. Базовая расстановка при `align: 'start'` у правого края переполняет вьюпорт, но `position-try-fallbacks` (`Menu.module.css:56`, блоки `--dsh-menu-wide-*` с `justify-self: safe ...`, строки 96-121) прижимают список к окну с полями 12 px. Авто-переворот по вьюпорту есть, пункт не вылезает.
- Закрытие `Menu` при скролле: слушателей `scroll` у `Menu.tsx` нет; закрытие идёт по внешнему `pointerdown`, `Escape`, выбору и blur в iframe (`Menu.tsx:542-547`). Портал отслеживает anchor средствами CSS anchor positioning; кнопка `▾` стоит в закреплённом блоке вне `.tabs`, поэтому скролл контейнера меню не двигает и не закрывает.
- `event.target.closest`: `SVGElement.closest` в jsdom присутствует (проба 3); клик по SVG цели — `Element`, рантайм безопасен. Строгий TS требует сужения: паттерн репо `event.target instanceof Element ? event.target.closest(...)` (`Menu.tsx:425`, `Menu.tsx:609`). Формулировке Г4 достаточно добавить ссылку на сужение при реализации; отдельной правки спеки не требует.
- `PointerEvent`, константы `WheelEvent.DOM_DELTA_LINE/PAGE` в jsdom есть (проба 3); обработчик колеса Г3 проверяем в юнитах.
- Пути доказательств существуют: `ui-layout/tests/app-frame.client.spec.tsx`, `app-frame-styles.client.spec.ts`, `ui-workspace/tests/active-tabs.client.spec.tsx`; скрипты `test:gui:changed`, `test:web`, `verify-translation-pairing` объявлены (`package.json:94,84,152`).

## Итог

Находок: 6. P1 — 1, P2 — 2, P3 — 3. Главная угроза: отсутствие suppressor'а клика после драга в Г4 ломает инвариант «перестановка не меняет основную сессию» на реальном Chromium и гарантированно в компонентных спеках.
