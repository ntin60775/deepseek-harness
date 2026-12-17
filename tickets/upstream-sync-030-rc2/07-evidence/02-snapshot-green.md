# 02-snapshot-green — зелёный снапшот и issues/01 (К7.2 / Г12)

Дата: 2026-12-17. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`, Node `v24.22.3`.

## Полный прогон

`pnpm run test:snapshot` — exit 0, `Test Files 4 passed (4)`, `Tests 329 passed | 3 skipped (332)`, 0 failed; лог — [snapshot-full.log](snapshot-full.log). Три skipped-сценария — те же, что в базовом прогоне [05-evidence/02-snapshot-current.log](../05-evidence/02-snapshot-current.log) (там `10 failed | 319 passed | 3 skipped (332)`).

## Ожидания

Изменены только ожидания из К7.1: шесть `session.v5.jsonl` (`model-switch-compaction`, `office-authoring-checker`, `office-progressive-native`, `office-progressive-ptc`, `office-skills`, новый `office-progressive-ptc-scoped`) и `office-progressive-ptc-scoped/system-prompt.expected.md`. Ни один `*.v4.jsonl`, ни одна историческая генерация и ни один `writer.expected.jsonl` не изменены; дифф ожиданий просмотрен, в prompt-сайдкаре только форковое поле `cwd` в схемах `subagent` и `subagent_fork`.

## Формат и миграция

`SESSION_FORMAT_VERSION = 5` (`packages/core/session/src/types.ts:92`), пакет `packages/session/session-format-v4-to-v5` на месте. Корпусная политика теперь допускает v4 рядом с baseline v3 и текущим v5; её spec-тест — 22 passed — [corpus-policy.log](corpus-policy.log), корпусный тест — 4 passed — [corpus.corpus.log](corpus.corpus.log).

## Issues/01

`issues/01-session-resume-v4-and-model-switch.md` переведён в `closed`; строка в `issues/README.md` обновлена. Причина закрытия: «устаревшие v5-фикстуры и политика корпуса, рантайм-дефектов не найдено». Фокусный прогон девяти сценариев — 10 passed / 253 skipped — [focused-nine.log](focused-nine.log); проверка восстановления объявленных тулов — 26 passed — [activation.log](activation.log).

## Пробелы

- Роли `reviewer-code` и `reviewer-tests` в ревью-панели не запускались по решению оператора 2026-12-17.
- Полный `test:gui`, replay-лайн `test:web` и unit-лайн целиком не гонялись — рамки юнита.
- `:3080` не перезапускался; значения commit id в отчёт не переносились.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- Push не делался — вне рамок тикета; коммиты остаются на `sync/rc2`.
