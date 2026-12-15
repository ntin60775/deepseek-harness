# 03-base-docs — база, доки, KB (Г9 / К5.3)

Дата: 2026-12-15. Ветка `sync/rc2` в worktree. `master` **не сдвинут**: решением оператора fast-forward и
переключение хоста вынесены в тикет 06 (К6.3).

## База

`pnpm run fork:upgrade-audit --record-base --target dsh-v0.3.0-rc.2` → `база записана — dsh-v0.3.0-rc.2`.

`packages/fork/upstream-base.json`:

```json
{
  "tag": "dsh-v0.3.0-rc.2",
  "mergedAt": "2026-12-15"
}
```

sha в файле нет — так требует гейт `verify-repository-references`. Запись сделана после гейтов самого мержа; красные полосы этого прохода
(см. `01-gates.md`) названы и отнесены к тикету 06, а `master` не двигался — порядок «база отдельно, fast-forward отдельно» записан в `docs/ops/fork-upgrade.md`.

## Документы

| документ | правка |
|---|---|
| `docs/reference/fork-known-red-baseline.md` | базовая краснота названа: на домержном `master` красная `fork:invariants` (`TableLightbox.module.css .preview`), мерж снял правило; десять падений `test:snapshot` — не базовая краснота, а дефект адаптации (`issues/01`) |
| `docs/ops/fork-upgrade.md` | порядок «база и fast-forward — разные шаги»; гейты не принимают разрешений, новый inventory-гейт закрывается правкой кода по правилу апстрима |
| `docs/README.md` | строка индекса `core-guidelines/` — KB-lint краснел на пропавшей ссылке |
| `docs/plans/README.md` | проверен: строка юнита `upstream-sync-030-rc2` на месте, правится только при конфликте |
| `docs/plans/upstream-sync-030-rc2.md` | решения оператора 2026-12-15 (снапшоты и долг — в тикет 06; UI миссий снята; Unica — сторонний поставщик), новый пункт «Готово» Г10, порядок работ 7–9 |
| `packages/fork/README.md` | правки не потребовались: пакетов в `packages/fork/` нет, миссии живут в `experimental/` |
| `docs/reference/fork-merge-ritual.md` | проверен: описывает фазы ритуала и ручной мерж тегом; правок этот тикет не вносит |
| Agent Note `2026-09-08-fork-merge-ritual.md` | не менялся: note описывает обоснование ритуала, а протокольные правки этого юнита лежат в `docs/ops/fork-upgrade.md` и `packages/fork/README.md` |

Исключение в `scripts/translation-pairing.manifest.json` для спеки юнита проверено: `test:docs` зелёный
(22 passed), `verify-translation-pairing` в его составе проходит.

## KB

```
python3 .agents/skills/kb-search/gitmark.py index
✓ index: 1911 файлов · 31074 чанков · 10132 ссылок · trigram=on → .gitmark/index.db

python3 .agents/skills/kb-search/gitmark.py lint --strict
0 ERR · 1 WARN  (1911 файлов · I8×1)

python3 .agents/skills/kb-search/gitmark.py map -o docs-map.html
✓ map: docs-map.html · 1911 файлов · 10132 ссылок · 0 вне индекса
```

`ERR` не осталось. Единственный `WARN` — `I8`: `docs/ontology.md` разошёлся с копией в паке OntoShip
(`/home/prog7/home/dev/contrib/forks/ontoship-ntin/skills/kb-curate/ontology.md`). Это состояние внешнего
пака, а не документов репозитория; в рамки тикета не входит.

## Синхронизация

`origin` настроен (`git@github.com:ntin60775/deepseek-harness.git`), но push в рамки юнита не входит:
коммиты остаются на `sync/rc2` до тикета 06. PR-путь и CI помечаются «недоступны по рамкам», а не
«не пройдены».
