# Тикет 06 — Исполнители, worktree и права

Блокеры: 04, 05
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г7, Г9, Г14, Г12.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-03

## Демо-путь

Лид запускает по сессии на приложение: каждая работает в своём worktree и ветке `mission/<id>-<app>`, видна на странице, скрыта из общего списка; лимит шагов останавливает сессию и помечает её «завис».

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К6.1 | Г7 | tickets/mission-mode/06-evidence/spawn.txt | probe tickets/mission-mode/06-evidence/spawn.txt | на приложение создаётся durable-сессия через контроллер с cwd, пресетом и маршрутом; связь «миссия → сессия» живёт только в домене |
| К6.2 | Г9 | tickets/mission-mode/06-evidence/worktree.txt | probe tickets/mission-mode/06-evidence/worktree.txt | каждый исполнитель получает checkout и ветку `mission/<id>-<app>` от ветки миссии; бутстрап уложился в лимит |
| К6.3 | Г14 | tickets/mission-mode/06-evidence/rights.txt | probe tickets/mission-mode/06-evidence/rights.txt | `sandbox/mode` и writable roots записаны в сессию; лимит исчерпан — сессия отменена и помечена «завис» |
| К6.4 | Г12 | tickets/mission-mode/06-evidence/page-exec.txt | probe tickets/mission-mode/06-evidence/page-exec.txt | на странице карточки исполнителей со статусом и последней строкой; действие «открыть сессию» переводит в обычный вид |

## Примечания

Спавн не мутирует cwd живого агента: worktree создаётся host-методом для новой сессии.

Ветка приложения — `mission/<id>-<app>`, а не `mission/<id>/<app>`: git запрещает ref-конфликт каталог/файл, когда под `refs/heads/mission/<id>` уже лежит ветка миссии (`fatal: cannot lock ref`). Решение оператора 2026-12-03: ветка миссии остаётся `mission/<id>`, меняется только спеллинг ветки приложения.

Разбор расхождений ожидание/факт при прогоне: единственное расхождение — спеллинг ветки приложения (выше), остальные ожидания совпали с фактом; в `06-evidence/` иного не было.
