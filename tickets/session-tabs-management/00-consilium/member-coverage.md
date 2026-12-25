# Член консилиума: покрытие — session-tabs-management

Маршрут: `lead` → `critic-coverage` (дочерний агент). Модель: `deepseek-v4.1-flash-1214`. Уровень: не виден. Проекция: `покрытие`. Статус: `завершён`.

## Трассировка целей

| Обещание цели / решение | Пункт Г | Носитель проверки |
| --- | --- | --- |
| Цель 1: полоса показывает вкладки фиксированной ширины | Г1 | `active-tabs.client.spec.tsx`: CSS `.tab` с `width: 220px`, `flex: none`; keyless e2e с `getBoundingClientRect()` |
| Цель 2: полоса не перекрывается правой боковой панелью | Г6 | `app-frame.client.spec.tsx`, `app-frame-styles.client.spec.ts`; e2e с условием `tabsRect.bottom <= panelRect.top` в трёх состояниях |
| Цель 3: полоса всегда даёт доступ к скрытым за краем вкладкам | Г3 | `active-tabs.client.spec.tsx`: условные стрелки, меню `▾`, `+`; e2e: `scrollLeft`, `mouse.wheel`, выбор пункта меню |
| Цель 4: вкладки переставляются перетаскиванием | Г4 | спеки `navigation`/`UiWorkspace`; `active-tabs.client.spec.tsx`; e2e с `transform` и сравнением `localStorage` после перезагрузки |
| Цель 5: на вкладке есть архивация, удаление и полное меню без потери различия закрытия и изменения сессии | Г1, Г2 | `active-tabs.client.spec.tsx`: колбэки, права, меню; keyless e2e архивации и удаления с отменой и подтверждением |
| Цель 6: полоса получает кнопку новой сессии | Г3 | спека вызова `startSession()` по `+`; e2e: `+` активирует пустую вкладку пространства |
| Цель 7: полоса получает проверенные сочетания клавиш | Г5 | спека регистрации в `ShortcutRegistry` для шести профилей; спеки `resolve`; e2e `Control+Alt+2`, `Control+Alt+BracketRight`, `Control+Alt+KeyW` |
| Решение 1: фиксированная ширина 220 px | Г1 | CSS-спека карточки и keyless e2e |
| Решение 2: высота карточки 55 px и полосы 60 px | Г1 | CSS-спека и e2e геометрии |
| Решение 3: две строки и скрытие времени при hover и `:focus-within` | Г1 | `active-tabs.client.spec.tsx`: CSS и CSS-правила `:focus-within`; keyless e2e |
| Решение 4: три кнопки управления и отдельная кнопка `×`; меню без pin | Г1, Г2 | спека DOM и прав доступа; e2e меню и архивации |
| Решение 5: правая панель не перекрывает вкладки | Г6 | обновлённые спеки геометрии и keyless e2e в трёх состояниях |
| Решение 6: браузерные доказательства | Г2–Г6 | keyless e2e в доказательстве каждого пункта |
| Решение 7: механика из Coddy | Г1, Г3, Г4, Г5 | индикатор `unread`, `+`, переполнение, перетаскивание, фоновое открытие, сочетания |
| Решение 8: отмена старого контракта `session-tabs` | Г1, Г4, Г7 | ширина 220 px, ручной порядок, обновлённые маркеры `invariant:` |
| Решение 9: дефолты сочетаний `primary+alt` | Г5 | спека регистрации на шести профилях (см. находку 1) |
| Решение 10: владелец списка и порядок | Г4 | спеки `reorderTabs`, `ensureOpenTab`, `localStorage` |
| Решение 11: порог жеста, шаг колеса, шаг стрелок, меню `▾` | Г3, Г4 | спеки параметров и keyless e2e |
| Решение 12: поведение команд без цели | Г5 | спеки `blocked` и локализованных причин |
| Решение 13: переиспользование меню и правый клик | Г2 | спека фабрики `contextMenu.button`, `getTriggerProps`; e2e |
| Решение 14: выпуск и персистентность | Г7 | `upgrade: none`, отсутствие изменений под `snapshots/` |
| Решение 15: структура DOM карточки | Г1, Г2, Г4 | проверка отсутствия вложенных `button`; проверка `closest('[data-tab-main]')` |
| Решение 16: план-гейт | — | Процедурное решение; проверяемого критерия не требует |

Рамки проверены отдельно. Ограничение диффа не покрывает правку `packages/client/ui-sidebar-right/README.md` (находка 4). Список обновляемых сценариев в `apps/web/tests` неполон (находка 3). Путь словарей в Рамках не уточнён (находка 2).

