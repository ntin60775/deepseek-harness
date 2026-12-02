# Тикет 03 — Гейты дизайна

Блокеры: 02
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г5, Г12.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-03

## Демо-путь

После гейта в папке юнита лежат записи, сделанные сессиями ролей: `00-logic-spec.md` по спеке, `00-consilium/*` и `00-projection-report.md`; повторный прогон critic не запускается.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К3.1 | Г5 | tickets/mission-mode/03-evidence/logic-spec.txt | probe tickets/mission-mode/03-evidence/logic-spec.txt | сессия архитектора исполняет `logika` по спеке и пишет `00-logic-spec.md` с полями прогона, находок, триажа и вердикта |
| К3.2 | Г5 | tickets/mission-mode/03-evidence/critic-run.txt | probe tickets/mission-mode/03-evidence/critic-run.txt | `critic` гоняет три маршрута из `validationPool` и пишет `00-consilium/*`; запись гейта пишет лид |
| К3.3 | Г5 | tickets/mission-mode/03-evidence/single-run.txt | probe tickets/mission-mode/03-evidence/single-run.txt | второй прогон `critic` без записанного решения оператора не стартует |

## Примечания

Скиллы метода исполняются как есть; своих гейтов режим не добавляет.
