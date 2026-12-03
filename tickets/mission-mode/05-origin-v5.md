# Тикет 05 — Метка origin: mission и формат v5

Блокеры: 01
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г8.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-03

## Демо-путь

Сессия с меткой `origin: 'mission'` создаётся и читается обоими бэкендами, экспортируется и ищется по общему правилу, но в общем списке сессий её нет.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К5.1 | Г8 | tickets/mission-mode/05-evidence/migration.txt | probe tickets/mission-mode/05-evidence/migration.txt | миграция v4→v5 принимает новое значение метки; записанные v4-сессии читаются без изменений |
| К5.2 | Г8 | tickets/mission-mode/05-evidence/readers.txt | probe tickets/mission-mode/05-evidence/readers.txt | все названные читатели (JSONL-страж, sqlite, лог, клиент, экспорт, поиск, SDK) обрабатывают метку; список сессий её строку скрывает |
| К5.3 | Г8 | tickets/mission-mode/05-evidence/finals.txt | probe tickets/mission-mode/05-evidence/finals.txt | запись финализации, архив схемы, перегенерация каталога и upgrade guide на месте |

## Примечания

Кластер общего кода: одна метка задевает все читатели формата.
