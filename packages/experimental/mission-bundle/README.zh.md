---
description: "安装任务宿主行：跨应用设计一个任务，为每个应用启动执行者会话，并按任务合并。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-mission-bundle

[English](README.md) | 中文

## 概述

把一个任务变成一个工作单元。架构师会话跨注册表中的应用设计变更，负责人按应用把它切分为票据，每个应用各有一个执行者会话在自己的工作树和分支中完成票据。任务按边顺序合并各应用分支并关闭工作单元。在配置档案补丁中启用任务宿主行；随附配置档案默认将其禁用，部署方在自己的配置档案补丁中提供任务配置。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与暂缓工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在配置档案补丁中启用 `mission` 行。配置档案必须已经提供任务配置：本包不指定仓库、应用注册表或角色路由，因为只有部署方知道它们。配置档案补丁提供 `mission` 行配置的五个分组 —— `repository`、`applications`、`roles`、`executor` 和 `validationPool` —— 并挂载执行者分配检出目录所需的工作树运行时：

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

没有上述配置而启用 `mission` 行会在加载时以加载器具名配置错误失败；不存在内置回退注册表。配置在插件加载时读取，因此配置档案的改动在下次重新加载后生效。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节——点击展开</summary>

[`cordis.patch.yml`](cordis.patch.yml) 以 `disabled: true` 插入模式配置行；后续配置档案补丁按 id 覆盖，插件页开关该行。`mission` 行是宿主服务：持久任务域、架构师会话、预检结论、切分、执行者启动、通过评审以及按边顺序的合并。五个配置分组在宿主包的设置命名空间中声明为 volatile；插件仍在加载时解析一次。工作树运行时不属于本包：部署方在启用该行的同一补丁层中挂载它。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [任务宿主包](../mission/README.zh.md) —— 持久域、配置、执行者策略和合并规则。
- [工作树运行时](../worktree/README.zh.md) —— 执行者会话运行所用的检出目录。

-----

<a id="model-experience"></a>
## 模型体验

间接来自[任务宿主包](../mission/README.zh.md#model-experience)：每个任务创建架构师、负责人和执行者会话，其提示词和工具属于该包。本包自身不添加请求内容。

#### KV 缓存影响

无直接影响；宿主包负责其角色提示词和六个任务工具的缓存效果。开关该行改变存在哪些会话，而不改变已有会话的前缀。

## 已知限制与暂缓工作

<a id="known-limitations-and-deferred-work"></a>

- **必须提供部署配置** —— 本包不附带仓库、应用、角色、执行者策略或验证池；缺少配置档案补丁时启用 `mission` 行会在加载时失败。
- **配置只在加载时读取** —— 保存的配置档案改动仅在宿主重新加载后生效。
- **工作树运行时是独立配置行** —— 本包只挂载模式自身的配置行；启用它的部署方还需挂载 `@deepseek-ai/dsh-experimental-worktree`。
- [任务宿主限制](../mission/README.zh.md#known-limitations-and-deferred-work)同样适用。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
