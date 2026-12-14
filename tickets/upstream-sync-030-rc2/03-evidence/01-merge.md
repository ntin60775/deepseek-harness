# 03-evidence — мерж и конфликты (Г4 / К3.1)
Дата: 2026-12-15. Цель: тег `dsh-v0.3.0-rc.2`. Ветка `sync/rc2` создана от `master` в worktree `.agents/worktrees/sync/rc2`. `MB` зафиксирован до начала мержа; его значение в отчёт не переносится. Тег влит merge-коммитом на чистом дереве; строку merge ритуала не использовали, фазы исполнены вручную.

## Волна 0 — сторона цели, генераторы, пары

Волна взяла сторону цели для `pnpm-lock.yaml`, генерируемых каталогов, снапшотов и пар, после чего артефакты перегенерированы на слитом дереве. Выполнены: `pnpm install --no-frozen-lockfile`, `gen-config-catalog`, `gen-persistence-catalog`, `gen-cordis-catalog`, `gen-session-format-catalog`, `gen-client-catalog`, `gen-cordis-inspect-catalog`, `gen-official-bundle-catalog`, `gen-doc-graphs`, `gen-third-party-notices`, `verify-persistence-formats --write` и `verify-translation-pairing --write` по затронутым парам. Ручных правок сгенерированных файлов нет. Пары `README.md`/`README.zh.md` и `.i18n.yaml` перезаписаны после объединения сторон; новые китайские пары трёх форк-локальных upgrade-гайдов записаны с обычным языковым переключателем и записью `.i18n.yaml`.

## Волна 1 — удаления, переименования, StateDot

- `packages/client/ui-primitives/src/StateDot.tsx` и `.module.css` перенесены из удалённого целью `src/` в `src/client/`; форковая сегментная загрузка сохранена.
- Удалены `docs/module-graph*`, `docs/event-producer-consumer*`, старые `StateDot`, `frames.spec.ts` и снапшоты пакетов `creator-persona`/`plugin-recommendations`; ссылки на них сняты из индекса и документов.
- 14 конфликтов «удалён/изменён» разобраны поштучно (строки `DU`/`UD` таблицы ниже).
- 22 переименования с форковыми правками разобраны по новому пути цели. Staged rename-дифф даёт 21 путь; дополнительно вручную перенесён `StateDot.tsx` в `src/client/`:

<details>
<summary>Переименования с форковыми правками</summary>

- `packages/client/ui-primitives/src/ImageLightbox.module.css` -> `packages/client/ui-primitives/src/client/ImageLightbox.module.css`
- `packages/client/ui-primitives/src/ImageLightbox.tsx` -> `packages/client/ui-primitives/src/client/ImageLightbox.tsx`
- `packages/client/ui-primitives/src/LightboxShell.module.css` -> `packages/client/ui-primitives/src/client/LightboxShell.module.css`
- `packages/client/ui-primitives/src/LightboxShell.tsx` -> `packages/client/ui-primitives/src/client/LightboxShell.tsx`
- `packages/client/ui-primitives/src/Modal.tsx` -> `packages/client/ui-primitives/src/client/Modal.tsx`
- `packages/client/ui-primitives/src/TableLightbox.module.css` -> `packages/client/ui-primitives/src/client/TableLightbox.module.css`
- `packages/client/ui-primitives/src/TableLightbox.tsx` -> `packages/client/ui-primitives/src/client/TableLightbox.tsx`
- `packages/client/ui-primitives/src/Tag.module.css` -> `packages/client/ui-primitives/src/client/Tag.module.css`
- `packages/client/ui-primitives/src/Tag.tsx` -> `packages/client/ui-primitives/src/client/Tag.tsx`
- `packages/client/ui-primitives/src/focus.ts` -> `packages/client/ui-primitives/src/client/focus.ts`
- `packages/client/ui-primitives/src/icons/artwork.ts` -> `packages/client/ui-primitives/src/client/icons/artwork.ts`
- `packages/client/ui-primitives/src/icons/index.tsx` -> `packages/client/ui-primitives/src/client/icons/index.tsx`
- `packages/client/ui-primitives/src/index.ts` -> `packages/client/ui-primitives/src/client/index.ts`
- `packages/client/ui-primitives/src/markdown/MarkdownText.module.css` -> `packages/client/ui-primitives/src/client/markdown/MarkdownText.module.css`
- `packages/client/ui-primitives/src/markdown/MarkdownText.tsx` -> `packages/client/ui-primitives/src/client/markdown/MarkdownText.tsx`
- `packages/client/ui-primitives/src/markdown/render.tsx` -> `packages/client/ui-primitives/src/client/markdown/render.tsx`
- `packages/client/ui-primitives/src/useModalLayer.ts` -> `packages/client/ui-primitives/src/client/useModalLayer.ts`
- `packages/extensions/tool-cordis/src/api-catalog.ts` -> `packages/extensions/cordis-host-runner/src/api-catalog.ts`
- `snapshots/session/linear-plugin/tool-schemas.expected.json` -> `snapshots/session/list-host/tool-schemas.expected.json`
- `snapshots/session/notion-plugin/tool-schemas.expected.json` -> `snapshots/session/pi-ai-image-limits/tool-schemas.expected.json`
- `snapshots/web/creation-recommendations/tool-schemas.expected.json` -> `snapshots/web/session-send-message/tool-schemas.expected.json`

