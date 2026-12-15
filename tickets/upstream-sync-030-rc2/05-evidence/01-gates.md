# 01-gates — лайт-контур гейтов на `sync/rc2` (Г7 / К5.1)

Дата: 2026-12-15. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`, `node -v` → `v24.22.3`
(`01-node-version.txt`). `NODE_OPTIONS=--max-old-space-size=8192` на весь прогон.

## Базовый список гейтов на `master`

Снят до старта работ, в отдельном чекауте `master` (коммит `docs(upstream-sync-030-rc2): close ticket 02`),
чтобы прогон не трогал артефакты живого хоста. Сводка — в таблице ниже; сырые логи `/tmp/dsh-base-*.log`.

| гейт | exit |
|---|---|
| build | 0 |
| typecheck | 0 |
| constraints | 0 |
| check:ci:static | 0 |
| fork:patch-check | 0 |
| test:docs | 0 (21 passed) |
| doc-sync | 0 |
| verify-persistence-formats | 0 |
| fork:invariants | **1** |
| fork:upgrade-audit --strict | 0 |
| fork:profile-audit --strict | 0 |
| test:snapshot | 0 (276 passed, 3 skipped; прогон в живом чекауте, лог `/tmp/dsh-base-snapshot-main.log`) |

Единственная базово-красная полоса — `fork:invariants`: `packages/client/ui-primitives/src/TableLightbox.module.css`
`.preview` несёт нейтральный хайрлайн рядом с elevation. Воспроизведено в живом чекауте `master`
изолированным прогоном (1 failed / 26 passed). Мерж перенёс файл в `src/client/` и снял правило — на
слитом дереве полоса зелёная.

Отдельная поправка к базовой линии: первый прогон `test:snapshot` в отдельном чекауте `master` дал 11
падений на `ptc-*` и на живом чекауте не воспроизвёлся (276 passed / 3 skipped). Это условие
изолированного чекаута, а не базовая краснота; в отчёт идёт прогон живого чекаута.

## Контур на `sync/rc2`

Сводка кодов выхода — `01-gates-exit-codes.txt`, сырые логи — `01-<гейт>.log` рядом.

| гейт | итог |
|---|---|
| build | 0 (`01-build.log`) |
| typecheck | 0 (`01-typecheck.log`) |
| constraints | 0 после подъёма версий четырёх форк-пакетов (см. ниже) |
| check:ci:static | **1** — 74 passed / 4 failed: `typed errors` (20 мест), `no new nested conditionals` (10), `no new deprecated API uses` (1), `persistence type history` (1); все четыре — тикет 06 |
| fork:patch-check | 0 после правки пути патча (см. ниже) |
| test:docs | 0 (первый прогон был красным на ссылках в собственных артефактах `tickets/…/05-evidence/`, после санитайза хешей — 22 passed) |
| doc-sync | **1** — 41 passed / 3 failed: `persistence type history`, `repository references`, `package paths`. Два последних уронили артефакты этого тикета (мёртвый путь в доке, sha в логе); после их правки оба зелёные, остаётся только `persistence type history` — тот же корень, что у `ci-static` |
| verify-persistence-formats | 0 |
| fork:invariants | 0 |
| fork:upgrade-audit --strict --base <MB> --target dsh-v0.3.0-rc.2 | 0 после снятия строки `ui-missions` из профиля |
| fork:profile-audit --strict | 0 |
| `pnpm exec vitest run` по GUI-пакетам | 0 — 6993 passed (`01-focused-gui.log`) |
| `pnpm exec vitest run` по форк-пакетам | 0 — 101 файл, 2078 passed, 1 skipped (`01-focused-unit.log`). Названная подмена рецепта: К5.1 называет `pnpm run test -- <пути>`, но этот скрипт добавляет к `vitest run` литеральный `--`, из-за чего фильтр не применяется и уходит весь unit-лайн (первый прогон так и пошёл по всему лейну). Поэтому focused-набор запущен напрямую `pnpm exec vitest run <пути>` — тот же витстовый раннер и тот же фильтр, без обвязки `build:native-system`. |
| test:snapshot | **1** — 10 failed / 319 passed / 3 skipped, `issues/01`, тикет 06 |

Полный `test:gui`, replay-лайн `test:web` и unit-лайн целиком не гонялись — названные пробелы.

## Что починено в этом тикете

| находка | правка |
|---|---|
| `constraints`: четыре форк-пакета (`ui-mermaid`, `mission`, `mission-bundle`, `session-format-v4-to-v5`) стояли на 0.2.2-rc.5 при корне 0.3.0-rc.2 | версии подняты до 0.3.0-rc.2; `pnpm-lock.yaml` не меняется (workspace-связи) |
| `verify-typescript-compiler`: форк-скрипт `scripts/verify-src-artifacts.ts` упоминал `tsc <file>` и попадал под новый гейт как вызов компилятора | текст переписан на «single-file compiler run», гейт зелёный |
| `verify-plugin-packages`: `references/packages.md` устарел | `pnpm run gen-plugin-packages` |
| `verify-css-selectors`: `tickets/subagent-route-visibility/mockups/shared.css` содержит универсальный селектор | строка-исключение `/* css-selector-gate: standalone mockup page … */` над правилом |
| `fork:patch-check`: патч `composer-model-picker` искали в `ui-primitives/src/Modal.tsx`, а мерж перенёс файл в `src/client/` | путь в `scripts/check-fork-patches.ts` приведён к новому месту; содержимое файла форк-патч сохранило |
| `fork:upgrade-audit`: строка `ui-missions` в живом профиле ссылалась на пакет `dsh-client-ui-mission`, удалённый мержем | по решению оператора UI миссий не нужна: строка снята из профиля `web` (копия `/tmp/cordis.patch.yml.bak`), зависимость убрана из `dsh-mission-bundle`, запись в `tsconfig.client.json` не возвращается |

## Названные пробелы и куда они отнесены

- `ci-static` и `doc-sync` красные на 31 месте гейтового долга и на разветвлённой истории форматов —
  тикет 06 (К6.0). Разрешений в `scripts/*.baseline.json` не добавлено: гейты этого не позволяют.
- `test:snapshot` — 10 сценариев, `issues/01`, тикет 06 (К6.1, К6.2).
- Сужаение корневого экспорта `@deepseek-ai/dsh-mcp-client` не записано в upgrade-guide — тикет 06.
- Полный `test:gui`, `test:web`, unit-лайн — рамки юнита.
