---
description: "任务模式 Host 端：持久化任务领域、创建任务时启动的架构师会话、预检结论工具、执行者通过及其操作员评审、按边顺序的合并、任务删除，以及 Missions 页面背后的 Typert Remote 命名空间。"
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

[English](README.md) | 中文

## 概述

每个任务都有一条持久记录：标题、任务正文、阶段、应用、预检结论、票据、角色会话、执行者、执行者通过、合并步骤，以及返回标记。创建任务会启动架构师会话并交给它 `mission_preflight`；结论让任务保留在 `design`，直到计划闸门批准或关闭。切片之后，lead 按应用各启动一个执行者会话，每个都在检出中工作并受配置策略约束。执行者登记通过，操作员接受，lead 按边顺序把分支合并进任务分支。删除任务会归档其执行者会话、释放它们的检出，并保留分支。

## 目录

- [使用本包](#use-this-package)
- [实现原理](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在已经加载 `dsh-storage` 和 `dsh-storage-domain`（并配置了 KV 后端）、分配执行者检出的 worktree 运行时、记录其权限的沙箱策略、以及统计执行者步骤的 `sessionStats` 投影单元的 Host 配置中挂载本包。服务注入 `storageDomain`、`sessionController`、`sessions`、`agentDefaultModel`、`sessionProjections`、`worktrees` 与 `sandboxPolicy`，只打开一次 `mission` 领域，并通过 Typert Remote 命名空间 `mission` 为浏览器提供服务。

```yaml
- plugin: '@deepseek-ai/dsh-experimental-worktree'
- plugin: '@deepseek-ai/dsh-mission'
  config:
    repository: /absolute/repository
    applications:
      - name: web
        path: apps/web
      - name: api
        path: packages/api
        preset: headless
    roles:
      architect: { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      lead: { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      executor: { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
    executor:
      sandboxMode: danger-full-access
      maxSteps: 120
      maxMinutes: 90
      writableRoots: [/absolute/dependency-store]
      bootstrap:
        - [pnpm, install, --frozen-lockfile]
    validationPool:
      - { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      - { provider: deepseek, model: deepseek-reasoner, reasoningEffort: high }
      - { provider: anthropic, model: claude-sonnet-4-5, reasoningEffort: high }
```

五个分组都声明为 volatile，因此插件页上任务行的「配置」页面可以编辑它们并写入配置档案；服务在加载时解析一次，改动在插件重新加载后生效。启用该行却没有配置时，加载会以模式指名字段的错误失败。

`repository` 必须是已存在的绝对目录。应用的 `path` 可以相对 `repository`，也可以是绝对路径，但必须存在且位于 `repository` 之内；省略 `preset` 表示使用模式默认值。`validationPool` 必须恰好包含三条不同路由，路由由 provider、model 和 reasoning effort 共同确定；对于不声明 effort 档位的模型，路由可以省略 `reasoningEffort`，此时角色固定记录不带 effort 的路由。`resolveMissionConfig` 在构造服务时一次性检查这些规则，因此非法配置会让插件在加载时失败，而不是拖到第一次调用才失败。`executor.sandboxMode` 是三种沙箱模式之一，同时约束执行者会话与分配其检出的 Git 命令；每个 `executor.writableRoots` 条目必须是绝对且已存在的目录，因为执行主机在每次调用时拒绝其它情况。`executor.bootstrap` 是部署方指定其包管理器的 argv 命令列表；它们在每个新检出中、其会话启动之前运行，耗时计入 `maxMinutes`。

### Remote 调用

| 调用 | 请求 | 结果 |
| --- | --- | --- |
| `list` | 无 | 所有已存任务，按 `updatedAt` 从新到旧排序 |
| `create` | `{ title, task }` | 处于 `design` 阶段的已存行，附带配置中的应用注册表快照 |
| `detail` | `{ id }` | 单个任务的任务文本、注册表、结论、架构师与 lead（负责人）会话及其已记录路由 |
| `confirmDesign` | `{ id }` | 操作员计划闸门把阶段推进到 `gates` 之后的同一详情 |
| `setArchitectRoute` | `{ id, provider, model, reasoningEffort? }` | 架构师会话路由变更之后的详情卡片 |
| `setLeadRoute` | `{ id, provider, model, reasoningEffort? }` | lead 会话路由变更之后的详情卡片 |
| `acceptTicket` | `{ id, ticket }` | 操作员接受一张票据切片之后的详情卡片 |
| `reviewPass` | `{ id, application, decision, remark? }` | 操作员接受或退回一条执行者通过之后的详情卡片 |
| `executorLines` | `{ id }` | 各执行者会话最后一条有界助手输出行，按执行顺序 |
| `delete` | `{ id }` | 无返回；记录已删除，其执行者会话已归档 |

`create` 对空白标题或空白任务返回 Remote 错误 `mission/input-invalid`，其 `details.field` 指出 `title` 或 `task`，并且不会写入记录。`list` 每次调用只遍历一遍 `missions` 表，把每条记录投影为页面行：id、标题、阶段、按注册表顺序排列的应用名，以及 `updatedAt`。`confirmDesign` 是操作员唯一的计划闸门：可适用的设计进入 `gates`，不适用结论则以已存原因关闭任务。它以 `mission/gate-invalid` 拒绝，并给出具名原因：`no-verdict` 或 `wrong-phase`。

### 设计闸门与移交

计划闸门之后，架构师调用一次 `mission_handover` 工具。服务在配置的仓库中启动 lead 会话，把 `roles.lead` 路由作为持久 `model/selection` 固定下来，并投递 lead 提示：按原样运行 `critic`，成员严格使用 `validationPool` 的三条路由，consilium 记录 `tickets/<slug>/00-consilium/*` 由 critic 写出，闸门记录 `tickets/<slug>/00-projection-report.md` 由 lead 写出，每次设计迭代只跑一次 critic。记录随后带有 `sessions.lead`；在工具收到操作员决定之前，第二次运行以 `MISSION_HANDOVER_CLOSED` 拒绝，决定存入 `criticDecision` 并随 lead 提示投递。架构师提示要求 `logika` 在计划闸门之前写 `tickets/<slug>/00-logic-spec.md`。

### 切分

critic 闸门之后，lead 调用一次 `mission_slice` 工具。服务校验切分——至少一张票据，每张有唯一 id、标题、注册表内的应用、演示路径，阻塞票据必须存在且无环——写入 `accepted: false` 的行并把阶段推进到 `slicing`。操作员通过 `acceptTicket` 逐票接受；未知票据以 `mission/ticket-not-found` 失败。`00-obligations.md`、`00-logic-report.md` 与单元文件提交属于 lead 的提示，不由本服务写入。

### 角色路由

`detail` 报告任务记录中的角色路由：架构师固定在创建时从模式配置写入，lead 固定在移交启动 lead 时写入；`setArchitectRoute` 与 `setLeadRoute` 负责替换，因此卡片读的是任务记录，既不是配置也不是实时 Agent。两者都交给 `sessionController.selectModel`，可用性校验与持久事件留在控制器，该调用顺带写入的部署默认选择会被恢复。变更只作用于该任务：模式配置仍是之后新建任务的默认值。在会话自己的模型选择器里改模型不会更新卡片：卡片显示的是任务的固定路由。任务没有架构师会话时 `setArchitectRoute` 以 `mission/architect-unavailable` 失败；移交之前 `setLeadRoute` 以 `mission/lead-unavailable` 失败。

### 执行者会话

操作员接受全部票据后，lead 调用一次 `mission_execute` 工具。任务分支 `mission/<id>` 在不存在时从 `HEAD` 创建（已存在则在它的顶端采用），随后按注册表顺序对每个应用：创建应用分支 `mission/<id>-<app>`（斜杠不可行——当 `refs/heads/mission/<id>` 已存在时 Git 拒绝 `refs/heads/mission/<id>/<app>`）、通过 `worktrees.createSessionCheckout` 在配置的池中分配其检出、并通过 `sessionController.create({ cwd: checkout.path, agentPreset: application.preset?, origin: 'mission' })` 创建一个执行者会话。会话随后获得 `roles.executor` 路由作为持久 `model/selection`、`executor.sandboxMode` 对应的 `sandbox/mode`、每个 `executor.writableRoots` 条目一条 `sandboxPolicy.registerWritableRoot` 授权，以及点名其应用、检出、分支与按切片顺序排列票据的执行者提示。

任务记录为每个应用保存一行执行者数据：`application`、`session`、`branch`、`worktree`、`baseCommit`、`startedAt` 与 `status`。任务到会话的连接只存在于该记录：包括 `parentSession` 在内，没有任何头部字段指回任务。记录推进到 `execution` 阶段并填入 `applicationBranches`；同时按边顺序为每个拥有票据的应用记录一条 `mergeSteps`，在对应执行者登记通过之前保持 `pending`。执行者每次切片只启动一次；失败会移除本次调用创建的会话与检出、保留分支、不写记录，因此重试的调用从同一切片重新开始。跨应用边无法排序其应用的切片会在创建任何会话之前以 `MISSION_MERGE_ORDER_CYCLE` 失败。

### 通过验收与合并

执行者在应用的最后一张票据交付之后调用一次 `mission_ready` 工具，带上它跑过的测试命令。服务读取应用分支相对任务分支的差异，把通过记录到任务记录上（应用、票据 id、测试、差异、就绪时间），把该应用的票据标记为 `ready`，并把它的合并步骤推进到 `ready`。相对任务分支没有改动的分支以 `MISSION_READY_EMPTY` 拒绝；在执行阶段之外、来自停滞执行者或不带测试行的登记分别以 `MISSION_READY_WRONG_PHASE`、`MISSION_READY_STALLED` 或 `MISSION_READY_INVALID` 拒绝。后来的登记会替换该通过，并丢弃先前收到的评审。

操作员通过 `reviewPass` 评审每条通过。接受会记录 `{ application, decision: 'accepted', at }` 并把步骤推进到 `accepted`；当所有步骤都被接受，任务进入 `merge` 阶段。退回必须带执行者会收到的备注：服务把它作为用户消息排入执行者会话（会话接收不到时调用失败），把步骤退回 `ready`，并把该应用的执行者与票据退回 `running`。对没有通过的应用做决定会以 `mission/pass-not-found` 失败；空白退回备注或在执行与合并阶段之外评审会以 `mission/review-invalid` 失败。

每条通过都被接受之后，lead 调用一次 `mission_merge` 工具。服务按执行者启动时记录的边顺序（其它应用中的阻塞票据在前，并列时按应用注册表顺序）把应用分支合并进任务分支，一次合并一个完整应用分支；只要还有未接受通过就以 `MISSION_MERGE_UNAPPROVED` 失败，阶段不符以 `MISSION_MERGE_WRONG_PHASE` 失败，已完成合并以 `MISSION_MERGE_CLOSED` 失败。合并不移动任何检出：它用 `git merge-tree --write-tree` 计算每步合并后的树，以两个顶端为父提交创建合并提交，再用比较并交换推进 `refs/heads/mission/<id>`，因此操作员的检出保持自己的分支不变。冲突会让之前的步骤保持已合并，把冲突报告作为 `marks` 记到该应用及其第一张票据上，把该应用的票据标记为 `returned`，并把任务退回 `design`；合并不会自行解决冲突。所有步骤合并完成后任务进入 `closed`，所有票据为 `merged`。把任务分支合入基础分支仍是操作员的动作。

### 执行者限制

步骤限制与时长限制都是可选的，由本领域统计。`maxSteps` 在每个执行者会话提交 `step/end` 时读取 `sessionStats` 投影；`maxMinutes` 从执行者的 `startedAt` 起算，该时刻早于其检出分配与引导。任一限制耗尽时，领域通过 `sessionController.cancel` 取消会话并写入 `status: 'stalled'`，页面按其所在语言显示为停滞；Agent 已消失的会话同样标记为停滞，取消失败只记日志，不被吞掉。两种限制都是运行中 Host 的运行时状态：重启后的 Host 不恢复执行者也不统计，已记录的空转标记保留。

### 删除与重启

`delete` 是操作员对任务的删除。服务通过 Workspace 注册表以 `stopActivity` 归档每个执行者会话，停止其正在运行的工作并把它从会话列表隐藏；架构师与 lead 会话保持普通会话。随后通过 `worktrees.releaseSessionCheckout` 释放每条已记录的检出：检出及其注册被移除，而应用分支及其历史保留；仍含未提交工作的检出不会被销毁，而是保留并记录一条警告。任务记录最后删除，因此在此之前失败会留下可读的任务，删除可以重试。应用分支与任务分支始终不受影响。

Host 重启路径不创建任何东西。领域与执行者会话都是持久的，但启动时没有任何任务代码运行：重启的 Host 不会恢复执行者、不会向其投递提示，也不会清除已记录的 `stalled` 标记。操作员打开页面，从记录的状态继续。

### 架构师会话与预检

创建任务会启动一个持久架构师会话：先 `ctx.sessionController.create({ cwd: repository })`，再用配置中的 `roles.architect` 路由调用 `selectModel`，最后把架构师提示作为第一条用户消息投递。路由由持久事件 `model/selection` 固定；会话头部不携带模型字段。提示把预检结论作为第一步，并点名架构师必须恰好调用一次的 `mission_preflight` 工具：

- `applicable` 至少点名一个已注册应用，给出具体入口与可验证结果；任务保持在 `design`，直到操作员在计划闸门确认设计。
- `not_applicable` 携带原因，随后由操作员计划闸门关闭任务；既不创建执行者会话，也不创建票据。

工具拒绝并非该任务架构师会话的调用者（`MISSION_PREFLIGHT_FOREIGN_SESSION`），也拒绝在 `design` 之外记录或未通过注册表校验的结论（`MISSION_PREFLIGHT_INVALID`）。

-----

<a id="understand-the-implementation"></a>
## 实现原理

<details>
<summary>实现内部细节 — 点击展开</summary>

`MissionService` 继承 `TypertRemoteService`，声明 `static inject = ['storageDomain', 'sessionController', 'sessions', 'agentDefaultModel', 'sessionProjections', 'worktrees', 'sandboxPolicy', 'workspaceRegistry']`。构造函数校验配置并启动一次领域打开；`[Service.init]` 等待该打开完成，同一路径注册的 effect 在插件 fiber 被释放时关闭领域。facility 的单次打开规则意味着本服务挂载期间不能再打开第二个 `mission` 领域。

| 源文件 | 内容 |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `MissionService`、Remote `list`/`create`/`detail`/`confirmDesign`/`setArchitectRoute`/`setLeadRoute`/`acceptTicket`/`reviewPass`/`executorLines`/`delete`、角色与执行者启动、结论持久化、移交、评审通过、合并、限制、删除、领域生命周期 |
| [`src/execute.ts`](src/execute.ts) | `mission_execute` 拒绝码与 `MissionExecuteError` |
| [`src/handover.ts`](src/handover.ts) | 移交拒绝码、`MissionHandoverError`、操作员决定的规范化 |
| [`src/config.ts`](src/config.ts) | schemastery `Config`、`resolveMissionConfig`、`MissionConfigError` 及其错误码 |
| [`src/spec.ts`](src/spec.ts) | `mission` 领域声明、`missions` 表、带结论的记录 schema |
| [`src/preflight.ts`](src/preflight.ts) | `validatePreflight`、`MissionPreflightError` 与拒绝码 |
| [`src/prompt.ts`](src/prompt.ts) | 架构师、lead 与执行者的第一条消息：工具名、结论规则、设计闸门、critic 路由与执行者规则 |
| [`src/phases.ts`](src/phases.ts) | `MISSION_PHASES`、`MISSION_TICKET_STATUSES`、`MISSION_EXECUTOR_STATUSES` 与 `MISSION_MERGE_STEP_STATES` 运行时词汇 |
| [`src/tool.ts`](src/tool.ts) | 面向模型的 `mission_preflight`、`mission_handover`、`mission_slice`、`mission_execute`、`mission_ready` 与 `mission_merge` 工具、参数映射、调用者校验 |
| [`src/slice.ts`](src/slice.ts) | 切分校验：票据 id、应用、演示路径、阻塞边与环 |
| [`src/ready.ts`](src/ready.ts) | `mission_ready` 拒绝码、`MissionReadyError`、测试行归一化 |
| [`src/merge.ts`](src/merge.ts) | 合并规则：边排序、接受前置校验、`MissionMergeError` 及其错误码 |
| [`src/git.ts`](src/git.ts) | 合并所用的无检出 Git 底层命令：差异统计、合并树、合并提交、引用更新 |
| [`src/types.ts`](src/types.ts) | wire 与记录共用的数据类型 |

领域名为 `mission`，版本 3，只含一张以 `MissionId` 为键的 `missions` 表；后续世代新增的字段都是可选的且 `compatibleVersions` 同时列出 1 与 2，因此版本 1 与版本 2 的记录仍可读取。记录包含阶段、已解析的应用快照、可选的预检结论、票据索引（`id`、`title`、`application`、`demoPath`、`accepted`、`status`、`blockers`）、架构师与 lead 的角色会话 id、执行者行（`application`、`session`、`branch`、`worktree`、`baseCommit`、`startedAt`、`status`）、可选的通过（`application`、`tickets`、`tests`、`diff`、`readyAt`）、可选的评审（`application`、`decision`、`remark`、`at`）、可选的合并步骤（`step`、`application`、`branch`、`state`、`commit`、`reason`）、可选的规格路径与任务分支、各应用分支、返回标记，以及创建和更新时间戳。在执行者行存在之前写入的记录仍可读取：`executors` 可选，缺省视为没有。票据文件内容留在单元目录中，记录只保存索引与边。领域 schema 在每次持久化写入和打开时校验记录，因此直接通过领域句柄写入的记录也必须满足同一形状。

`resolveMissionConfig` 按顺序检查：仓库为绝对且已存在；每个应用名唯一、目录存在且位于仓库内；校验池大小与路由唯一性。任何失败都抛出带以下错误码之一 `MissionConfigError`：`mission/config/repository-not-absolute`、`mission/config/repository-missing`、`mission/config/application-duplicate`、`mission/config/application-path-missing`、`mission/config/application-outside-repository`、`mission/config/validation-pool-size`、`mission/config/validation-pool-duplicate` 或 `mission/config/writable-root-invalid`。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [任务模式设计](../../../docs/plans/mission-mode.md) — 本条记录形状所服务的工作流阶段、角色会话与合并规则。
- [存储领域](../../storage/storage-domain/README.zh.md) — 领域声明、schema 与 facility 生命周期。
- [Typert Remote 协议](../../typert/protocol/README.zh.md) — `list` 与 `create` 使用的 `Remote` 装饰器、命名空间和类型化失败。
- [包规范](../../../docs/cookbook/adding-a-package.zh.md) — 本包遵循的仓库布局、Config 约定与 README 规则。

-----

<a id="model-experience"></a>
## 模型体验

### 任务页面调用

#### 模型看到的内容

本包创建三类角色会话，各自收到一条提示作为第一条用户消息。架构师收到操作员的任务正文、应用注册表、点名 `mission_preflight` 工具的结论规则，以及点名 `logika` 产物与移交工具的设计闸门步骤。lead 收到任务正文、注册表、作为列表的三条 `validationPool` 路由、它负责的产物路径、点名 `mission_slice` 工具的切分规则，以及点名 `mission_merge` 的验收与合并规则。每个执行者收到任务正文、自己的应用、检出与分支、按切片顺序排列的票据，以及其角色规则：只在检出内工作、按原样运行 `ship`、不推送、不合并，并在测试通过后调用 `mission_ready` 登记。被退回的通过会作为一条排队的用户消息送达执行者，点名应用并携带操作员的备注。六个工具为整个组合注册，在请求携带的工具列表中各描述一次：`mission_preflight`（`verdict`、`applications`、`reason` → 任务 id、结论、阶段）、`mission_handover`（`operatorDecision` → 任务 id、lead 会话、阶段）、`mission_slice`（`tickets` → 任务 id、阶段、票据数）、`mission_execute`（无参数 → 任务 id、阶段、执行者数）、`mission_ready`（`tests` → 任务 id、应用、阶段、就绪票据数）与 `mission_merge`（无参数 → 任务 id、阶段、已合并步骤数，以及发生冲突的那一步的应用）。除这些提示外，任务记录不会被拼进请求。

#### Token 影响

架构师提示是每次创建任务的一条用户消息，lead 提示是每次移交的一条用户消息，执行者提示是执行时每个应用一条：任务正文加上固定指令、注册表行、critic 路由、切分规则、验收与合并规则，或执行者的检出与票据。每次退回另有一条退回消息，携带应用与操作员备注。六个工具定义在组合中每个会话的请求工具列表里各占一项，无论是否调用。

#### KV 缓存影响

提示与工具定义对同一任务是稳定的：每次架构师回合都发送相同文本与 schema，因此缓存前缀成立。创建另一个任务会发送不同的首条消息，只让该会话的前缀失效；工具结果追加在缓存前缀之后，不会重写它。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **每个任务只跑一次合并** — 合并从 `merge` 阶段开始一次，冲突会把任务退回设计并留下返回标记；重新切分与重新设计后的第二次合并不属于本世代。
- **Git 底层命令下限** — 合并读取 `git merge-tree --write-tree` 并用 `commit-tree` 创建合并提交，因此部署的 Git 必须支持这些命令；合并不需要网络、检出或已配置的签名身份。
- **执行者不会被恢复** — 重启后的 Host 不启动执行者、不统计限制；操作员从页面继续任务，已记录的空转标记保留。之后删除任务会归档这些会话并释放其检出。
- **分支拼写** — 应用分支是 `mission/<id>-<app>`：当 `mission/<id>` 已作为分支存在时 Git 禁止 `mission/<id>/<app>`，因此票据与设计文本使用连字符形式。
- **最后一行预算** — `executorLines` 通过会话状态控制器读取一条助手记录，读取预算为一秒；无法在该窗口内采样的会话只显示卡片、不带行内容，单个会话读取失败会记入日志，其余卡片保持不变。
- **闸门产物是提示，不是服务写入** — `logika` 规格、consilium 记录、投影报告、`00-obligations.md` 与 `00-logic-report.md` 由角色会话按提示写出；本服务校验并保存票据索引，而不是这些文件。
- **Remote 集合有限** — 只有 `list`、`create`、`detail`、`confirmDesign`、`setArchitectRoute`、`setLeadRoute`、`acceptTicket`、`reviewPass`、`executorLines` 与 `delete`，尚无重命名、阶段回退、手动释放检出或手动合并调用。
- **列表无界** — `list` 在一次表遍历中读取全部任务并返回完整集合；页面列出所有任务，因此没有分页或过滤。
- **配置仅在加载时确定** — 仓库、应用注册表、角色路由、执行者策略和校验池在插件生命周期内固定不变。行的「配置」页面写入配置档案，改动需要重新加载插件。
- **拒绝条件** — 工具拒绝并非该任务架构师会话的调用者，也拒绝第二次结论；任务离开 `design` 后提交的结论以 `MISSION_PREFLIGHT_CLOSED` 拒绝。
- **引导命令由部署方负责** — 服务自身不安装任何依赖管理器；需要时由部署方在 `executor.bootstrap` 中指定，并把其存储目录写进 `executor.writableRoots`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

本包负责到合并为止的任务模式流程：设计闸门、切分、执行者启动、通过验收与按边顺序的合并。后续切片会扩展记录并增加服务操作；届时保持领域 schema 与 wire 类型一致。测试会启动真实的 Cordis Context、基于 `MemoryStorageBackend` 的真实 `DomainFacility`、在真实 Git 仓库上运行的真实 worktree 运行时，以及生产会话控制器，因此配置解析、检出分配、启动、权限、限制、通过记录与合并都无需 mock。

</details>