## Находки

### 1. Дефолт закрытия вкладки конфликтует с `page.close` на веб-профилях

- **Проекция:** `покрытие`
- **Приоритет:** P1
- **Место:** Г5; решение 9; раздел «Контекст» спеки.
- **Утверждение:** Команда закрытия активной вкладки получает дефолт `primary+alt+KeyW`. Команда `page.close` из `ui-sidebar-right` уже использует этот дефолт в вебе. Реестр обязан бросить `Conflicting shortcut defaults`. Критерий Г5 о регистрации без ошибок на шести профилях недостижим.
- **Доказательство:** `packages/client/ui-sidebar-right/src/client/shortcuts.ts:65-70` задаёт для веба `modifiers: ['primary', 'alt']` и подключает этот дефолт для `web:windows` и `web:macos` у `page.close`. `packages/client/shortcuts/src/client/registry.ts:92-99` проверяет пересечение дефолтов и бросает ошибку. Спека на строке 84 утверждает обратное: у существующих команд с `KeyW` модификатор `primary` без `alt`.
- **Что править:** Исправьте решение 9 и Г5. Выберите другой веб-дефолт команды закрытия вкладки. Либо расширьте рамки и смените веб-дефолт `page.close` с явного согласия оператора. В десктопном профиле конфликта нет: у `page.close` там `primary+KeyW`.

### 2. Словари указаны по неверному пути

- **Проекция:** `покрытие`
- **Приоритет:** P1
- **Место:** Г7; раздел «Рамки».
- **Утверждение:** Г7 требует размещать новые строки в восьми JSON-файлах `packages/client/ui-workspace/locale/`. Фактический словарь интерфейса лежит в `packages/client/ui-workspace/src/client/locales.ts`. JSON-файлы содержат только `meta` с названием и описанием пакета. Спека не называет `locales.ts`.
- **Доказательство:** `packages/client/ui-workspace/src/client/index.ts:71` импортирует словари из `./locales.ts`. Каждый файл `packages/client/ui-workspace/locale/*.json` содержит только ключ `meta`. `packages/client/ui-workspace/tests/groups-locales.client.spec.ts:4` импортирует словари из `src/client/locales.ts`. `scripts/verify-client-ui-i18n.ts:69-74` признаёт владельцем строк файл `locales.ts`. Тип `ShortcutCommandId` объявлен как `Branded<'ShortcutCommandId'>`; перечень команд в типе не ведётся.
- **Что править:** Замените путь словаря в Г7 и Рамках на `packages/client/ui-workspace/src/client/locales.ts`. Укажите все восемь словарей и тип `WorkspaceKey`. JSON-файлы оставьте для `meta` пакета. Добавьте новые ключи подписей и причин `blocked` в этот файл.

### 3. Полноэкранные e2e-проверки и golden не перечислены

- **Проекция:** `покрытие`
- **Приоритет:** P1
- **Место:** Г6; Г7; раздел «Рамки».
- **Утверждение:** После Г6 полноэкранная правая панель начинается на 60 px ниже верха. Она теряет 60 px высоты. Несколько существующих e2e ждут прямоугольник всего viewport. Г7 и Рамки называют только `workspace-groups-active-strip.e2e.ts` и новый сценарий.
- **Доказательство:** `apps/web/tests/support.ts:836-841` возвращает `fullscreenBox` с `y: 0` и `height: viewport.height`. Его сравнивают с панелью в `apps/web/tests/sidebar-right.e2e.ts:654,688,718,753` и `apps/web/tests/details-session-lifecycle.e2e.ts:201,377,412,451`. `apps/web/tests/layout-bottom.e2e.ts:53-56` ждёт `rightbar` и ручки на `top: 0` с полной высотой. Golden `apps/web/tests/expected/layout-bottom/geometry.expected.md:1` хранит `rightbar` и `handles` с `top: 0` и `height: 800`.
- **Что править:** Добавьте эти файлы в Г6 и Г7. Обновите `fullscreenBox` или его вызовы с учётом верхней строки. Пересчитайте golden `layout-bottom`. Иначе прогон `DSH_SNAPSHOT=replay pnpm run test:web` не пройдёт.

### 4. README `ui-sidebar-right` сохраняет ложное описание fullscreen

