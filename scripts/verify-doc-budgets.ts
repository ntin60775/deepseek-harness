/**
 * Enforce `wc -w`-style budgets (`{ target, ceiling }`) from
 * `scripts/doc-budgets.manifest.json` and require every maintained non-fixture
 * `AGENTS.md` file in the repository to have a manifest entry.
 * Missing files, invalid bounds, `target > ceiling`, over-ceiling documents,
 * and unbudgeted `AGENTS.md` files fail; `--list` reports current usage. A
 * `<path>#<token>` key budgets the region between the file's
 * `<!-- BEGIN <token> -->` and `<!-- END <token> -->` marker lines, markers
 * counted, and the same region is carved out of the `<path>` entry so an
 * overlay keeps its own ceiling without moving the base one.
 */

import { existsSync, globSync, lstatSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '..')

/** One document's word-count target and hard ceiling in `scripts/doc-budgets.manifest.json`. */
export interface DocBudgetEntry {
  /** Desired upper bound; documents at or below target keep at least 5% ceiling headroom. */
  readonly target: number
  /** Hard word-count guardrail enforced by `verify-doc-budgets`. */
  readonly ceiling: number
}

/** Structured result returned by {@link auditDocBudgets}. */
export interface DocBudgetAudit {
  /** Human-readable status rows matching `--list` output. */
  readonly rows: readonly string[]
  /** Actionable failure messages; empty when all checks pass. */
  readonly failures: readonly string[]
  /** Number of manifest entries checked. */
  readonly checked: number
}

/** Discovery globs for maintained `AGENTS.md` files, including dot-prefixed repository directories. */
const AGENTS_DISCOVERY_PATTERNS = [
  'AGENTS.md',
  '**/AGENTS.md',
  '.agents/notes/AGENTS.md',
  '.agents/notes/**/AGENTS.md',
  '.github/AGENTS.md',
  '.github/**/AGENTS.md',
] as const

/** Globs excluded when scanning for maintained `AGENTS.md` files. */
const AGENTS_DISCOVERY_EXCLUDES = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/lib/**',
  'website/.generated/**',
  'website/.cache/**',
  '.agents/worktrees/**',
  '.worktrees/**',
  'worktrees/**',
  'snapshots/*/**',
] as const

/** One manifest key split into its file path and optional region token. */
interface BudgetTarget {
  /** Repository-relative file the key budgets. */
  readonly path: string
  /** Region token for a `<path>#<token>` key; `undefined` budgets the whole file minus its regions. */
  readonly region?: string
}

