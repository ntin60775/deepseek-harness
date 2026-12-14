---
kind: upgrade-guide
description: "Web 和桌面 profile 默认启用 ui-mermaid 行，因此 mermaid 围栏会渲染为图表，模型也会看到 mermaid skill，除非 profile 禁用该行。"
---

# Mermaid 围栏在 Web 和桌面 profile 中默认渲染

[English](guide.md) | 中文

## 变更

随产品交付的 `web` profile（以及挂载同一 bundle 的桌面包装）现在携带的 `ui-mermaid` 行不再设置 `disabled: true`。已结束回复中的 ```mermaid 围栏会渲染为经过净化的 SVG 图表卡片，带有源码切换和全屏查看器，而不是代码块。首个已结束的围栏会按需加载 mermaid 分块；启动客户端入口大约增加 12 KB gzip。

该行还会在每个 Session 的 skill 目录中列出随包的 `mermaid` authoring skill。项目或用户级同名 `mermaid` skill 会覆盖它。

base、headless、SDK 和 ACP profile 不挂载 web-app bundle，保持当前行为。已经自行 patch `ui-mermaid` 行的 profile 会保留自己的设置。

## 迁移

1. 确认行为：发送一个 ```mermaid 围栏块，等待回复结束，检查代码块是否被带 **Source** 切换的图表替换。
2. 若要保留代码块，在 profile patch 中禁用该行并重启：

```yaml
- id: ui-mermaid
  disabled: true
```

3. 删除任何把 `ui-mermaid` 设为 `disabled: false` 的 overlay：它仍然有效，且随附的默认行现在与它一致。
4. 如果跟踪 bundle 体积，请重新测量启动开销：客户端入口约增加 12 KB gzip，而 mermaid 分块仍只在首个已结束围栏时加载。
