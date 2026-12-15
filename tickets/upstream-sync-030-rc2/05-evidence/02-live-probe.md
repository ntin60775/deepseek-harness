# 02-live-probe — живая проба на :3081 и потребители (Г8 / К5.2)

Дата: 2026-12-15. Хост собран из worktree `sync/rc2` (коммит базы мержа + правки тикета 05), `node -v` → `v24.22.3`.
`:3080` не рестартился и не гасился ни на одном шаге.

## Инстанс

- `DSH_HOME=/home/prog7/.dsh-probe-rc2` — новый пустой каталог той же глубины, что `~/.dsh`; перенесены только
  `profiles`, `link:`-зависимости профиля перевешены на абсолютные цели (иначе копия на другой глубине
  резолвит их вне своего корня).
- Credentials и сессии не копировались: каталог создан заново перед стартом. Хост сам пишет
  `.credentials.yaml` со своим веб-токеном при первом старте — хеш файла пробы `d5476e13…` не совпадает с
  живым `ab19d22e…`, то есть это собственный токен пробы, а не копия живых креденшелов.
- `pnpm dsh web --port 3081 --no-open` из worktree, лог — `02-probe-host.log`.
- Инстансов было два. Первый поднят в 10:43 на дереве до правок тикета: сняты экраны шапки, панели, Settings и скриншот композера. После правок (снятие строки `ui-missions`, подъём версий четырёх пакетов, пересборка) проба пересоздана с нуля и поднята заново в 11:16; на ней сняты композер, Plugins и «Раскладки Онтошип», и её каталоги `unica/*` имеют метки 11:16. Отчёт ниже описывает второй инстанс как итоговый; первый подтверждал те же экраны на промежуточном дереве.
- Шапка UI: `DSH Local Build`, версия `0.3.0-rc.2` с пометкой `-dirty` (`-dirty` — незакоммиченные правки тикета).

## HTTP

`curl` по URL с токеном → 303 (переадресация), с cookie-jar по переадресованному адресу → **200**; без токена → 401.

## Лог хоста

Диагностик нет: `grep -cE "skipping profile bundle|is incompatible with dsh|failed to import|patch: entry .* not found"` по логу → **0**. Ни одной строки `skipping profile bundle`, `is incompatible with dsh`, `failed to import` и `patch: entry … not found`. Строка запуска и URL с токеном — в
`02-probe-host.log`.

## Экраны

| экран | что видно | снимок |
|---|---|---|
| композер нового сеанса | поле ввода на всю ширину, не сжато в полосу; селектор рабочей области, переключатель режима, выбор модели, кнопка отправки | `02-probe-composer.png` |
| шапка сеанса и тоггл панели | кнопка `Open right sidebar` открывает правую панель с `Start`, `Workspace files`, `New terminal`, `Browser`, `Session log`, `More tools` | `02-probe-session-header.png` |
| Plugins (список строк снят чтением DOM; снимок показывает верх страницы) | 20 строк: 4 встроенных настройки, 9 экспериментальных, 7 установленных внешних — `1C contour`, `Account balance`, `Image budget guard`, `@local/dsh-omp-demo-panel`, `OMP TUI theme`, `OntoShip layouts`, `Unica`. Элементов с классами `error`/`danger`/`failed` — 0 | `02-probe-plugins.png` |
| Settings → General | диалог `Settings`, вкладки General / Models / Agent presets / Remote connection; на General — язык и тема | `02-probe-settings.png` |
| Раскладки Онтошип | страница рисуется: 2 раскладки (`fresh`, `crisis`), 10 ролей (`chairman`, `critic`, `curator`, `mechanic`, `reviewer-code`, `reviewer-kb`, `reviewer-spec`, `reviewer-tests`, `scout`, `worker`), пул консилиума, 14 маршрутов (`q38`, `qmax`, `glm-high`, `cash-plan`, `ds-low` и остальные), окна пика | `02-probe-layouts.png` |

