# Тикет 11 — Маршрут лида виден и меняется оператором

Блокеры: 03
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г3, Г12; решение оператора 2026-12-03.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-03

## Демо-путь

После план-гейта и передачи лиду в карточке появляется строка «Лид» с провайдером, моделью и reasoning effort. Меняю маршрут лида из карточки, выбирая другую модель из каталога, — строка сразу показывает новый маршрут, и он записан durable-событием `model/selection` в лог сессии лида. Недоступная пара отвергается названной ошибкой, пин не меняется. Новая миссия поднимает лида на маршруте из конфига, а не на изменённом.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К11.1 | Г3 | tickets/mission-mode/11-evidence/lead-visible.txt | probe tickets/mission-mode/11-evidence/lead-visible.txt | карточка показывает provider, model и reasoningEffort пина лида из записи миссии; поле отсутствует у миссии без лида |
| К11.2 | Г3 | tickets/mission-mode/11-evidence/lead-change.txt | probe tickets/mission-mode/11-evidence/lead-change.txt | смена со страницы пишет durable `model/selection` в сессию лида и обновляет карточку без перезагрузки |
| К11.3 | Г3 | tickets/mission-mode/11-evidence/lead-refused.txt | probe tickets/mission-mode/11-evidence/lead-refused.txt | недоступный маршрут отвергается названной ошибкой контроллера, прежний пин сохраняется |
| К11.4 | Г2 | tickets/mission-mode/11-evidence/lead-scope.txt | probe tickets/mission-mode/11-evidence/lead-scope.txt | смена действует только на текущую миссию: новая миссия поднимает лида на маршруте из конфига; дефолт развёртывания восстановлен |

## Примечания

Симметрия с тикетом 10: пин хранится в записи миссии и проецируется в карточку; смена вызывает тот же `sessionController.selectModel`, поэтому проверка доступности остаётся у контроллера, а дефолт развёртывания восстанавливается. Миссия без лида отвечает `mission/lead-unavailable`.