</details>

## Волна 2 — код по слоям

Разрешение шло слоями: core/session/api → llm/mcp → ui-primitives → workspace/sidebar/model-selection/agent-team → apps/web. Сохранены writer формата сессий v5 (пакет `session-format-v4-to-v5` и finalized v5), изменения цели в `session-format-v3-to-v4` адаптированы к v5, включён origin `mission`; сохранены форковые поверхности: карточки реплик и нейтральный лифт финала, контейнер группы процесса, живой todo dock, `QueueDock` и правила темы, рейл скроллбара и хайрлайн сайдбара, удаление сессии (JSONL и SQLite), `mcp` `structuredContent`, маршрут субагента, `ui-mermaid`, `mission` и `mission-bundle`. API цели применены: модели — через `remote.models` и типы `api-settings-controller/types`, клиентские импорты — через `/client`, `StateDot` и общие компоненты — из `src/client/`, инструменты — через `tool-registry-*`. Snapshot-ожидания и OMP-тема остаются задачей тикета 04 по спеке.

## Решение оператора вне плана

2026-12-15 оператор вывел `client-ui-mission` из UI и дерева: пакет удалён, его строки и зависимости сняты из `mission-bundle`, web-тестов и конфигурации, ссылки и сгенерированные каталоги перестроены, mission-сервер и `mission-bundle` сохранены. Исходники пакета остаются в родительских коммитах git (архив историей). Это осознанное расширение объёма тикета; focused-тесты mission-сервера и `ui-mermaid` зелёные.

## Таблица конфликтов

Статусы: `UU` — изменён в обеих сторонах, `AA` — добавлен в обеих, `UD` — удалён у цели/изменён у форка, `DU` — удалён у форка/изменён у цели. Решение указано для каждого файла.

