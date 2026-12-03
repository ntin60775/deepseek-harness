---
description: "Identity V4-to-V5 Session conversion and native admission: the mission header origin, unchanged event bodies, and generation-owned delivery checks."
kind: "package-library"
---

# @deepseek-ai/dsh-session-format-v4-to-v5

English | [中文](README.zh.md)

## Summary

Restore supported released V4 Sessions as V5 without rewriting their stored generation. This edge advances the header version and admits one more header origin literal; it converts no event, message, reference, or inherited cut. Persistence owns file reads and successor publication; this library owns the header promotion, the target header rule, and the active delivery generation.

## Table of Contents

- [Use this package](#use-this-package)
- [V4-to-V5 specification](#v4-to-v5-specification)
  - [Header promotion](#header)
  - [Identity body conversion](#body)
  - [Delivery generations](#delivery-guards)
  - [Refusal](#refusal)
- [Native V5 admission](#native-v5-admission)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Use the [catalog](../session-format-catalog/README.md) for complete restoration. Direct imports serve catalog assembly and tests; this library has no Cordis mount configuration. Its [public exports](src/index.ts) provide the adjacent migration, the released V5 codec, and the target validators. The source codec remains owned by [V3-to-V4](../session-format-v3-to-v4/README.md).

Header-only migration validates the released V4 header and advances its version `<code>const targetHeader = sessionFormatV4ToV5.migrateHeader(sourceHeader)</code>`.

Body restoration needs no supplemental evidence, so the declaration creates its stage directly:

```text
const restore = sessionFormatCatalog.createRestore(physicalHeader, {
  recovery: 'strict', validation: 'current',
})
for (const row of physicalRows) restore.decodeRow(row)
const artifact = restore.finish()
```

Every restore creates independent stage state. Partial emissions do not establish success: a later row or `finish()` can refuse the artifact. The [format protocol](../session-format/README.md) owns scheduling and error handling; [JSONL persistence](../session-persistence-jsonl/README.md) owns source reads, preparation, and verified exclusive successor publication.

-----

<a id="v4-to-v5-specification"></a>
## V4-to-V5 specification

This edge changes only the logical header version and the origin vocabulary. It retains each admitted source event's payload, coordinates, references, and inherited cut, and it creates no event.

<a id="header"></a>
### Header promotion

| Input | V5 result | Preservation or refusal |
|---|---|---|
| Logical V4 header | `version: 4` becomes `5` | Released V4 header validation runs first; a V4 header carrying the mission origin, another origin, or an unknown field is refused. |
| `origin: 'subagent'` | Retained | The literal keeps its V4 meaning: a delegated child Session. |
| Absent `origin` | Retained absent | An ordinary Session records no classification, exactly as in V4. |
| `origin: 'mission'` | Refused in the source | V4 never wrote it; a V5 target accepts it. |
| Other logical fields | Unchanged | Id, creation time, working directory, parent id, seeded marker, delegation depth, and preset keep their values. |

The target header admits `origin: 'subagent'` and `origin: 'mission'`. Unknown literals are refused, so a stored header cannot enter V5 with a value no reader interprets.

<a id="body"></a>
### Identity body conversion

The stage emits every decoded event unchanged, in source order, including compact runs the codec keeps packed. Envelope sequences, timestamps, surface operations, source-event references, message identities, payload values, and unknown ignorable records keep their recorded values. No reference map, catalog completion, turn repair, or content rewrite runs here; the [V3-to-V4 edge](../session-format-v3-to-v4/README.md#v3-to-v4-specification) owns every historical conversion.

The stage observes the last `session/end-seed` carrying `data.inherited: true` so the target artifact reports the exact inherited cut of a seeded source. A source that declares an inherited count before decoding keeps that declared value.

<a id="delivery-guards"></a>
### Delivery generations

| Delivery record | Admission and preservation |
|---|---|
| V4 marker for generation 4 | Requires a nonempty Session id and a `throughSeq` before the marker; a foreign id is allowed only before the inherited cut with `parentSession`. The marker becomes historical in V5. |
| V4 marker for another generation, including 3 and values above 5 | Retained with its recorded coordinates; it is not a V5 acceptance watermark. |
| V4 marker claiming generation 5 | Refused: advancing the header must not activate a target-generation watermark. |
| Native V5 marker for generation 5 | Requires an earlier `throughSeq` and nonempty Session id; a foreign id is allowed only before the validated inherited cut. |
| Native V5 historical marker | Retained recorded coordinates and identity; it is not a V5 acceptance watermark. |

No delivery payload or event type is rewritten. Higher-version migrations own any future activation checks; this edge checks only promotion to V5.

<a id="refusal"></a>
### Refusal

A direct stage can raise `SessionFormatUnsupportedMigrationError` when the source header or a delivery record names the target generation, and `SessionFormatError` for malformed data. The catalog wraps stage failures as unsupported migration. No prefix is a completed restore, and a refusal does not authorize source mutation, a partial successor, or generation fallback.

-----

<a id="native-v5-admission"></a>
## Native V5 admission

An input already marked V5 never runs V4→V5. Native validation preserves recorded events and returns the same artifact. The header rule is the V4 field rule with the wider origin vocabulary; every body rule remains the one the [V4 edge](../session-format-v3-to-v4/README.md#native-v4-admission) owns, including message sources, developer history, tool results, fork results, lifecycle relationships, catalogs, and compaction spans. Only the active delivery watermark follows the current generation: a marker records generation 5.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

[migration.ts](src/migration.ts) declares the adjacent edge and one stateful stage. The stage validates the source delivery generation while the watermark is still active, refuses a claim on the target generation, tracks the inherited marker, and forwards each event or run. [validation.ts](src/validation.ts) owns the V5 origin vocabulary, the target header rule, and the restorer that composes the V4-owned body rules with generation 5 active. [codec.ts](src/codec.ts) reuses the released V4 row framing: it splits the V5 physical header into the V4-shaped record the released framing decodes plus the origin that framing cannot carry, then restores the V5 logical header.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Format version and release status](../../../docs/session-format-status.md) — checkout writer and published format authority.
- [Adding a Session format version](../../../docs/cookbook/adding-a-session-format-version.md) — adjacent-edge integration and validation.
- [JSONL persistence](../session-persistence-jsonl/README.md) — immutable generation selection and publication.

-----

<a id="model-experience"></a>
## Model Experience

### Historical restoration

#### What the model sees

A restored V5 request retains its recorded messages and model configuration. The edge adds no model-visible content and removes none; the target header's `origin` is durable metadata and never enters a model request.

#### Token effect

The conversion changes no request text or token-bearing data.

#### KV Cache effect

The edge preserves the recorded request prefix. Provider cache availability and eviction remain outside this library.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Header vocabulary only** — the origin value records who created a Session. It grants no runtime authority, and no reader may derive tool access, approval policy, or sandbox mode from it.
- **No body repair** — this edge does not convert, repair, or renumber events. A V4 body that violates its own generation's rules is refused by the shared V4 validation rather than repaired during promotion.
- **Accepted V5 transition** — the [checkpoint](../../../docs/session-format-status.md#finalization-record) protects the accepted history. Backward-compatible additions can remain V5 through new acknowledgements; breaking changes require a successor. Already-written V5 files do not rerun this incoming edge.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
