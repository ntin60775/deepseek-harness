---
node_type: runbook
title: Продолжение работы над проектом
service: _platform
status: active
updated: 2026-11-30
---

# Продолжение работы над проектом

Это канонический старт каждой сессии. Источник истины — этот файл, спека открытого юнита и тикеты; история закрытых юнитов живёт в `tickets/` и `git log` и здесь не дублируется.

## Состояние

Где проект сейчас: что в `master`, какие поверхности форка живы, какой юнит открыт и что его блокирует.

- `master` несёт мерж апстрима `dsh-v0.2.2-rc.5`; порядок мержа и его исключения — [ритуал](../../scripts/fork-merge-ritual.sh) и [справка](../reference/fork-merge-ritual.md).
- Живые поверхности форка: KB-слой `docs/`, `ui-mermaid` в shipped-ростере web-app, форк-рейл скроллбара в `ui-sidebar`, `test:gui:changed` с половинными бюджетами, строка маршрута в каталоге субагентов, `Delete session` и fork-сигнатуры в replay-голденах.
- Закрытые юниты (доказательства — в `tickets/<slug>/`): `transcript-readability`, `subagent-route-visibility`, `mermaid-fence-render`, `mermaid-shipped-default`, `mermaid-viewer-scale-zoom`, `gui-test-loop-policy`, `upstream-sync-rc3`, `upstream-sync-rc5`.
- Открытый юнит — `mission-mode`: спека [docs/plans/mission-mode.md](../plans/mission-mode.md) утверждена на план-гейте 2026-11-30, формальная вычитка и гейт проекций пройдены, нарезки нет. Блокировок нет.
- Push и PR без команды оператора не делаются: автоматические воркфлоу форка переведены в `disabled_manually` решением оператора 2026-11-10 (активны только `workflow_dispatch`/`workflow_call`). Поэтому перед коммитом локально: per-file coverage 100 % на затронутом `src`, `oxlint` по пакету, `pnpm run doc-sync` для документов, `build:check` после `build:artifacts`.

## Открытая работа

Что исполняется: юнит, на чём остановились, что дальше.

- Юнит `mission-mode`, нарезки ещё нет. Спека переписана по триажу гейта проекций; формальная вычитка [00-logic-spec.md](../../tickets/mission-mode/00-logic-spec.md) закрыла 11 находок до гейта; [гейт проекций](../../tickets/mission-mode/00-projection-report.md) — консилиум 3/3, один прогон; [сводка председателя](../../tickets/mission-mode/00-consilium/chairman.md) — 36 сырых находок (P1=5, P2=16, P3=15), 32 подтверждённые внесены решением оператора «править всё»; макет — `tickets/mission-mode/mockups/` (финальный HTML, страница иконок с выбранным `i-split`, четыре состояния в `shots/`). Предмет: режим «Миссии» в web-GUI — preflight-вердикт, архитектор раскладывает дизайн по приложениям реестра, лид ведёт гейты метода и запускает сессию-исполнителя на приложение (worktree + ветка `mission/<mission>/<app>`), миссия мержит по рёбрам и закрывает юнит.
- Что в этом юните тяжелее, чем звучит: `origin: 'mission'` тянет поколение формата v5 со всеми читателями, финализацией и архивом схемы (Г8); спавну нужен новый host-метод worktree, потому что `create(agent, …)` мутирует cwd живого агента (Г9); критерии тикетов — только `probe` с артефактом в `evidence/`, `pytest`-форма в TS-репозитории не разрешается (Г6); поставка — experimental-бандл с `disabled: true` и глифом под одобрение дизайнера (Г15); состояние миссии — собственный storage-домен, не проекция лид-сессии (Г1); модель роли пинится событием `model/selection` (Г3); preflight и дизайн подтверждаются одним гейтом (Г4). Роли живут в Config режима, `.agents/config.toml` не трогаем.
- Дальше: `to-tickets` — нарезка, каждый тикет принимает оператор отдельным ask; после приёмки `validate_criteria.py --check` пишет `00-obligations.md`, `logika` по спеке и тикетам — `00-logic-report.md`, без обоих `ship` не стартует; подсказка по порядку — сначала общий код (Г8, Г9), затем домен и конфиг (Г1, Г2), роли и спавн (Г3, Г7), страница и таб-стоп (Г12, Г13), права (Г14), поставка (Г15), жизненный цикл (Г16), покрытие (Г17).

## Порядок тикетов

Юниты и тикеты в порядке исполнения; блокировки отмечены.

- `mission-mode` — тикетов ещё нет: нарезка впереди. Сюда попадут только неисполненные тикеты с рёбрами и блокерами.
- [docs/plans/verify-md-wrap-kb-scope.md](../plans/verify-md-wrap-kb-scope.md) — `draft`, блокировок нет; исходная предпосылка снята (переносы `docs/ontology.md` развёрнуты, `test:docs` на HEAD зелёный), закрытие или переформулировка — решение оператора.

## Что осталось

Отложенная работа: пункт с условием возврата.

- `gitmark lint --strict` ERR I4: битая ссылка в [тикете 04 subagent-route-visibility](../../tickets/subagent-route-visibility/04-panel-width-two-line-route.md) на `SubagentHeaderLineage.module.css` — файл переехал при rc.4-мерже; WARN I8 — расхождение `docs/ontology.md` с пакетной копией. Условие возврата — ближайший KB-заход.
- Запас в бюджете корневого `AGENTS.md`: тело держит `2080 / 2080` без запаса, регион `AGENTS.md#ontoship` — `172 / 200`. Первый апстрим-мерж, добавивший в тело хотя бы слово, требует relocate или condense до подъёма планки; носитель правила — [docs/plans/doc-budgets-ontoship-region.md](../plans/doc-budgets-ontoship-region.md).
- Черновик [verify-md-wrap-kb-scope](../plans/verify-md-wrap-kb-scope.md) держать в очереди: условие возврата — `markdown wrap` снова красен на носителе KB либо решение оператора о новом носителе.

## Стартовый промпт

Оркестратор юнита `mission-mode`: «цепочка: юнит mission-mode — спека docs/plans/mission-mode.md (утверждена на план-гейте 2026-11-30, переписана по триажу гейта проекций), записи гейтов tickets/mission-mode/00-logic-spec.md, 00-projection-report.md и 00-consilium/, макет tickets/mission-mode/mockups/; нарезки нет — начни с `to-tickets`, каждый тикет оператор принимает отдельным ask; после приёмки самопроверка нарезки (`validate_criteria.py --check` и `logika` по спеке и тикетам), затем `/ship` по одному тикету; состояние и порядок — docs/ops/continue.md; push без команды оператора не делается».
