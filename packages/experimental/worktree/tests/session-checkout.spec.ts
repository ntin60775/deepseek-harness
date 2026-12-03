/**
 * Acceptance K6.2 of the Mission mode slice: the worktree runtime allocates a
 * checkout for a Session that does not exist yet — a branch from the local
 * revision, a bootstrap that installs dependencies within the caller's policy
 * and links the skills the checkout does not carry — and releases it later
 * without deleting the branch.
 *
 * Fixtures are real Git repositories; the policy cases use the local sandbox
 * backend and skip where no kernel runner is available.
 */
import { access, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { SandboxUnavailableError } from '@deepseek-ai/dsh-sandbox'
import LocalSandbox from '@deepseek-ai/dsh-sandbox-local'
import { Context as CordisContext } from '@deepseek-ai/cordis'
import { git, harness, repository } from './harness.ts'

/** Root of each repository a test created, removed after the test. */
const roots: string[] = []
/** Context of the running test, disposed after the test. */
let ctx: Context | undefined

/** Per-test budget: each case runs real Git and, under the local sandbox, confined child processes beside other suites. */
const TIMEOUT = 120_000

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

/**
 * Create a finished repository fixture and remember it for cleanup.
 * @returns the canonical repository root.
 */
async function repo(): Promise<string> {
  const root = await repository()
  roots.push(root)
  return root
}

/**
 * Whether the local sandbox backend confines commands on this host.
 * @returns true when a probe command ran under the kernel runner.
 */
async function localSandboxUsable(): Promise<boolean> {
  if (process.platform !== 'darwin' && process.platform !== 'linux') return false
  const probe = new CordisContext()
  try {
    await probe.plugin(LocalSandbox)
    await probe.sandbox.confine([process.execPath, '--version'], { mode: 'read-only', workspaceRoot: process.cwd() })
    return true
  } catch (error: unknown) {
    if (error instanceof SandboxUnavailableError) return false
    throw error
  } finally {
    await probe.fiber.dispose()
  }
}

const sandboxUsable = await localSandboxUsable()

/**
 * Bootstrap command that writes a marker file.
 * @param target - file path, relative to the checkout the command runs in.
 * @returns the argv the bootstrap runs.
 */
function writeCommand(target: string): string[] {
  return [process.execPath, '-e', "require('node:fs').writeFileSync(process.argv[1], 'bootstrapped\\n')", target]
}

describe('agentless session checkout', () => {
  it('creates the branch at the requested revision and its checkout in the pool', async () => {
    const root = await repo()
    ctx = await harness(root)
    const branch = await ctx.worktrees.createBranch({
      repositoryRoot: root, branch: 'mission/mission-1', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })
    // Expected values written out by hand: the branch starts at the initial
    // commit the fixture made and this call created it.
    expect(branch).toEqual({ branch: 'mission/mission-1', baseCommit: await git(root, 'rev-parse', 'HEAD'), created: true })
    const adopted = await ctx.worktrees.createBranch({
      repositoryRoot: root, branch: 'mission/mission-1', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })
    expect(adopted).toEqual({ branch: 'mission/mission-1', baseCommit: branch.baseCommit, created: false })

    const checkout = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-1-alpha',
      from: 'mission/mission-1',
      policy: { mode: 'danger-full-access' },
    })
    expect(checkout.branch).toBe('mission/mission-1-alpha')
    expect(checkout.baseCommit).toBe(branch.baseCommit)
    expect(checkout.repositoryRoot).toBe(root)
    expect(checkout.bootstrapMs).toBe(0)
    expect(checkout.path.startsWith(join(root, '.agents', 'worktrees'))).toBe(true)
    expect(await readFile(join(checkout.path, 'tracked.txt'), 'utf8')).toBe('initial\n')
    expect(await git(root, 'worktree', 'list', '--porcelain')).toContain(`worktree ${checkout.path}`)
  }, TIMEOUT)

  it('adopts an existing branch at its tip and refuses an occupied checkout path', async () => {
    const root = await repo()
    ctx = await harness(root)
    const first = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root, branch: 'mission/mission-2-alpha', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })
    await writeFile(join(first.path, 'work.txt'), 'done\n')
    await git(first.path, 'add', 'work.txt')
    await git(first.path, 'commit', '-m', 'application work')
    const tip = await git(first.path, 'rev-parse', 'HEAD')
    await expect(ctx.worktrees.createSessionCheckout({
      repositoryRoot: root, branch: 'mission/mission-2-alpha', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })).rejects.toMatchObject({ name: 'WorktreeError', code: 'WORKTREE_ALREADY_EXISTS' })
    await ctx.worktrees.releaseSessionCheckout({
      ...first, policy: { mode: 'danger-full-access' },
    })
    const adopted = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root, branch: 'mission/mission-2-alpha', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })
    expect(adopted.baseCommit).toBe(tip)
    expect(await readFile(join(adopted.path, 'work.txt'), 'utf8')).toBe('done\n')
  }, TIMEOUT)

  it('measures the bootstrap wall time a caller counts against its limit', async () => {
    const root = await repo()
    ctx = await harness(root)
    const checkout = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-3b-alpha',
      from: 'HEAD',
      policy: { mode: 'danger-full-access' },
      bootstrap: { commands: [[process.execPath, '-e', 'setTimeout(() => {}, 300)']] },
    })
    // The command sleeps 300 ms; the reported time is the measured bootstrap, not a constant.
    expect(checkout.bootstrapMs).toBeGreaterThanOrEqual(250)
  }, TIMEOUT)

  it('runs the bootstrap commands in the checkout and links the skills it does not carry', async () => {
    const root = await repo()
    await mkdir(join(root, '.agents', 'skills', 'alpha'), { recursive: true })
    await writeFile(join(root, '.agents', 'skills', 'alpha', 'SKILL.md'), 'tracked skill\n')
    await git(root, 'add', '-f', '.agents/skills/alpha/SKILL.md')
    await git(root, 'commit', '-m', 'tracked skill')
    await mkdir(join(root, '.agents', 'skills', 'gamma'), { recursive: true })
    await writeFile(join(root, '.agents', 'skills', 'gamma', 'SKILL.md'), 'bundle skill\n')
    ctx = await harness(root)
    const checkout = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-3-alpha',
      from: 'HEAD',
      policy: { mode: 'danger-full-access' },
      bootstrap: { commands: [writeCommand('bootstrapped')], linkSkills: true },
    })
    expect(checkout.bootstrapMs).toBeGreaterThan(0)
    // The bootstrap command ran in the checkout, not in the source tree.
    expect(await readFile(join(checkout.path, 'bootstrapped'), 'utf8')).toBe('bootstrapped\n')
    await expect(access(join(root, 'bootstrapped'))).rejects.toMatchObject({ code: 'ENOENT' })
    // The tracked skill stays a real directory; the untracked bundle entry is linked.
    expect((await readdir(join(checkout.path, '.agents', 'skills'))).sort()).toEqual(['alpha', 'gamma'])
    expect((await readFile(join(checkout.path, '.agents', 'skills', 'alpha', 'SKILL.md'), 'utf8'))).toBe('tracked skill\n')
    expect(await realpath(join(checkout.path, '.agents', 'skills', 'gamma')))
      .toBe(await realpath(join(root, '.agents', 'skills', 'gamma')))
  }, TIMEOUT)

  it('fails the allocation when a bootstrap command exits nonzero and retains the checkout', async () => {
    const root = await repo()
    ctx = await harness(root)
    await expect(ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-4-alpha',
      from: 'HEAD',
      policy: { mode: 'danger-full-access' },
      bootstrap: { commands: [[process.execPath, '-e', 'process.exit(3)']] },
    })).rejects.toMatchObject({ name: 'WorktreeError', code: 'WORKTREE_COMMAND_FAILED' })
    // A failure after allocation keeps the checkout and the branch for inspection.
    const path = join(root, '.agents', 'worktrees', 'mission/mission-4-alpha')
    await expect(access(join(path, 'tracked.txt'))).resolves.toBeUndefined()
    expect(await git(root, 'branch', '--list', 'mission/mission-4-alpha')).not.toBe('')
  }, TIMEOUT)

  it('opens the dependency store to the bootstrap only when the policy names it writable', async () => {
    const root = await repo()
    const store = await realpath(await mkdtemp(join(tmpdir(), 'dsh-store-')))
    roots.push(store)
    ctx = await harness(root, {}, 'workspace-write')
    const denied = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-5-alpha',
      from: 'HEAD',
      policy: { mode: 'workspace-write' },
      bootstrap: { commands: [[process.execPath, '-e', "require('node:fs').writeFileSync(process.argv[1], 'x')", join(store, 'denied')]] },
    }).catch((error: unknown) => error)
    expect(denied).toMatchObject({ name: 'WorktreeError', code: 'WORKTREE_COMMAND_FAILED' })
    await expect(access(join(store, 'denied'))).rejects.toMatchObject({ code: 'ENOENT' })
    const checkout = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-5-beta',
      from: 'HEAD',
      policy: { mode: 'workspace-write', writableRoots: [store] },
      bootstrap: { commands: [[process.execPath, '-e', "require('node:fs').writeFileSync(process.argv[1], 'granted')", join(store, 'granted')]] },
    })
    expect(checkout.branch).toBe('mission/mission-5-beta')
    expect(await readFile(join(store, 'granted'), 'utf8')).toBe('granted')
  }, TIMEOUT)

  it('releases a clean checkout and keeps its branch, and retains a dirty one', async () => {
    const root = await repo()
    ctx = await harness(root)
    const checkout = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root, branch: 'mission/mission-6-alpha', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })
    await writeFile(join(checkout.path, 'scratch.txt'), 'uncommitted\n')
    expect(await ctx.worktrees.releaseSessionCheckout({ ...checkout, policy: { mode: 'danger-full-access' } }))
      .toEqual({ removed: false })
    await expect(access(checkout.path)).resolves.toBeUndefined()
    await rm(join(checkout.path, 'scratch.txt'))
    expect(await ctx.worktrees.releaseSessionCheckout({ ...checkout, policy: { mode: 'danger-full-access' } }))
      .toEqual({ removed: true })
    await expect(access(checkout.path)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await git(root, 'branch', '--list', 'mission/mission-6-alpha')).not.toBe('')
  }, TIMEOUT)

  it('refuses a non-canonical source root and an invalid branch name', async () => {
    const root = await repo()
    ctx = await harness(root)
    await expect(ctx.worktrees.createSessionCheckout({
      repositoryRoot: `${root}/./`, branch: 'mission/mission-7/alpha', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })).rejects.toMatchObject({ name: 'WorktreeError', code: 'WORKTREE_INVALID_ARGUMENT' })
    await expect(ctx.worktrees.createSessionCheckout({
      repositoryRoot: root, branch: '../escape', from: 'HEAD', policy: { mode: 'danger-full-access' },
    })).rejects.toMatchObject({ name: 'WorktreeError', code: 'WORKTREE_INVALID_ARGUMENT' })
  }, TIMEOUT)
})

describe.skipIf(!sandboxUsable)('agentless session checkout under the local sandbox', () => {
  it('creates a checkout and its bootstrap under workspace-write', async () => {
    const root = await repo()
    ctx = await harness(root, {}, 'workspace-write')
    const checkout = await ctx.worktrees.createSessionCheckout({
      repositoryRoot: root,
      branch: 'mission/mission-8-alpha',
      from: 'HEAD',
      policy: { mode: 'workspace-write' },
      bootstrap: { commands: [writeCommand('bootstrapped')] },
    })
    expect(await readFile(join(checkout.path, 'bootstrapped'), 'utf8')).toBe('bootstrapped\n')
    // The release admits only a clean checkout: the bootstrap marker is untracked.
    await expect(ctx.worktrees.releaseSessionCheckout({ ...checkout, policy: { mode: 'workspace-write' } }))
      .resolves.toEqual({ removed: false })
    await rm(join(checkout.path, 'bootstrapped'))
    await expect(ctx.worktrees.releaseSessionCheckout({ ...checkout, policy: { mode: 'workspace-write' } }))
      .resolves.toEqual({ removed: true })
  }, TIMEOUT)
})
