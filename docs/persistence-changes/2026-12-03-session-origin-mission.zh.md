---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-session-origin-mission

[English](2026-12-03-session-origin-mission.md) | 中文

## 概述

V5 在 Session 头部新增 `origin: 'mission'`，与既有的 `subagent` 字面量并列。该值标记 mission 模式执行器拥有的 Session：普通 Session 列表与面向模型的列表都不显示它，而直接打开、导出与搜索仍能找到它。事件、信封与物理框架均不改变。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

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
## 兼容性

[V4→V5 边](../../packages/session/session-format-v4-to-v5/README.zh.md#v4-to-v5-specification)接受该新字面量，不转换任何正文记录。V4 读取器在执行前继续拒绝它：已发布的 V4 头部校验器与 JSONL 头部守卫只接受 `subagent`，因此存有 V5 日志时会以世代信息拒绝，而非误读。当前读取器接受两个字面量，并原样读取每个已存 V4 Session：该边只转换头部版本，逐条原样输出事件、运行与引用坐标，并把 V4 投递水印视为历史记录。已经声称第 5 代的 V4 源在发布前被拒绝。SQLite 把已存 V4 逻辑行解码为 V5 元数据，并拒绝 V4 与 mission 组合这一不可能状态。

<a id="verification"></a>
## 验证

`pnpm run verify-persistence-changes`、`pnpm run verify-persistence-formats`、`pnpm run verify-session-format-catalog`，以及针对 `packages/session/session-format-v4-to-v5/tests`、`packages/session/session-format-v3-to-v4/tests`、`packages/session/session-format-catalog/tests`、两个持久化后端套件与各读取器包的聚焦 Vitest 选择。更早世代及其已发布解释保持不变。

<a id="dev-note"></a>
## 开发备注

无。
