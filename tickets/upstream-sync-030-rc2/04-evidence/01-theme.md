# 01-theme — переклассификация темы OMP и правила композера (Г6 / К4.1)

Дата: 2026-12-15. Ветка `sync/rc2`, база — merge-коммит `dsh-v0.3.0-rc.2` (тикет 03). Внешний репозиторий темы:
`/home/prog7/home/dev/dsh-plugins/theme-omp` (коммит этого прохода — в его собственной истории). Проверка
классификатора — против worktree `$PWD`.

## Реестр переклассификации

`verify/surfaces.json`: было 254 записи, стало 292 (`01-surfaces.diff`, 555 строк диффа).

| Категория | Элементы | Решение |
|---|---|---|
| 1 мёртвый слот | `conversation.session.panel.indicator` | снят: цель 0.3.0 заменила его слотом `conversation.session.panel.activity.*`; клиент его больше не публикует |
| 5 форк-хуков | `data-reply-card`, `data-final-answer`, `data-process-container`, `data-process-surface`, `data-dockkit-strip-scroll` | первые четыре цель сохранила и мерж вернул их публикацию — записи остаются; `data-dockkit-strip-scroll` мёртв (0 публикаций в слитом дереве) — снят |
| 17 новых хуков | `data-activity-badge(s)`, `data-collapsed`, `data-dragging`, `data-drop-target`, `data-failed`, `data-inspect-scope`, `data-retry-row`, `data-section-collapse(d)`, `data-section-fold-icon`, `data-session-panel-grip`, `-motion`, `-moving`, `-reserve`, `data-shimmer-decoration`, `data-subcalls-omitted` | классифицированы: 7 `inherits-dsh` (элементы, которые рисует сам клиент) и 10 `out-of-theme` (маркеры состояния и служебные атрибуты) |
| 24 каталожных слота | `connectors.*`, `conversation.chat.*-actions`, `conversation.input.placeholder`, `conversation.session.panel.activity.*`, `devtools.bottom.tab`, `plugins.item.control`, `settings.general.group.*`, `settings.remoteConnection.*`, `sidebar.right.tab.document.office.*`, `sidechat.conversation` | все `inherits-dsh`: слоты — точки врезки, свою поверхность им не рисуем |
| чужой базово-красный | `data-model-menu` | мёртв и на `master` до мержа (0 публикаций; выжил только `data-model-menu-pane`) — запись снята, иначе `--strict` не может стать зелёным |

Первые две строки таблицы — тот самый набор, который пре-мерж проба цели назвала в спеке
(`docs/plans/upstream-sync-030-rc2.md`, «Контекст»): `MISSING` слот `conversation.session.panel.indicator` и пять форк-хуков.

Сторожевые пути `watch` указывали на три файла, которые цель перенесла в `src/client/`; классификатор молча
пропускает отсутствующий файл, поэтому путь поправлен (иначе часть поверхности выпадала из классификации).
Все 13 путей `watch` проверены на существование в слитом дереве — отсутствующих нет:

- `packages/client/ui-primitives/src/TerminalBlock.tsx` → `.../src/client/TerminalBlock.tsx`
- `packages/client/ui-dockkit/src/components/{TabPanel,TabLayout}.tsx` → `.../src/client/components/…`

Две записи слотов (`forge.review.conversation`, `sidebar.panellist.trailing`) лежали в рабочем дереве репозитория
темы незакоммиченными до этого прохода; они вошли в тот же коммит.

## Правила композера под DOM 0.3.0

Симптом из спеки: композер нового сеанса сжимается в вертикальную полосу при чистой консоли, с выключенной темой
не ломается. Причина найдена живым замером на 0.3.0 (собранный worktree, отдельный `DSH_HOME`, порт 3099):

- 0.3.0 считает ширину чата зарегистрированными свойствами. `--dsh-chat-user-width` попадает в
  `--dsh-chat-content-width-resolved` с синтаксисом `<length>` и начальным значением `0px`.
- Правило темы давало `min(calc(100% - 64px), 1000px)` — процент. Для `<length>` это невалидное значение,
  поэтому псевдоним падал в начальное `0px`, `--dsh-composer-card-max-width` становился `calc(0px + 32px)`,
  и карточка композера сжималась до 32px (замер: 32×162px, полоса).
- Правило переписано в длинах, без процента: `clamp(680px, calc(var(--dsh-conversation-column-width, 0px) - 64px), 1000px)`.
  Меру столбца публикует тот же элемент, у которого читается ось; пол 680px держит первую отрисовку, пока мера не пришла.
- Тот же замер после правки: карточка 966×118px, `--dsh-chat-content-width` = 936px при столбце 1000px.
  A/B в одной странице (inline-переопределение старого значения): 32×162 ↔ 966×118.
- Правило совместимо с 0.2.2, где ось читалась обычными custom properties: `min(100% - 64px, 1000px)` и новое
  `clamp(680px, column - 64px, 1000px)` совпадают при столбце от 744 px; ниже работает пол 680 px, которого
  у старого правила не было (это уже не «одно и то же», а деградация ниже 744).

Диффы: `01-tui-css.diff`, `01-surfaces.diff`. Скриншоты: `01-composer-before.png` (старое правило, карточка-полоса),
`01-composer-fixed.png` (после правки), `01-composer-0.3.0.png` (хост 0.3.0 с темой).

## Пересборка внешних плагинов профиля

- `theme-omp` — пересобран генератором после merge-коммита: `node scripts/build-client.mjs`, вывод `01-build-client.txt`
  (`client.js` 173 176 байт, sha256 `016a713cd490ed43`, проверки контракта, VM-smoke и синтаксиса зелёные).
- `omp-demo-panel`, `dsh-balance-panel` — генератора в репозиториях нет: бандлы `client.js` ведутся вручную.
  Пересборка к ним не применима; проверено, что их носители живы в слитом дереве (`data-content-phase`,
  `data-conversation-content`, `data-conversation-session`, `data-rightbar-col`, слот `conversation.input.right`),
  и что они грузятся в пробном хосте: единственная ошибка консоли — ожидаемая 400 `balance-panel/refresh`
  из-за отсутствия credentials в пробном `DSH_HOME`. **Названный пробел:** «пересобраны» для этих двух плагинов
  означает «перепроверены и не требуют правок», а не «регенерированы».
- `dsh-img-guard` — хост-плагин без браузерного бандла (`index.js`, `locale/`), пересборка не применима по той же причине.

## Проверки

- `node verify/classify.mjs --checkout $PWD --strict` — было `FAILED` (`01-classify-before.txt`: 3 `MISSING`,
  17 новых хуков, 24 новых слота), стало `classify: OK`, код 0 (`01-classify-strict.txt`, 292 записи).
- Классификатор против старого чекаута `master` теперь красный: 24 слота и 13 хуков там ещё не опубликованы —
  это ожидаемое состояние до переключения `:3080` на 0.3.0: тема ведёт таблицу по дереву цели.
- `scripts/build-client.mjs` — код 0.
