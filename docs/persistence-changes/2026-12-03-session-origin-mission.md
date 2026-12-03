---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-session-origin-mission

English | [中文](2026-12-03-session-origin-mission.zh.md)

## Summary

V5 admits `origin: 'mission'` in the Session header beside the existing `subagent` literal. The value marks a Session a mission-mode executor owns: ordinary Session lists and the model-facing list hide it, while direct opens, exports, and search still resolve it. No event, envelope, or physical framing changes.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-session-origin-mission
baseline: false
changes:
  - root: "JsonlHeaderLine"
    previous: "2026-09-11-initial"
    after: "7b65ade0f41251a35bcd0c41d3271919b9023ab9bb10a99d25181a6ed8213ae1"
    decision: version-bump
  - root: "SessionHeader"
    previous: "2026-09-16-session-format-v4"
    after: "20f759eac3440e144f734f4cfdc0b23f523df791c74b3804b81ab16134926b7f"
    decision: version-bump
```

<a id="compatibility"></a>
## Compatibility

The [V4-to-V5 edge](../../packages/session/session-format-v4-to-v5/README.md#v4-to-v5-specification) admits the new literal and converts no body record. V4 readers keep rejecting it before execution: the released V4 header validator and the JSONL header guard admit only `subagent`, so a stored V5 log refuses with the generation message instead of being misread. Current readers accept both literals and read every stored V4 Session unchanged: the edge converts only the header version, emits every event, run, and reference coordinate unchanged, and treats a V4 delivery watermark as historical. A V4 source that already claims generation 5 is refused before publication. SQLite decodes a stored V4 logical row as V5 metadata and refuses the impossible V4-plus-mission combination.

<a id="verification"></a>
## Verification

`pnpm run verify-persistence-changes`, `pnpm run verify-persistence-formats`, `pnpm run verify-session-format-catalog`, and the focused Vitest selection over `packages/session/session-format-v4-to-v5/tests`, `packages/session/session-format-v3-to-v4/tests`, `packages/session/session-format-catalog/tests`, both persistence backend suites, and the reader packages. Earlier generations and their published interpretations are unchanged.

<a id="dev-note"></a>
## Dev Note

None.
