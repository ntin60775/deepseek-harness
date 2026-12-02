# Тикет 10 — Маршрут роли виден и меняется оператором

Блокеры: 02
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г3, Г12; решение оператора 2026-12-02.
Гейт проекций: [00-projection-report.md](00-projection-report.md).

## Демо-путь

Открываю карточку миссии: в ней строка «Архитектор» с провайдером, моделью и reasoning effort, взятыми у живой сессии. Нажимаю «Сменить маршрут», выбираю другую модель из каталога, сохраняю — карточка сразу показывает новый маршрут, и он же записан durable-событием `model/selection` в лог сессии. Недоступная пара отвергается названной ошибкой, пин не меняется. Новая миссия стартует на маршруте из конфига, а не на изменённом.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К10.1 | Г3 | tickets/mission-mode/10-evidence/route-visible.txt | probe tickets/mission-mode/10-evidence/route-visible.txt | карточка показывает provider, model и reasoningEffort текущего пина сессии архитектора; значения прочитаны у живой сессии, а не из конфига режима |
| К10.2 | Г3 | tickets/mission-mode/10-evidence/route-change.txt | probe tickets/mission-mode/10-evidence/route-change.txt | смена со страницы пишет durable `model/selection` в сессию архитектора и обновляет карточку без перезагрузки |
| К10.3 | Г3 | tickets/mission-mode/10-evidence/route-refused.txt | probe tickets/mission-mode/10-evidence/route-refused.txt | недоступный маршрут отвергается названной ошибкой, прежний пин сохраняется |
| К10.4 | Г2 | tickets/mission-mode/10-evidence/route-scope.txt | probe tickets/mission-mode/10-evidence/route-scope.txt | смена действует только на текущую миссию: новая миссия стартует на маршруте из конфига |

## Примечания

Маршрут читается у агента сессии (`agent.model.current()`), а не из записи миссии: конфиг остаётся дефолтом, а пин — единственный источник истины для уже созданной роли. Смена вызывает тот же `sessionController.selectModel`, что и штатный селектор модели, поэтому проверка доступности пары остаётся у контроллера.
