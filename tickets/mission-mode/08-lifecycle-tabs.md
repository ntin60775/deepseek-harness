# Тикет 08 — Жизненный цикл и таб-стоп

Блокеры: 07
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г13, Г16.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

После рестарта хоста миссия стоит и ждёт оператора со страницы; удаление миссии чистит домен, освобождает worktree и архивирует сессии, ветки остаются; вкладки и место просмотра переживают перезагрузку.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К8.1 | Г16 | tickets/mission-mode/08-evidence/restart.txt | probe tickets/mission-mode/08-evidence/restart.txt | автопродолжения нет; метка «завис» после рестарта не сбрасывается |
| К8.2 | Г16 | tickets/mission-mode/08-evidence/delete.txt | probe tickets/mission-mode/08-evidence/delete.txt | удаление удаляет запись домена, освобождает worktree, архивирует сессии, оставляет ветки и чистит клиентский ключ |
| К8.3 | Г13 | tickets/mission-mode/08-evidence/tabs.txt | probe tickets/mission-mode/08-evidence/tabs.txt | вкладки миссий и вкладка контекста восстанавливаются после перезагрузки; ключ `dsh.missions.<id>` удаляется вместе с миссией |

## Примечания

Фаза остаётся данными домена; клиент помнит только место просмотра.
