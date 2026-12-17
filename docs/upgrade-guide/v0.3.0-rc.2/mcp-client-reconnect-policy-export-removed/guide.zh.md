---
kind: upgrade-guide
description: "移除 `@deepseek-ai/dsh-mcp-client` 包根的 `resolveReconnectPolicy` 导出，导入它的插件将无法加载或编译。"
---

# 移除 `@deepseek-ai/dsh-mcp-client` 包根的 `resolveReconnectPolicy` 导出

[English](guide.md) | 中文

## 变更

`@deepseek-ai/dsh-mcp-client` 不再从包根导出 `resolveReconnectPolicy`。从 `@deepseek-ai/dsh-mcp-client` 导入 `resolveReconnectPolicy` 的插件会因缺少该导出而无法编译或加载。该函数仍是包内部的实现：插件入口与客户端宿主在解析并校验服务器的 `reconnect` 配置时调用它；`ReconnectConfig` 与 `ResolvedReconnectPolicy` 仍作为类型导出。

## 迁移

1. 从 `@deepseek-ai/dsh-mcp-client` 的值导入中移除 `resolveReconnectPolicy`。如果仍需要 `ReconnectConfig` 或 `ResolvedReconnectPolicy`，只保留它们的类型导入。
2. 如果你只需要旧的默认值，用显式策略对象替换调用：
   ```ts
   const policy = { enabled: true, initialDelayMs: 500, maxDelayMs: 30_000, maxAttempts: 10 } as const
   ```
   将代码读取的字段映射到相同的下游 `policy.*` 属性，值保持不变。
3. 如果插件把服务器配置传给 `ctx.mcpClientHost`，将原始 `reconnect` 段与该配置一起传入，由 `McpClientHost.validate` 解析并校验策略。
4. 运行类型检查并加载插件；缺少导出的错误应已消失。
