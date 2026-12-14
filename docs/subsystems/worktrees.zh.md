# Git 工作树

[English](worktrees.md) | 中文

实验性的 [`dsh-experimental-worktree`](../../packages/experimental/worktree/README.zh.md) 服务提供 `ctx.worktrees`。其消费方 [`enter_worktree`](../../packages/experimental/tool-worktree/README.zh.md) 通过[工作目录服务](working-directory.zh.md)选中池中的检出目录，没有同名检出目录时创建新的 Git 分支与检出目录；`exit_worktree` 回到 Session 来自的检出目录。[变更请求与工作树组合包](../../packages/experimental/forge-bundle/README.zh.md#use-this-package)通过 GUI 插件管理器一起加载这两个包，随安装提供但默认关闭。其他 profile 可以选择[独立工作树组合包](../../packages/experimental/tool-worktree/README.zh.md#use-this-package)，或显式挂载这两个包。

## 创建与保留

调用方 Session 的当前目录决定源仓库。创建操作在分配检出目录前，将请求的本地提交、分支或标签固定为具体提交；省略时选择 `HEAD`。请求也可以要求先获取某个已配置远程的远程跟踪分支，此时只获取这一个分支，并固定获取到的提交。每个名称必须对应新分支与未使用的检出路径。操作既不获取其他提交或缺失对象，也不复制源检出目录中的暂存、未暂存、未跟踪或被忽略文件。

默认目标为 `<current checkout root>/.agents/worktrees/<name>`。`repositoryRoot` 是调用方当前检出目录的顶层目录；因此，链接检出目录会在自身内部保存工作树父目录。仅当服务的分配操作创建了配置指定的父目录时，服务才会写入内容为 `*` 加换行符的 `.gitignore`。已有文件与忽略规则保持不变。调用方 Session 的现有沙箱策略必须允许写入目标目录与共享 Git 管理目录；在链接工作树中工作的 Session 通过[链接工作树授权](../../packages/experimental/sandbox-policy-git/README.zh.md)持有后者的写权限。Git 初始化成功后才改变工作目录。

`ctx.worktrees.enter(agent, { name })` 把 Session 移入它所在检出的池中已有的工作树。`enter_worktree` 工具对带名称且不带起始修订的请求先调用它，只有它报告 `WORKTREE_NOT_FOUND` 时才调用 `create`。该目录必须位于池内，并且是仓库已登记的工作树：名称不存在、目录未登记、链接指向池外都以 `WORKTREE_NOT_FOUND` 失败。进入不改变 Git 状态和文件，并在 Session 日志中记录这次进入。

`exit_worktree` 工具调用的 `ctx.worktrees.exit(agent)` 找到包含 Session 当前目录的已记录工作树，把 Session 送回创建或进入该工作树时所在的检出；检出目录与分支保留。嵌套的工作树每次退出一层。取消或失败也可能留下部分产物；错误会指出它们的位置。worktree 失败抛出带 `WORKTREE_*` code 的 `WorktreeError`；分配开始后的失败保留被包装错误的 `name` 与 `code`，调用方取消仍为 `AbortError`。服务销毁时会中止待完成操作并等待它们结束。[包 README](../../packages/experimental/worktree/README.zh.md)拥有配置与 Git 要求。

`ctx.worktrees.createBranch({ repositoryRoot, branch, from, policy })` 为只拥有分支而不拥有 Session 的调用方创建一个不带检出的分支：不涉及 Agent，也不写 Session 日志；已存在的分支在其顶端被采用，结果给出分支指向的提交以及本次调用是否创建了该分支。`ctx.worktrees.createSessionCheckout({ repositoryRoot, branch, from, policy, bootstrap })` 为尚不存在的 Session 在配置的池中分配检出目录。其 `policy` 携带 Git 命令与引导运行所用的沙箱模式，以及额外可写目录（例如检出目录之外的依赖存储目录）；可选的 `bootstrap` 在检出目录中运行 argv 命令，并链接源检出目录 `.agents/skills` 下新检出尚未携带的条目。结果给出检出身份与 `bootstrapMs`——引导耗时。`ctx.worktrees.releaseSessionCheckout({ path, branch, baseCommit, repositoryRoot, policy })` 以不带 force 的方式移除这样的检出目录及其登记，并保留其分支；Git 报告带有跟踪改动或未跟踪文件、登记被锁定、或身份校验失败的检出目录会被保留，并报告为未移除。

## 请求与结果

创建请求只选择新名称与本地版本。结果标识创建的检出目录与确切提交；它不会改变 Session 的原始项目或写权限。进入请求给出池内工作树的名称；结果标识检出目录、其中检出的分支，以及 Session 进入前所在的检出。可选的回调会在创建的每个阶段开始之前收到该阶段。恢复会在记录的目录重新检出已删除的检出目录：从它的分支检出；分支也已删除时，从它的基准提交检出。

```ts type-equiv
/** A new checkout from a locally available Git commit, branch, or tag, or from a remote branch fetched first. */
interface CreateWorktreeRequest {
  /** New branch name, also used as the relative checkout directory; omission generates a name. */
  name?: string
  /** Local revision to resolve before creation; omission selects HEAD. */
  from?: string
  /**
   * Fetch `from` from its remote before resolving it. `from` must then be the full name of a remote-tracking
   * branch, `refs/remotes/<remote>/<branch>`, of a configured remote; only that branch is fetched, without tags.
   */
  fetch?: boolean
}
```

```ts type-equiv
/** Committed Git baseline and the calling Session's resulting working directory. */
interface CreatedWorktree {
  /** Canonical absolute checkout directory in the filesystem provider's execution world. */
  path: string
  /** Newly created branch name. */
  branch: string
  /** Resolved commit object name; repository-local replacement refs can change its checked-out content. */
  baseCommit: string
  /** Canonical root of the source checkout. */
  repositoryRoot: string
}
```

```ts type-equiv
/** An existing checkout in the worktree pool of the checkout the calling Session works in. */
interface EnterWorktreeRequest {
  /** Checkout directory relative to the pool: the name `create` gave the worktree. */
  name: string
}
```

```ts type-equiv
/** An existing checkout the calling Session entered. */
interface EnteredWorktree {
  /** Canonical absolute checkout directory in the filesystem provider's execution world. */
  path: string
  /** Branch checked out there at entry; absent on a detached HEAD. */
  branch?: string
  /** Canonical root of the checkout whose pool holds the worktree; `exit` returns the Session there. */
  repositoryRoot: string
}
```

```ts type-equiv
/**
 * Stage of one creation or restoration, reported before it begins: `fetch`
 * fetches the remote base branch of a creation that asks for it; `prepare`
 * validates the request, allocates the checkout directory, and creates the
 * branch, which a restoration creates again only when it is gone; `checkout`
 * writes the files and, for a creation, enters the checkout.
 */
type CreateWorktreePhase = 'fetch' | 'prepare' | 'checkout'
```

```ts type-equiv
/** A removed checkout to check out again at its recorded directory. */
interface RestoreWorktreeRequest {
  /** Canonical checkout directory the worktree had. */
  path: string
  /** Branch the worktree had checked out. */
  branch: string
  /** Commit the branch started from; a branch that no longer exists is created again here. */
  baseCommit: string
  /** Canonical root of the source checkout. */
  repositoryRoot: string
}
```

```ts type-equiv
/** Outcome of one restoration. */
interface RestoredWorktree {
  /** Checkout directory, present again. */
  path: string
  /** Whether the branch no longer existed and was created again at the base commit, without the commits it had gained. */
  branchRecreated: boolean
}
```

```ts type-equiv
/** One checkout in a Session's log and whether that Session, rather than a fork ancestor, created it. */
interface WorktreeCreation {
  readonly worktree: CreatedWorktree
  /** False for a creation inside the fork-inherited prefix. */
  readonly owned: boolean
}
```

```ts type-equiv
/** Process-local state of one archive-triggered cleanup of a checkout. */
interface WorktreeCleanup {
  /** Monotonic attempt number within this Host lifetime; a Remote waits on a specific one. */
  readonly revision: number
  /**
   * `scheduled` until the background inspection ends; `retained` when a use,
   * policy, or Git state keeps the checkout; `removed` after `git worktree
   * remove`; `failed` when removal threw and may have left a partial directory.
   */
  readonly status: 'scheduled' | 'retained' | 'removed' | 'failed'
}
```

```ts type-equiv
/** An agentless branch allocation: no Agent and no Session log take part. */
interface CreateBranchRequest {
  /** Canonical absolute root of the source checkout. */
  readonly repositoryRoot: string
  /** Branch to create; an existing branch is adopted at its tip. */
  readonly branch: string
  /** Local commit, branch, or tag the new branch starts from; ignored when the branch exists. */
  readonly from: string
  /** Policy the Git commands run under. */
  readonly policy: SessionCheckoutPolicy
}
```

```ts type-equiv
/** Branch after one allocation. */
interface CreatedBranch {
  /** Branch that now exists. */
  readonly branch: string
  /** Commit the branch points at: the resolved `from`, or the existing branch's tip. */
  readonly baseCommit: string
  /** Whether this call created the branch; false when it already existed. */
  readonly created: boolean
}
```

```ts type-equiv
/** File-effect policy a caller allocates an agentless checkout under. */
interface SessionCheckoutPolicy {
  /** Mode every Git command and bootstrap step of the allocation runs under. */
  readonly mode: SandboxMode
  /** Extra absolute directories those commands may write, such as a dependency store outside the checkout. */
  readonly writableRoots?: readonly string[]
}
```

```ts type-equiv
/** Steps that make a fresh checkout usable before its first Session starts. */
interface SessionCheckoutBootstrap {
  /** Argv commands run in the checkout in order; a nonzero exit keeps the checkout and fails the allocation. */
  readonly commands?: readonly (readonly string[])[]
  /**
   * Link every entry of the source checkout's `.agents/skills` that the new
   * checkout does not already have; entries the checkout tracks stay as they are.
   */
  readonly linkSkills?: boolean
}
```

```ts type-equiv
/**
 * A checkout for a Session that does not exist yet, so no Agent and no Session
 * log take part: the caller owns the returned identity.
 */
interface SessionCheckoutRequest {
  /** Canonical absolute root of the source checkout. */
  readonly repositoryRoot: string
  /** Branch the checkout records; a missing branch is created at `from`. */
  readonly branch: string
  /** Local commit, branch, or tag a missing branch starts from; ignored when the branch exists. */
  readonly from: string
  /** Policy the Git commands and the bootstrap run under. */
  readonly policy: SessionCheckoutPolicy
  /** Bootstrap of the fresh checkout; omission runs none and takes no time. */
  readonly bootstrap?: SessionCheckoutBootstrap
}
```

```ts type-equiv
/** Agentless checkout ready for its first Session. */
interface SessionCheckout {
  /** Canonical absolute checkout directory. */
  readonly path: string
  /** Branch checked out there. */
  readonly branch: string
  /** Commit the checkout started from: the resolved `from`, or the existing branch's tip. */
  readonly baseCommit: string
  /** Canonical root of the source checkout. */
  readonly repositoryRoot: string
  /** Wall time in milliseconds the bootstrap commands and the skills link took. */
  readonly bootstrapMs: number
}
```

```ts type-equiv
/** Agentless checkout to release; its branch and history stay. */
interface ReleaseSessionCheckoutRequest {
  /** Canonical checkout directory recorded at allocation. */
  readonly path: string
  /** Branch it recorded. */
  readonly branch: string
  /** Commit it started from, as recorded at allocation. */
  readonly baseCommit: string
  /** Canonical root of the source checkout. */
  readonly repositoryRoot: string
  /** Policy the inspection and removal run under. */
  readonly policy: SessionCheckoutPolicy
}
```

```ts type-equiv
/** Outcome of one release. */
interface ReleasedSessionCheckout {
  /** Whether the checkout and its registration were removed; false keeps a checkout inspection did not admit. */
  readonly removed: boolean
}
```

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxworktrees--worktreeservice"></a>

### `ctx.worktrees` — `WorktreeService`

Creates retained Git worktrees under the mounted filesystem and sandbox providers, moves Sessions into and out of them, records each creation and entry in the Session log, and reclaims a clean, unreferenced checkout when the Session that created it is archived.

```ts cordis-catalog
/**
 * Create a fresh branch and checkout at a pinned local revision, then enter it. A request that asks to fetch
 * first fetches its remote-tracking branch, only that branch and without tags, then pins the fetched commit.
 * Existing branches or checkout paths fail. Uncommitted files stay in the source checkout.
 * Checkout disables configured clean, smudge, and process filters without changing Git config.
 * Repository-local replacement refs still apply; baseCommit reports the resolved object name.
 * The new checkout becomes current only after Git setup succeeds. Failures may retain newly
 * allocated Git/filesystem artifacts; no branch or checkout is removed automatically.
 * @param agent - caller whose current directory selects the source repository and file policy.
 * @param request - optional new name, local revision, and fetch switch; defaults are generated name, HEAD, and no fetch.
 * @param signal - cancellation of lookup, creation, and working-directory publication.
 * @param onPhase - receives each stage before it begins; it must not throw.
 * @returns canonical checkout path, branch name, pinned commit, and source repository root.
 * @throws {WorktreeError} for an invalid request, a fetch request whose `from` is not a remote-tracking branch of a
 *   configured remote, an existing branch or path, or a failed, oversized, or timed-out command, including the
 *   fetch; a failure after allocation keeps its `name` and `code` and adds retained-artifact context.
 */
async create( agent: Agent, request: CreateWorktreeRequest = {}, signal?: AbortSignal, onPhase?: (phase: CreateWorktreePhase) => void, ): Promise<CreatedWorktree>

/**
 * Check out a removed worktree again at its recorded directory: its branch
 * when the branch still exists, otherwise a new branch of the same name at
 * `baseCommit`. Only the missing target's unlocked registration is removed, and an
 * existing directory fails. Changes that were never committed are not
 * recovered. Checkout disables configured clean, smudge, and process filters,
 * as creation does. The calling Session's working directory does not change.
 * Failures may retain newly allocated Git/filesystem artifacts.
 * @param agent - caller whose sandbox policy confines the commands.
 * @param request - recorded directory, branch, base commit, and source repository root.
 * @param signal - cancellation of the restoration.
 * @param onPhase - receives each stage before it begins, never `fetch`; it must not throw.
 * @returns the directory and whether the branch was created again.
 * @throws {WorktreeError} for an invalid request, an existing path, a locked registration, or a failed, oversized,
 *   or timed-out command; a failure after allocation keeps its `name` and `code` and adds retained-artifact context.
 */
async restore( agent: Agent, request: RestoreWorktreeRequest, signal?: AbortSignal, onPhase?: (phase: Exclude<CreateWorktreePhase, 'fetch'>) => void, ): Promise<RestoredWorktree>

/**
 * Move the calling Session into an existing worktree in the pool of the checkout it works in. The
 * directory `name` selects must lie inside that pool and be a registered worktree of the repository;
 * neither Git state nor files change. The Session's log records the entry, so {@link exit} returns it to
 * the checkout it entered from. Archiving the Session never removes a checkout it only entered.
 * @param agent - caller whose current directory selects the checkout and its pool.
 * @param request - name of the worktree inside the pool.
 * @param signal - cancellation of lookup and of the working-directory change.
 * @returns the entered checkout, its branch, and the checkout the Session entered from.
 * @throws {WorktreeError} `WORKTREE_INVALID_ARGUMENT` for a name that is not a relative path inside the pool,
 *   `WORKTREE_NOT_FOUND` when the pool holds no registered worktree of that name, a command failure, and
 *   `WORKTREE_UNAVAILABLE` after service disposal; or the working-directory service's error when the
 *   registered directory no longer exists.
 */
async enter(agent: Agent, request: EnterWorktreeRequest, signal?: AbortSignal): Promise<EnteredWorktree>

/**
 * Return the calling Session from the worktree it works in to the checkout it entered that worktree
 * from: the source checkout of a creation, or the checkout whose pool holds an entered worktree. The
 * worktree is the recorded creation or entry, the Session's own or fork-inherited, with the longest
 * directory containing the Session's current directory. Its checkout and branch remain.
 * @param agent - caller whose current directory lies in a recorded worktree.
 * @param signal - cancellation of directory validation and of the working-directory change.
 * @returns the worktree the Session left; the Session now works in its `repositoryRoot`.
 * @throws {WorktreeError} `WORKTREE_NOT_ENTERED` when no recorded worktree contains the current directory and
 *   `WORKTREE_UNAVAILABLE` after service disposal, or the working-directory service's error when the source
 *   checkout no longer exists.
 */
async exit(agent: Agent, signal?: AbortSignal): Promise<CreatedWorktree | EnteredWorktree>

/**
 * Create a branch without a checkout, for a caller that owns branches rather
 * than Sessions. An existing branch is adopted at its tip, so a retried
 * allocation continues from the work already recorded there.
 * @param request - source checkout, branch, start revision, and sandbox policy.
 * @param signal - cancellation of the commands.
 * @returns the branch, the commit it points at, and whether this call created it.
 * @throws {WorktreeError} for a non-canonical source root, an invalid branch or revision, or a failed Git command.
 */
async createBranch(request: CreateBranchRequest, signal?: AbortSignal): Promise<CreatedBranch>

/**
 * Allocate a checkout in the pool for a Session that does not exist yet, so
 * no Agent and no Session log take part: the caller records the ownership.
 * A missing branch is created at `from`; an existing one is checked out at its
 * tip. Existing checkout paths fail. Checkout disables configured clean,
 * smudge, and process filters, as creation does. The bootstrap then runs under
 * the request's policy and its wall time is reported.
 * @param request - source checkout, branch and start revision, sandbox policy, and bootstrap.
 * @param signal - cancellation of the allocation and the bootstrap.
 * @returns the checkout identity and the measured bootstrap time.
 * @throws {WorktreeError} for a non-canonical source root, an invalid branch or revision, an existing
 *   checkout path, a failed, oversized, or timed-out command, or a failed bootstrap step; a failure after
 *   allocation retains the created checkout and branch.
 */
async createSessionCheckout(request: SessionCheckoutRequest, signal?: AbortSignal): Promise<SessionCheckout>

/**
 * Release a checkout `createSessionCheckout` allocated for a Session that is
 * gone: remove it and its registration without force and keep its branch and
 * history. A checkout with tracked changes or untracked files, a locked
 * registration, or a failed identity check is retained and reported.
 * @param request - recorded checkout identity and the policy the removal runs under.
 * @param signal - cancellation of the inspection and the removal.
 * @returns whether the checkout was removed; retention is not an error.
 * @throws {WorktreeError} for a non-canonical source root, a failed Git command, or service disposal.
 */
async releaseSessionCheckout( request: ReleaseSessionCheckoutRequest, signal?: AbortSignal, ): Promise<ReleasedSessionCheckout>

/**
 * Read the archive cleanup of a Session's created checkout; waiting never
 * starts one. Absent without the Workspace and query providers.
 * @param sessionId - archived Session whose cleanup is read; reading neither loads nor resumes it.
 * @param revision - null reads at once; a matching revision waits for that attempt to settle.
 * @returns the attempt state, or null when none exists, the revision was superseded, or the service is stopping.
 */
async cleanupOf(sessionId: SessionId, revision: number | null): Promise<WorktreeCleanup | null>
```

Types: [Agent](core.zh.md) · [SessionId](core.zh.md)

Source: [`packages/experimental/worktree/src/index.ts`](../../packages/experimental/worktree/src/index.ts)

<a id="worktree-events"></a>

### `worktree/*` events

<a id="worktreecleanup--emit"></a>

#### `worktree/cleanup` — emit

A cleanup attempt changed state. Fires once at admission with `scheduled` and once at settlement with the final status.

```ts cordis-catalog
/**
 * A cleanup attempt changed state. Fires once at admission with
 * `scheduled` and once at settlement with the final status.
 * @param info - the archived Session, the checkout, and the attempt state.
 * @mode emit
 */
'worktree/cleanup'(info: { sessionId: SessionId; path: string; cleanup: WorktreeCleanup }): void
```

Types: [SessionId](core.zh.md)

Source: [`packages/experimental/worktree/src/archive.ts`](../../packages/experimental/worktree/src/archive.ts)
<!-- END GENERATED cordis-surface -->
