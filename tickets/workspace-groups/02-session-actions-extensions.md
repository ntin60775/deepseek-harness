# Тикет 02 — Действия сессий и сохранённые расширения

Блокеры: 01.
Спека: [workspace-groups.md](../../docs/plans/workspace-groups.md), Г4, Г5, Г7.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

В панели сессий полоса быстрых действий всегда видна на нижней строке; меню строки и пространства выполняют переименование, форк, архив, удаление, прочитано/непрочитано и копирование ID; архивный переключатель возвращает сессию; значки расписания/forge, hover-карточки, горячие клавиши, диалоги подтверждения и stop-and-archive работают.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К2.1 | Г5 | tickets/workspace-groups/02-evidence/quick-actions.txt | probe tickets/workspace-groups/02-evidence/quick-actions.txt | Компонентные спеки: полоса «⋯ / закрепить / архив / удалить» всегда видна на нижней строке у не-blank сессии, состав и доступность следуют `useSessionAccess` и слоту действий; меню сессии и пространства содержит перечисленные пункты, плагинные вклады и контекстные targets; у blank-сессии действий нет; скрытые `subagent`/`side`/`mission` не показываются, `rewind` видима. |
| К2.2 | Г4 | tickets/workspace-groups/02-evidence/panel-actions.txt | probe tickets/workspace-groups/02-evidence/panel-actions.txt | Компонентные спеки панели: «Архив N» и «К сессиям» переключают архив, возврат из архива работает, архивные не входят в обычный список, вкладки и поиск; inline-переименование сессии и пространства коммитит Enter/blur и отменяет Escape, ошибка хоста оставляет название; удаление пространства и сессии показывает существующие подтверждения и stop-and-archive; закрепление и прочитанное не ломают сортировку. |
| К2.3 | Г5 | tickets/workspace-groups/02-evidence/extensions.txt | probe tickets/workspace-groups/02-evidence/extensions.txt | Слоты строки leading/trailing/hover, hover-карточки, значки расписания, forge и liveshare, горячие клавиши и тосты работают в новой геометрии; спеки `ui-schedule`, `client-ui-forge`, `ui-session-status`, `directory-picker-auto`, `liveshare`, `ui-open-in-app` зелёные; `ui-sidebar`/`ui-theme` focused-прогоны и `fork:invariants` зелёные. |
| К2.4 | Г7 | tickets/workspace-groups/02-evidence/synthetic-archive.txt | probe tickets/workspace-groups/02-evidence/synthetic-archive.txt | Панель «Разгруппированные» имеет переключатель «Архив N» / «К сессиям» для архивных сессий без пространства; архивные сироты видны только там, возврат работает, origin-скрытые не видны нигде, счётчик показывает видимые сессии без пространства. |

## Примечания

Расширения сохраняются с адаптацией к новой геометрии и навигации. Полный `test:gui` в тикете не запускается: focused-прогоны и `test:gui:changed`; полный прогон — в тикете 04 по явному решению приёмки. Base-proof общий: критерии нового поведения падают на базовом коммите до правки, результат сохраняется в evidence-файле критерия.
