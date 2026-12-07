# Первый проход гейта проекций — mission-harness-session-rollback

- **Маршрут:** `qwen-token-plan-max/qwen4-max` (`[agents.critic]`, `.agents/config.toml:23–25`).
- **Уровень:** `xhigh`.
- **Фокус:** защита инвариантов проекта — diff утверждений спеки с корпусом работающих и стабильных инвариантов (первый проход, до членов консилиума). Внутреннее качество спеки (дыры, рёбра, демо-пути) — не этот проход.
- **Статус:** жив.
- **Дата:** 2026-12-07. Предмет: `docs/plans/mission-harness-session-rollback.md` (76 строк, `unit: open`, `status: active`, `updated: 2026-12-07`, утверждена на план-гейте 2026-12-07).

## Корпус

Читался живьём, не по памяти. Четыре источника скилла `critic` («Первый проход»); локатор-переопределение `docs/reference/critic-corpus.md` отсутствует — источники по путям проекта.

### Источник 1 — канон-арбитр метода OntoShip: ОТСУТСТВУЕТ (пробел 1)

- `docs/reference/` — 10 файлов (`fork-*` references + `README.md`); файла `critic-corpus.md` нет, канона-арбитра нет.
- `.agents/skills/*/SKILL.md` — канона-арбитра нет (поиск `канон`/`арбитр`/`canon-arbiter`/`critic-corpus` по `docs` и `.agents` даёт только прозу закрытых спек и прошлые отчёты гейтов, не документ-канон).
- Пакет метода внешний: `.agents/skills/kb-curate` и `.agents/skills/kb-search` — симлинки на `/home/prog7/home/dev/contrib/forks/ontoship-ntin/skills/*`. Канон в потребительский проект установщиком не приходит (скилл `critic`).
- Пробел назван, источник не подменён другим документом.

### Источник 2 — инварианты онтологии: прочитан целиком

- `docs/ontology.md` (104 строки) — I1–I6 и I8–I10; I7 вне ядра.
- Уровни: жёсткие ERR — I1, I2 по `node_type`, I4, I9, I10; I8 — ERR в репозитории метода, WARN у внешнего пакета. WARN-гигиена — I3, I5, I6 и `service`/`status` в I2 (P1 не несут).
- Движок I8 (`gitmark.py:1066–1081`): `level = "ERR" if PKG_ROOT == root else "WARN"`. Здесь `PKG_ROOT` (ontoship-ntin) ≠ корень проекта → **WARN**.
- Живой прогон `python3 .agents/skills/kb-search/gitmark.py lint --strict`: **0 ERR · 1 WARN (I8×1), exit 0**. Дрейф: проектное зеркало `docs/ontology.md` не несёт строку и абзац поля `unit`, которые есть в пакетной копии `skills/kb-curate/ontology.md`. Дрейф предсуществующий, спекой Г5 назван («не этого юнита и не растёт»).

### Источник 3 — `invariant:`-маркеры тестов: ФАКТИЧЕСКИ ПУСТ (пробел 2)

- Поиск `invariant:` по `packages`, `apps`, `scripts`, `tests` (grep-tool, gitignore-aware, все расширения): трассирующих маркеров тестов **ноль**.
- Сырые совпадения — проза, не маркеры: `packages/interaction/user-questions/README.md:70` и `packages/experimental/client-ui-stats/README.md:121` («Runtime invariant:»), `packages/client/ui-layout/src/client/AppFrame.module.css:195` (комментарий), `apps/web/tests/subagent-conversation.e2e.ts:372` (описательный комментарий «Cold-read data-channel invariant:»), плюс прошлые отчёты гейтов `tickets/mission-mode/00-*`, цитирующие поиск.
- Пробел назван; источник не подменён.

### Источник 4 — действующие контракты закрытых спек: прочитаны целиком

Восемь спек `unit: done`, каждая прочитана живьём целиком; вытеснения нет (у всех `status: active`; блок-цитат «Заменено.»/`Superseded:` в начале нет; `supersedes` во frontmatter нет; целей `deprecated`/`archived` нет):

1. `docs/plans/gui-test-loop-policy.md` (59 строк, updated 2026-11-18).
2. `docs/plans/mermaid-fence-render.md` (99 строк, updated 2026-11-19).
3. `docs/plans/mermaid-shipped-default.md` (56 строк, updated 2026-12-05).
4. `docs/plans/mermaid-viewer-scale-zoom.md` (62 строки, updated 2026-11-18).
5. `docs/plans/subagent-route-visibility.md` (66 строк, updated 2026-11-13).
6. `docs/plans/transcript-readability.md` (52 строки, updated 2026-11-12).
7. `docs/plans/upstream-sync-rc3.md` (55 строк, updated 2026-11-16).
8. `docs/plans/upstream-sync-rc5.md` (64 строки, updated 2026-11-19).

`docs/plans/mission-mode.md` — `unit: open`, вне корпуса (контракт в работе); спека ссылается на него в «Контексте», корпусом он не использован.

### Код-факты, на которых стоят утверждения спеки (прочитаны живьём, дополнительно к корпусу)

