---
description: "任务模式 Host 端：持久化任务领域、应用注册表 Config，以及 Missions 页面背后的 Typert Remote list/create 命名空间。"
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

[English](README.md) | 中文

## 概述

任务模式（Mission mode）的 Host 端为每个任务持久化一条记录：标题、任务正文、工作流阶段、创建时采用的应用注册表、带阻塞边的票据索引、各角色的会话 id、分支名和返回标记。页面通过一次领域读取拿到全部任务，按最后写入时间从新到旧排列，并在设计阶段创建任务。本切片只负责持久化和 Remote 的 list/create 调用；角色会话、worktree、合并与票据文件属于后续切片。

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
| `detail` | `{ id }` | 单个任务的任务文本、注册表、结论与架构师会话 |
| `confirmDesign` | `{ id }` | 操作员计划闸门把阶段推进到 `gates` 之后的同一详情 |

`create` 对空白标题或空白任务返回 Remote 错误 `mission/input-invalid`，其 `details.field` 指出 `title` 或 `task`，并且不会写入记录。`list` 每次调用只遍历一遍 `missions` 表，把每条记录投影为页面行：id、标题、阶段、按注册表顺序排列的应用名，以及 `updatedAt`。`confirmDesign` 以 `mission/gate-invalid` 拒绝，并给出具名原因：`no-verdict`、`not-applicable` 或 `wrong-phase`。

### 架构师会话与预检

创建任务会启动一个持久架构师会话：先 `ctx.sessionController.create({ cwd: repository })`，再用配置中的 `roles.architect` 路由调用 `selectModel`，最后把架构师提示作为第一条用户消息投递。路由由持久事件 `model/selection` 固定；会话头部不携带模型字段。提示把预检结论作为第一步，并点名架构师必须恰好调用一次的 `mission_preflight` 工具：

- `applicable` 至少点名一个已注册应用，给出具体入口与可验证结果；任务保持在 `design`，直到操作员在计划闸门确认设计。
- `not_applicable` 携带原因并关闭任务。既不创建执行者会话，也不创建票据。

工具拒绝并非该任务架构师会话的调用者（`MISSION_PREFLIGHT_FOREIGN_SESSION`），也拒绝在 `design` 之外记录或未通过注册表校验的结论（`MISSION_PREFLIGHT_INVALID`）。

-----

<a id="understand-the-implementation"></a>
## 实现原理

<details>
<summary>实现内部细节 — 点击展开</summary>

`MissionService` 继承 `TypertRemoteService`，声明 `static inject = ['storageDomain']`。构造函数校验配置并启动一次领域打开；`[Service.init]` 等待该打开完成，同一路径注册的 effect 在插件 fiber 被释放时关闭领域。facility 的单次打开规则意味着本服务挂载期间不能再打开第二个 `mission` 领域。

| 源文件 | 内容 |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `MissionService`、Remote `list` 与 `create`、领域的打开与关闭 |
| [`src/config.ts`](src/config.ts) | schemastery `Config`、`resolveMissionConfig`、`MissionConfigError` 及其错误码 |
| [`src/spec.ts`](src/spec.ts) | `mission` 领域声明、`missions` 表、记录 schema |
| [`src/types.ts`](src/types.ts) | wire 与记录共用的数据类型 |
| [`src/phases.ts`](src/phases.ts) | `MISSION_PHASES` 与 `MISSION_TICKET_STATUSES` 运行时词表 |

领域名为 `mission`，版本 1，只含一张以 `MissionId` 为键的 `missions` 表。记录包含阶段、已解析的应用快照、票据索引（`id`、`application`、`status`、`blockers`）、角色会话 id、可选的规格路径与任务分支、各应用分支、返回标记，以及创建和更新时间戳。票据文件内容留在单元目录中，记录只保存索引与边。领域 schema 在每次持久化写入和打开时校验记录，因此直接通过领域句柄写入的记录也必须满足同一形状。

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

没有。本包不注册工具、提示词段落、会话事件或任何其他面向模型的表面；它的 `mission` Remote 命名空间只服务浏览器的 list 与 create 调用。

#### Token 影响

直接 token 为零：没有任何模型请求会读取任务记录，服务也不会向提示词追加内容。

#### KV 缓存影响

没有影响。本包从不增加、替换或重排模型请求的 token，因此不会让可复用的前缀失效。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **尚无角色会话与 worktree** — 本切片只保存记录和注册表快照。架构师、负责人和执行者会话、worktree 创建、分支准备、合并与返回处理属于后续切片；记录中已经预留了它们要填写的字段。
- **只有 list 与 create** — Remote 命名空间尚未暴露打开、重命名、阶段推进或删除调用。页面从 `list` 读取摘要；创建之外的每次记录变更都还没有服务 API。
- **列表无界** — `list` 在一次表遍历中读取全部任务并返回完整集合；页面列出所有任务，因此没有分页或过滤。
- **配置仅在加载时确定** — 仓库、应用注册表、角色路由、执行者策略和校验池在插件生命周期内固定不变。修改它们需要重新加载插件。
- **没有面向模型的表面** — 本包没有任何内容进入模型请求；将来若要增加任务工具或提示词贡献，应由引入它的切片一并实现。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

本包是任务模式的第一个切片。后续切片会扩展记录并增加服务操作；届时保持领域 schema 与 wire 类型一致。测试会启动真实的 Cordis Context、基于 `MemoryStorageBackend` 的真实 `DomainFacility`，以及带真实应用目录的临时仓库，因此配置解析和重启持久化都无需 mock。本包有意不注册面向模型的表面；等某个切片引入这样的表面时，再补写模型体验条目。

</details>