- **Проекция:** `покрытие`
- **Приоритет:** P2
- **Место:** Г7; раздел «Рамки»; `packages/client/ui-sidebar-right/README.md:39,46`.
- **Утверждение:** README утверждает «Covers the entire viewport» и «fullscreen covers the viewport». После Г6 панель начинается под полосой вкладок. Г7 не называет этот README. Рамки разрешают правки только в `ui-workspace`, `ui-layout`, `apps/web/tests` и `docs`.
- **Доказательство:** `packages/client/ui-sidebar-right/README.md:39,46`. Канон `packages/AGENTS.md:29` требует обновлять README пакета при смене поведения. У README есть пара `README.zh.md` и sidecar `README.i18n.yaml`.
- **Что править:** Внесите README `ui-sidebar-right` и его пару в Г7 и Рамки. Опишите, что fullscreen начинается под полосой вкладок. Пересчитайте sidecar командой `pnpm run verify-translation-pairing --write`.

### 5. README `ui-layout` не содержит обещанного описания `main.tabs`

- **Проекция:** `покрытие`
- **Приоритет:** P2
- **Место:** Г7; `packages/client/ui-layout/README.md`.
- **Утверждение:** Г7 говорит, что README `ui-layout` указывает место `main.tabs` в сетке. В README нет упоминания `main.tabs` и нет описания строк сетки. После Г6 сетка из трёх строк становится контрактом пакета. Формулировка «при необходимости» не обязывает правку.
- **Доказательство:** `packages/client/ui-layout/README.md:2,12,30` описывает три колонки и не описывает `main.tabs`. Поиск по файлу не находит `main.tabs`. Канон `packages/AGENTS.md:29` требует обновить README пакета.
- **Что править:** Потребуйте безусловного обновления README `ui-layout`. Запишите три строки сетки, `grid-column: 2 / -1` для `main.tabs` и размещение `.centerCol`, `.rightbarCol` и `.bottomRow`. Опишите новый контракт высоты правой панели.

### 6. Тест ширины 244 px в `browser-styles.client.spec.ts` не назван

- **Проекция:** `покрытие`
- **Приоритет:** P2
- **Место:** Г7; `packages/client/ui-workspace/tests/browser-styles.client.spec.ts:252,261`.
- **Утверждение:** Тест проверяет `.tab` с `flex: 0 0 244px`. Г7 называет только `active-tabs.client.spec.tsx` и `workspace-groups-active-strip.e2e.ts`. Тест входит в приёмочный прогон `pnpm exec vitest run packages/client/ui-workspace` и упадёт. Г7 также говорит обновить «селектор `flex`» до 220 px. Г1 требует `flex: none` и явный `width: 220px`.
- **Доказательство:** `packages/client/ui-workspace/tests/browser-styles.client.spec.ts:252,261`. Требования Г1 и Г7 в строке 54.
- **Что править:** Добавьте файл в перечень Г7. Замените ожидание `flex` на `none` и добавьте ожидание `width: 220px` и отсутствия `max-width: 100%`. Исправьте формулировку Г7 про «селектор `flex`».

### 7. Тест точного списка команд в `shortcuts.client.spec.ts` не назван

- **Проекция:** `покрытие`
- **Приоритет:** P2
- **Место:** Г5; Г7; `packages/client/ui-workspace/tests/shortcuts.client.spec.ts:101-113`.
- **Утверждение:** Тест фиксирует точный список из семи команд и массив `aria`. Г5 добавляет двенадцать команд: девять переходов, `prev`, `next` и закрытие. Список и массив упадут. Г7 не называет файл.
- **Доказательство:** `packages/client/ui-workspace/tests/shortcuts.client.spec.ts:103,109` сравнивает полный список и массив `aria` через `toEqual`. Новые команды описаны в Г5.
- **Что править:** Добавьте файл в Г5 и Г7. Дополните ожидаемые id и `aria`. Добавьте проверку конфликтов на всех шести профилях (см. находку 1).

### 8. Обновление JSDoc не названо

- **Проекция:** `покрытие`
- **Приоритет:** P3
- **Место:** Г7; `packages/client/ui-workspace/src/client/navigation.ts`; `packages/client/ui-workspace/src/client/shortcuts.ts`; `packages/client/ui-workspace/src/client/contract/slots.ts`.
- **Утверждение:** Канон требует обновлять JSDoc при смене поведения. Г7 перечисляет README и документы подсистем, но не JSDoc. Новый метод `UiWorkspace.reorderTabs` и изменённая сигнатура `installWorkspaceShortcuts` нуждаются в контрактных комментариях.
- **Доказательство:** `packages/AGENTS.md:29`. Интерфейс `UiWorkspace` в `navigation.ts:48` и JSDoc `installWorkspaceShortcuts` в `shortcuts.ts`.
- **Что править:** Добавьте в Г7 требование обновить JSDoc перечисленных экспортов. Укажите, что проверка `verify-export-jsdoc` остаётся зелёной.
