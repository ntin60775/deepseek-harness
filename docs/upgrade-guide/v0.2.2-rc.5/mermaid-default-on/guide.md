---
kind: upgrade-guide
description: "The web and desktop profiles ship the ui-mermaid row enabled, so mermaid fences render as diagrams and the model sees the mermaid skill unless a profile disables the row."
---

# Mermaid fences render by default in the web and desktop profiles

English | [中文](guide.zh.md)

## Change

The shipped `web` profile, and the desktop wrapper that mounts the same bundle, now carries the `ui-mermaid` row without `disabled: true`. A fenced ` ```mermaid ` block in a settled reply renders as a sanitized SVG diagram card with a source toggle and a fullscreen viewer instead of a code block. The first settled fence loads the mermaid chunk lazily; the startup client entry grows by about 12 KB gzip.

The row also lists the packaged `mermaid` authoring skill in every Session's skill catalog. A project or user skill named `mermaid` overrides it.

Base, headless, SDK, and ACP profiles do not mount the web-app bundle and keep today's behavior. A profile that already patched its own `ui-mermaid` row keeps that setting.

## Migration

1. Confirm the behavior: send a fenced `mermaid` block, wait for the reply to settle, and check that a diagram with a **Source** toggle replaces the code block.
2. To keep code blocks, disable the row in your profile patch and restart:

```yaml
- id: ui-mermaid
  disabled: true
```

3. Drop any overlay that sets `disabled: false` on `ui-mermaid`: it stays valid, and the shipped row now matches it.
4. If you track bundle size, re-measure startup: the client entry grows by about 12 KB gzip while the mermaid chunk still loads only on the first settled fence.
