---
kind: upgrade-guide
description: "工作区领域新增可加的分组布局与 workspaceGroups namespace；旧浏览器本地视图设置不再生效，回退可能丢失布局。"
---

# 工作区分组新增持久布局与 `workspaceGroups` namespace

[English](guide.md) | 中文

## 变更

工作区领域现在在其全局状态中保存可选的分组布局：有序的 `{ groupId, title, color, workspaceIds }` 分组以及有序的 `ungroupedWorkspaceIds` 列表。这些字段与新的 `workspaceGroups` Remote namespace 是可加的：已有 Workspace 记录、`workspaceIds` 注册表顺序与 `workspace/follow` 的含义保持不变。没有存储布局的安装无需手动迁移；它以没有分组开始，每个已登记 Workspace 都位于客户端的**无分组**分组中。

web 客户端忽略旧的浏览器本地视图设置 `dsh.workspace.view.v5`——按工作区、树与单列表模式、手动会话顺序、水印与归档筛选不再驱动侧边栏或会话列表。客户端仍读写该记录，用于归档筛选标志与保存的会话顺序数据。旧客户端与新客户端可以共用一个 Host；旧浏览器视图忽略分组，新浏览器视图在 Host 写入布局前把每个 Workspace 显示在“无分组”中。

旧版本不认识布局字段，写入工作区状态时可能丢弃它们。停留在该版本或删除其 Workspace 登记，也会丢失分组布局更新。新版本恢复运行时，缺失的布局从注册表顺序推导：每个 Workspace 都出现在**无分组**中。保存的布局与注册表不一致时会修复而不是拒绝：未知与重复的 Workspace id 被移除，缺失的已登记 Workspace 按注册表顺序追加到未分组列表，已有分组、其顺序与空分组保留。存储中幸存的名称与颜色保持身份；回退期间的变更除了这轮修复外不会反映到修复后的布局中。

## 迁移

1. 启动包含新 `workspaceGroups` namespace 的版本。无需编辑任何文件、键或命令；已有 Workspace 与会话保持不变。
2. 打开 web 客户端，确认每个 Workspace 都出现在**无分组**中，且旧的视图选项已消失。
3. 通过侧边栏创建、重命名分组并移动 Workspace；布局保存在 Host 上，并出现在同一 Host 上的另一个浏览器中。
4. 如果回退后再次回到新版本，除非存储的布局幸存，否则每个 Workspace 都会再次位于**无分组**中。确认 Workspace 与会话记录本身仍然存在；布局修复保留已登记的 Workspace，并在移除未知 id 时记录一条警告。
