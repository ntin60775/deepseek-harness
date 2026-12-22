# AGENTS.md

DeepSeek Harness is an all-plugin Cordis agent harness. Read [docs/architecture.md](docs/architecture.md) before changing `packages/`; follow [docs/AGENTS.md](docs/AGENTS.md) for documentation.

## Coding standards

**Read and follow [DSH Core Guidelines](docs/core-guidelines/README.md) when coding.**

Read [docs/defensive-patterns/README.md](docs/defensive-patterns/README.md) before changing a package surface, remote service, client component or state, conversation or Session behavior, or lifecycle, concurrency, subprocess, and teardown code.

## Pre-stable APIs and released Session data

Public APIs are pre-stable; update every consumer. Follow [version/status](docs/session-format-status.md) and [type acknowledgements](docs/cookbook/reviewing-persistence-type-changes.md). [Adjacent migration](.agents/notes/implemented/architecture/2026-08-31-released-session-format-migrations.md) may add a version-named successor but never move, overwrite, or delete committed generations; predecessors imply neither fallback nor downgrade support. SQLite uses monotonic `SCHEMA_VERSION`.

Record each externally perceptible breaking change immediately in an [upgrade guide](.agents/skills/dsh-create-upgrade-guide/SKILL.md).

**Application launch.** Only `dsh` profiles launch supported Node apps; package bins, demos, and public SDK argv escapes are forbidden ([rule](docs/architecture.md#application-launch)).

## Repository layout

```
vendor/      Vendored Cordis (vendor/README.md)
packages/    @deepseek-ai/dsh-<pkg> workspaces at packages/<group>/<pkg>/ (authoritative group map: packages/README.md)
apps/        Shipped CLI, Web frontend, and Electron Desktop apps
python/      Python SDK/runtime (python/README.md)
native/      @deepseek-ai/node-addon-system source (native/README.md)
benchmarks/  Performance gates (benchmarks/AGENTS.md)
.agents/     Agent workflows and notes (.agents/notes/README.md)
docs/        Documentation (docs/AGENTS.md)
scripts/     Gates and generators (scripts/AGENTS.md)
website/     VitePress documentation projection (website/AGENTS.md)
```

Authoritative package-group map and release/experimental classification: [packages/README.md](packages/README.md).

## Commands

```sh
pnpm install            # install workspace deps (Node floor: package.json, docs/development.md)
pnpm run test           # unit tests (coverage gate: pnpm run test:coverage)
pnpm run test:snapshot  # keyless recorded-session replay; filter: -t <name>
pnpm run typecheck && pnpm run lint && pnpm run duplication
pnpm run build          # build:artifacts + build:check concurrently (or run separately)
pnpm run hygiene        # publint + workspace/package/dependency + NodeNext consumer checks
pnpm run test:docs      # quick doc gates (full doc + website build: pnpm run doc-sync)
pnpm run dev:web | dev:desktop  # build:artifacts then launch (start:* skips build; make web|dev-web|desktop|dev-desktop|build)
pnpm dsh --profile headless "task"  # run from source (needs DEEPSEEK_API_KEY)
```

Full script and test-tier inventories live in [`package.json`](package.json), [development.md](docs/development.md), and [testing.md](docs/testing.md). Run `pnpm run check:windows-wine` only when diagnosing a known Windows failure (needs wine; CI owns this signal).

### Host sandbox failures

When the sandbox blocks a required command (credentials, network, IPC, watching, nested `sandbox-exec`), retry unchanged with the narrowest host escalation; require sandbox evidence. Never bypass test failures or the product sandbox.

### Run relevant checks locally

Before pushing, follow [dsh-pre-push-checks](.agents/skills/dsh-pre-push-checks/SKILL.md); report only commands run. After `gh stack sync`, validate immediately; do not merge before checks pass.

- Match evidence to the surface: focused behavior tests, model/user-output snapshots, `doc-sync` for docs, built smokes for published paths, and real-API e2e for providers.
- Never default to the full suite or repeat a passing check for commit or push ([GUI loop](docs/reference/fork-gui-test-loop.md)). CI owns exhaustive coverage and the platform matrix; rehearse locally only by explicit request, CI diagnosis, or an irreducibly repository-wide change.
- `test:coverage`, not `test`, is the CI coverage gate ([why](docs/testing.md)).
- Develop with `build:artifacts`; before claiming completion, run `build:check` after the latest `build:artifacts`, or `build` ([layout](docs/development.md#typescript-project-layout)).
- **Web browser automation and GIF recording:** launch with `pnpm dsh web --patch apps/web/tests/pin-browse-picker.overlay.yml` ([in-page picker](apps/web/tests/pin-browse-picker.overlay.yml)); omit only when testing the native picker explicitly.

## Secrets / .env

Windows packaging/signing: [required reading](apps/desktop/windows-signing/README.md).

Never commit credentials. Real-API tests and demos read `DEEPSEEK_API_KEY` and optional `DEEPSEEK_BASE_URL` from the environment or root `.env` ([key policy](docs/testing.md)). In `cordis.yml`, use `!!js` (never `!js`) per [loader configuration](docs/cordis-primer.md#loader-configuration).

## Conventions

- Packages use `@deepseek-ai/dsh-<name>`; vendor is [rescoped](docs/rescope.md) and published. Harness packages declare `@deepseek-ai/cordis` in `peerDependencies`/`devDependencies`. Workspace dependency sections use DSH `workspace:*`, vendor/native `workspace:~` ([rules](.agents/notes/implemented/process/2026-08-10-npm-release-sequences.md)).
- ESM everywhere (`"type": "module"`). Use package names across packages and `.ts` in local relative imports. Config subprocesses run built `lib/` under plain Node; source regressions use their declared launcher ([testing policy](docs/testing.md#test-subprocess-launch-modes)). The `dsh` CLI source launch runs through tsx's ESM-only hook (`node --import tsx/esm`); modules it reaches must stay ESM (no CJS-only exports). Raw/Web `cordis.yml` bare plugins must appear in their resolver manifest's `dependencies`; `verify-cordis-config` enforces it.
- **Registrations are effects**: every contribution goes through `ctx.effect()` / `ctx.on()`; a registry's `register()` returns the disposer, directly or through its documented registration handle.
- **Typed events use declaration merging** and merge-extensible maps. Event JSDoc needs `@mode` and payload `@param`. Public service methods document parameters and non-void returns. `SessionEventMap` members are required-on-read unless the envelope carries `ignorable: true`. Bump `SESSION_FORMAT_VERSION` only when existing discriminators cannot prevent unsafe interpretation; same-version changes require safe reader behavior ([review](.agents/notes/implemented/process/2026-10-08-session-reader-compatibility-review.md)).
- **Switch on discriminant tags.** Closed unions end in `assertNever`; merge-extensible unions fall through a documented default.
- **Waterfall listeners MUST call `next()`** to delegate ([cordis-primer.md](docs/cordis-primer.md#cordis-waterfall-semantics)).
- **Model-visible ⟺ logged**: anything that reaches a model request must be reconstructable from the session log; a new model-visible input requires a session event.
- **Session projections:** follow [dsh-session-projection](.agents/skills/dsh-session-projection/SKILL.md) when creating, extending, or reviewing one, or migrating a fold helper to one.
- **Plugins, not loop changes**: new behavior goes on documented extension points; changing `agent-loop` requires updating docs/architecture.md.
- **Design complete capability seams**; split roles only when they evolve independently ([glossary](docs/glossary.md#capability-seam)).
- **Prefer maintained dependencies over hand-rolling** when they genuinely delete owned code and tests ([policy](.agents/notes/implemented/process/2026-07-26-dependencies-over-hand-rolling.md)).
- **Explicit > implicit at package boundaries**: defaulting is an explicit `resolve(request): Spec` step in the owning implementation, never a hidden `?? default` inside `run()` (template: `dsh-shell` request/spec split).
- **No hardcoded tunables in plugins**: deployment-varying choices are validated `Config` fields changeable from cordis.yml; a `DEFAULT_*` constant or test hook is not configurability. Protocol constants, external specs, and security invariants stay fixed.
- **Misconfiguration fails loud** at load when self-contained, otherwise at the earliest resolvable point; never silently skip a missing referent.
- **Opaque cross-boundary ids are branded** (`Branded<B>` from `dsh-brand`), never bare `string`.
- **Trust TypeScript at typed same-process boundaries.** Do not add runtime validation, fallback behavior, or hostile-input tests solely for values the static interface requires; validate at parser/config, queued, model/tool JSON, durable/file, worker, process, and wire boundaries.
- **No new assertions to `unknown`** (`as unknown` or `<unknown>`). Preserve or reduce the exact legacy baseline; use typed values or validation for replacements ([checker](scripts/verify-no-unknown-casts.ts)).
- **Source plane vs artifact plane, never mixed.** Static gates and tests resolve workspace imports through tsconfig `paths` to `src` and pass on a clean tree; gates consuming built `lib/` declare that dependency ([layout](docs/development.md#typescript-project-layout)).
- **Keep compiler faces explicit.** A package with both Host and Client programs exposes face-specific leaf configs and a solution-only root; repo-wide programs seed a face config, never the root solution ([layout](docs/development.md#typescript-project-layout)).
- **Error handling:** use typed, structured failures and localized, actionable reports. Coded errors and expected tool failures use `HarnessError`. Define ownership, containment, and failure guarantees; stop dependent work and visibly report untrusted or unknown outcomes. Follow [dsh-error-handling](.agents/skills/dsh-error-handling/SKILL.md).
- **An empty `catch` names the error** and why; keep its `try` to one statement ([checker](scripts/verify-empty-catch.ts)).
- **Keep comments local.** Do not restate code, expand unrelated comments, or explain distant behavior without local need ([rationale](.agents/skills/dsh-prose-standard/SKILL.md)).
- **Ban `prove` + `nance`** ([checker](scripts/verify-concrete-terms.ts)).
- **Prefer symmetry for parallel values**; unexplained asymmetry usually signals a missed extraction.
- **Tests describe behavior, not correctness.** Change obsolete behavior with its tests; explain why in the PR.
- **Create Agent Notes only for durable decision rationale;** mechanical/local edits (incl. UI) are exempt ([scope](.agents/notes/README.md#when-to-write-one)). Archived notes are frozen: never edit or treat them as current authority ([archive policy](.agents/notes/README.md#archiving-and-deletion)).
- **Official plugin artwork:** use [dsh-official-plugin-artwork](.agents/skills/dsh-official-plugin-artwork/SKILL.md) for official and official experimental plugin icons; obtain designer approval before landing new glyphs.
- **Client UI copy is locale-owned.** Route product text through typed dictionaries and `t` or localized primitive props; `verify-client-ui-i18n` rejects hardcoded copy ([rules](packages/client/AGENTS.md#styling-and-localization)). English copy, including plugin titles, uses sentence case ([rule](.agents/skills/dsh-prose-standard/SKILL.md#required-coverage-by-prose-location)).
- **UI changes:** use [dsh-client-ui-ux](.agents/skills/dsh-client-ui-ux/SKILL.md) as the design and review entry point; load its references only as needed.
- **PR previews show the change:** when a PR changes Session content rendering, such as a message kind or a very long table, that the preview showcase lacks, add that content to [its generator](packages/experimental/webworker-runtime/tests/vfs-example-fixture.ts) and current fixture files.
- **Testing policy** — [docs/testing.md](docs/testing.md). Every non-trivial model- or product-user-visible change updates a keyless recorded-session snapshot; [snapshot ownership](snapshots/AGENTS.md) reserves the top-level tree for session-driven cases and keeps other expected output owner-local. Fixtures replay on macOS/Linux; fix fixtures, not normalizers.
- **Design each tool's UI presentation up front.** Host presenters stay pure; Web cards derive from raw events and persisted result metadata ([cookbook](docs/cookbook/adding-a-tool.md)).
- **Plan unit, e2e, and snapshot coverage** for capability seams, lifecycle paths, and transcript output; include missing snapshot-harness support in the same change.
- **Both SDKs project the loop.** Agent-loop, session-lifecycle, and `SessionEventMap` changes update the TypeScript and Python SDK expected outputs in the same PR; `pnpm run test` covers neither ([surfaces](docs/testing.md#when-a-snapshot-test-is-required)).
- **Choose PR history deliberately.** Split independent changes and fix the introducing PR before propagation. Rebase branches with `rerere.enabled`; merge-forward only on the PR author's explicit request, keeping in-progress checkpoints. Rewrites use `--force-with-lease`, abort on remote movement, never raw `--force`.
- **Labels:** one PR `kind/*`, all material `area/*`, and native Issue Type ([taxonomy](.agents/notes/implemented/process/2026-08-08-unified-github-label-taxonomy.md)).
- **PR descriptions:** write and update each with [dsh-pr-description](.agents/skills/dsh-pr-description/SKILL.md).
- **Public content:** apply [dsh-public-content-check](.agents/skills/dsh-public-content-check/SKILL.md) before committing.
- TODO markers: `FIXME`/`TODO`/`XXX` by urgency ([semantics](docs/development.md)).
- Files end with exactly one trailing newline; pre-commit and CI gate it with `git diff --check`.

## Type safety and documentation

Everything compiles under `strict: true` with `noImplicitAny`; every remaining `any` explains why narrowing is infeasible. Every module/export carries concise JSDoc for its non-obvious contract; function-like exports include `@param`/`@returns` (`verify-export-jsdoc`). Heritage-declared members, plugin-protocol slots, and constructors document at the declaring Service Definition, protocol, or class.

Comments and docs state complete contracts and context, not reasoning transcripts. Use direct, concrete terms; no metaphors. Prefer exact terms over `contract`/`boundary`/`shape` (`response fields`, `JSON validation`, `ESM exports`); keep `contract` for relied-on obligations (preconditions, invariants, compatibility promises) and `boundary` for literal process/wire/security/transaction/lifecycle edges. No control-flow/test narration, review history, or code restatement; keep behavior, failure, timing, ownership, and safe-use facts, and link the rationale. Use [dsh-prose-standard](.agents/skills/dsh-prose-standard/SKILL.md) for decisions. Wire checkable invariants into an executed top-level gate; prove each changed acceptance path rejects an invalid case. Prefer narrow, justified exceptions over global rule disables.

Docs accompany every code change: update affected README and JSDoc contracts together. Routine bilingual work follows [docs/AGENTS.md](docs/AGENTS.md); only explicit user invocation may run `dsh-translate-docs`. Current-state prose, one-line paragraphs, one home per fact, and word budgets live there.

## Editing these instructions

`CLAUDE.md` symlinks `AGENTS.md` at root and `packages/`; edit the real file. Keep each rule self-contained while linking high-level docs. Condense when clarity survives; raise a `verify-doc-budgets` ceiling when the required content needs more space.

## Vendoring policy

`vendor/` packages are pinned source copies (manifest with upstream SHAs in [vendor/README.md](vendor/README.md)). Update via the sync procedure there; re-apply or retire the logged local modifications; rerun `pnpm run test && pnpm run build`.

## Fork maintenance

Fork-local changes clear `pnpm run check:ci:static` and `pnpm run test:docs` before merge; this fork keeps GitHub Actions disabled, so those two lanes are the mechanical gate. Upstream merges: [ritual](scripts/fork-merge-ritual.sh), [fork notes](packages/fork/README.md).

<!-- BEGIN ontoship -->
## База знаний (OntoShip)

- Точка входа: [`docs/README.md`](docs/README.md) — главный индекс KB; у каждой папки есть индекс `README.md`.
- Ищите до ответа или записи: загрузите скилл `kb-search`. Движок лежит в `.agents/skills/kb-search/gitmark.py`; корень — `.agents/skills`.
- Новые или обновлённые документы: загрузите скилл `kb-curate` — сначала поиск, никогда не дублируйте.
- Сопровождение после правки документов:

  ```sh
  python3 .agents/skills/kb-search/gitmark.py index
  python3 .agents/skills/kb-search/gitmark.py lint --strict
  python3 .agents/skills/kb-search/gitmark.py map -o docs-map.html
  ```

- KB — это markdown + git: `.gitmark/`, `*-map.html` и `.scratch/` производные или эфемерные — никогда не коммитятся.

## Вход в работу (OntoShip)

- Изменения этого проекта идут через ship-флоу: скилл `ship` исполняет один тикет за запуск — вручную командой `/ship`. При этом свободные правки в обход тикета не делаются — прямые решения оператора выше этого правила.
- Делегируйте только ролью из активной раскладки: роли нет — остановка и вопрос оператору; маршрут выбирает `spawn_role`, не сессия.
- Запрос плана открывает draft-спеку через скилл `grilling`; режим плана харнесса не используется.
- Состояние и порядок работы — поле `unit:` в спеке `docs/plans/<slug>.md` и тикеты `tickets/<slug>/`: следующий тикет выводится из папки юнита.
- Команды: «стартуй юнит» — открыть draft-спеку; «онтошип оркестр, юнит <slug>» — скилл `orchestrator`; `ship` — командой `/ship` или «исполняй тикет N»; «деплой и обновление [имя_проекта]» — скилл `deliver`.

## Упрощённый технический русский (УТР)

- Весь русский текст, который агент создаёт или правит, идёт по УТР — упрощённому техническому русскому. Стандарт — ГОСТ Р 58049—2017, раздел 8.2. Правило охватывает чат, ответы, вопросы, статусы, документы, комментарии, README и инструкции. Правила применяйте только к русскому тексту.
- Исключения: не применяйте к художественному тексту, маркетингу и публичным постам: УТР намеренно сухой. Не применяйте к коду — правила касаются только естественного языка. Цитаты, юридический текст и текст стандарта не переписывают. Идентификаторы, имена файлов, ключи конфигурации, команды и вывод программы оставляйте как есть. Их не переводят и не склоняют.
- Форма: одна мысль — одно предложение. 8.2.5.1 — не длиннее 20 слов по правилам подсчёта ниже. 8.2.3.4 — прямой порядок слов: подлежащее не в конце, дополнение не перед сказуемым. 8.2.3.3 — действительный залог, неопределённо-личные и безличные конструкции. 8.2.3.13 — страдательный залог в инструкциях не применяют. Глагол первым, повелительное наклонение множественного числа. Единственное число запрещено (8.2.3.9). Императив множественного числа. Одно предложение — одна команда. Две допустимы только для одновременных действий (8.2.5.2).
- Термины: 8.2.3.7 — один термин на одно понятие во всём тексте. Синонимы запрещены. 8.2.3.5 — метафоры, сравнения, сленг и жаргон запрещены. 8.2.3.6 — иностранное слово не применяют при наличии равнозначного русского.
- Точность и безопасность: условие, ограничение, число и предупреждение не теряют ради краткости (8.2.3.15, 8.2.4.1). Предупреждение сохраняет полноту, даже если превышает 20 слов (8.2.7).
- Приоритет правил при конфликте: точность смысла; безопасность; единство терминологии; целостность кода; краткость и простота.
- Приоритет УТР: правила проекта, скиллов и канона уступают УТР в языке и форме. Проектный `AGENTS.md` не отменяет УТР. Остальная цепочка приоритетов норм сохраняется.
- Полные правила, примеры и линтер — в установленном скилле `simplified-technical-russian` (`SKILL.md`, `scripts/utr_lint.py`). Термины метода — в `glossary.json` этого скилла.

## Правило текста оператору

- Первая строка — ответ или статус словами: что сделано, что решено, что идёт или что нужно от оператора. Отчёт фактами, без хроники прохода.
- Детали — списком, каждый пункт с новой строки; плотное перечисление в скобках через запятую — дефект.
- Внутренние коды (короткие обозначения из документов проекта), сокращения, имена ролей и юнитов не употребляются. Смысл называйте словами: «проверка тестов», «проверка документации», «обязательная правка», «необязательное замечание». Номер тикета и путь к файлу допустимы.
- Находка — что не так и что делать; приоритет словами, не кодом. Сухие строки находок с приоритетом и местом остаются для файла тикета и исполнителя; оператору они идут по этому правилу.
- Промежуточный статус называет, что уже проверено, что ещё идёт и что дальше.
- Заголовок — 2–4 слова: объект и действие.
- Поле вопроса несёт само решение. Перечисление — списком из 2–3 пунктов, каждый пункт с новой строки. Строка через запятую — дефект.
- Название варианта — 1–4 слова; описание — одна строка, только если добавляет новый смысл, а не пересказывает название; рекомендованный — первым.
- Один ask-вызов несёт один вопрос; несколько вопросов — отдельные вызовы.
- Рекомендованный вариант — первым; к его названию дописан ровно машинный литерал `(Recommended)`; UI скрывает литерал и показывает значок «Рекомендуется» с предвыбором.
- Агент сам исследует варианты, отбрасывает негодные и приносит одну рекомендацию с обоснованием. Вопрос оператору — только для содержательного решения оператора: цена, риск, необратимость, явное требование.
- Перекладывать анализ на оператора — дефект. Тривиальные технические развилки агент решает сам до вопроса.
- Вопрос и варианты самодостаточны без истории чата; в описании варианта — следствие выбора; рекомендация обоснована.
- Отчёт фактами и доказательства — в чате до вызова. В описаниях вариантов пишут следствие выбора, не свидетельства. Таблица и полотно в поле вопроса — дефект. При этом стена отчёта в поле вопроса — тот же дефект, что полотно вопросов.
<!-- END ontoship -->
