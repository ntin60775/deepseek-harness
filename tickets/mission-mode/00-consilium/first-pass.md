# Первый проход — инварианты

- Дата: 2026-12-02
- Маршрут: qwen-token-plan-max/qwen4-max, xhigh
- Вход: docs/plans/mission-mode.md (прочитана целиком, 97 строк); корпус: docs/ontology.md (целиком, инварианты I1–I6 и I8–I10, I7 вне ядра); восемь закрытых спек `unit: done` — docs/plans/gui-test-loop-policy.md, docs/plans/mermaid-fence-render.md, docs/plans/mermaid-shipped-default.md, docs/plans/mermaid-viewer-scale-zoom.md, docs/plans/subagent-route-visibility.md, docs/plans/transcript-readability.md, docs/plans/upstream-sync-rc3.md, docs/plans/upstream-sync-rc5.md (каждая прочитана целиком, живьём); `invariant:`-маркеры — точный поиск `grep -rn "invariant:" packages scripts docs .agents --include=*.ts --include=*.md`. Канон-арбитр на месте отсутствует (пробел ниже). Локатор-переопределение docs/reference/critic-corpus.md отсутствует — источники читались по путям проекта.

Вытеснение проверено по каждой из восьми: у всех `status: active`, блок-цитат «Заменено.»/`Superseded:` в начале нет, `supersedes` во frontmatter ни одной спеки нет — все восемь входят в корпус. Вне корпуса: docs/plans/mission-mode.md (`unit: open`, проверяемая), docs/plans/verify-md-wrap-kb-scope.md (`status: draft`), docs/plans/doc-budgets-ontoship-region.md (поле `unit` отсутствует).

## Пробелы корпуса

1. **Канон-арбитр отсутствует в проекте.** Живёт во внешнем бандле OntoShip `~/dev/contrib/forks/ontoship-ntin` (скиллы метода в `.agents/skills/` — симлинки туда). Не читался и не подменялся. Следствие: утверждения спеки о методе как таковом (Г4–Г6 «скиллы метода как есть», канонные артефакты `00-*`, `--closure`, форма критериев `probe`) сверены только с тем, что есть в корпусе; канонической сверки не было.
2. **`invariant:`-маркеров в тестах нет — ноль.** Точный grep даёт 20 сырых совпадений, и ни одно не является трассирующим маркером теста: 8 в основном дереве — проза markdown (`packages/interaction/user-questions/README.md:70` и `packages/experimental/client-ui-stats/README.md:121` — «Runtime invariant:»; 6 строк в `.agents/notes/archived/` и `.agents/notes/implemented/`), 12 — дубли во вложенном worktree `.agents/worktrees/rc5-01-audit-ritual` (включая `node_modules`). Единственный комментарий в тест-файле (`apps/web/tests/subagent-conversation.e2e.ts:372`, вне заданного scope поиска) — описательная проза, не маркер. Источник 3 корпуса фактически пуст.
3. **Расхождение внутри источника 2 (I8).** `docs/ontology.md` и поставляемая `.agents/skills/kb-curate/ontology.md` (симлинк на внешний бандл) расходятся с первого `##`: копия бандла несёт строку таблицы `unit` и абзац о поле (`open`/`done`/`cancelled`), проектное зеркало — нет. Пакет внешний → по I8 это WARN, проектная копия авторитетна. Это расхождение корпуса, не находка спеки: передаётся оператору (синхронизация зеркала по процедуре «Изменение модели»).
4. **Полнота индекса (факт, не нарушение).** `docs/plans/README.md` не перечисляет `mission-mode.md`. Инварианты I1–I10 это не нарушает: I3 закрыт исходящими ссылками спеки, I10 — достижимость README из родительского README (цепочка `docs/README.md` → `docs/plans/README.md` замкнута). Названо для оператора.

## Находки

Находок нет.

Сверены все пункты «Готово» (Г1–Г17), «Рамки», «Ограничения», «Демо-путь» и «Контекст» с корпусом; противоречий «спека утверждает то, что корпус запрещает или закрепил иначе» не найдено. Ближайшие сравнения, закрытые без находки:

- Г15 «`verify-product-use` экспериментальную группу пропускает» против mermaid-shipped-default п.3 «пропускает только disabled» — разные сканы одного гейта, оба утверждения истинны: освобождение experimental-пакетов от product-use требования — `scripts/verify-product-use.ts:233,247`, пропуск disabled-строк в скане достижимости — `scripts/verify-product-use.ts:168` (на него и ссылается закрытая спека). Противоречия нет.
- Г3 (пин маршрута durable-событием `model/selection`, заголовок сессии не несёт модели) совпадает с контрактом subagent-route-visibility: значение — записанный выбор `modelSelection` (`next ?? lastUsed`), проекция фолдит `request/header` + `model/selection`, не «резолвнутый» маршрут.
- Г12/Г17/Ограничения (focused-наборы, keyless web-сценарий с голденом, полный `test:gui` только по нужде) совпадают с gui-test-loop-policy (локальные assembled-output лейны обязательны для visible-output правок; полный `test:gui` — только явный запрос, диагностика CI или необъятный diff); «восемь словарей» Г12 совпадает с `SHIPPED_LOCALE_IDS` (mermaid-viewer-scale-zoom, Контекст).
- I4 по самой спеке: каждая ссылка frontmatter и тела разрешается из каталога документа — все цели проверены поштучно (включая `tickets/mission-mode/mockups/index.html`, `icons.html`, cookbook и все cited-файлы packages).

## Гигиена

Нет. Frontmatter спеки словари I2 не нарушает (`node_type: plan` есть в таблице онтологии, `service: _platform`, `status: active`); I3 закрыт исходящими ссылками (`part_of`, `documents`, `relates_to`); I6 неприменим (`supersedes` нет); I1/I5/I9/I10 спека не затрагивает (новых папок под `docs/` и schema-документов нет, цепочка индексов не меняется).

## Вердикт

инварианты сохранены