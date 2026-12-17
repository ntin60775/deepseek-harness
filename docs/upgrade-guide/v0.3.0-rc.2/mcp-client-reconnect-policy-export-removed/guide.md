---
kind: upgrade-guide
description: "`resolveReconnectPolicy` is removed from the `@deepseek-ai/dsh-mcp-client` package root, so plugins that import it no longer load or compile."
---

# `resolveReconnectPolicy` is removed from the `@deepseek-ai/dsh-mcp-client` root

English | [中文](guide.zh.md)

## Change

`@deepseek-ai/dsh-mcp-client` no longer exports `resolveReconnectPolicy` from its package root. A plugin that imports `resolveReconnectPolicy` from `@deepseek-ai/dsh-mcp-client` fails to compile or load because the export is missing. The function remains internal to the package: the plugin entry and the client host resolve and validate a server's `reconnect` configuration; `ReconnectConfig` and `ResolvedReconnectPolicy` remain exported as types.

## Migration

1. Remove `resolveReconnectPolicy` from the value imports of `@deepseek-ai/dsh-mcp-client`. If you still name `ReconnectConfig` or `ResolvedReconnectPolicy`, keep only their type imports.
2. If you only needed the old defaults, replace the call with an explicit policy object:
   ```ts
   const policy = { enabled: true, initialDelayMs: 500, maxDelayMs: 30_000, maxAttempts: 10 } as const
   ```
   Map the fields your code reads into the same downstream `policy.*` properties; their values stay unchanged.
3. If your plugin passes server configuration to `ctx.mcpClientHost`, pass the raw `reconnect` section with that configuration and let `McpClientHost.validate` resolve and validate the policy.
4. Run your typecheck and load the plugin; the missing-export error is gone.
