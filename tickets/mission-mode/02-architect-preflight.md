# Тикет 02 — Архитектор и preflight

Блокеры: 01
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г3, Г4, Г12.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-02

## Демо-путь

Создаю миссию с задачей на репозиторий — появляется сессия архитектора. Он возвращает вердикт «применимо» с приложениями реестра и точками входа; на гейте оператор подтверждает дизайн, фаза меняется. Задача «почини наушники» получает вердикт «не применимо» с причиной: миссия закрывается, сессий-исполнителей и тикетов нет.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К2.1 | Г3 | tickets/mission-mode/02-evidence/model-selection.log | probe tickets/mission-mode/02-evidence/model-selection.log | сессия роли несёт записанное событие `model/selection` с маршрутом из конфига режима; заголовок сессии поля модели не несёт |
| К2.2 | Г4 | tickets/mission-mode/02-evidence/preflight-applicable.txt | probe tickets/mission-mode/02-evidence/preflight-applicable.txt | вердикт «применимо» называет хотя бы одно приложение реестра, конкретные точки входа и проверяемый результат; гейт оператора переводит фазу из «дизайн» |
| К2.3 | Г4 | tickets/mission-mode/02-evidence/preflight-not-applicable.txt | probe tickets/mission-mode/02-evidence/preflight-not-applicable.txt | вердикт «не применимо» несёт причину, миссия закрыта без сессий-исполнителей и без тикетов; причина сохранена в домене |
| К2.4 | Г12 | tickets/mission-mode/02-evidence/page-design.txt | probe tickets/mission-mode/02-evidence/page-design.txt | на странице видны карточка дизайна и вердикт; кнопки гейта меняют состояние миссии без перезагрузки |

## Примечания

Роли режима живут в его Config; `.agents/config.toml` не читается для маршрутизации.