| Файл | Статус | Решение |
|---|---|---|
| `scripts/verify-doc-budgets.spec.ts` | `AA` | Объединены реализация цели и форковые кейсы регионов; spec перезаписан, оба набора проверок сохранены. |
| `apps/web/tests/session-drag-scroll.e2e.ts` | `DU` | Удаление форка принято: апстримный сценарий не возвращается. |
| `packages/client/ui-sidebar/tests/pointer-scrollbars.client.spec.tsx` | `DU` | Удаление форка принято: старый сценарий pointer-scrollbars не возвращается. |
| `.agents/notes/implemented/process/2026-07-30-generated-third-party-notices.i18n.yaml` | `UD` | Файл удалён/перемещён целью в архив; действует замороженная версия цели, форковая правка пары снята. |
| `.agents/notes/implemented/process/2026-10-12-local-gate-speedups.i18n.yaml` | `UD` | Файл удалён/перемещён целью в архив; действует замороженная версия цели, форковая правка пары снята. |
| `.agents/notes/implemented/testing/2026-07-24-web-gui-browser-e2e-lane.i18n.yaml` | `UD` | Файл удалён/перемещён целью в архив; действует замороженная версия цели, форковая правка пары снята. |
| `docs/event-producer-consumer.md` | `UD` | Удалено по стороне цели; мёртвые ссылки сняты из индекса и доков. |
| `docs/event-producer-consumer.zh.md` | `UD` | Удалено по стороне цели; мёртвые ссылки сняты из индекса и доков. |
| `docs/module-graph.md` | `UD` | Удалено по стороне цели; мёртвые ссылки сняты из индекса и доков. |
| `docs/module-graph.zh.md` | `UD` | Удалено по стороне цели; мёртвые ссылки сняты из индекса и доков. |
| `packages/client/ui-primitives/src/StateDot.module.css` | `UD` | Удалён старый путь цели; форковая сегментная загрузка перенесена в src/client/StateDot.tsx и .module.css. |
| `packages/client/ui-primitives/src/StateDot.tsx` | `UD` | Удалён старый путь цели; форковая сегментная загрузка перенесена в src/client/StateDot.tsx и .module.css. |
| `packages/session/session-persistence-sqlite/tests/frames.spec.ts` | `UD` | Удалён по стороне цели (SQLite schema v3); тесты новой схемы зелёные. |
| `snapshots/web/creator-persona/tool-schemas.expected.json` | `UD` | Удалён по стороне цели: пакеты удалены. |
| `snapshots/web/plugin-recommendations/tool-schemas.expected.json` | `UD` | Удалён по стороне цели: пакеты удалены. |
| `AGENTS.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `.agents/notes/implemented/architecture/2026-08-31-released-session-format-migrations.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `.agents/notes/implemented/architecture/2026-09-21-experimental-capabilities-as-optional-bundles.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `apps/cli/package.json` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |
| `apps/web/package.json` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |
| `apps/web/tests/expected/markdown-wide-table/geometry.expected.md` | `UU` | Тест адаптирован к API цели; форковые ожидания и сценарии сохранены. |
| `apps/web/tests/markdown-wide-table.e2e.ts` | `UU` | Тест адаптирован к API цели; форковые ожидания и сценарии сохранены. |
| `apps/web/tests/scaffold.ts` | `UU` | Тест адаптирован к API цели; форковые ожидания и сценарии сохранены. |
| `apps/web/tests/subagent-conversation.e2e.ts` | `UU` | Тест адаптирован к API цели; форковые ожидания и сценарии сохранены. |
| `apps/web/tests/subagent-interrupt-ui.e2e.ts` | `UU` | Тест адаптирован к API цели; форковые ожидания и сценарии сохранены. |
| `apps/web/tsconfig.json` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |
| `docs/AGENTS.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `docs/capability-seams.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/capability-seams.md` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/capability-seams.zh.md` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/config-catalog.md` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/config-catalog.zh.md` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/cookbook/adding-a-session-format-version.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/development.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/persistence-catalog.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/persistence-catalog.md` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/persistence-catalog.zh.md` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/persistence-changes/historical-formats/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/persistence-changes/historical-formats/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `docs/persistence-changes/historical-formats/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `docs/persistence-changes/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/persistence-schema.json` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `docs/subsystems/persistence.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `docs/subsystems/persistence.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `docs/subsystems/persistence.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `docs/subsystems/worktrees.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `.gitignore` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |
| `package.json` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |
| `packages/api/session-controller/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/api/session-controller/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/api/session-controller/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/api/session-controller/src/client/sessions/lineage.ts` | `UU` | Клиентские слои объединены; импорты/ui-slots переведены на API цели, удаление Session сохранено. |
| `packages/api/session-controller/src/client/sessions/service.ts` | `UU` | Клиентские слои объединены; импорты/ui-slots переведены на API цели, удаление Session сохранено. |
| `packages/api/session-controller/src/continuation.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/api/session-controller/src/list.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/api/session-controller/src/types.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/api/session-controller/tests/continuation.host.spec.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/boot/app-boot/src/index.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/boot/app-boot/tests/app-boot.spec.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/bundle/headless/src/index.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/client/AGENTS.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-agent-team/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-agent-team/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-agent-team/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-agent-team/src/client/mount.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-agent-team/src/client/TeamModeToggle.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-agent-team/tests/browser-plugin.client.spec.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-chat/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-chat/src/client/chat/AssistantMarkdown.module.css` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-conversation/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-conversation/src/client/queue/QueueDock.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-model-selection/package.json` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены. |
| `packages/client/ui-model-selection/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-model-selection/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-model-selection/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-model-selection/src/client/ModelSelect.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-model-selection/src/client/slots.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-model-selection/tests/browser-plugin.client.spec.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-model-selection/tests/model-menu-pane.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-model-selection/tests/model-select.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-primitives/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-primitives/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-primitives/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-primitives/src/client/ImageLightbox.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-primitives/src/client/markdown/MarkdownText.module.css` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-primitives/src/client/markdown/render.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-primitives/tests/image-lightbox.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-primitives/tests/tag.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-sidebar/src/client/contract/slots.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-sidebar/src/client/index.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-sidebar/src/client/SidebarRoot.module.css` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-sidebar/src/client/SidebarRoot.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-sidebar/tests/sidebar-root.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-subagent/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-subagent/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-subagent/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-subagent/src/client/locales.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-subagent/src/client/SubagentCatalog.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-tool/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-tool/src/client/tool/toolviews/details-row.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-tool/tests/details-row.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-user-questions/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-user-questions/src/client/QuestionComposer.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-workspace/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/client/ui-workspace/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-workspace/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/client/ui-workspace/src/client/navigation.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-workspace/src/client/tree.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-workspace/tests/rows.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-workspace/tests/tree.client.spec.ts` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/client/ui-workspace/tests/workspace-browser.client.spec.tsx` | `UU` | Форковый UI/тесты сохранены; импорты, /client-пути и удалённые API переведены на цель, тесты адаптированы. |
| `packages/core/agent/src/index.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/core/session/src/index.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/core/session/src/types.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/experimental/liveshare/src/endpoint-classification.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/experimental/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/experimental/worktree/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/experimental/worktree/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/experimental/worktree/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/extensions/cordis-client-runner/src/client/api-catalog.ts` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `packages/extensions/cordis-host-runner/src/api-catalog.ts` | `UU` | Сторона цели плюс перегенерация (gen-doc-graphs / gen-config-catalog / gen-persistence-catalog / gen-cordis-catalog / gen-client-catalog / gen-cordis-inspect-catalog). |
| `packages/interaction/user-questions/tests/user-questions.spec.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/llm/llm-deepseek/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/llm/llm-pi-ai/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/llm/llm-pi-ai/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/llm/llm-pi-ai/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/llm/llm-pi-ai/src/stream.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/llm/llm-retry/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/llm/llm-retry/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/llm/llm-retry/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/llm/llm/tests/retry-policy.spec.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/mcp/mcp-client/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/mcp/mcp-client/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/mcp/mcp-client/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/mcp/mcp-client/src/tools.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/preset/agent-preset/skills/dsh-doc/references/packages.md` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/session-query/tool-session-list/tests/tool-session-list.spec.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/session/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/session/session-checkpoint-policy/tests/session-checkpoint-policy.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения цели в v3-to-v4/v4 адаптированы к v5. |
| `packages/session/session-format-catalog/tests/developer-history.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-format/src/types.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-format-v3-to-v4/src/validation.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-format-v3-to-v4/tests/attribution.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-format-v3-to-v4/tests/developer-relationships.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-format-v3-to-v4/tests/fork.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-format-v3-to-v4/tests/interrupted-turn.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-log-deepseek/src/types.ts` | `UU` | Форковый writer v5 сохранён; изменения цели в v3-to-v4/v4 адаптированы к v5. |
| `packages/session/session-persistence-jsonl/src/format.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-persistence-jsonl/src/index.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-persistence-jsonl/tests/fork-delivery.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-persistence/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/session/session-persistence/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/session/session-persistence/README.zh.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `packages/session/session-persistence-sqlite/src/codec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-persistence-sqlite/src/sqlite.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/session/session-persistence-sqlite/tests/persistence.spec.ts` | `UU` | Форковый writer v5 сохранён; изменения v3-to-v4/v4 адаптированы к v5 и проверены focused-тестами. |
| `packages/util/official-bundles/src/bundles.ts` | `UU` | Обе стороны объединены; форковое поведение сохранено, API цели применены, focused-тесты зелёные. |
| `packages/workspace/workspace/README.i18n.yaml` | `UU` | Запись пары взята у цели; после объединения сторон запись пересчитана verify-translation-pairing --write. |
| `packages/workspace/workspace/README.md` | `UU` | Обе стороны объединены; форковые разделы и ссылки сохранены, пара перезаписана. |
| `pnpm-lock.yaml` | `UU` | Сторона цели; lock перегенерирован через pnpm install (форковые пакеты сохранены). |
| `scripts/AGENTS.md` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/build.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/check-workspace-constraints.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/doc-budgets.manifest.json` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/experimental-package-policy.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/gen-cordis-catalog.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/gen-third-party-notices.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/no-unknown-casts.baseline.json` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/rescope-vendor.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/run-gates.spec.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/run-gates.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/type-equiv.manifest.json` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `scripts/verify-doc-budgets.ts` | `UU` | Форковые правила объединены с правилами цели; проверено соответствующими гейтами. |
| `snapshots/sdk/mcp-manager/tool-schemas.expected.json` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/sdk/multi-turn/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/sdk/plan-review/tool-schemas.expected.json` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/empty-response-retry/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/error-finish/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/office-render-tools-ptc/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/office-render-tools/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/packed-chunks/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/subagent-child-question-rejection/session.1.v4.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/subagent-multi/writer.1.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/subagent-multi/writer.2.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/subagent-multi/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/session/text-turn/writer.expected.jsonl` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/web/official-subagent-bundle/system-prompt.expected.md` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/web/optional-string-editor/system-prompt.expected.md` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `snapshots/web/ptc-round/system-prompt.expected.md` | `UU` | Ожидание цели; JSONL/ожидания перезаписаны, восстановление форковых ожиданий относится к тикету 04. |
| `THIRD_PARTY_NOTICES.md` | `UU` | Сторона цели; перегенерирован генератором под слитый dependency closure. |
| `tsconfig.base.json` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |
| `tsconfig.host.json` | `UU` | Объединены списки/конфигурация; форковые пакеты и флаги сохранены. |

