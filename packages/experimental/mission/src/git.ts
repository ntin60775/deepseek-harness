/**
 * Local Git plumbing the Mission merge runs: no checkout is moved and no
 * working tree is touched, so the operator's checkout keeps its branch while
 * the Mission branch advances by commit objects.
 * @module @deepseek-ai/dsh-mission/src/git
 */

import { execFile } from 'node:child_process'
import { MERGE_COMMAND_FAILED, MissionMergeError } from './merge.ts'

/** Identity the Mission merge commits carry; the Mission is the merger, not a person. */
const MISSION_COMMIT_NAME = 'dsh-mission'
const MISSION_COMMIT_EMAIL = 'mission@dsh.invalid'

/** Captured output bound of one plumbing command; a diffstat of a merge step fits. */
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024

/** Conflict report bound, in Unicode code points, as the return mark and the page store it. */
const CONFLICT_REASON_MAX_CODE_POINTS = 2_000

/** Clear inherited repository, configuration, and replacement-ref selectors. */
const GIT_ENV: NodeJS.ProcessEnv = Object.fromEntries([
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT',
  'GIT_CEILING_DIRECTORIES', 'GIT_PREFIX', 'GIT_REPLACE_REF_BASE',
].map(key => [key, undefined]))

/** Exit status and captured output of one Git command. */
interface GitResult {
  /** Process exit status; a spawn failure is reported as a thrown error instead. */
  readonly code: number
  /** Captured stdout. */
  readonly stdout: string
  /** Captured stderr. */
  readonly stderr: string
}

/** Outcome of one branch merge: the commit it landed on, or the conflict report. */
export type MergeOutcome =
  | {
    /** Merge commit the Mission branch now points at. */
    readonly commit: string
  }
  | {
    /** Conflict report Git printed for the step. */
    readonly conflict: string
  }

/**
 * Run one Git command without a shell.
 * @param repository - repository root the command runs in.
 * @param args - Git arguments after the shared `-c core.hooksPath=/dev/null`.
 * @returns the exit status and captured output; a non-zero status does not throw.
 * @throws MissionMergeError `MISSION_MERGE_COMMAND_FAILED` when Git cannot be started or overflows the output bound.
 */
async function runGit(repository: string, args: readonly string[]): Promise<GitResult> {
  return await new Promise((resolve, reject) => {
    execFile(
      'git',
      ['-c', 'core.hooksPath=/dev/null', ...args],
      {
        cwd: repository,
        env: {
          ...process.env,
          // Tombstones remove inherited repository selectors; the rest of the
          // parent environment (PATH, HOME) stays reachable for Git.
          ...GIT_ENV,
          GIT_TERMINAL_PROMPT: '0',
          GIT_LFS_SKIP_SMUDGE: '1',
          GIT_NO_LAZY_FETCH: '1',
        },
        encoding: 'utf8',
        maxBuffer: MAX_OUTPUT_BYTES,
      },
      (error, stdout, stderr) => {
        // A spawn failure carries no numeric exit status; an exit status is the
        // merge's own answer and is returned, not thrown.
        /* v8 ignore start -- a spawn failure needs a missing Git binary; every exit status Git does produce is the merge's own answer. */
        if (error !== null && typeof error.code !== 'number') {
          reject(new MissionMergeError(`git ${args[0] ?? ''} could not run: ${error.message}`, MERGE_COMMAND_FAILED))
          return
        }
        /* v8 ignore stop */
        resolve({ code: error === null ? 0 : error.code as number, stdout, stderr })
      },
    )
  })
}

/**
 * Run one Git command and require a successful status.
 * @param repository - repository root the command runs in.
 * @param args - Git arguments.
 * @returns the trimmed stdout.
 * @throws MissionMergeError `MISSION_MERGE_COMMAND_FAILED` naming the command and its stderr.
 */
