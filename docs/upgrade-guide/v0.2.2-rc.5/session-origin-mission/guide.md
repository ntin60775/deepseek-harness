---
kind: upgrade-guide
description: "Session format v5 adds the header origin 'mission', so a newer harness refuses older readers and exhaustive switches over SessionHeader.origin no longer compile."
---

# Session format v5 adds the `mission` header origin

English | [中文](guide.zh.md)

## Change

Every newly written Session log and SQLite store row now records format version 5, which admits `origin: 'mission'` beside the existing `'subagent'`. A mission-mode executor's Session carries it; ordinary Sessions, subagent children, and scheduled follow-ups record no origin or `'subagent'` exactly as before. Mission Sessions stay out of the ordinary Session list and out of the model-facing `list_session` tool, while direct opens, exports, and search still resolve them.

An older harness refuses a stored v5 Session with its generation message instead of misreading it, so a downgrade or a shared Session directory across versions leaves those Sessions unreadable. A newer harness reads every stored v4 Session unchanged: opening one for reading migrates it in memory only, and the first write publishes a v5 successor beside the unchanged v4 file. SQLite stores need no migration; a stored v4 row decodes as v5 metadata, and writing it stores version 5.

The published entry points change for integrators. `SessionHeader['origin']` and the JSONL header line admit the new literal, `SessionCreateRequest` accepts `origin: 'mission'`, and `@deepseek-ai/dsh-session-format-v4-to-v5` joins the adjacent format chain as the current codec owner.

## Migration

1. Upgrade the harness that reads the Session directory. Do not run a conversion command: the adjacent chain migrates v4 logs on open, and the [persistence change record](../../../persistence-changes/2026-12-03-session-origin-mission.md) states what each generation accepts.
2. Search your plugin for `SessionHeader['origin']`, `origin === 'subagent'`, and `assertNever` over origin values. A switch or `Record<SessionHeader['origin'], …>` that was exhaustive no longer compiles: add the `'mission'` case, and treat it as another Session that is not operator-facing when you gate human interaction, automatic prompts, or lists.
3. Leave `parentSession` alone. A mission Session is not a subagent child: it has no recorded parent, and its header is not a member of any parent catalog.
4. Confirm by opening a stored v4 Session with `dsh` and checking that it lists the same events as before the upgrade; then create a new Session and confirm its log's header line records `"version": 5` with the origin you requested.
