---
description: "任务模式 Host 端：持久化任务领域、创建任务时启动的架构师会话、预检结论工具，以及 Missions 页面背后的 Typert Remote 命名空间。"
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

[English](README.md) | 中文

## 概述

任务模式的 Host 端为每个任务保存一条持久记录：标题、任务正文、阶段、应用注册表、架构师的预检结论与设计闸门记录、带阻塞边的票据索引、角色会话 id、分支与返回标记。创建任务会按配置路由启动持久架构师会话并交给它 `mission_preflight` 工具；结论让任务保留在 `design`，直到操作员计划闸门批准设计或以原因关闭任务。闸门之后架构师通过 `mission_handover` 把任务移交 lead：服务按 `roles.lead` 路由启动持久 lead 会话，投递 `critic` 闸门提示。执行者启动与合并仍属于后续切片。页面通过一次领域读取取得数据。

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

在已经加载 `dsh-storage` 和 `dsh-storage-domain`（并配置了 KV 后端）的 Host 配置中挂载本包。服务注入 `storageDomain`，只打开一次 `mission` 领域，并通过 Typert Remote 命名空间 `mission` 为浏览器提供服务。

```yaml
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
    validationPool:
      - { provider: deepseek, model: deepseek-chat, reasoningEffort: high }
      - { provider: deepseek, model: deepseek-reasoner, reasoningEffort: high }
      - { provider: anthropic, model: claude-sonnet-4-5, reasoningEffort: high }
```

`repository` 必须是已存在的绝对目录。应用的 `path` 可以相对 `repository`，也可以是绝对路径，但必须存在且位于 `repository` 之内；省略 `preset` 表示使用模式默认值。`validationPool` 必须恰好包含三条不同路由，路由由 provider、model 和 reasoning effort 共同确定；对于不声明 effort 档位的模型，路由可以省略 `reasoningEffort`，此时角色固定记录不带 effort 的路由。`resolveMissionConfig` 在构造服务时一次性检查这些规则，因此非法配置会让插件在加载时失败，而不是拖到第一次调用才失败。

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

`create` 对空白标题或空白任务返回 Remote 错误 `mission/input-invalid`，其 `details.field` 指出 `title` 或 `task`，并且不会写入记录。`list` 每次调用只遍历一遍 `missions` 表，把每条记录投影为页面行：id、标题、阶段、按注册表顺序排列的应用名，以及 `updatedAt`。`confirmDesign` 是操作员唯一的计划闸门：可适用的设计进入 `gates`，不适用结论则以已存原因关闭任务。它以 `mission/gate-invalid` 拒绝，并给出具名原因：`no-verdict` 或 `wrong-phase`。

### 设计闸门与移交

计划闸门之后，架构师调用一次 `mission_handover` 工具。服务在配置的仓库中启动 lead 会话，把 `roles.lead` 路由作为持久 `model/selection` 固定下来，并投递 lead 提示：按原样运行 `critic`，成员严格使用 `validationPool` 的三条路由，consilium 记录 `tickets/<slug>/00-consilium/*` 由 critic 写出，闸门记录 `tickets/<slug>/00-projection-report.md` 由 lead 写出，每次设计迭代只跑一次 critic。记录随后带有 `sessions.lead`；在工具收到操作员决定之前，第二次运行以 `MISSION_HANDOVER_CLOSED` 拒绝，决定存入 `criticDecision` 并随 lead 提示投递。架构师提示要求 `logika` 在计划闸门之前写 `tickets/<slug>/00-logic-spec.md`。

### 切分

critic 闸门之后，lead 调用一次 `mission_slice` 工具。服务校验切分——至少一张票据，每张有唯一 id、标题、注册表内的应用、演示路径，阻塞票据必须存在且无环——写入 `accepted: false` 的行并把阶段推进到 `slicing`。操作员通过 `acceptTicket` 逐票接受；未知票据以 `mission/ticket-not-found` 失败。`00-obligations.md`、`00-logic-report.md` 与单元文件提交属于 lead 的提示，不由本服务写入。

### 角色路由

`detail` 报告任务记录中的角色路由：架构师固定在创建时从模式配置写入，lead 固定在移交启动 lead 时写入；`setArchitectRoute` 与 `setLeadRoute` 负责替换，因此卡片读的是任务记录，既不是配置也不是实时 Agent。两者都交给 `sessionController.selectModel`，可用性校验与持久事件留在控制器，该调用顺带写入的部署默认选择会被恢复。变更只作用于该任务：模式配置仍是之后新建任务的默认值。在会话自己的模型选择器里改模型不会更新卡片：卡片显示的是任务的固定路由。任务没有架构师会话时 `setArchitectRoute` 以 `mission/architect-unavailable` 失败；移交之前 `setLeadRoute` 以 `mission/lead-unavailable` 失败。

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

`MissionService` 继承 `TypertRemoteService`，声明 `static inject = ['storageDomain', 'sessionController', 'sessions', 'agentDefaultModel']`。构造函数校验配置并启动一次领域打开；`[Service.init]` 等待该打开完成，同一路径注册的 effect 在插件 fiber 被释放时关闭领域。facility 的单次打开规则意味着本服务挂载期间不能再打开第二个 `mission` 领域。

