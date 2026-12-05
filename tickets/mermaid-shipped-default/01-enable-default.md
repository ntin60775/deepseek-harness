# Тикет 01 — Включить ui-mermaid по умолчанию

Блокеры: нет (юнит mermaid-fence-render закрыт, тикет 03 слит 2026-11-17).
Спека: [docs/plans/mermaid-shipped-default.md](../../docs/plans/mermaid-shipped-default.md), пункты «Готово» 1–8.
Гейт проекций: [projections.md](projections.md) (waived решением оператора 2026-11-17).

## Демо-путь

Свежий web-профиль без opt-in патчей: ` ```mermaid `-блок в чате рендерится диаграммой из коробки (тема, вписывание/натуральный скролл, исходник/копия/просмотрщик). Выключение через profile patch (`- id: ui-mermaid` / `disabled: true`) возвращает код-блок. Upgrade guide опубликован и описывает оба направления.

## Критерии приёмки (падают на базовом коммите тикета)

1. **Ростер и composition-спека.** Артефакт: строка `ui-mermaid` в `packages/bundle/web-app/cordis.patch.yml` + вывод vitest `packages/bundle/web-app/tests/mermaid-fence.spec.ts`. Ожидание: строка без `disabled: true`, комментарий обновлён; спека пинит включённое состояние (имя теста и ассерт обновлены). На базе: спека после флипа красная (строка ещё выключена) — base-proof несёт флип ассерта.
2. **Классификация.** Артефакт: дифф `scripts/product-package-policy.ts` + вывод `verify-product-use`. Ожидание: запись `packages/client/ui-mermaid` снята (enabled-строка = default-reachable), гейт зелёный. На базе: снятая запись при выключенной строке краснит гейт (пакет недостижим и не классифицирован).
3. **Политика и upgrade guide.** Артефакт: клаузула промоушена в `docs/testing.md` («Test the real entry path») + файл `docs/upgrade-guide/v0.2.2-rc.3/mermaid-default-on/guide.md` + вывод `verify-upgrade-guides` и `doc-sync`. Ожидание: правило допускает shipped-default решением оператора при upgrade guide и REAL-composition доказательстве; guide описывает изменение, выключение, стартовую цену (+12 KB gzip) и ленивый чанк. На базе: guide отсутствует (base-proof — отсутствие файла, не красный гейт; механизм тот же, что у критерия 5 тикета 03 юнита mermaid-fence-render).
4. **Проза facts-in-place.** Артефакт: диффы README `packages/client/ui-mermaid`, feature-ноты `2026-11-16-mermaid-fence-diagram-cards`, спеки `mermaid-fence-render` (п.9 и «Ограничения») + вывод гейтов нот и `doc-sync`. Ожидание: «ships disabled» заменено на включённое состояние с механизмом выключения; условие upgrade guide в спеке юнита закрыто ссылкой на новый guide. На базе: проза утверждает выключенное состояние (расхождение факт/текст, не красный гейт — называется честно).
5. **Web replay и голдены.** Артефакт: proofs-лог пула в CI-порядке (serial-владельцы отдельно, maxWorkers=3, exclude трёх serial) + дифф refresh. Ожидание: механический критерий — в diff expected только строки включения ui-mermaid (plugin-inventory/каталог/манифест); любой иной дифф блокирует refresh и является находкой; mermaid-fence сценарий зелёный, голдены остальных сценариев без не-whitelist диффа. На базе: критерий верификационный (base-proof несут критерии 1–2).
6. **Контур.** Артефакт: выводы `test:gui`, `hygiene`, `doc-sync`, `build:artifacts` + `build:check`, per-file coverage тронутого src, focused ui-mermaid + composition. Ожидание: всё зелёное на дереве тикета; известные базовые красные вне объёма называются пробелом, не чинятся молча.

## Охранники

- Поведение рендера не меняется: focused ui-mermaid 80/80 и bundle-split 2/2 зелёные, мутационные пробы M1–M6 юнита mermaid-fence-render остаются краснеющими; лицензионный closure-баннер не меняется.
- Механизм выключения работает: profile-patch override `disabled: true` возвращает код-блок (живая проба или web-сценарий с overlay).

## Примечания исполнения

- Один тикет на юнит; проекционная валидация waived оператором (запись в projections.md).
- Push без команды оператора не делается; пробел PR-пути называется в отчёте.
- Отчёт доказательств — в этот файл по форме отчётов юнита mermaid-fence-render; proofs — `tickets/mermaid-shipped-default/proofs/`.
## Отчёт исполнения

Дата: 2026-12-04–05. Ветка `mermaid-shipped-default`, срез — `feat(web-app): ship the mermaid diagram cards by default` плюс коммит отчёта; база — tip `master` на 2026-12-04.

### Критерии приёмки

1. **Ростер и composition-спека.** Строка `ui-mermaid` в [web-app/cordis.patch.yml](../../packages/bundle/web-app/cordis.patch.yml) без `disabled: true`, комментарий «shipped on, disable per deployment». Спека [mermaid-fence.spec.ts](../../packages/bundle/web-app/tests/mermaid-fence.spec.ts) пинит включённое состояние: имя теста и `expect(row.disabled).toBeUndefined()`. На выключенной строке спека красная — [proofs/01-composition-red.txt](proofs/01-composition-red.txt); на срезе зелёная (гейты ниже).
2. **Классификация.** Запись `packages/client/ui-mermaid` снята из [product-package-policy.ts](../../scripts/product-package-policy.ts). На выключенной строке гейт краснит «no product runtime use» — [proofs/02-product-use-red.txt](proofs/02-product-use-red.txt); на срезе — 298 default / 53 optional.
3. **Политика и upgrade guide.** Клаузула промоушена в [testing.md](../../docs/testing.md) «Test the real entry path»: promo — решение оператора, носители — upgrade guide и REAL-composition доказательство shipped-профиля. Guide — [v0.2.2-rc.5/mermaid-default-on/guide.md](../../docs/upgrade-guide/v0.2.2-rc.5/mermaid-default-on/guide.md): выключение патчем, стартовая цена ~12 KB gzip, модельный скилл `mermaid`. Китайская пара форку не нужна: путь добавлен в исключения `verify-translation-pairing`.
4. **Проза facts-in-place.** [README пакета](../../packages/client/ui-mermaid/README.md) (Summary, «Use this package», пример конфига), [feature-нота](../../.agents/notes/implemented/feature/2026-11-16-mermaid-fence-diagram-cards.md), спека [mermaid-fence-render](../../docs/plans/mermaid-fence-render.md) (п.9 и «Ограничения»), спека [mermaid-viewer-scale-zoom](../../docs/plans/mermaid-viewer-scale-zoom.md) (ссылка на opt-in оверлей).
5. **Web replay и голдены.** Полный пул в CI-порядке (`DSH_SNAPSHOT=replay DSH_WEB_SNAPSHOT_WORKERS=3 pnpm run test:web:ci`): 239 из 258 файлов зелёные; 16 красных — базовые, разобраны в [proofs/05-web-pool.txt](proofs/05-web-pool.txt). Mermaid-сценарии зелёные, включая новый opt-out. Включение строки добавило скилл `mermaid` в каталог каждой сессии, поэтому refresh затронул 31 фикстуру; механический критерий п.7 соблюдён — в каждом диффе ровно вставка записи скилла, иных изменений нет; три чужих голдена откачены. Base-proof: на выключенной строке `beforeAll` таймаутит — [proofs/03-web-scenario-red.txt](proofs/03-web-scenario-red.txt).
6. **Контур.** [proofs/04-green-gates.txt](proofs/04-green-gates.txt) — `build:artifacts`, `build:check`, `doc-sync` 43/43, `lint` 0/0, `hygiene` 27/27, `verify-product-use`, `verify-cordis-config`, owning-спеки. Полный `test:gui` — 14 298 passed / 5 красных, [proofs/06-testgui.txt](proofs/06-testgui.txt): пять в статических стилевых спеках `ui-theme`/`ui-primitives`, исходники вне диффа. `test:coverage` не прогонялся: `src` не менялся.

### Охранники

- Рендер не меняется: `git diff --stat master..HEAD -- packages/client/ui-mermaid/src` пуст; focused `ui-mermaid` 97 passed, включая bundle-split-спеку и лицензионный баннер ленивого чанка.
- Механизм выключения проверен новым сценарием [mermaid-opt-out.e2e.ts](../../apps/web/tests/mermaid-opt-out.e2e.ts): профильный патч `- id: ui-mermaid` / `disabled: true` возвращает код-блок, карточек ноль.

### Отклонения от спеки

1. **Версия guide.** Не `v0.2.2-rc.3`, как в п.5 спеки, а `v0.2.2-rc.5`: rc.3 вышел, `verify-upgrade-guides` требует каталог текущей версии (`package.json` = 0.2.2-rc.5). Спека поправлена.
2. **Opt-in оверлей удалён из двух web-сценариев.** Оверлей `disabled: false` после флипа стал no-op и скрывал бы регрессию «строку снова выключили»; теперь сценарий — носитель base-proof промоушена (скилл `ship`: «guard only guards if the regression fails it»). Спеки fence-render и viewer обновлены.
3. **Сжатие `docs/testing.md`.** Клаузула не влезала в бюджет (1376/1350 слов в первой формулировке, 1344/1350 после сжатия), поэтому в том же документе снята пояснительная скобка про «green unit tests, broken product» в разделе with-key policy; ссылка на postmortem 0001 осталась. Китайская пара обновлена, запись пары переписана.

4. **Refresh 31 web-фикстуры.** Включение строки добавляет скилл `mermaid` в каждую сессию, поэтому фикстуры, записанные без него, разошлись ровно строкой каталога. Refresh выполнен по механическому критерию п.7; каждый дифф проверен скриптом (после удаления строки скилла и записи каталога объекты совпадают). Две дочерние сессии получили перестановку ключей заголовка от писателя — возвращена к исходному порядку. Три голдена, переписанные refresh вне критерия (`cua-run-code/ui.expected.md`, `minimal-read-image/ui.expected.md`, `feedback-release/ack.expected.md`), откачены.
5. **По команде оператора 2026-12-05, вне юнита:** `PROGRAM_MODE_CAP` снижен с 8 до 4 в [run-gates.ts](../../scripts/run-gates.ts); обновлены `docs/development.md` и китайская пара, запись пары и implemented-нота local-gate-speedups (trade-off: ~47 с `doc-sync` за ~3,5 GiB RSS). Отдельный коммит, к включению mermaid не относится.

### Пробелы

- Полный `test:gui` даёт 5 базовых красных, полный web-пул — 16 базовых красных файлов; оба названы в proofs/05 и proofs/06 и в этом юните не чинятся.
- Owning-спеки: `ui-mermaid` 97 passed (после `build:artifacts`; до сборки два теста self-skip'ались), `packages/bundle/web-app/tests` 86 passed.
- `test:coverage` не прогонялся: `src` пакетов не менялся, per-file 100% покрывать нечего.
- Push и PR не делались: origin настроен, но «Push без команды оператора не делается» — ограничение спеки; sync-пробел назван в итоговом отчёте.

### Дубль в индексе

Дублирующая строка `mission-mode` в [docs/plans/README.md](../../docs/plans/README.md) снята (осталась английская, в общем стиле списка); строка про `mermaid-shipped-default` оставлена как описание предмета юнита.

Статус: влит 2026-12-05
