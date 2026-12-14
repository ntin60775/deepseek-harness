---
kind: upgrade-guide
description: "Platform output-moderation failures classify as CONTENT_INSPECTION and the default retry policy retries them; input-side moderation classifies as INVALID_REQUEST."
---

# Content-moderation output blocks retry by default

English | [中文](guide.zh.md)

## Change

The pi-ai adapter reported Alibaba Model Studio / Qwen platform moderation rejections (`data_inspection_failed`, "… may contain inappropriate content") as `PI_AI_ERROR`, or `INVALID_REQUEST` when the message led with a 400, ending the turn without a retry. It now classifies by the blocked side: output wording becomes `CONTENT_INSPECTION`, a new retry-choice code included in the default `retryPolicy.retryableCodes`; input wording becomes `INVALID_REQUEST`; wording naming both or neither side keeps the previous classification. The default normal policy therefore retries an output-moderation failure up to `maxRetries` (default 5) with the usual backoff, and Web offers manual continuation after a `CONTENT_INSPECTION` turn end like the other transient codes. Sessions record the new code in `turn/end` and `llm/retry` events; older logs keep their recorded codes.

Affected: profiles on pi-ai-backed routes (custom OpenAI-compatible providers, including Alibaba token plans) and consumers that routed on `PI_AI_ERROR` for moderation wording. The code constant and side recognizer live at the new `@deepseek-ai/dsh-llm/content-inspection` subpath, not the plugin entry.

## Migration

1. No action to receive retries: omitting `retryPolicy` now includes `CONTENT_INSPECTION` in the retried set.
2. To keep the old end-turn behavior, set the provider's `retryPolicy.retryableCodes` explicitly to the previous default list: `EMPTY_RESPONSE`, `RATE_LIMIT`, `SERVER`, `TIMEOUT`, `TRANSPORT`.
3. Consumers matching moderation text under `PI_AI_ERROR` route on `CONTENT_INSPECTION` (output) and `INVALID_REQUEST` (input) instead.
4. Confirm: replay a provider response ending with "Output data may contain inappropriate content." and observe an `llm/retry` event followed by a second request.