- Прод-откат: `packages/core/agent-loop/src/index.ts` — `sessions.enter` (:628), `catch → dispose()` (:652–653), `teardown` снимает сессию `detachSession?.()` (:541). Хендл проекции `modelSelection` регистрируется один раз на цикл (`this.modelProjectionHandle`, :333), per-session `readerFor` (:570).
- Тест прод-отката: `packages/core/agent-loop/tests/resume.spec.ts:333` — «a setup failure retains stored constructor history and releases the write handle» (имя совпадает с Г3).
- Фикстура: `packages/experimental/mission/tests/harness.ts` — `missionAgentFactory`: `enter` (:496) + `announce` (:497) + регистрация проекции на каждый create (:498), `await options.setup?.(ownerCtx, agent)` (:518) **без** try/catch; на throw `detachSession` не вызывается, хендл не возвращается; успешный `dispose()` = `unregisterAgent()` + `detachSession()`. Расхождение с прод-фабрикой по откату подтверждено.
- Typecheck: `tsconfig.host.json:279` — `"packages/*/*/tests/**/*.ts"` (покрытие тестов агрегатом, как заявлено в Г4).
- Ссылки спеки (`links.documents`/`relates_to`) разрешаются: harness.ts, service-edges.spec.ts, agent-loop/src/index.ts, resume.spec.ts, mission-mode.md, tickets/…/00-logic-spec.md, docs/plans/README.md — все на месте (I4). Строка спеки в `docs/plans/README.md:27` уже есть.

## Сверка утверждений спеки с корпусом

Каждый пункт «Готово» (Г1–Г5), «Решений гейта» (3), «Рамок», «Ограничений» (4) сверен с корпусом. Расхождений не найдено.

| Блок спеки | Утверждение (кратко) | Корпус / проверка | Итог |
|---|---|---|---|
| Г1 | Откат фикстуры на падении `setup`; хендл `modelSelection` один на харнесс; новый harness.spec.ts красный/зелёный | Онтология (test-файл, не KB-док); subagent-route-visibility — семантика проекции `{lastUsed,next}` не меняется, канал не расширяется (меняется только время жизни регистрации в фикстуре); прод-хендл один на цикл подтверждён (:333) | согласовано |
| Г2 | Приёмочный тест миссии ассертит очистку `liveSessions()` | Контрактов закрытых спек на миссионные тесты нет; онтология не задета | согласовано |
| Г3 | Ишью 18 закрыта разбором после мержа; ссылки на прод-откат и resume.spec.ts | resume.spec.ts:333 и agent-loop catch/dispose подтверждены; «Push без команды оператора не делается» (закрытые спеки) не нарушается — спека не заявляет автономный push | согласовано |
| Г4 | mission vitest целиком; typecheck; check:ci:static + test:docs без новых падений к базовому списку форка | gui-test-loop-policy: focused-прогон пакета — легальный inner loop, «доказательства не повторяются» (red/green — base-proof, не повтор зелёного); tsconfig.host.json:279 покрывает тесты; базовый список форка — fork-known-red-baseline.md | согласовано |
| Г5 | Спека + строка индекса; index + lint --strict без ошибок; известный WARN I8 не растёт | Живой lint --strict: 0 ERR, 1 WARN I8, exit 0; I8 = WARN внешнего пакета (движок + симлинки); дрейф предсуществующий, спекой назван; I1/I2/I4/I10 по самой спеке выполнены | согласовано |
| Решения гейта 1–3 | Объём — точечный откат + закрытие ишью; харнесс на реальный AgentLoop не переводится; хендл один на харнесс | Решения оператора (план-гейт) не перепрашиваются; тривиальное решение агента совпадает с прод-временем жизни хендла (:333); контрактов закрытых спек не нарушает | согласовано |
| Рамки | Только test-файлы + спека + строка индекса; прод-код не меняется; снапшоты/e2e/живые пробы не трогаются | mermaid-*/transcript-readability: снапшоты обязательны для visible-output правок — здесь правка не model/user-visible (только фикстура), снапшот не требуется; прод-код не меняется — согласовано | согласовано |
| Ограничение 1 | Фикстура повторяет контракт прод-фабрики, не дублирует реализацию | Прод-контракт живёт в AgentLoop и его тестах (подтверждено); AGENTS.md «Plugins, not loop changes» не нарушается | согласовано |
| Ограничение 2 | Семантика `liveSessions()`/`dispose()` не меняется; откат только на пути падения `setup` | Контрактов закрытых спек на эти semantics нет; онтология не задета | согласовано |
| Ограничение 3 | Полный `test` и per-file coverage не гоняются; CI владеет исчерпывающим прогоном | AGENTS.md «Run relevant checks locally» / «CI owns exhaustive coverage»; закрытые спеки: per-file coverage тронутого **src** локально — здесь src не тронут (только tests/), непротиворечиво | согласовано |
| Ограничение 4 | Ишью закрывается одной парой действий только после мержа; до мержа `open` — норма | Контрактов закрытых спек на закрытие ишью нет; непротиворечиво | согласовано |

## Находки

**Находок нет.** P1 — 0, P2 — 0, P3 — 0.

Нарушений инвариантов онтологии (I1–I6, I8–I10) спека не несёт: сама спека — валидный `plan` (I1/I2), ссылки разрешаются (I4), строка индекса есть (I3/I10), схем карточек не касается (I9). Контракты восьми закрытых спек не нарушены ни одним пунктом «Готово», «Решений гейта», «Рамок», «Ограничений». Канон-арбитр отсутствует (пробел 1) — сверка с ним не выполнялась, источник не подменён. `invariant:`-маркеры тестов отсутствуют (пробел 2) — сверка с ними не выполнялась.

### Состояние корпуса — оператору (не находка спеки)

- **WARN I8 (дрейф зеркала онтологии).** `docs/ontology.md` не несёт документацию поля `unit` (строка таблицы frontmatter + абзац), которая есть в пакетной копии `ontoship-ntin/skills/kb-curate/ontology.md`. Дрейф предсуществующий, уровень WARN (пакет внешний), `lint --strict` зелёный (0 ERR). Спека Г5 его называет и не растит. Синхронизация зеркала — решение оператора, вне этого юнита. Расхождением между источниками корпуса, влияющим на спеку, не является: утверждение спеки («известный WARN I8») корпусу соответствует.

## Вердикт

инварианты сохранены