## Проверки

- `pnpm run typecheck` — exit 0.
- `pnpm run build` — exit 0.
- `pnpm run test:docs` — 22 passed, 0 failed.
- `pnpm run fork:invariants` — 27 passed, 0 failed.
- focused-набор форматов и хранилищ сессий (`session-format-v4-to-v5`, `session-format-v3-to-v4`, `session-format-catalog`, `session-persistence-jsonl`, `session-persistence-sqlite`) — 83 файла, 1775 passed, 1 skipped (всего 1776).
- focused mission/UI-mermaid (`mission`, `mission-bundle`, `ui-mermaid`) — 37 файлов, 306 тестов passed.
- focused UI-пакеты (`ui-model-selection`, `ui-agent-team`, `ui-sidebar`, `ui-workspace`, `ui-primitives`, `ui-tool`, `ui-subagent`, `ui-conversation`, `ui-chat`, `ui-user-questions`, `ui-mermaid`) — 442 файла, 8158 тестов passed.
- `experimental/worktree`: 135 тестов; полный прогон дал 133 passed и 2 падения — русская локаль Git в проверке текста ошибки и 15-секундный лимит `removal` под нагрузкой. Код пакета мержем не менялся; по решению оператора полный прогон откладывается до конца перехода.

## Пробелы и охранители

- Полный `test:gui`, replay `test:web`, unit-лайн целиком не гонялись — лайт-контур не заменяет их; снапшоты и OMP-тема — тикет 04.
- `:3080` не рестартился; живая проба `:3081`, внешние плагины и их пересборка — тикет 04/06.
- Push не выполнялся; remote отсутствует.
- Значения commit id в отчёт не переносились.
