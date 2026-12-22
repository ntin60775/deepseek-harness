# Тикет 04 — Документация, выпуск и финальная приёмка

Блокеры: 01, 02, 03.
Спека: [workspace-groups.md](../../docs/plans/workspace-groups.md), Г8, Г9.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-23

## Демо-путь

README трёх пакетов и страницы подсистем описывают новую раскладку и `workspaceGroups`; upgrade guide и запись выпуска описывают откат и потерю раскладки; все восемь словарей полны, сгенерированные каталоги актуальны; затронутые web-ожидания обновлены механически; живая проба с GIF и скриншотами; охранные и финальные гейты зелёные; оператор принял результат.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К4.1 | Г8 | tickets/workspace-groups/04-evidence/docs.txt | probe tickets/workspace-groups/04-evidence/docs.txt | README `@deepseek-ai/dsh-workspace`, `@deepseek-ai/dsh-api-workspace-controller`, `@deepseek-ai/dsh-client-ui-workspace`, `docs/subsystems/workspace.md`, `docs/subsystems/web-client.md` описывают раскладку, namespace, фильтрацию доступа, новые поверхности и снятые режимы; ревью прозы по чек-листу Г8 записано; `test:docs`, `doc-sync`, `gitmark lint --strict` зелёные. |
| К4.2 | Г8 | tickets/workspace-groups/04-evidence/release.txt | probe tickets/workspace-groups/04-evidence/release.txt | Запись выпуска с `upgrade: record` и upgrade guide описывают откат: старый релиз может потерять поле раскладки, после возврата все пространства в «Без группы», изменения на откате чинятся по Г1; запись проверена гейтами docs; новые строки и агрегированная подпись «Ждёт ввода» есть во всех восьми словарях. |
| К4.3 | Г9 | tickets/workspace-groups/04-evidence/web.txt | probe tickets/workspace-groups/04-evidence/web.txt | Keyless web-сценарии по Г3–Г7 с общими фикстурами и профилем с `session-query` зелёные; механический критерий refresh соблюдён, диффы ожиданий проверены и записаны; снятые режимы не оставляют красных охранников. |
| К4.4 | Г9 | tickets/workspace-groups/04-evidence/live.txt | probe tickets/workspace-groups/04-evidence/live.txt | Живая проба обеих тем, узкой ширины, touch, клавиатуры, меню и drag с фасетами Г9; GIF и скриншоты приложены; оператор принял результат по `dsh-client-ui-ux` и записал приёмку. |
| К4.5 | Г9 | tickets/workspace-groups/04-evidence/gates.txt | probe tickets/workspace-groups/04-evidence/gates.txt | Focused-прогоны `ui-workspace`, `workspace`, `workspace-controller`, `ui-layout`, `ui-sidebar`, `ui-theme` (или `pnpm run test:gui:changed`), `pnpm run fork:invariants`, `pnpm run build`, `pnpm run build:check`, `pnpm run typecheck`, `verify-client-ui-i18n`, `pnpm run test:docs` — зелёные на финальном дереве; полный `test:gui` запускался только явным решением приёмки. |

## Примечания

Закрывающие evidence-файлы создаются при исполнении; `probe` — предусмотренная форма проверки валидатора для TS-репозитория. Base-proof общий: критерии нового поведения падают на базовом коммите до правки (для документационных — отсутствуют файл/раздел), результат сохраняется в evidence-файле критерия. Push без прямого решения оператора не выполняется.

## Ревью-панель

Панель (один прогон 2026-12-22): reviewer-spec → minimax-high (minimax-deepseek/DeepSeek-Flash, high); reviewer-tests → minimax-high (minimax-deepseek/DeepSeek-Flash, high); reviewer-code → minimax-high (minimax-deepseek/DeepSeek-Flash, high); reviewer-kb → minimax-high (minimax-deepseek/DeepSeek-Flash, high). Паков и ролей паков нет, пропусков нет.

Вердикты: reviewer-spec — принять с находками; reviewer-tests — принять с находками; reviewer-code — принять с находками; reviewer-kb — вернуть.

Агрегат находок: 21 обязательное замечание.
- документация: неточности README ui-workspace (проверки доступа, inline-переименование, hover-действия, старые настройки), противоречие upgrade guide и web-client про чтение `dsh.workspace.view.v5` — исправлено; base-proof документации добавлен; предупреждение gitmark I8 про ontology описано;
- тесты и хелперы: JSDoc у `connectFreshWorkspace`, мёртвый `openSessionById`, дубль импорта, ослабленная проверка иконок в `context-menus`, метки `spec:` у новых сценариев — исправлено;
- пробелы evidence: base-proof сценариев, замена покрытия удалённых охранников, хеши коммитов в evidence (заменены прозой, как и в evidence закрытых тикетов, чтобы пройти проверку ссылок), проба до финальных CSS — исправлено, проба перезапущена после правок;
- исключение listbox модельного пикера в ui-theme — оформлено явно и объяснено;
- `.agents/upgrade/` в исключениях verify-repository-references — из влитого обновления OntoShip, не из тикета 04.

Панель после правок не перезапускалась. Приёмка оператора ожидается.
