---
kind: upgrade-guide
description: "平台输出审核失败归类为 CONTENT_INSPECTION，默认重试策略会重试它们；输入侧审核归类为 INVALID_REQUEST。"
---

# 内容审核输出拦截默认重试

[English](guide.md) | 中文

## 变更

pi-ai 适配器此前把阿里云百炼 / Qwen 平台的审核拒绝（`data_inspection_failed`，以及 “may contain inappropriate content” 一类措辞）报告为 `PI_AI_ERROR`，或在消息以 400 开头时报告为 `INVALID_REQUEST`，从而不重试直接结束回合。现在按被拦截的一侧分类：输出侧措辞成为 `CONTENT_INSPECTION`，这是一个加入默认 `retryPolicy.retryableCodes` 的新重试选择码；输入侧措辞成为 `INVALID_REQUEST`；同时点名两侧或均未点名的措辞保持原有分类。因此默认的 normal 策略会按通常退避把输出审核失败重试至 `maxRetries`（默认 5），Web 也会像其他瞬时错误码一样，在 `CONTENT_INSPECTION` 回合结束后提供手动继续。会话会在 `turn/end` 和 `llm/retry` 事件中记录新错误码；旧日志保留其已记录的错误码。

受影响：使用 pi-ai 后端的 profile（自定义 OpenAI 兼容提供方，包括阿里云 Token Plan）以及按审核措辞匹配 `PI_AI_ERROR` 的消费者。错误码常量和侧别识别器位于新的 `@deepseek-ai/dsh-llm/content-inspection` 子路径，而非插件入口。

## 迁移

1. 无需操作即可获得重试：省略 `retryPolicy` 时现在会在重试集合中包含 `CONTENT_INSPECTION`。
2. 若要保留旧的回合结束行为，请把提供方的 `retryPolicy.retryableCodes` 显式设置为之前的默认列表：`EMPTY_RESPONSE`、`RATE_LIMIT`、`SERVER`、`TIMEOUT`、`TRANSPORT`。
3. 按审核文本匹配 `PI_AI_ERROR` 的消费者改为路由到 `CONTENT_INSPECTION`（输出）和 `INVALID_REQUEST`（输入）。
4. 确认：回放一个以 “Output data may contain inappropriate content.” 结束的提供方响应，观察到一个 `llm/retry` 事件后跟第二次请求。
