---
description: "从插件页启用任务模式：按应用设计一项任务，为每个应用启动一个执行者会话，并以任务为单位合并。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-mission-bundle

[English](README.md) | 中文

## 概述

把一项任务变成一个单元。架构师会话在应用注册表上设计改动，负责人将其切分为按应用的票据，每个应用由一个执行者会话在自己的工作树和分支中完成票据。任务按依赖边顺序合并各应用分支并关闭单元。在 Web 或桌面端的插件页启用任务模式；随附配置默认关闭，任务配置由部署方在自己的配置补丁中提供。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与暂缓工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

打开插件页，启用任务模式包，再启用其中的 `mission` 和 `ui-missions` 两行。配置档案必须已经携带任务配置：本包不指定任何仓库、应用注册表或角色路由，只有部署方知道它们。配置档案补丁提供 `mission` 行配置的五个分组——`repository`、`applications`、`roles`、`executor` 和 `validationPool`——并挂载执行者分配工作树所需的工作树运行时：

```yaml
- insert:
    - id: worktrees
      name: '@deepseek-ai/dsh-experimental-worktree'

- id: mission
  config:
    repository: /absolute/repository
    applications:
      - name: web
        path: apps/web
    roles:
      architect: { provider: deepseek-official, model: deepseek-v4-flash }
      lead: { provider: deepseek-official, model: deepseek-v4-flash }
      executor: { provider: deepseek-official, model: deepseek-v4-flash }
    executor:
      sandboxMode: workspace-write
    validationPool:
      - { provider: deepseek-official, model: deepseek-v4-flash }
      - { provider: deepseek-anthropic, model: claude-sonnet-4-5 }
      - { provider: deepseek-official, model: deepseek-v4-flash, reasoningEffort: high }
```

在缺少该配置时启用 `mission` 行，会在加载时以加载器指名的配置错误失败；没有内置的备用注册表。行运行后，其页面上的「配置」可编辑同样的五个分组并写入配置档案。配置在插件加载时读取，因此保存的改动在下次重新加载后生效。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节——点击展开</summary>

[`cordis.patch.yml`](cordis.patch.yml) 以 `disabled: true` 插入两行模式配置；后续配置档案补丁按 id 覆盖，插件页逐行开关。`mission` 行是宿主服务：持久任务域、架构师会话、预检结论、切分、执行者启动、通过评审以及按边顺序的合并。`ui-missions` 行是浏览器页面和侧栏入口。五个配置分组在宿主包的设置命名空间中声明为 volatile，因此该行的页面可编辑它们而无需重新挂载插件；插件仍在加载时解析一次，所以页面对改动注明需要重新加载。工作树运行时不属于本包：部署方在启用这两行的同一补丁层中挂载它。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [任务宿主包](../mission/README.zh.md) —— 持久域、配置、执行者策略和合并规则。
- [任务页面](../client-ui-mission/README.zh.md) —— 页面、卡片和保存的标签页位置。
- [工作树运行时](../worktree/README.zh.md) —— 执行者会话运行所用的检出目录。

-----

<a id="model-experience"></a>
## 模型体验

间接来自[任务宿主包](../mission/README.zh.md#model-experience)：每个任务创建架构师、负责人和执行者会话，其提示词和工具属于该包。本包自身不添加请求内容。

#### KV 缓存影响

无直接影响；宿主包负责其角色提示词和六个任务工具的缓存效果。开关这些行改变存在哪些会话，而不改变已有会话的前缀。

## 已知限制与暂缓工作

<a id="known-limitations-and-deferred-work"></a>

- **必须提供部署配置** —— 本包不附带仓库、应用、角色、执行者策略或验证池；缺少配置档案补丁时启用 `mission` 行会在加载时失败，而 `ui-missions` 页面行无需配置即可挂载。
- **配置只在加载时读取** —— 「配置」页面写入配置档案，但运行中的宿主继续使用已解析的配置；保存后请重新加载页面。
- **工作树运行时是独立配置行** —— 本包只挂载模式自身的两行；启用它们的部署方还需挂载 `@deepseek-ai/dsh-experimental-worktree`。
- [任务宿主限制](../mission/README.zh.md#known-limitations-and-deferred-work)和[页面限制](../client-ui-mission/README.zh.md#known-limitations-and-deferred-work)同样适用。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
