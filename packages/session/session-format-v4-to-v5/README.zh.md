---
description: "恒等的 V4→V5 Session 转换与原生准入：mission 头部来源、不变的事件负载，以及世代拥有的投递校验。"
kind: "package-library"
---

# @deepseek-ai/dsh-session-format-v4-to-v5

[English](README.md) | 中文

## 概述

把受支持的已发布 V4 Session 恢复为 V5，而不改写其已存世代。本边只推进头部版本并多接受一个字面量来源；它不转换任何事件、消息、引用或继承切点。持久化拥有文件读取与后继发布；本库拥有头部提升、目标头部规则与活跃投递世代。

## 目录

- [使用本包](#use-this-package)
- [V4→V5 规范](#v4-to-v5-specification)
  - [头部提升](#header)
  - [恒等负载转换](#body)
  - [投递世代](#delivery-guards)
  - [拒绝](#refusal)
- [原生 V5 准入](#native-v5-admission)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

完整恢复请使用[目录](../session-format-catalog/README.zh.md)。直接导入用于目录装配与测试；本库没有 Cordis 挂载配置。其[公开导出](src/index.ts)提供相邻迁移、已发布的 V5 编解码器与目标校验器。源编解码器仍由 [V3→V4](../session-format-v3-to-v4/README.zh.md)拥有。

仅头部迁移先校验已发布的 V4 头部，再推进其版本 `<code>const targetHeader = sessionFormatV4ToV5.migrateHeader(sourceHeader)</code>`。

负载恢复不需要补充证据，因此声明直接创建阶段：

```text
const restore = sessionFormatCatalog.createRestore(physicalHeader, {
  recovery: 'strict', validation: 'current',
})
for (const row of physicalRows) restore.decodeRow(row)
const artifact = restore.finish()
```

每次恢复创建独立阶段状态。部分输出不构成成功：后续行或 `finish()` 仍可拒绝该产物。[格式协议](../session-format/README.zh.md)拥有调度与错误处理；[JSONL 持久化](../session-persistence-jsonl/README.zh.md)拥有源读取、准备与经过验证的独占后继发布。

-----

<a id="v4-to-v5-specification"></a>
## V4→V5 规范

本边只改变逻辑头部版本与来源词汇表。它保留每条被接受源事件负载、坐标、引用与继承切点，且不创建任何事件。

<a id="header"></a>
### 头部提升

| 输入 | V5 结果 | 保留或拒绝 |
|---|---|---|
| 逻辑 V4 头部 | `version: 4` 变为 `5` | 先运行已发布的 V4 头部校验；携带 mission 来源、其他来源或未知字段的 V4 头部被拒绝。 |
| `origin: 'subagent'` | 保留 | 该字面量保持 V4 含义：被委派的子会话。 |
| 无 `origin` | 保留缺失 | 普通 Session 不记录分类，与 V4 完全一致。 |
| `origin: 'mission'` | 在源中被拒绝 | V4 从未写入它；V5 目标接受它。 |
| 其他逻辑字段 | 不变 | 标识、创建时间、工作目录、父标识、种子标记、委派深度与预设保持原值。 |

目标头部接受 `origin: 'subagent'` 与 `origin: 'mission'`。未知字面量被拒绝，因此已存头部无法以无人解释的值进入 V5。

<a id="body"></a>
### 恒等负载转换

阶段按源顺序原样输出每条已解码事件，包括编解码器保持打包的紧凑运行。信封序列、时间戳、surface 操作、源事件引用、消息标识、负载值与未知可忽略记录都保持已记录值。此处不运行引用重映射、目录补全、轮次修复或内容重写；所有历史转换由 [V3→V4 边](../session-format-v3-to-v4/README.zh.md#v3-to-v4-specification)拥有。

阶段观察最后一个携带 `data.inherited: true` 的 `session/end-seed`，使目标产物报告带种子源的精确继承切点。在解码前已声明继承计数的源保留该声明值。

<a id="delivery-guards"></a>
### 投递世代

| 投递记录 | 准入与保留 |
|---|---|
| 第 4 代的 V4 标记 | 要求非空 Session 标识与位于标记之前的 `throughSeq`；外部标识仅允许出现在继承切点之前且带 `parentSession`。该标记在 V5 中成为历史记录。 |
| 其他世代的 V4 标记（含第 3 代与高于 5 的值） | 保留其记录坐标；它不是 V5 接受水印。 |
| 声称第 5 代的 V4 标记 | 拒绝：推进头部不得激活目标世代水印。 |
| 第 5 代的原生 V5 标记 | 要求更早的 `throughSeq` 与非空 Session 标识；外部标识仅允许出现在已校验继承切点之前。 |
| 原生 V5 历史标记 | 保留记录的坐标与身份；它不是 V5 接受水印。 |

不重写任何投递负载或事件类型。未来激活校验由更高版本迁移拥有；本边只检查提升到 V5。

<a id="refusal"></a>
### 拒绝

当源头部或投递记录指明目标世代时，直接阶段抛出 `SessionFormatUnsupportedMigrationError`；数据畸形时抛出 `SessionFormatError`。目录把阶段失败包装为不支持的迁移。任何前缀都不是完成的恢复，拒绝也不授权修改源、产生部分后继或回退世代。

-----

<a id="native-v5-admission"></a>
## 原生 V5 准入

已标记为 V5 的输入从不运行 V4→V5。原生校验保留已记录事件并返回同一产物。头部规则即 V4 字段规则加上更宽的来源词汇表；所有负载规则仍由 [V4 边](../session-format-v3-to-v4/README.zh.md#native-v4-admission)拥有，包括消息来源、开发者历史、工具结果、分叉结果、生命周期关系、目录与压缩区间。只有活跃投递水印随当前世代变化：标记记录第 5 代。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节——点击展开</summary>

[migration.ts](src/migration.ts)声明相邻边与一个有状态阶段。阶段在水印仍然活跃时校验源投递世代、拒绝声称目标世代、跟踪继承标记，并转发每条事件或运行。[validation.ts](src/validation.ts)拥有 V5 来源词汇表、目标头部规则，以及把 V4 拥有的负载规则与第 5 代活跃状态组合起来的恢复器。[codec.ts](src/codec.ts)复用已发布的 V4 行框架：把 V5 物理头部拆成已发布框架可解码的 V4 形状记录，加上该框架无法承载的来源，然后恢复 V5 逻辑头部。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [格式版本与发布状态](../../../docs/session-format-status.zh.md)——检出写入器与已发布格式权威。
- [新增 Session 格式版本](../../../docs/cookbook/adding-a-session-format-version.zh.md)——相邻边集成与校验。
- [JSONL 持久化](../session-persistence-jsonl/README.zh.md)——不可变世代选择与发布。

-----

<a id="model-experience"></a>
## 模型体验

### 历史恢复

#### 模型看到的内容

恢复后的 V5 请求保留已记录消息与模型配置。本边不新增也不删除任何模型可见内容；目标头部的 `origin` 是持久元数据，从不进入模型请求。

#### Token 影响

转换不改变任何请求文本或承载 token 的数据。

#### KV 缓存影响

本边保留已记录的请求前缀。提供方缓存可用性与淘汰不受本库控制。

## 已知限制与延后工作

<a id="known-limitations-and-deferred-work"></a>

- **仅头部词汇表**——来源值记录谁创建了 Session。它不授予运行时权限，任何读取器都不得据此推导工具访问、审批策略或沙箱模式。
- **无负载修复**——本边不转换、修复或重编号事件。违反自身世代规则的 V4 负载由共享的 V4 校验拒绝，而非在提升过程中修复。
- **已接受的 V5 转换**——[检查点](../../../docs/session-format-status.zh.md#finalization-record)保护已接受历史。向后兼容的新增可通过新的确认记录保留在 V5；破坏性变更需要后继版本。已写入的 V5 文件不会重跑本入口边。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
