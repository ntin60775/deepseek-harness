---
description: "任务模式的可选侧边栏入口与任务页面：列表、设计卡片、设计闸门与创建，挂载在 mission Remote 之上。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mission

[English](README.md) | 中文

## 概述

这个可选的任务页面为任务模式增加侧边栏入口和主面板页面。它列出宿主返回的持久任务，显示每个任务的工作流阶段与应用，打开所选任务的设计卡片，并在页面内确认其设计闸门。页面自行挂载生成的 `mission` Remote，因此该功能可作为默认 Remote 组合之外的可选插件使用。

## 目录

- [使用本包](#use-this-package)
- [了解实现](#understand-the-implementation)
- [深入探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与待办工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在 Web 配置中把本包与[任务宿主包](../mission/README.zh.md)一起挂载。侧边栏入口在主栏中打开任务页面，不选择或激活会话；页面通过宿主包提供的 `mission` Remote 命名空间访问宿主。

页面首次渲染时读取一次已存储的任务，并按最新优先排列。读取期间显示加载行。读取失败时保留已显示的行，说明无法加载任务，并提供“重试”。列表为空时说明尚无任务。

“新建任务”打开包含标题输入框和任务内容文本区域的表单。任一字段为空或创建调用进行中时，“创建任务”按钮不可用，进行中时显示“正在创建…”。“取消”关闭表单并清空两个字段。创建成功后表单关闭，返回的任务立即加入列表，不重新读取列表；创建失败时保留表单及其内容，说明失败原因，并允许再次尝试。

选择任务行会在列表下方读取其设计卡片，并把该行标为当前行。卡片显示任务内容、工作流阶段和架构师的结论。结论为“适用”时，逐项列出改动涉及的每个应用及其入口点和必须产生的可验证结果；“不适用”时显示原因并说明任务已关闭；尚无结论时说明架构师尚未作答。

“批准设计”仅在任务处于设计阶段且结论为“适用”时出现。调用进行中按钮不可用并显示“正在批准…”。确认成功后，行与卡片上显示的阶段都更新为“评审”，不重新读取列表。被拒绝的确认会说明无法批准设计，并保留卡片及其阶段。

所有可见文案，包括侧边栏标签、表单标签、阶段名称、结论名称和失败信息，都跟随应用语言：中文、英文、日语、西班牙语、法语、德语、俄语或葡萄牙语。

## 了解实现

<a id="understand-the-implementation"></a>

`src/client/index.ts` 注册 `mission.page` 字典，然后在子 fiber 上挂载生成的 Remote 贡献。该贡献安装的命名空间在更下一层子作用域中读取，由它持有可观察数据源和两个插槽贡献：以任务面板 id 为键的 `main` 条目，以及对应的 `sidebar.panellist` 行。销毁插件 fiber 时，Remote 命名空间、页面和侧边栏入口一并移除。

`src/client/mission-source.ts` 是页面唯一的数据通道。第一个框架订阅者启动首次读取，最后一个订阅者离开时结束订阅集合。每次列表读取都带序号：被后续读取或成功创建取代的读取不会发布结果。Remote 失败和被拒绝的调用都会发布加载失败；`mission/input-invalid` 映射为校验失败，其余创建失败映射为宿主失败。创建成功时追加返回的摘要，因此列表无需重新加载即可更新。

详情读取与设计闸门共用第二个序号。选择一行时先发布加载中的卡片，随后发布详情或加载失败；更晚的选择会取代仍在途中的读取或闸门。确认成功的闸门发布宿主返回的详情并改写对应行的阶段，因此卡片和行都无需等待列表读取。被操作者以另一次选择取代的闸门仍会更新其行，但绝不会替换那次选择打开的卡片。

`src/client/MissionPage.tsx` 通过注入的 `useMissions` hook 和 `t` 座位渲染语义化的页面主体。行是带 `aria-current` 的按钮，设计卡片是按本地化名称命名的区域，只有结论允许时才渲染闸门按钮。表单在本地状态中保存草稿；校验未通过时，提交处理函数忽略提交事件。`src/client/MissionIcon.tsx` 提供侧边栏图标，`src/client/locales.ts` 持有八份字典。

| 来源 | 职责 |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | 本地化命名空间、Remote 挂载、页面与侧边栏贡献 |
| [`src/client/mission-source.ts`](src/client/mission-source.ts) | 可观察的列表、详情卡片、设计闸门、失败与提交状态 |
| [`src/client/MissionPage.tsx`](src/client/MissionPage.tsx) | 页面主体、可选行、设计卡片、空状态与失败状态、创建表单 |
| [`src/client/MissionIcon.tsx`](src/client/MissionIcon.tsx) | 装饰性侧边栏图标 |
| [`src/client/locales.ts`](src/client/locales.ts) | 八份 `mission.page` 字典 |

## 深入探索

<a id="further-exploration"></a>

- [任务宿主包](../mission/README.zh.md)——持久任务记录、应用注册表、预检结论与 `mission` Remote 命名空间。
- [Web 客户端架构](../../../docs/subsystems/web-client.zh.md)——浏览器插件分层及其通道。
- [插槽参考](../../../docs/subsystems/slots.zh.md)——注册、注入 hook、本地化座位与销毁。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本包只渲染宿主任务记录并发送用户发起的创建与设计闸门调用，不注册任何面向模型的表面。

#### KV 缓存影响

无；本包不贡献任何请求 token，因此不会使已缓存的前缀失效。

## 已知限制与待办工作

<a id="known-limitations-and-deferred-work"></a>

- **只有设计闸门**——页面列出任务、打开其设计卡片、确认设计闸门并创建任务。闸门、切分、执行与合并卡片、角色会话、票据和其余阶段流转属于后续切片；页面没有删除或打开会话的操作。
- **按需读取**——页面在每个订阅者出现时以及“重试”时读取列表，并在每次选择时读取一张详情卡片。在其他浏览器中变更的任务要等到后续读取或重新挂载后才出现；页面不轮询。
- **没有分页或搜索**——页面渲染宿主返回的全部行，不提供筛选。任务很多时仍是一张列表。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
