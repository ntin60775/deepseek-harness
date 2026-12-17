# 00-pre-investigation — доисследование тикетов 06–09 (бывший тикет 06)

Дата: 2026-12-16. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`. Временные изменения экспериментов откачены; дерево чистое.

Перерезка 2026-12-17: бывшие критерии тикета 06 разошлись по тикетам 06–09: K6.0 → К6.1 (тикет 06), K6.1 → К7.1 (тикет 07), K6.2 → К7.2 (тикет 07), K6.3 → К9.1 (тикет 09), K6.4 → К8.1 (тикет 08); разделы ниже названы новыми ID.

## Что проверено командами

- Фокусный `pnpm exec vitest run --config vitest.snapshot.config.ts -t 'model-switch-compaction'` до правок: 1 failed (`The request established a durable compaction premise.` вместо `PROACTIVE COMPACTION COMPLETE`).
- После удаления `snapshots/session/model-switch-compaction/session.v5.jsonl`, `DSH_SNAPSHOT=refresh` с v4-входом и повторного replay: 1 passed. Так же пересняты `office-progressive-native`, `office-progressive-ptc`, `office-authoring-checker`, `office-skills`; для `office-progressive-ptc-scoped` появился новый v5 и обновился `system-prompt.expected.md`. Ни один v4-вход не менялся.
- Фокусный прогон по девяти бывшим падениям и `office-skills-no-renderer`: 10 passed / 322 skipped.
- Временный допуск v4 в `scripts/session-snapshot-corpus-policy.ts` (затем откачен): `scripts/session-snapshot-corpus.corpus.ts` — 4 passed.
- Эксперимент линеаризации истории форматов (затем откачен): запись mission переведена на predecessor `2026-12-03-session-origin-rewind`, after-схемы взяты из текущего инвентаря, `finalized/v5.json` пересобран через `createPersistenceFinalizationCheckpoint`. `pnpm run verify-persistence-changes` — 68 roots match 41 history records; `pnpm run verify-persistence-formats` — v0–v5 verified; `pnpm run verify-translation-pairing` — 1220 pairs checked, all consistent.
- Попытка минимально поправить только mission и корневые digests в старом `finalized/v5.json` падает: `accepted history omits predecessor 2026-12-03-session-origin-rewind`. CLI `persistence-changes --update` отказывает для finalized-записи (`cannot update finalized acknowledgement`).
- Полный `pnpm run test:snapshot` и полный `pnpm run check:ci:static` в этом доисследовании не запускались; ниже — только точечные прогоны.

## К6.1 — долг гейтов (тикет 06)

### typed errors (20 мест)

Все 20 — правки форка или строки, чей fingerprint изменился после правок форка; baseline не содержит их fingerprint. Предлагаемая классификация:

- `HarnessError`: `packages/experimental/mission/src/config.ts:131` (`MissionConfigError` уже несёт `code`), `packages/session/session-persistence-sqlite/src/codec.ts:64` (невалидная сохранённая комбинация; в пакете есть `HarnessError` с кодом хранения), `packages/session/session-persistence-jsonl/src/index.ts:1766` (ожидаемое неоднозначное хранилище; `dsh-llm` уже в зависимостях).
- Локальная пометка `/* plain-error: причина */`: `packages/api/session-controller/src/agent.ts:488` (существовавшая долг-строка апстрима; изменилась только интерполяция `cwd` на `request.cwd`, поэтому fingerprint перестал совпадать; ошибка уходит в `RemoteError('gateway/internal')`), `packages/api/session-controller/src/client/sessions/service.ts:110` (`SessionDeleteError` повторяет записанные `SessionCreateError`/`SessionForkError`; стабильный код лежит в `rpcError`), `packages/boot/app-boot/src/config-schema/collect.ts:111` (диагностическая обёртка `report`), `packages/client/ui-mermaid/src/client/MermaidFenceLayer.tsx:87`, `sanitize.ts:24`, `svg.ts:48`, `skill.ts:30/32/34/35/36`, `packages/client/ui-settings-account/src/client/formatBalance.ts:22` (инварианты/сборка), `packages/experimental/mission/src/index.ts:1409` и `:1411` (оба внутри `try` и сразу заворачиваются в `RemoteError`), `packages/llm/llm-deepseek/src/config.ts:212/217/271` (валидация загрузки конфига, как у соседних записанных проверок).
- После правок прогнать `pnpm run verify-typed-errors --prune`; новые записи в `scripts/typed-errors.baseline.json` не добавлять.

### no new nested conditionals (10 мест)

`packages/client/ui-chat/src/client/chat/AssistantMarkdown.tsx:169` (собрать `className` операторами), `packages/client/ui-model-selection/src/client/ModelSelect.tsx:309`, `:520`, `:572` (вынести выбор в statements/хелпер), `packages/client/ui-model-selection/tests/model-select.client.spec.tsx:441` (фикстура через `if`), `packages/client/ui-workspace/src/client/session-actions/DeleteSession.tsx:112` (вычислить `canStop`/`stopping` до JSX), `packages/experimental/mission/src/index.ts:868` и `:876` (ветвления в `if`/`else`), `packages/llm/llm/src/content-inspection.ts:36` (ранний `return`), `packages/session/session-format-v3-to-v4/src/validation.ts:23` (`if`/`else` для списка). Переписать statements; новые записи в baseline не добавлять.

### no new deprecated API uses (1 место)

`packages/experimental/mission/src/index.ts:1257`: `this.ctx.sessionProjections.snapshot(session, ['sessionStats'])` → `getProjections(session, ['sessionStats'])`. Других объявленных замен в этом файле нет.

### persistence type history

Причина: две записи форка (`2026-11-20-side-session-origin` и `2026-12-03-session-origin-mission`) имеют общим predecessor `2026-09-11-initial` для `JsonlHeaderLine` (и `SessionHeader`); успешный rewind добавляет третью ветвь. Линеаризация:

1. В `2026-12-03-session-origin-mission.md` и `.zh.md` machine-блоки: predecessor для обоих корней — `2026-12-03-session-origin-rewind`; after-digests — текущие digests из инвентаря.
2. `2026-12-03-session-origin-mission.schema.json` — текущие схемы `SessionHeader`/`JsonlHeaderLine` (subset текущего инвентаря), без ручных вычислений digest.
3. `finalized/v5.json` пересобрать через `createPersistenceFinalizationCheckpoint(loadPersistenceHistory(root), parsePersistenceSnapshot(current))`; `--update` такую запись не принимает. Пересборка расширяет acceptedRecords с 27 до 41 и roots до 68: в принятую историю входят апстримные записи, пришедшие с мержем, в том числе side и rewind. Урезание до старого набора записей ломает predecessor-closure.
4. `docs/persistence-changes/2026-12-03-session-origin-mission.i18n.yaml` и prose пересмотреть: описание mission должно упоминать `side`/`rewind` в существующем `origin`-словаре.

Текущее состояние: `docs/persistence-changes/finalized/v5.json` пока старый; `pnpm run verify-persistence-changes` падает с `forked persistence history for JsonlHeaderLine`.

## К7.1 — резюм v5 и девять падений snapshot (тикет 07)

Два рантайм-дефекта и третья претензия (политика корпуса) из `issues/01`:

- **Выбор фикстуры.** `sessionFixtureFiles` выбирает старшее поколение роли. В форке на диске лежат fork-only `session.v5.jsonl` для четырёх `office-*` и `model-switch-compaction`, созданные до мержа; они перекрывают обновлённые апстримные `session.v4.jsonl`. В них старый сценарий: `office_render`/`office-docx` вместо `document_render`/`office`, у `model-switch-compaction` один bash-вызов вместо двух. Поэтому replay берёт старый скрипт, драйвер не переключает модель, restore не поднимает тулы — это данные, а не рантайм. Сравнение v4-байтов с тегом `dsh-v0.3.0-rc.2` пустое.
- **Восстановление объявленных тулов.** `restore()` в `packages/document/tool-document/src/index.ts` уже проверяет объекты-схемы; реальные v4-логи хранят `request/header.tools` как схемы, а не как имена; `DECLARED_TOOL_NAMES` включает `office_*`. Существующий `activation.spec.ts` покрывает старые имена. Правок нет.
- **Смена модели и компакция.** Тот же старый v5-сценарий даёт один bash-вызов, поэтому `switchAfterCalls = 2` в `driver.mjs` не срабатывает; на v4 два вызова и модель переключается. Правок рантайма нет.
- **Scoped-сценарии.** `office-progressive-ptc-scoped` и `office-render-tools-ptc-scoped` падали из-за устаревшего `system-prompt.expected.md` (в форке у `subagent_fork` есть поле `cwd`, которого нет в апстриме) и общего pin'а; после refresh prompt-сайдкара оба зелёные.
- **Корпусная политика.** Реальная правка: `scripts/session-snapshot-corpus-policy.ts` отвергает выбранное поколение v4. Нужно допустить v4 рядом с baseline v3 и текущим v5, добавить spec-тест и поправить формулировку в `snapshots/AGENTS.md`; предлагается считать v4 историческими (baseline) ролями.

Следствие: `issues/01` закрывается с причиной «устаревшие v5-фикстуры и политика корпуса», а не с «рантайм-дефектами». Живая проверка резюма моделью для К7.1 не требуется; опция — отдельный sanity-турн старой v4-сессии, если оператор захочет.

## К7.2 — ожидания snapshot (тикет 07)

После правок ожидания получают только шесть файлов из девяти сценариев и один prompt-сайдкар:

- переписаны v5: `snapshots/session/model-switch-compaction/session.v5.jsonl`, `snapshots/session/office-authoring-checker/session.v5.jsonl`, `snapshots/session/office-progressive-native/session.v5.jsonl`, `snapshots/session/office-progressive-ptc/session.v5.jsonl`, `snapshots/session/office-skills/session.v5.jsonl`;
- новый v5: `snapshots/session/office-progressive-ptc-scoped/session.v5.jsonl`;
- обновлён prompt: `snapshots/session/office-progressive-ptc-scoped/system-prompt.expected.md`.

Порядок: сначала удалить/переснять устаревший v5 (иначе `refresh` возьмёт его как скрипт и закрепит старое поведение), затем `DSH_SNAPSHOT=refresh` с v4-входом. `session.v4.jsonl` и исторические генерации не менять.

## Хвосты (тикеты 06–09)

- `master` стоит на домержном коммите, `sync/rc2` впереди; fast-forward — после зелёных К6.1/К7.2 (тикет 09).
- В `packages/fork/upstream-base.json` ветки `sync/rc2` записана база `dsh-v0.3.0-rc.2`; в основном чекауте `master` она ещё старая — это следствие того, что `master` не двигался.
- `engines.dsh` OntoShip в `plugins/dsh-ontoship/package.json` пока `^0.2.2-rc.5 || ^0.3.0-0`; сужение — после рестарта `:3080`.
- `:3080` отвечает (401 на корне), `:3081` не слушает. `~/.dsh-probe-rc2` существует (около 105M) и содержит файл креденшелов; его не читали. Сносить его можно только после проверки абсолютного пути и не трогая живой `~/.dsh`.
- Unica: установлен `@ingvarconsulting/unica` 0.17.0; `dsh/tools.mjs` импортирует `resolveReconnectPolicy` из корня `@deepseek-ai/dsh-mcp-client` (пин `0.2.2-rc.5`, где экспорт ещё есть). В rc.2 корневой экспорт снят. Готовый порт: убрать импорт и использовать локальную константу `{ enabled: true, initialDelayMs: 500, maxDelayMs: 30000, maxAttempts: 10 }` (дефолты `RECONNECT_DEFAULTS` из rc.5), остальные поля `policy.*` не меняются. Upgrade guide в `docs/upgrade-guide/v0.3.0-rc.2/` — артефакт тикета 08 (К8.1); проверка состояния ишью и запись поставщику Unica перенесены в `ntin60775/1C-DSH#32`.
