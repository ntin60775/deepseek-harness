# Тикет 09 — Поставка и покрытие

Блокеры: 08
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г12, Г15, Г17.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-04

## Демо-путь

Режим включается строкой профиля с `disabled: true` в экспериментальной группе, иконка — «Раскладка», все тексты через локали восьми словарей; keyless-сценарий страницы и with-key демо-миссия сохранены.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К9.1 | Г15 | tickets/mission-mode/09-evidence/delivery.txt | probe tickets/mission-mode/09-evidence/delivery.txt | пакеты в экспериментальной группе с README-контрактами; строки ростера несут `disabled: true`; глиф `i-split` одобрен дизайнером |
| К9.2 | Г12 | tickets/mission-mode/09-evidence/i18n.txt | probe tickets/mission-mode/09-evidence/i18n.txt | видимый текст идёт через локали восьми словарей; `verify-client-ui-i18n` и паритет словарей зелёные |
| К9.3 | Г17 | tickets/mission-mode/09-evidence/coverage.txt | probe tickets/mission-mode/09-evidence/coverage.txt | keyless web-сценарий и with-key демо сохранены; focused-наборы затронутых полос зелёные; per-file покрытие 100 % на новом src |
| К9.4 | Г17 | tickets/mission-mode/09-evidence/snapshot.txt | probe tickets/mission-mode/09-evidence/snapshot.txt | snapshot model-visible поверхности mission-tools обновлён и воспроизводится на записанных сессиях |

## Примечания

- Иконка: спека (Г15) называет `PluginArtwork`; поставлен продуктовый глиф боковой
  панели `split-outline` (16×16, `i-split` из макета), потому что карточки плагина
  у built-in строки без страницы настроек нет. Решение оператора 2026-12-04: тикет
  закрыть так, карточку плагина (страница настроек + `PluginArtwork`) вести
  отдельным тикетом [12-plugin-card.md](12-plugin-card.md).
- Найден дефект вне скоупа: при провале `sessionController.create` с неизвестным
  пресетом созданная сессия остаётся (проверено пробой; миссия не пишет строку
  исполнителя и остаётся в `slicing`). Заводится отдельным ишью, в тикет не входит.

Promote из experimental — отдельный юнит с upgrade guide и пользовательской докой.
