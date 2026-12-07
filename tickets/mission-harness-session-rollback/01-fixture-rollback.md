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
## Отчёт исполнения

Дата: 2026-12-07. Ветка `mission-harness-rollback`, база — открывающий коммит юнита (`docs(kb): slice the mission-harness-session-rollback unit into its accepted ticket`). Срезы: `fix(mission): roll the fixture Session back when Agent setup throws`, `test(mission): trace the rollback proofs and run the checkout invariant before the Session count`, `test(mission): pin the controller refusal to the preset mount failure`.

### Критерии приёмки

1. **К1.1 (Г1).** [01-evidence/harness-spec.txt](01-evidence/harness-spec.txt): финальный пиннутый тест красный на базовой фикстуре (2 failed — лишняя сессия в обоих кейсах), зелёный после правки (2 passed); идентичность маркера и пустота обоих реестров проверены прямым кейсом, контроллерный отказ пиннут к `gateway/internal` + `unknown preset missing-preset`.
2. **К1.2 (Г2).** [01-evidence/service-edges.txt](01-evidence/service-edges.txt): красный на базе `2 → 3`; базовая проба с переставленными ассертами доказывает checkout-половину зелёной на базе (worktree-ассерт исполнен и прошёл, падение на счётчике сессий); после правки зелёный. Полный файл service-edges — 11/11 в [01-evidence/final-green.txt](01-evidence/final-green.txt).
3. **К1.3 (Г4).** [01-evidence/mission-package.txt](01-evidence/mission-package.txt): 20 файлов / 207 тестов, exit 0. [01-evidence/gates.txt](01-evidence/gates.txt): typecheck 5/5 (переснят на конечном дереве после пиннинга), `check:ci:static` 71/71, `test:docs` 21/21. Прогон в worktree тикета; чужих базово-красных не встречено, `hooks.md` не понадобился.
4. **К1.4 (Г5).** [01-evidence/kb.txt](01-evidence/kb.txt): индекс пересобран, `lint --strict` 0 ERR / exit 0; WARN I8 предсуществующий, не вырос.
5. **К1.5 (Г3).** Пост-мержный: выполняется после слияния, запись — под строкой `Статус: влит`.

### Ревью-панель (один прогон, один раунд правок)

Роли: reviewer-spec (qwen4-max, medium), reviewer-tests (glm-5.3, high), reviewer-code (deepseek-flash, max) — все живы, вердикты «принять с находками». reviewer-kb — названный пропуск: документов KB в диффе тикета нет. Паков нет (`.agents/packs` отсутствует) — механических гейтов пака ноль.

Триаж 7 находок P3 (P1/P2 нет):
- маркеры трассировки в harness.spec.ts — правка влита;
- имена артефактов К1.1/К1.2 — red+green сведены в названные файлы;
- checkout-половина без базового артефакта — базовая проба выполнена, лог в evidence;
- отказ контроллера не пиннут — правка влита, краснота финального теста на базе переснята;
- «перестановка не закоммичена» и «final-green обрезан» — отклонены: устаревшее чтение, перестановка в коммите, лог полный (23 строки, 13/13);
- «gates.txt отсутствует» — снято завершением прогонов.

### Охранники

- Прод-дифф пуст: `git diff` от базы юнита до HEAD по `packages/core packages/api packages/experimental/mission/src` — пусто; изменены только три файла в `packages/experimental/mission/tests`.
- Успешный путь создания не задет: миссионный пакет 207/207 без правок ожиданий существующих тестов.

### Отклонения от спеки

не было.

Статус: влит 2026-12-07

К1.5 (Г3) закрыт после мержа: комментарий-разбор — https://github.com/ntin60775/deepseek-harness/issues/18#issuecomment-7468016141, ишью 18 — CLOSED / COMPLETED (`gh issue close --reason completed`). Прод-код не менялся; причина `completed` — утечка устранена в фикстуре, отчёт об ошибке был верным.
