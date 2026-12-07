# Тикет 12 — Карточка плагина режима

Блокеры: 09
Спека: [docs/plans/mission-mode.md](../../docs/plans/mission-mode.md), пункты Г15, Г18.
Гейт проекций: [00-projection-report.md](00-projection-report.md).
Статус: влит 2026-12-07

## Демо-путь

Бандл режима виден в панели плагинов с иконкой и именем из манифеста, обе строки выключены. Профиль уже несёт конфиг миссии патч-строкой — канал тикета 09. Оператор включает строки `mission`/`ui-missions` свитчем; после перезагрузки у строки `mission` появляется «Configure». Оператор открывает страницу настроек — форма отдаёт текущий конфиг пяти групп (`repository`, `applications`, `roles`, `executor`, `validationPool`), правит и сохраняет — запись уходит в профиль; после перезагрузки миссия создаётся с новым конфигом. Включение без конфига падает названной ошибкой загрузки; невалидный конфиг форма отвергает названной ошибкой до записи в профиль.

## Критерии приёмки

| ID | проверяет | артефакт | проверка | ожидание |
|---|---|---|---|---|
| К12.1 | Г15, Г18 | tickets/mission-mode/12-evidence/bundle.txt | probe tickets/mission-mode/12-evidence/bundle.txt | бандл `@deepseek-ai/dsh-mission-bundle` и обе строки видны в панели плагинов, иконка и имя — из манифестов; строки несут `disabled: true` до включения |
| К12.2 | Г2, Г18 | tickets/mission-mode/12-evidence/enable.txt | probe tickets/mission-mode/12-evidence/enable.txt | профиль несёт патч-строку конфига пяти групп; свитч включает строки, после перезагрузки режим загружается с этим конфигом; включение без конфига падает названной ошибкой загрузки |
| К12.3 | Г18 | tickets/mission-mode/12-evidence/configure.txt | probe tickets/mission-mode/12-evidence/configure.txt | у включённой строки `mission` есть «Configure»: форма отдаёт текущий конфиг пяти групп, сохранение пишет профиль, после перезагрузки новое значение действует |
| К12.4 | Г18 | tickets/mission-mode/12-evidence/validation.txt | probe tickets/mission-mode/12-evidence/validation.txt | пустой `repository`, пересечение путей приложений, неизвестный пресет и пустой `validationPool` отвергаются названной ошибкой до записи в профиль; профиль не изменён |
| К12.5 | Г12, Г18 | tickets/mission-mode/12-evidence/i18n.txt | probe tickets/mission-mode/12-evidence/i18n.txt | видимый текст страницы и бандла идёт через локали восьми словарей; `verify-client-ui-i18n` и паритет словарей зелёные |
| К12.6 | Г17, Г18 | tickets/mission-mode/12-evidence/coverage.txt | probe tickets/mission-mode/12-evidence/coverage.txt | гейты изоляции и констрейнтов зелёные на новом бандле; keyless web-сценарий включения и правки конфига с голденом сохранён; component-спеки страницы и формы зелёные, per-file покрытие 100 % на новом src |

## Примечания

- Маршрут поставки: собственный видимый экспериментальный бандл по образцу `forge-bundle` — `package.json` с `icon`, `files`, `exports` (`./cordis.patch.yml`, `./locale/*.json`), `dsh.bundle.patch` и зависимостями на свои пакеты; запись в `OPTIONAL_BUNDLES`/`EXPERIMENTAL_BUNDLES`; зависимости — как у forge: runtime-зависимость dsh-лаунчера (`apps/cli`, освобождение OPTIONAL_BUNDLES), `apps/web` — devDependencies. Это поставочные данные той же категории, что roster-правки тикета 09; решение оператора 2026-12-04 (вариант А) подтверждает, что это не четвёртое место общего кода. Строки убираются из патча `web-app`, его `dependencies` теряют оба пакета режима.
- Имя бандла — беспрефиксное `@deepseek-ai/dsh-mission-bundle` с записью директории в `EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS` (`scripts/experimental-package-policy.ts`): политика experimental-имён запрещает префикс новым пакетам, LEGACY-список не растёт, `pnpm run constraints` отвергает префикс вне LEGACY. У forge-bundle имя унаследованное — копируется структура, не имя.
- Страница строки: `plugins.row.config` с ключом `<package>#<rowId>` (имя бандла и id строки `mission`), регистрация из клиентского пакета режима — прецедент `client-ui-forge`/`WorktreeSettings`; форма через `configForms.get('mission')` + `whileServed`; хост-часть объявляет пять групп конфига volatile в своём settings-namespace. `ui-plugin-manager` и `ui-primitives` не правятся: «Рамки» спеки ограничивают общий код тремя местами.
- Почему не `plugins.item`: слот рисует отдельные карточки официальной группы, а не страницу строки. Отклонение: 36×36 `PluginArtwork` в карточке `plugins.item` требует четвёртого места правки общего кода — карта артворка карточек живёт в `ui-plugin-manager` — и не ставится. Глиф режима остаётся продуктовым `split-outline` боковой панели (Г15, [тикет 09](09-delivery-coverage.md)).
- Начальный конфиг — патч-строка развёртывающего профиля (канал тикета 09): бандл не может везти реальные `repository`/`applications`/`roles` — они деплой-специфичны; конфиг-патч является работой тикета 12 (К12.2). Включение без конфига падает названной ошибкой загрузки (Г2, misconfiguration fails loud).
- Конфиг load-time: после сохранения нужен reload — [README пакета](../../packages/experimental/mission/README.md) это уже фиксирует (раздел Known Limitations and Deferred Work).
- К12.1 падает на базовом коммите: бандла режима нет (base-proof).
- Открытых вопросов нет.