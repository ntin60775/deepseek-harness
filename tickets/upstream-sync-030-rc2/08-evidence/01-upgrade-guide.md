# 01-upgrade-guide — upgrade guide о снятом корневом экспорте (К8.1 / Г13)

Дата: 2026-12-17. Ветка `sync/rc2`, worktree `.agents/worktrees/sync/rc2`, Node `v24.22.3`.

## Что сделано

- Создан `docs/upgrade-guide/v0.3.0-rc.2/mcp-client-reconnect-policy-export-removed/guide.md`: описывает снятие корневого экспорта `resolveReconnectPolicy` у `@deepseek-ai/dsh-mcp-client`. Раздел «Change» называет старое и новое поведение и затронутых потребителей; «Migration» — удаление value-импорта, замена старых дефолтов явным объектом `{ enabled: true, initialDelayMs: 500, maxDelayMs: 30_000, maxAttempts: 10 }`, передачу сырого `reconnect` в `ctx.mcpClientHost` для валидации через `McpClientHost.validate` и проверку типом и загрузкой.
- Guide — fork-local документ: по `docs/AGENTS.md` китайская пара для новых fork-local документов не создаётся, документ остаётся английским и исключается из pairing. Поэтому `guide.zh.md` и `guide.i18n.yaml` не создавались, а `docs/upgrade-guide/v0.3.0-rc.2/mcp-client-reconnect-policy-export-removed/guide.md` добавлен в `excluded` файла `scripts/translation-pairing.manifest.json`.
- `docs/README.md`: раздел «Upgrade guides» отражает fork-local guide, его pairing-исключение и новейший каталог `upgrade-guide/v0.3.0-rc.2/`.
- Проверка состояния ишью Unica, её пин и запись поставщику не правились — они перенесены в `ntin60775/1C-DSH#32`. На базе guide отсутствует.

## Проверки

| команда | итог |
|---|---|
| `pnpm run verify-upgrade-guides` | exit 0, upgrade guides conform — [verify-docs.log](verify-docs.log) |
| `pnpm run verify-md-links` | exit 0, 2517 files checked, all links resolve — [verify-docs.log](verify-docs.log) |
| `pnpm run verify-translation-pairing` | exit 0, 1220 pairs consistent — [verify-docs.log](verify-docs.log) |
| `pnpm run test:docs` | exit 0, 22 passed / 0 failed / 0 skipped — [test-docs.log](test-docs.log) |

## Пробелы

- Роли `reviewer-code` и `reviewer-tests` в ревью-панели не запускались по решению оператора 2026-12-17.
- Полный `test:gui`, replay-лайн `test:web` и unit-лайн целиком не гонялись — рамки юнита.
- `:3080` не перезапускался; значения commit id в отчёт не переносились.
- Механические гейты паков не запускались: паков нет (`.agents/packs` отсутствует).
- Push не делался — вне рамок тикета; коммиты остаются на `sync/rc2`.