| 源文件 | 内容 |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `MissionService`、Remote `list`/`create`/`detail`/`confirmDesign`/`setArchitectRoute`/`setLeadRoute`、架构师与 lead（负责人）启动、结论持久化、移交、领域生命周期 |
| [`src/handover.ts`](src/handover.ts) | 移交拒绝码、`MissionHandoverError`、操作员决定的规范化 |
| [`src/config.ts`](src/config.ts) | schemastery `Config`、`resolveMissionConfig`、`MissionConfigError` 及其错误码 |
| [`src/spec.ts`](src/spec.ts) | `mission` 领域声明、`missions` 表、带结论的记录 schema |
| [`src/preflight.ts`](src/preflight.ts) | `validatePreflight`、`MissionPreflightError` 与拒绝码 |
| [`src/prompt.ts`](src/prompt.ts) | 架构师的第一条消息：工具名与结论规则 |
| [`src/tool.ts`](src/tool.ts) | 面向模型的 `mission_preflight`、`mission_handover`、`mission_slice` 工具、参数映射、调用者校验 |
| [`src/slice.ts`](src/slice.ts) | 切分校验：票据 id、应用、演示路径、阻塞边与环 |
| [`src/types.ts`](src/types.ts) | wire 与记录共用的数据类型 |
| [`src/phases.ts`](src/phases.ts) | `MISSION_PHASES` 与 `MISSION_TICKET_STATUSES` 运行时词表 |

领域名为 `mission`，版本 2，只含一张以 `MissionId` 为键的 `missions` 表；因为 `preflight` 可选且 `compatibleVersions` 列出 1，版本 1 的记录仍可读取。记录包含阶段、已解析的应用快照、可选的预检结论、票据索引（`id`、`title`、`application`、`demoPath`、`accepted`、`status`、`blockers`）、角色会话 id、可选的规格路径与任务分支、各应用分支、返回标记，以及创建和更新时间戳。票据文件内容留在单元目录中，记录只保存索引与边。领域 schema 在每次持久化写入和打开时校验记录，因此直接通过领域句柄写入的记录也必须满足同一形状。

`resolveMissionConfig` 按顺序检查：仓库为绝对且已存在；每个应用名唯一、目录存在且位于仓库内；校验池大小与路由唯一性。任何失败都抛出带以下错误码之一 `MissionConfigError`：`mission/config/repository-not-absolute`、`mission/config/repository-missing`、`mission/config/application-duplicate`、`mission/config/application-path-missing`、`mission/config/application-outside-repository`、`mission/config/validation-pool-size` 或 `mission/config/validation-pool-duplicate`。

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

本包创建两个角色会话，各自收到一条提示作为第一条用户消息。架构师收到操作员的任务正文、应用注册表、点名 `mission_preflight` 工具的结论规则，以及点名 `logika` 产物与移交工具的设计闸门步骤。lead 收到任务正文、注册表、作为列表的三条 `validationPool` 路由，以及它负责的产物路径。三个工具为整个组合注册，在请求携带的工具列表中各描述一次：`mission_preflight`（`verdict`、`applications`、`reason` → 任务 id、结论、阶段）、`mission_handover`（`operatorDecision` → 任务 id、lead 会话、阶段）与 `mission_slice`（`tickets` → 任务 id、阶段、票据数）。除这些提示外，任务记录不会被拼进请求。

#### Token 影响

架构师提示是每次创建任务的一条用户消息，lead 提示是每次移交的一条用户消息：任务正文加上固定指令、注册表行、critic 路由与切分规则。三个工具定义在组合中每个会话的请求工具列表里各占一项，无论是否调用。

#### KV 缓存影响

提示与工具定义对同一任务是稳定的：每次架构师回合都发送相同文本与 schema，因此缓存前缀成立。创建另一个任务会发送不同的首条消息，只让该会话的前缀失效；工具结果追加在缓存前缀之后，不会重写它。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **只有架构师与 lead** — 执行者会话、worktree 创建、分支准备、合并与返回处理属于后续切片；记录中已经预留了它们要填写的字段。
- **闸门产物是提示，不是服务写入** — `logika` 规格、consilium 记录、投影报告、`00-obligations.md` 与 `00-logic-report.md` 由角色会话按提示写出；本服务校验并保存票据索引，而不是这些文件。执行者启动、worktree、合并与逐次验收留在后续切片。
- **Remote 集合有限** — 只有 `list`、`create`、`detail`、`confirmDesign`、`setArchitectRoute`、`setLeadRoute`、`acceptTicket`，尚无重命名、阶段回退、删除或返回调用。
- **列表无界** — `list` 在一次表遍历中读取全部任务并返回完整集合；页面列出所有任务，因此没有分页或过滤。
- **配置仅在加载时确定** — 仓库、应用注册表、角色路由、执行者策略和校验池在插件生命周期内固定不变。修改它们需要重新加载插件。
- **拒绝条件** — 工具拒绝并非该任务架构师会话的调用者，也拒绝第二次结论；任务离开 `design` 后提交的结论以 `MISSION_PREFLIGHT_CLOSED` 拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

本包是任务模式的第一个切片。后续切片会扩展记录并增加服务操作；届时保持领域 schema 与 wire 类型一致。测试会启动真实的 Cordis Context、基于 `MemoryStorageBackend` 的真实 `DomainFacility`，以及带真实应用目录的临时仓库，因此配置解析和重启持久化都无需 mock。本包有意不注册面向模型的表面；等某个切片引入这样的表面时，再补写模型体验条目。

</details>