Консоль браузера — ровно две одинаковые записи:

```
[ERROR] Failed to load resource: the server responded with a status of 400 (Bad Request) @ http://127.0.0.1:3081/balance-panel/refresh:0
```

Это ожидаемый ответ плагина баланса без credentials в пробном `DSH_HOME`; других записей нет.

## Потребители

- **1C-DSH 0.2.0** — копия репозитория в `/tmp/dsh-1c-check` (без `node_modules`, `lib`, `.git`), devDeps
  подняты до `@deepseek-ai/dsh-*` 0.3.0-rc.2 и `@deepseek-ai/cordis` 4.2.0, `pnpm install` — exit 0.
  `pnpm run typecheck` (`tsc -p tsconfig.json --noEmit`) — exit 0, ошибок 0 (лог `02-1c-dsh-typecheck.log`). Юнит-тесты чисто по
  `tests/unit`: 20 файлов, 338 тестов passed, 0 failed (лог `02-1c-dsh-unit.log`). Первый прогон дал 676 тестов, потому что копия
  захватила вложенные worktree `.agents/worktrees/*` со своими спеками — цифра 338 снята прогоном
  `vitest run --dir tests/unit`. В пробном хосте строка `1C contour` стоит включённой и красной не стала.
- **Unica 0.17.0** — плагин грузится: в Plugins строка без красноты, в пробном `DSH_HOME` создан
  `unica/runtimes` (11:16, старт хоста) и `unica/provider-state/daemon-…` (11:16, поднялся демон).
  Мост `dsh/tools.mjs` пинит `@deepseek-ai/dsh-mcp-client: 0.2.2-rc.5`, поэтому импорт
  `resolveReconnectPolicy` резолвится из собственной копии пакета; против хостовой 0.3.0-rc.2 этот
  импорт падает — корневой экспорт снят апстримом (`refactor(mcp): reach mcp-client only through the MCP
  client host`). Проверено: копия моста с локальной константой
  `{enabled: true, initialDelayMs: 500, maxDelayMs: 30000, maxAttempts: 10}` импортируется против rc.2
  (`IMPORT OK`), то есть пин снимается пятью строками на стороне поставщика.
  Живой контракт проверен напрямую, без модели: `serverCommand` поднимает `unica-bootstrap`, MCP-рукопожатие проходит, сервер отдаёт 11 инструментов (`unica.view`, `unica.apply`, `unica.resolve`, `unica.search`, `unica.check`, `unica.diff`, `unica.run`, `unica.docs`, `unica.task.get`, `unica.task.result`, `unica.task.cancel`); `unica.view` отвечает структурированным отказом на отсутствие host-контекста рабочей области — то есть контракт живой, а вызов без меты рабочей области отклоняется по делу. Лог — `02-unica-contract.log`.
  Сужение корневого экспорта не записано в `docs/upgrade-guide/v0.3.0-rc.2/` — названный пробел, задача
  тикета 06.
- **OntoShip** — в пробном хосте проверено, что плагин грузится и рисует страницу «Раскладки Онтошип» (см. выше).
  Сами инструменты вызваны в основной сессии `:3080`: `roles_check` отдаёт раскладку `fresh` с покрытием ролей
  без пробелов, а `spawn_role` в этом проходе поднял исполнителя `consumer-checks` на маршруте `cash-plan-high`.
  Вызов `roles_check`/`spawn_role` внутри пробного хоста не выполнялся — там нет модели и сессии; это названный
  пробел, а не пройденный пункт.

## Ограничения, соблюдённые в проходе

- `:3080` не рестартился и не гасился.
- Проба жила в `~/.dsh-probe-rc2`; `rm -rf` перед пересозданием шёл ровно в этот каталог (путь проверен
  перед удалением), живой `~/.dsh` не трогался. Старый `~/.dsh-probe` не использовался.
- `:3081` поднят только из worktree `sync/rc2`.
