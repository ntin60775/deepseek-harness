# 02-profile-audit — профильный аудит против домержевой базы (Г6 / К4.2)

Дата: 2026-12-15. Ветка `sync/rc2` в worktree, база сравнения — `.scratch/fork-upgrade/profiles.json`
(машинно-локальный, не коммитится). Аудит гоняет `pnpm dsh --profile <name> --dump-config` из корня worktree,
то есть собирает **слитое** дерево.

## Базовая линия

| | Домержевая база | Новая база |
|---|---|---|
| файл | `.scratch/fork-upgrade/profiles.json` (копия — `02-profile-baseline-pre-merge.json`) | `.scratch/fork-upgrade/profiles.json` |
| `generatedAt` | `2026-12-14` | `2026-12-14` (поле — дата UTC) |
| время записи | 2026-12-14 22:41 +0200 (тикет 01, до merge-коммита) | 2026-12-15 01:49 +0200 (после сверки) |
| цель мержа (тег `dsh-v0.3.0-rc.2`) | влита коммитом 2026-12-15 01:30 +0200 | то же |
| записи профилей | headless 103 / sdk 117 / web 356 | headless 106 / sdk 126 / web 393 |
| запись OntoShip | `web -> ontoship-layouts\|dsh-ontoship` | `web -> ontoship-layouts\|dsh-ontoship` |

Домержевая база записана за 2 часа 49 минут до коммита, влившего тег — это и есть условие «`generatedAt`
раньше merge-коммита»: сравнение не пустое. Новая база записана уже после мержа (mtime 2026-12-15 01:49), и
её поле `generatedAt` — дата UTC, а не доказательство записи до мержа; этим условием она не прикрывается и
здесь не прикрывается.

## Сверка потерь со старой базой

`pnpm run fork:profile-audit --strict` против домержевой базы — код 1, потери (`02-audit-before.txt`).
Ни одна потеря не является выключенным инструментом: все строки, кроме последней, — переименования пакетов целью.

| Потерянная запись | Где она в слитом дереве | Чем подтверждено |
|---|---|---|
| `session\|@deepseek-ai/dsh-session` | `session\|@deepseek-ai/dsh-session-store` | пакет `packages/core/session-store` в цели; id записи не изменился |
| `tool-executor-native\|@deepseek-ai/dsh-tool-executor-native` | `tool-registry-native\|@deepseek-ai/dsh-tool-registry-native` | каталог `packages/core/tool-registry-native` есть в теге `dsh-v0.3.0-rc.2`, `tool-executor-native` — нет |
| `tool-executor-ptc\|@deepseek-ai/dsh-tool-executor-ptc` (+`[disabled]`) | `tool-registry-ptc\|@deepseek-ai/dsh-tool-registry-ptc` (+`[disabled]`) | каталог `packages/core/tool-registry-ptc` в теге, `tool-executor-ptc` — нет; disabled-состояние сохранено |
| `tool-office\|@deepseek-ai/dsh-tool-office` (sdk, web ×2) | `tool-document\|@deepseek-ai/dsh-tool-document` | каталог `packages/document/tool-document` в теге, `tool-office` — нет |
| `cordis-inspect-providers\|@deepseek-ai/dsh-tool-cordis/host` | `cordis-host-runner\|@deepseek-ai/dsh-cordis-host-runner` (+ `tool-cordis`) | подпуть `/host` ушёл в отдельный пакет `packages/extensions/cordis-host-runner` |
| `ui-missions\|@deepseek-ai/dsh-client-ui-mission` | записи нет по решению | оператор 2026-12-15 вывел `client-ui-mission` из дерева и UI (журнал тикета 03); потеря санкционирована, не поглощена |

Добавленных записей больше, чем потерянных (headless 103 → 106, sdk 117 → 126, web 356 → 393): цель принесла новые бандлы
(computer-use, remote-connection, script-realm, recommender-семейство, `working-directory-context` и т. д.) —
это её состав, а не восстановление потерь.

## Запись и повторный прогон

- `pnpm run fork:profile-audit --record` — код 0, база перезаписана (`02-audit-record.txt`); запись сделана
  **после** сверки таблицей выше.
- `pnpm run fork:profile-audit --strict` — код 0, в выводе нет `(отсутствует)`, есть строка
  `ok web: ... записи 393 ...` и запись OntoShip (`02-audit-strict.txt`).
- schema-ошибок не добавилось: у `web` одна и та же записанная ошибка `unrecognized Loader tree carrier`
  была и в домержевой базе.

Машинно-локальный `profiles.json` скопирован в `.scratch` основного чекаута: следующий мерж должен сравнивать
уже с после-мержевым состоянием. Домержевая копия сохранена в `02-profile-baseline-pre-merge.json` и восстанавливается
через `--record` при откате.

## Названный пробел (вне К4.2)

`pnpm dsh --profile web --dump-config` печатает `patch: entry "ui-missions" not found`: в
`~/.dsh/profiles/web/cordis.patch.yml` осталась строка, которая настраивала снятый `client-ui-mission`.
Профиль по «Ограничениям» спеки до переключения `:3080` не меняется, поэтому строка не тронута; живой пробе
0.3.0 (тикет 05, Г8) она даст предупреждение в логе старта, и снимать её нужно там же, где переключается хост.
`--strict` аудита на это предупреждение не падает: записи в композиции нет ни до, ни после.
