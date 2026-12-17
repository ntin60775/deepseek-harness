# Тикет 07 — Политика корпуса, фикстуры и зелёный снапшот

Блокеры: 05.
Спека: [docs/plans/upstream-sync-030-rc2.md](../../docs/plans/upstream-sync-030-rc2.md), пункты «Готово» Г11–Г12, решения оператора 2026-12-15, 2026-12-16 и 2026-12-17.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Доисследование

Команды, замеры и проверенная процедура — в [00-pre-investigation.md](06-evidence/00-pre-investigation.md) (разделы К7.1–К7.2). Доисследование проведено 2026-12-16 для бывшего тикета 06 до его перерезки на 06–09. Девять падений `test:snapshot` дают устаревшие fork-only v5-фикстуры, которые перекрывают обновлённые апстримные v4-входы; они переснимаются из v4, и сценарии зелёные без правок рантайма. Два предполагавшихся рантайм-дефекта (восстановление объявленных тулов, смена модели с компакцией) не воспроизводятся; реальная правка — допуск v4 в политике корпуса.

## Демо-путь

На `sync/rc2` политика корпуса допускает v4, устаревшие fork-only v5-фикстуры пересняты из апстримных v4-входов, `pnpm run test:snapshot` на Node 24 зелёный целиком по 332 сценариям, [issues/01](../../issues/01-session-resume-v4-and-model-switch.md) закрыт с причиной «устаревшие v5-фикстуры и политика корпуса».

## Критерии приёмки (падают на базовом коммите)

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К7.1 | Г11 | tickets/upstream-sync-030-rc2/07-evidence/01-corpus-and-fixtures.md | probe tickets/upstream-sync-030-rc2/07-evidence/01-corpus-and-fixtures.md | Политика корпуса допускает v4 как законное поколение рядом с baseline v3 и текущим v5, spec-тест покрывает v4, `snapshots/AGENTS.md` отражает правило. Устаревшие fork-only v5-фикстуры пяти сценариев пересняты из апстримных v4-входов (перед refresh удалены), у `office-progressive-ptc-scoped` появился новый v5 и обновлён `system-prompt.expected.md`; ни один v4-вход и ни одна историческая генерация не изменены. Восстановление объявленных тулов и смена модели с компакцией проверены без правок рантайма: `packages/document/tool-document/tests/activation.spec.ts` уже покрывает старые имена, фокусные прогоны девяти сценариев зелёные; оба рантайм-дефекта из issues/01 не воспроизводятся (см. [00-pre-investigation.md](06-evidence/00-pre-investigation.md)). На базе: девять сценариев падают из-за устаревших v5-фикстур, корпусная политика красная на v4. |
| К7.2 | Г12 | tickets/upstream-sync-030-rc2/07-evidence/02-snapshot-green.md | probe tickets/upstream-sync-030-rc2/07-evidence/02-snapshot-green.md | `pnpm run test:snapshot` на Node 24 выходит с кодом 0 по всем 332 сценариям; ожидания изменены только в файлах из К7.1 (шесть v5 и один prompt), дифф expected просмотрен; ни один файл исторического поколения не изменён, `SESSION_FORMAT_VERSION = 5` и пакет `session-format-v4-to-v5` на месте; `issues/01` переведён в `closed` с причиной «устаревшие v5-фикстуры и политика корпуса, рантайм-дефектов не найдено». На базе: 10 падений, `issues/01` открыт. |

## Охранники

- Ожидания семейства переснимаются только из апстримных v4-входов: устаревший v5 удаляется до `refresh`, иначе refresh возьмёт его как скрипт и закрепит старое поведение; `test:snapshot:record` — только с `DEEPSEEK_API_KEY` и согласием оператора.
- Быстрый рецепт «позеленить» — прогнать refresh поверх устаревшего v5 и закрепить старое поведение; он запрещён. Зелёный снапшот обязан следовать за корректным выбором входа.
- Ручные правки файлов сессий агента для перевода на новый формат запрещены решением оператора 2026-12-15 — допустима только штатная миграция читателем при открытии.
- Тест, воспроизводящий старое поведение, не переписывается под него; ожидаемое значение берётся из поведения тега `dsh-v0.3.0-rc.2`, где эти сценарии зелёные.
- `:3080` не рестартится; push не делается; значения commit id в отчёт не переносятся.

