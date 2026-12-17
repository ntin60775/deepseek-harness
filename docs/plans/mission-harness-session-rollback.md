---
node_type: plan
title: Отказ создания сессии в миссионном харнессе не оставляет живую сессию
service: _platform
status: active
unit: done
updated: 2026-12-17
tags: [testing, mission, session, agent-preset]
links:
  part_of: [README.md]
  documents:
    - ../../packages/experimental/mission/tests/harness.ts
    - ../../packages/experimental/mission/tests/service-edges.spec.ts
    - ../../packages/core/agent-loop/src/index.ts
    - ../../packages/core/agent-loop/tests/resume.spec.ts
  relates_to:
    - mission-mode.md
    - ../../tickets/mission-harness-session-rollback/00-logic-spec.md
---

# Отказ создания сессии в миссионном харнессе не оставляет живую сессию

## Цель

Ишью [ntin60775/deepseek-harness#18](https://github.com/ntin60775/deepseek-harness/issues/18) сообщает: `session.create` с пресетом, который не монтируется, оставляет живую сессию в реестре. Продукт этого не делает — откат живёт в `AgentLoop` и уже закреплён тестом; симптом воспроизводится на миссионном тестовом харнессе, чья фикстура агент-фабрики не откатывает вход в реестр при падении `setup`. Из-за этого приёмочный тест миссии «leaves no Session … behind» заявляет очистку, которой не проверяет, и пропускает расхождение фикстуры с прод-фабрикой. Цель юнита: фикстура харнесса ведёт себя как прод-фабрика на отказе, приёмочный тест миссии доказывает очистку ассертом, ишью закрывается разбором с указанием настоящей причины.

## Критерии готовности

Термины: **фикстура** — `missionAgentFactory` в [harness.ts](../../packages/experimental/mission/tests/harness.ts), единственная намеренная подмена прод-фабрики в миссионных тестах; **прод-фабрика** — `AgentLoop.createAgent`, которая делегирует `initializeAgent`: та публикует сессию через `sessions.enter`/`announce`, ждёт `setup` и в своём `catch` вызывает `dispose()` с откатом.

Пояснение по имени: `createAgent` — публичный вход фабрики, `initializeAgent` — приватный метод, где живёт вся публикация и откат; в тексте ниже названы оба, и это один путь, а не две фабрики.

- **Г1. Откат фикстуры.** В `missionAgentFactory` вызов `await options.setup?.(ownerCtx, agent)` обёрнут в `try`/`catch`: на ошибке вызывается `detachSession()` (снимает сессию из реестра) и пробрасывается та же ошибка без подмены причины; регистрация агента и возврат хендла не выполняются. Хендл проекции `modelSelection` регистрируется один раз в `missionHarness` и передаётся в фабрику — это решение реализации без своего носителя: публичный API не даёт наблюдать «одна регистрация вместо N», свойство держится тем, что пакет остаётся зелёным. JSDoc фабрики называет контракт: `setup` до регистрации агента, сессия откатывается при его падении — как в прод-фабрике. Носитель: новый `packages/experimental/mission/tests/harness.spec.ts`, два кейса. Прямой: `ctx.agents.create({ sessionId, setup: () => { throw marker } })` отклоняется ровно тем же `marker` (проверка идентичности), после отказа `liveSessions()` и `ctx.agents.list()` пусты — здесь наблюдаются и подмена ошибки, и регистрация агента, которых через контроллер не увидеть. Через контроллер: `sessionController.create({ cwd, agentPreset: 'missing-preset' })` отклоняется (контроллер оборачивает ошибку в `RemoteError`, идентичность проверяет прямой кейс), `liveSessions()` остаётся прежним — это путь ишью. Оба кейса, добавленные к базовому коммиту, красные на оставшейся сессии; после правки зелёные. Прогоны до и после — в отчёте тикета.

- **Г2. Приёмочный тест миссии проверяет своё же название.** `packages/experimental/mission/tests/service-edges.spec.ts:63`, тест «leaves no Session or checkout behind when an executor Session cannot start»: перед `service.execute` снимается `harness.liveSessions().length`, после отказа сравнивается с ним; отдельно проверяется, что `git worktree list --porcelain` в `harness.repository` не содержит checkout-пути миссии, а ветка `mission/<id>` осталась. Сессионная половина падает на базовом коммите (`before = 2`, `after = 3` — лишняя сессия от пресета `unlisted`); checkout-половина — инвариант: `abandonExecutors` снимает checkout и на базе, поэтому она зелёная на базе и краснеет только на регрессии. Носитель: прогон теста до и после Г1 в отчёте тикета; запись миссии, фаза и ветка проверяются существующими ассертами и не меняются.

- **Г3. Ишью 18 закрыта разбором.** После мержа последнего тикета юнита, закрывающего Г1–Г2: комментарий в ишью с фактами — прод-фабрика откатывает сессию (`dispose()` в catch, `packages/core/agent-loop/src/index.ts`), поведение закреплено `packages/core/agent-loop/tests/resume.spec.ts` («a setup failure retains stored constructor history and releases the write handle»), текла фикстура `missionAgentFactory`; ссылки на спеку, коммит и имена функций, без якорей `file:line`. Причина закрытия — `completed`: утечка устранена и тест, названный в ишью, больше не врёт; `not_planned` не подходит — отчёт об ошибке был верным. URL комментария и состояние `closed` дописываются в файл фикс-тикета под строкой `Статус: влит`: файл остаётся в трекере, git хранит историю. Носитель: эта запись в файле тикета.

- **Г4. Гейты.** Прогон идёт в worktree тикета, а не в основном каталоге. `pnpm exec vitest run packages/experimental/mission/tests` зелёный целиком (миссионный пакет — единственный обязательный прогон); `pnpm run typecheck` зелёный (агрегат `tsconfig.host.json` покрывает `packages/*/*/tests/**/*.ts`); `pnpm run check:ci:static` и `pnpm run test:docs` зелёные — базовый список форка пуст по записи [fork-known-red-baseline.md](../reference/fork-known-red-baseline.md). Чужой красный, встреченный в основном каталоге (`src-artifacts` от untracked `src/*.js`, оставленных другой сессией), в worktree не воспроизводится и в отчёт не попадает; любой базово-красный, который всё же воспроизведётся, записывается в `tickets/mission-harness-session-rollback/hooks.md` по правилу того же документа. Носитель: выводы четырёх команд в отчёте тикета.

- **Г5. База знаний.** `python3 .agents/skills/kb-search/gitmark.py index` пересобирает индекс (гигиена), `... lint --strict` даёт 0 ERR; известный WARN I8 о дрейфе `docs/ontology.md` — не этого юнита и не растёт. Спека и строка индекса входят в открывающий коммит до нарезки, поэтому в тикете заново не проверяются. Носитель: вывод `lint --strict` в отчёте тикета и `git diff` спеки со строкой `docs/plans/README.md` в открывающем коммите; индекс бинарный и лежит в `.gitignore`, его diff носителем не является.

## Рамки

Меняются только `packages/experimental/mission/tests/harness.ts`, `packages/experimental/mission/tests/service-edges.spec.ts`, новый `packages/experimental/mission/tests/harness.spec.ts`, спека, её строка в индексе `docs/plans/` и строка исключения в `scripts/translation-pairing.manifest.json` — без неё `test:docs` краснеет на новой спеке. Прод-код не меняется: `packages/core/agent-loop/**`, `packages/api/session-controller/**`, `packages/experimental/mission/src/**` остаются как есть — их поведение верное и уже покрыто. Не переводятся на реальный `AgentLoop` остальные фикстуры и сам харнесс; не заводятся новые хелперы харнесса, кроме перечисленного; снапшоты, e2e и живые пробы не трогаются. Ишью 18 не переписывается — только комментарий и закрытие.

## Ограничения

- Фикстура повторяет контракт прод-фабрики, а не дублирует её реализацию: продуктовый контракт живёт в `AgentLoop` и его тестах, задача фикстуры — не расходиться с ним в наблюдаемом поведении (сессия в реестре после неудачного create).
- Семантика `liveSessions()` и `dispose()` харнесса не меняется; откат касается только пути падения `setup`.
- Полный `pnpm run test` и per-file coverage не гоняются: правка в `tests/`, CI владеет исчерпывающим прогоном (AGENTS.md, «Run relevant checks locally»).
- Юнит-файлы — спека, строка индекса, строка манифеста, записи гейтов — уходят в `master` открывающим коммитом до нарезки: `ship` режет worktree от коммита, иначе в ветке тикета не будет ни спеки, ни записи гейта.
- Ишью закрывается одной парой действий — комментарий-разбор и `gh issue close` — только после мержа; если тикет не влит, ишью остаётся `open` и комментарий не публикуется. До мержа состояние `open` — норма, а не дефект прогона.
- Отказ `gh` (нет сети или прав) на шаге Г3 — видимый стоп: ишью остаётся `open`, критерий не закрыт и так и записан в отчёт, а не выдан за выполненный.

## Контекст

Симптом ишью 18 воспроизведён на master на момент записи двумя прогонами: `sessionController.create({ cwd, agentPreset: 'missing-preset', origin: 'mission' })` на харнессе с фейковым ростером пресетов оставляет `+1` живую сессию; `service.execute` приложения с пресетом `unlisted` даёт `2 → 3` живых сессии при отказе `mission executor Session could not be created: failed to create session: Error: unknown preset unlisted`.

Прод-путь чист: `AgentLoop.createAgent` делегирует `initializeAgent`, та входит в реестр и анонсирует сессию до `setup`, а в `catch` вызывает `dispose()`, чей `teardown` снимает сессию (`detachSession?.()`, `packages/core/agent-loop/src/index.ts`, блок `catch` после `runMaintenance`); откат закреплён тестом `packages/core/agent-loop/tests/resume.spec.ts` — после `setup: () => { throw new Error('setup refused') }` проверяется `ctx.sessions.get(sessionId) === undefined` и `ctx.agents.get(sessionId) === undefined`. Проверено и с синхронным `throw`, и с async-reject: реестр сессий пуст.

Миссия сама убрать неудавшуюся сессию не может: `startExecutor` получает id только из успешного `create` и на ошибке бросает `RemoteError('mission/session-failed', …)` уже без id (`packages/experimental/mission/src/index.ts`, `startExecutor`); удаление предусмотрено только для следующего шага — пина маршрута, когда id уже есть.

Фикстура расходится с прод-фабрикой в одном месте: `missionAgentFactory` делает `sessions.enter` + `announce` до `await options.setup?.(ownerCtx, agent)` и на throw не вызывает `detachSession`, поэтому сессия остаётся в реестре, а хендл, которым её можно было бы удалить, не возвращается вызывающему. Дополнительно фабрика регистрирует хендл проекции `modelSelection` на каждый create через `ownerCtx.sessionProjections.register` — прод-`AgentLoop` держит один хендл на цикл, поэтому фикстура копит регистрации пропорционально числу созданий в тесте.

Юнит `mission-mode` ([mission-mode.md](mission-mode.md)) ввёл этот харнесс; намеренность подмены описана только JSDoc `harness.ts` («The Agent factory is the one deliberate fixture»), в самой спеке `mission-mode.md` фикстура не упоминается. Расхождение фикстуры с прод-фабрикой по откату — дефект фикстуры, а не решение метода.

## Решения

- План-гейт, оператор: объём — точечный откат в фикстуре плюс закрытие ишью разбором. Харнесс на реальный `AgentLoop` не переводится: это сняло бы класс расхождений, но переписывает 27 вызовов харнесса в 20 спеках и их ожидания по драйверу; решение вне этого юнита.
- Ишью 18: комментарий-разбор публикуется и ишью закрывается **после** мержа тикета. До мержа ишью остаётся открытой — закрытая ишью при отвалившемся тикете врёт про починенное.
- Финишная приёмка, оператор: юнит принят целиком — тикет 01 влит, ишью 18 закрыта разбором, контур зелёный; спека получает `unit: done`.
- Решение агента по фильтру тривиальности: хендл проекции `modelSelection` регистрируется один раз на харнесс, а не на каждый create. Это снимает накопление регистраций тем же изменением, без отзыва хендла у живого агента, и совпадает с временем жизни прод-хендла (один на `AgentLoop`, а не на агента).
