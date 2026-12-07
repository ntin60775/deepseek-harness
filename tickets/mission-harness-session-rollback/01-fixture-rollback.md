# Тикет 01 — Откат сессии в фикстуре миссионного харнесса

Блокеры: нет (базовый коммит — открывающий коммит юнита).
Спека: [docs/plans/mission-harness-session-rollback.md](../../docs/plans/mission-harness-session-rollback.md), пункты «Готово» Г1–Г5.
Гейт проекций: [00-projection-report.md](00-projection-report.md), вердикт «инварианты сохранены», триаж оператора 2026-12-07 «править всё подтверждённое».

## Демо-путь

На базовом дереве тикета новые проверки красные: прямой `ctx.agents.create` с падающим `setup` оставляет живую сессию, `sessionController.create` с неизвестным пресетом оставляет живую сессию, `service.execute` с пресетом `unlisted` даёт лишнюю сессию (`2 → 3` на момент записи; числа переснимаются на базе тикета). После правки фикстуры те же проверки зелёные, миссионный пакет зелёный целиком. После мержа — комментарий-разбор в ишью 18 и состояние `closed`; ссылка на комментарий дописана в этот файл под строкой `Статус: влит`.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К1.1 | Г1 | tickets/mission-harness-session-rollback/01-evidence/harness-spec.txt | probe tickets/mission-harness-session-rollback/01-evidence/harness-spec.txt | Прямой кейс `ctx.agents.create({ sessionId, setup })` отклоняется тем же маркером (идентичность), `liveSessions()` и `ctx.agents.list()` пусты; контроллерный кейс с `missing-preset` отклоняется, `liveSessions()` не растёт. Лог несёт оба прогона: красный на базовом дереве (тесты добавлены до правки фикстуры), зелёный после |
| К1.2 | Г2 | tickets/mission-harness-session-rollback/01-evidence/service-edges.txt | probe tickets/mission-harness-session-rollback/01-evidence/service-edges.txt | Тест «leaves no Session or checkout behind…»: число живых сессий после отказа `execute` равно числу до; `git worktree list --porcelain` без checkout-путей миссии; ветка `mission/<id>` осталась. Сессионная половина красная на базе, checkout-половина — инвариант (зелёная на базе) |
| К1.3 | Г4 | tickets/mission-harness-session-rollback/01-evidence/gates.txt | probe tickets/mission-harness-session-rollback/01-evidence/gates.txt | В worktree тикета: `vitest run packages/experimental/mission/tests` зелёный целиком, `typecheck` зелёный, `check:ci:static` зелёный, `test:docs` зелёный (базовый список форка пуст). Чужой базово-красный, если воспроизведётся, записан в hooks.md, а не выдан за свой |
| К1.4 | Г5 | tickets/mission-harness-session-rollback/01-evidence/kb.txt | probe tickets/mission-harness-session-rollback/01-evidence/kb.txt | `gitmark lint --strict`: 0 ERR, exit 0; WARN I8 предсуществующий и не растёт; пересборка индекса выполнена |
| К1.5 | Г3 | tickets/mission-harness-session-rollback/01-evidence/issue-18.txt | probe tickets/mission-harness-session-rollback/01-evidence/issue-18.txt | После мержа этого тикета: комментарий-разбор опубликован (прод откатывает, текла фикстура, ссылки на спеку и коммит), ишью 18 `closed` с причиной `completed`. Отказ `gh` — видимый стоп: ишью `open`, критерий не закрыт и так записан |

## Охранники

- Прод-код не меняется: `git diff <база>..HEAD -- packages/core packages/api packages/experimental/mission/src` пуст.
- Семантика `liveSessions()` и `dispose()` харнесса прежняя; успешный путь создания не задет — существующие миссионные тесты зелёные без правок ожиданий.

## Примечания исполнения

- Порядок доказательства: тесты К1.1/К1.2 добавляются на базовое дерево первыми, красный прогон сохраняется в evidence, затем правка фикстуры и зелёный прогон.
- Ишью 18 не переписывается — только комментарий и закрытие, одной парой после мержа (решение план-гейта 2026-12-07).
- Ревью-панель: роли из `.agents/config.toml`; паков нет (`.agents/packs` отсутствует) — шаг гейтов пака называет ноль.
- Push входит в готовность прохода: `origin` настроен (SSH).