## Примечания исполнения

- `master` fast-forward — конец тикета 09, не начало: до зелёного К7.2 ветка `sync/rc2` остаётся единственным носителем мержа.
- `issues/01` закрывается с причиной «устаревшие v5-фикстуры и политика корпуса», а не с рантайм-дефектами; живая проверка резюма моделью для закрытия не требуется.
- Доказательства — в `tickets/upstream-sync-030-rc2/07-evidence/`, отметка в этом файле.

## Отчёт исполнения (2026-12-17)

Критерии К7.1 и К7.2 закрыты. Политика корпуса допускает v4 рядом с baseline v3 и текущим v5, spec-тест покрывает v4, `snapshots/AGENTS.md` и README пакета отражают правило. Пять устаревших fork-only v5-фикстур пересняты из апстримных v4-входов после удаления; у `office-progressive-ptc-scoped` появился новый v5 и обновлён `system-prompt.expected.md`; ни один v4-вход, историческая генерация и `writer.expected.jsonl` не изменены. `pnpm run test:snapshot` на Node 24 зелёный: 329 passed / 3 skipped из 332, exit 0; [issues/01](../../issues/01-session-resume-v4-and-model-switch.md) закрыт с причиной «устаревшие v5-фикстуры и политика корпуса, рантайм-дефектов не найдено». Рантайм не менялся: `restore()` и смена модели с компакцией уже покрыты тестами, оба дефекта не воспроизводятся. Доказательства — [01-corpus-and-fixtures.md](07-evidence/01-corpus-and-fixtures.md), [02-snapshot-green.md](07-evidence/02-snapshot-green.md), логи в той же папке.

### Проверки

| команда | итог |
|---|---|
| `pnpm exec vitest run scripts/session-snapshot-corpus-policy.spec.ts` | exit 0, 22 passed — [corpus-policy.log](07-evidence/corpus-policy.log) |
| `pnpm exec vitest run --config vitest.snapshot.config.ts scripts/session-snapshot-corpus.corpus.ts` | exit 0, 4 passed — [corpus.corpus.log](07-evidence/corpus.corpus.log) |
| `pnpm exec vitest run --config vitest.snapshot.config.ts snapshots/session/headless.snapshot.ts -t 'office-|model-switch-compaction'` | exit 0, 10 passed / 253 skipped — [focused-nine.log](07-evidence/focused-nine.log) |
| `pnpm exec vitest run packages/document/tool-document/tests/activation.spec.ts` | exit 0, 26 passed — [activation.log](07-evidence/activation.log) |
| `pnpm run test:snapshot` | exit 0, 329 passed / 3 skipped из 332 — [snapshot-full.log](07-evidence/snapshot-full.log) |
| `pnpm run test:docs` | exit 0, 22 passed, 0 failed |

### Ревью-панель

Один прогон, сокращённая панель на раскладке OntoShip `fresh` по решению оператора 2026-12-17: `reviewer-spec` — принять с находками (P3: «девять падений» при 10 failed в логе; P3: нет отметки исполнения и статуса в тикете), `reviewer-kb` — принять с находками (P2: `docs/reference/fork-known-red-baseline.md` утверждает десять красных snapshot и открытый `issues/01`; P3: тот же счёт падений). P2 и оба P3 исправлены в этом проходе: базовая таблица known-red приведена к зелёному прогону и закрытому ишью, формулировка лога исправлена, отчёт и статус добавлены в тикет.

Панель: reviewer-spec → cash-latest-high, high; reviewer-kb → cash-latest-high, high; reviewer-code и reviewer-tests не запускались по решению оператора — названный пробел.

### Пробелы

- `reviewer-code` и `reviewer-tests` не запускались по решению оператора 2026-12-17; код и тесты отдельной ролью не ревьюились.
- Полный `test:gui`, replay-лайн `test:web` и unit-лайн целиком не гонялись — рамки юнита.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- `:3080` не перезапускался; значения commit id в отчёт не переносились.
- Push не делался — вне рамок тикета; коммиты остаются на `sync/rc2`.

Статус: влит 2026-12-17

sync: `origin` настроен, push вне рамок тикета по спеке; коммиты остаются на `sync/rc2`.