async function gitOrFail(repository: string, args: readonly string[]): Promise<string> {
  const result = await runGit(repository, args)
  if (result.code !== 0) {
    throw new MissionMergeError(
      /* v8 ignore next -- every caller passes a subcommand; the fallback keeps an empty argument list readable. */
      `git ${args[0] ?? ''} failed (${result.code}): ${result.stderr.trim()}`,
      MERGE_COMMAND_FAILED,
    )
  }
  return result.stdout.trim()
}

/**
 * Bound one conflict report for the return mark and the merge card.
 * @param text - stdout and stderr Git printed for the conflicted merge.
 * @returns the non-empty report, truncated to the stored bound.
 */
function boundConflict(text: string): string {
  const trimmed = text.trim()
  const codePoints = Array.from(trimmed)
  /* v8 ignore next -- a two-hunk conflict report is far below the stored bound; the truncation keeps a many-file conflict readable. */
  return codePoints.length <= CONFLICT_REASON_MAX_CODE_POINTS
    ? trimmed
    : `${codePoints.slice(0, CONFLICT_REASON_MAX_CODE_POINTS).join('')}…`
}

/**
 * Read the diff of one application branch over the Mission branch.
 * @param repository - repository root the branches live in.
 * @param branch - Mission branch the pass started from.
 * @param applicationBranch - application branch the executor worked on.
 * @returns the `--stat` summary, empty when the branch carries no change.
 */
export async function diffStat(repository: string, branch: string, applicationBranch: string): Promise<string> {
  return await gitOrFail(repository, ['diff', '--stat', '--no-color', `${branch}..${applicationBranch}`])
}

/**
 * Merge one application branch into the Mission branch without touching a
 * checkout: compute the merged tree, commit it with both tips as parents, and
 * move the branch only when the compare-and-swap still sees the same tip.
 * @param repository - repository root the branches live in.
 * @param branch - Mission branch that takes the merge.
 * @param applicationBranch - application branch merged into it.
 * @param message - merge commit message.
 * @returns the landed commit, or the conflict report when the trees conflict.
 * @throws MissionMergeError `MISSION_MERGE_COMMAND_FAILED` when a Git command fails.
 */
export async function mergeBranch(
  repository: string,
  branch: string,
  applicationBranch: string,
  message: string,
): Promise<MergeOutcome> {
  // Both tips are read before the tree is computed: the merge commit's first
  // parent and the compare-and-swap below must name the tree's own base.
  const currentTip = await gitOrFail(repository, ['rev-parse', `refs/heads/${branch}`])
  const incomingTip = await gitOrFail(repository, ['rev-parse', `refs/heads/${applicationBranch}`])
  const merged = await runGit(repository, ['merge-tree', '--write-tree', currentTip, incomingTip])
  // Status 1 is the merge answer: the trees conflict and nothing was moved.
  if (merged.code === 1) return { conflict: boundConflict(`${merged.stdout}\n${merged.stderr}`) }
  /* v8 ignore start -- merge-tree answers 0 or 1; any other status is a Git failure the fixtures cannot stage. */
  if (merged.code !== 0) {
    throw new MissionMergeError(
      `git merge-tree failed (${merged.code}): ${merged.stderr.trim()}`,
      MERGE_COMMAND_FAILED,
    )
  }
  /* v8 ignore stop */
  const tree = merged.stdout.split('\n')[0]?.trim()
  /* v8 ignore start -- a successful merge-tree prints the tree first; an empty first line is a Git report the tests cannot fabricate. */
  if (tree === undefined || tree === '') {
    throw new MissionMergeError('git merge-tree reported no merged tree', MERGE_COMMAND_FAILED)
  }
  /* v8 ignore stop */
  const commit = await gitOrFail(repository, [
    '-c', `user.name=${MISSION_COMMIT_NAME}`, '-c', `user.email=${MISSION_COMMIT_EMAIL}`,
    'commit-tree', tree, '-p', currentTip, '-p', incomingTip, '-m', message,
  ])
  // The compare-and-swap refuses a branch that moved since its tip was read.
  /* v8 ignore next -- the compare-and-swap fails only when another writer moved the branch between the tip read and this write. */
  await gitOrFail(repository, ['update-ref', `refs/heads/${branch}`, commit, currentTip])

  return { commit }
}
