---
kind: upgrade-guide
description: "`sidebar.workspaces` slot 不再提供 useSectionScroller hook 和滚动器类型导出；会话列表成为该列唯一且始终可见的滚动器。"
---

# 侧边栏会话列表独立滚动并显示滚动条

[English](guide.md) | 中文

## 变更

从 0.2.2-rc.2 升级后，侧边栏保持面板导航固定，而 `sidebar.workspaces` 占用方的列表成为该列唯一的纵向滚动器；列表内容溢出时，其滚动条始终可见。此前，侧边栏视口会先滚走导航，把滚轮手势交给占用方绑定的滚动器，并在指针位于列外时隐藏所有滚动条。slot 不再提供 `hookContext.useSectionScroller`，`@deepseek-ai/dsh-client-ui-sidebar/client` 也不再导出 `SectionScroller`、`UseSectionScroller`、`SidebarSectionHookContext` 或 `SidebarSectionInjected`。视口不再是尺寸或滚动状态容器。绑定该滚动器或导入这些类型的自定义 Client 插件会受影响；随附的 ui-workspace 浏览器已完成迁移。

## 迁移

1. 在占用方组件中删除 `useSectionScroller()` 和 `bindScrollerRef` 调用；为列表元素设置 `overflow-y: auto`，让其通过滚轮、触摸和拖动滚动条原生滚动。
2. 从 `@deepseek-ai/dsh-client-ui-sidebar/client` 删除对 `SectionScroller`、`UseSectionScroller`、`SidebarSectionHookContext` 和 `SidebarSectionInjected` 的导入，并删除对应的 slot 级 `inject` 与 `hookContext` 声明。
3. 用 flex 填充替换 `100cqh` 尺寸和 `@container scroll-state(...)` 查询：该区域现在接收固定导航之后剩余的列高（`flex: 1; min-height: 0`）。
4. 在 Web GUI 中加载插件，展开侧边栏并加入多于可视容量的会话，确认列表可通过滚轮和始终可见的滚动条拖动滚动，同时导航保持固定。