const KEY_PATTERN = /^(?<path>[^#]+)(?:#(?<token>[\w-]+))?$/

/**
 * Split one manifest key into its file path and region token.
 * @param key - manifest key to parse.
 * @returns the target, or `undefined` when the key is not a file path or `<path>#<token>` key.
 */
export function parseBudgetKey(key: string): BudgetTarget | undefined {
  const match = KEY_PATTERN.exec(key)
  const path = match?.groups?.['path']
  if (path === undefined || path.length === 0) return undefined
  const token = match?.groups?.['token']
  return token === undefined ? { path } : { path, region: token }
}

/**
 * Extract one marker-delimited region, inclusive of both marker lines.
 * @param source - Markdown text of the budgeted file.
 * @param token - region token naming the `<!-- BEGIN <token> -->` and `<!-- END <token> -->` pair.
 * @returns the region text, or `undefined` when either marker is missing or they are reversed.
 */
export function findRegion(source: string, token: string): string | undefined {
  const region = new RegExp(
    `^[ \\t]*<!-- BEGIN ${token} -->[\\s\\S]*?^[ \\t]*<!-- END ${token} -->[ \\t]*$`,
    'm',
  ).exec(source)
  return region?.[0]
}

/**
 * Count whitespace-delimited words using `wc -w` semantics.
 * @param text - UTF-8 document text to count.
 * @returns number of whitespace-separated tokens.
 */
export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

/**
 * Discover every real, non-fixture `AGENTS.md` file under `scanRoot`,
 * excluding symlinks (such as `CLAUDE.md`) and nested `snapshots/<suite>/**` fixtures.
 * @param scanRoot - repository root to scan.
 * @returns sorted unique repository-relative paths using `/` separators.
 */
export function discoverAgentsDocs(scanRoot: string = root): string[] {
  const discovered = new Set<string>()
  for (const match of globSync([...AGENTS_DISCOVERY_PATTERNS], {
    cwd: scanRoot,
    exclude: [...AGENTS_DISCOVERY_EXCLUDES],
  })) {
    const normalized = match.split(sep).join('/')
    if (normalized.startsWith('snapshots/') && normalized !== 'snapshots/AGENTS.md') continue
    const stat = lstatSync(resolve(scanRoot, normalized), { throwIfNoEntry: false })
    if (stat === undefined || stat.isSymbolicLink() || !stat.isFile()) continue
    discovered.add(normalized)
  }
  return [...discovered].sort()
}

/** Type guard for one valid `{ target, ceiling }` manifest entry. */
function isValidBudgetEntry(value: unknown): value is DocBudgetEntry {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  const target = record.target
  const ceiling = record.ceiling
  return typeof target === 'number'
    && typeof ceiling === 'number'
    && Number.isInteger(target)
    && Number.isInteger(ceiling)
    && target > 0
    && ceiling > 0
    && target <= ceiling
}

/** Describe why a malformed manifest entry failed validation. */
function describeInvalidBudgetEntry(path: string, value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return `${path}: entry must be a { target, ceiling } object, got ${JSON.stringify(value)}`
  }
  const record = value as Record<string, unknown>
  const target = record.target
  const ceiling = record.ceiling
  if (typeof target !== 'number' || !Number.isInteger(target) || target <= 0) {
    return `${path}: target must be a positive integer, got ${JSON.stringify(target)}`
  }
  if (typeof ceiling !== 'number' || !Number.isInteger(ceiling) || ceiling <= 0) {
    return `${path}: ceiling must be a positive integer, got ${JSON.stringify(ceiling)}`
  }
  return `${path}: target (${String(target)}) must be less than or equal to ceiling (${String(ceiling)})`
}

/**
 * Audit all manifest budgets and require every maintained `AGENTS.md` file to be budgeted.
 * @param scanRoot - repository root containing the documents.
 * @param manifestPath - absolute path to the JSON budget manifest.
 * @returns formatted report rows, actionable failures, and manifest entry count.
 */
export function auditDocBudgets(
  scanRoot: string = root,
  manifestPath: string = resolve(scanRoot, 'scripts/doc-budgets.manifest.json'),
): DocBudgetAudit {
  const failures: string[] = []
  const rows: string[] = []

  if (!existsSync(manifestPath)) {
    failures.push(`${manifestPath}: budget manifest does not exist`)
    return { rows, failures, checked: 0 }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    failures.push(`manifest parse error: ${error instanceof Error ? error.message : String(error)}`)
    return { rows, failures, checked: 0 }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    failures.push('scripts/doc-budgets.manifest.json: top-level value must be a JSON object')
    return { rows, failures, checked: 0 }
  }

  const manifest = parsed as Record<string, unknown>
  const entries = Object.entries(manifest)
  const parsedKeys = new Map<string, BudgetTarget>()

  for (const [docKey, rawEntry] of entries) {
    if (!isValidBudgetEntry(rawEntry)) {
      rows.push(`BAD   ${'—'.padStart(6)} / ${'—'.padEnd(6)} ${docKey}`)
      failures.push(describeInvalidBudgetEntry(docKey, rawEntry))
      continue
    }
    if (!parsedKeys.has(docKey)) parsedKeys.set(docKey, parseBudgetKey(docKey) ?? { path: '' })
    const { target, ceiling } = rawEntry
    const key = parseBudgetKey(docKey)
    if (key === undefined) {
      rows.push(`BAD   ${'—'.padStart(6)} / ${String(ceiling).padEnd(6)} (target ${String(target).padStart(4)})  ${docKey}`)
      failures.push(`${docKey}: expected a file path or a "<path>#<region-token>" key`)
      continue
    }
    const abs = resolve(scanRoot, key.path)
    const stat = lstatSync(abs, { throwIfNoEntry: false })
    if (stat === undefined || stat.isSymbolicLink() || !stat.isFile()) {
      rows.push(`MISS  ${'—'.padStart(6)} / ${String(ceiling).padEnd(6)} (target ${String(target).padStart(4)})  ${docKey}`)
      failures.push(
        `${docKey}: budgeted file does not exist (renamed or deleted? update scripts/doc-budgets.manifest.json in the same change)`,
      )
      continue
    }
    const source = readFileSync(abs, 'utf8')
    let words: number
    if (key.region === undefined) {
      let counted = source
      for (const [otherKey, otherEntry] of entries) {
        if (!isValidBudgetEntry(otherEntry)) continue
        const other = parseBudgetKey(otherKey)
        if (other?.path !== key.path || other.region === undefined) continue
        const region = findRegion(source, other.region)
        if (region !== undefined) counted = counted.replace(region, '')
      }
      words = countWords(counted)
    } else {
      const region = findRegion(source, key.region)
      if (region === undefined) {
        rows.push(`MISS  ${'—'.padStart(6)} / ${String(ceiling).padEnd(6)} (target ${String(target).padStart(4)})  ${docKey}`)
        failures.push(
          `${docKey}: no \`<!-- BEGIN ${key.region} -->\`…\`<!-- END ${key.region} -->\` region in ${key.path} — restore the markers or drop the key from scripts/doc-budgets.manifest.json`,
        )
        continue
      }
      words = countWords(region)
    }
    const status = words <= ceiling ? 'ok  ' : 'OVER'
    rows.push(`${status}  ${String(words).padStart(6)} / ${String(ceiling).padEnd(6)} (target ${String(target).padStart(4)})  ${docKey}`)
    if (words > ceiling) {
      failures.push(
        `${docKey}: ${String(words)} words exceeds the ${String(ceiling)}-word ceiling (target ${String(target)})`
        + ' — relocate or condense per docs/AGENTS.md (raising the ceiling requires justification in the PR)',
      )
    }
  }

  const discoveredAgents = discoverAgentsDocs(scanRoot)
  if (discoveredAgents.length === 0) {
    failures.push('AGENTS.md discovery found no files — verify scan root')
  }
  for (const agentDoc of discoveredAgents) {
    if (!Object.hasOwn(manifest, agentDoc)) {
      const words = countWords(readFileSync(resolve(scanRoot, agentDoc), 'utf8'))
      rows.push(`NEW   ${String(words).padStart(6)} / ${'—'.padEnd(6)} ${agentDoc}`)
      failures.push(
        `${agentDoc}: unbudgeted AGENTS.md file (${String(words)} words) — add a { target, ceiling } entry to scripts/doc-budgets.manifest.json`,
      )
    }
  }

  return { rows, failures, checked: entries.length }
}

/** Run the repository budget audit as a standalone documentation gate. */
function main(): void {
  const listOnly = process.argv.includes('--list')
  const audit = auditDocBudgets()

  if (listOnly) {
    console.log(audit.rows.join('\n'))
    process.exit(0)
  }

  if (audit.failures.length > 0) {
    console.error('verify-doc-budgets failed:\n')
    for (const failure of audit.failures) console.error(`  ${failure}`)
    console.error('\nSee docs/AGENTS.md for the documentation standard and the relocation-first rule.')
    process.exit(1)
  }

  console.log(`verify-doc-budgets: ${String(audit.checked)} budgeted docs within ceiling.`)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  main()
}
