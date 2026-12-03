---
kind: upgrade-guide
description: "Session 格式 v5 增加头部来源 'mission'，较新的 harness 会拒绝旧读取器，遍历 SessionHeader.origin 的穷尽分支也不再编译。"
---

# Session 格式 v5 增加 `mission` 头部来源

[English](guide.md) | 中文

## 变更

每个新写入的 Session 日志与 SQLite 存储行现在记录格式版本 5，除既有的 `'subagent'` 之外还接受 `origin: 'mission'`。mission 模式执行器的 Session 携带该值；普通 Session、子代理子会话与计划任务仍记录无来源或 `'subagent'`，行为不变。mission Session 不出现在普通 Session 列表和面向模型的 `list_session` 工具中，但直接打开、导出与搜索仍能找到它。

较旧的 harness 会以世代信息拒绝已存的 v5 Session，而不是误读；因此降级或在多个版本间共享 Session 目录时，这些 Session 无法读取。较新的 harness 原样读取每个已存 v4 Session：只读打开仅在内存中迁移，首次写入会在未改动的 v4 文件旁发布 v5 后继。SQLite 存储无需迁移：已存 v4 行解码为 v5 元数据，写入时保存版本 5。

已发布的入口对集成方有变化。`SessionHeader['origin']` 与 JSONL 头部行接受新字面量，`SessionCreateRequest` 接受 `origin: 'mission'`，`@deepseek-ai/dsh-session-format-v4-to-v5` 作为当前编解码器所有者加入相邻格式链。

## 迁移

1. 升级读取该 Session 目录的 harness。无需运行转换命令：相邻链在打开时迁移 v4 日志，[持久化变更记录](../../../persistence-changes/2026-12-03-session-origin-mission.zh.md)说明各世代接受的内容。
2. 在插件中搜索 `SessionHeader['origin']`、`origin === 'subagent'`，以及针对来源值的 `assertNever`。原本穷尽的 switch 或 `Record<SessionHeader['origin'], …>` 不再编译：添加 `'mission'` 分支，并在你限制人工交互、自动提示或列表时把它视为另一种非面向操作者的 Session。
3. 不要改 `parentSession`。mission Session 不是子代理子会话：它没有记录的父会话，其头部也不属于任何父目录。
4. 确认方式：用 `dsh` 打开一个已存 v4 Session，检查事件列表与升级前一致；再新建一个 Session，确认其日志头行记录 `"version": 5` 并带有你请求的来源。
