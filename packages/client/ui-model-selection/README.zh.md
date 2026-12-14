---
description: "Web GUI 的模型选择：/model 弹窗与 composer 模型位共用一份按提供方分组的会话级目录；供模型路由的用户与维护者阅读。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-model-selection

[English](README.md) | 中文

桌面端产品事件使用可选的[产品埋点服务](../product-analytics/README.zh.md)，不包含普通 Web 交互。

## 概述

Web GUI 允许用户通过 `/model` 弹窗或 composer 模型控件切换既有会话使用的模型与推理（reasoning）强度。两个界面呈现同一组按提供方分组的选择；所选模型决定可用的推理强度名称与默认值。本地可继续子代理也提供两个控件，不改变父代理或用户默认值。完整选择从下一次请求开始生效；运行中的步骤保留其启动时的模型与推理强度。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

DeepSeek 账号和 API Key 路由显示为独立提供方分组，各自展示相同的已配置模型目录。

`ui-model-selection` 条目可选的 `hiddenModels` 配置按提供方与模型路由精确省略两个选择器中的条目：composer 对话框行和 `/model` 弹窗选项。隐藏某提供方的全部模型会移除该提供方的标题。已保存的隐藏路由选择仍保留 composer 的 chip 和推理强度控件，其他目录消费者保持不变。编辑部署 profile 的 `cordis.patch.yml`：

```yaml
- id: ui-model-selection
  name: '@deepseek-ai/dsh-client-ui-model-selection'
  config:
    hiddenModels:
      - provider: deepseek-account
        model: deepseek-v4-pro
```

未选择模型或已保存的选择不在目录中时，composer 以常规字重显示“请选择模型”，并隐藏推理强度文案。点击后直接打开模型列表，Escape 和 Shift+Tab 关闭列表。目录为空时，模型菜单不显示，也不进入无障碍树；状态区域显示“暂无可用模型”

与 `ui-conversation` 及命令包一起挂载本插件；composer 随即在待处理指示器旁显示模型位，`/model` 则以弹窗打开同一份目录。模型位是一个控件：模型 chip 与其旁边当前模型的推理强度 chip，因此切换推理等级只需一次点击，无需再开一层菜单。选择器弹窗打开期间，`↑`／`↓` 移动高亮的模型，`←`／`→` 暂定该模型的推理强度，Enter 应用这一对选择，Escape 关闭；弹窗在显示搜索框时把初始焦点放在搜索框上，否则放在高亮行。插件面板把焦点放在自己的控件上，一次 Escape 即返回列表。所选模型可用时，composer 显示目录中的模型名称。模型或提供方被删除时（包括账号退登），保留已保存的提供方、模型和推理强度，但不展示其 ID。目录条目恢复后重新显示名称和推理强度。

鼠标选择沿用浏览器原生点击及其取消行为；仅按下按钮不会选定。点击模型 chip、行或推理等级会立即应用，并把焦点还回 composer 的草稿编辑器；关闭弹窗时同样如此，键盘不会停在 chip 上。等待任一入口发起的选择结果时，触发按钮以加载图标代替下拉箭头，composer 的 chip 与所有行均禁用，该选择包含的值所在行以加载图标代替勾选标记；选择被拒绝后弹窗保持打开，并弹出其 toast。

### 模型与推理强度

按钮模型菜单仅在完整目录超过四个模型时显示搜索框；较小目录直接支持键盘导航，并在所有设备上聚焦当前模型或首个可用行。`/model` 命令始终保留搜索框。两个搜索框均按模型名称进行不区分大小写的匹配，支持按顺序输入不连续字符，并忽略首尾空格。每个提供方内的结果优先按前缀匹配、其次按匹配得分、最后按目录顺序排列。没有匹配项的分组会隐藏。空目录和无匹配结果均通过状态区域通知屏幕阅读器。方向键在各提供方分组的结果间循环移动高亮，焦点保留在搜索框；Enter 或 Tab 选定高亮项。左右方向键仍用于移动输入光标。打开时高亮当前模型或首个可用选项，修改搜索内容后高亮首个结果。重新打开模型面板会清空搜索内容。

composer 菜单中的模型名称和推理等级均使用 400（regular）字重，包括选中项。搜索框沿用 command 弹窗的紧凑样式，在浅／深色主题下均保持背景和边框透明，不显示前置图标，占位文字使用 caption 色。主指针精度较低的设备使用 16px 搜索文字，避免 Safari 聚焦缩放；精细指针设备保留 12px。搜索内容非空时显示清除按钮；点击后恢复完整列表，并将焦点留在搜索框。

两个入口均按提供方分组，DeepSeek 账号排第一，DeepSeek 排第二，第三方提供方保持目录原有顺序。两者采用 [ui-primitives](../ui-primitives/README.zh.md#understand-the-implementation) 异步观察的共享吸顶标题：原位透明，仅吸顶时使用主题的 94% 不透明填充，macOS 桌面端以外使用 `md` 圆角。composer 选择器只显示模型与推理强度名称，并在每个模型名称下方显示目录说明。导航箭头与关联的模型或推理强度值使用相同的前景色。`/model` 弹窗以提供方名称作为分组标题、模型名称作为选项行，不在每行重复提供方，也不显示目录说明。搜索占位文字、无匹配提示和空目录提示与 composer 模型菜单共用同一组本地化文案。弹窗应用所选模型的默认推理强度；composer 随后可以选择任一已公布的推理强度。适配器没有推理元数据时不显示努力程度 chip，行内也不显示等级列；不存在任意推理强度输入。

展开的控件无法排在同一行时，composer 将模型与推理强度文字替换为模型图标；空间足够后恢复文字。触发器的无障碍名称、提示和菜单仍提供完整选择。

### 模型名称扩展

`conversation.input.model.label` 是会话作用域的内联 `single` slot，覆盖 composer 中的模型 chip（`placement: 'trigger'`）和选择器中的每个模型行（`'option'`）。owner props 提供 `provider: { id, name }`、准确的目录 `model`、`placement` 和 `selected`。提供方名称是本地化显示名称；按 `provider.id` 匹配渠道，按提供方与模型 ID 的组合识别模型。slot 不接收连接 URL 或凭据。

扩展必须渲染非交互的内联内容，例如带颜色的名称或徽标。选择器负责点击、搜索、焦点、禁用状态、勾选标记、推理强度和触发按钮的无障碍文字。没有扩展（包括插件卸载后）时显示目录名称；模型带有目录角标 `model.badge` 时，名称后显示一个按角标语调着色的 `Tag`（composer chip 与选择器行一致），文字按当前语言解析。较长的目录名称会在可用宽度内省略，角标保持可见。扩展会同时替换两者，并从 owner props 收到角标。模型 chip 与模型行仅在所选模型存在于显示目录中时调用 slot，否则保留内置占位文字。刷新期间保留的目录条目仍调用 slot。选择器是对话框卡片，因此标签内容不会影响其定位。`/model` 命令行使用命令弹窗独立的渲染 API。

以 type-only 方式导入本包的 `/client` 声明，再通过 `ctx.slots.inject('conversation.input.model.label', () => ctx.slots.register({ name: 'conversation.input.model.label' }, ModelLabel))` 注册。`ModelLabel` 的 props 从 `PropsRuntime<'conversation.input.model.label'>` 派生；用提供方 ID 选择 CSS Module 类，并保留 `model.name` 作为文字。注册随声明和贡献插件的生命周期清理。不替换组件时，样式也可以在三个显示位置通过名称外层的 `data-provider-id` 和 `data-model-id` 属性定位。

### 不可路由的会话

目录可用性不会阻止使用已保存选择发送消息；请求执行负责报告凭据缺失或模型不可用。刷新及刷新失败期间保留上次显示的选择和分组。Host 重置时清空这些显示。退登后选择器隐藏账号提供方，同时保留已保存的提供方／模型 ID 和推理强度。再次登录且该模型可用时恢复目录名称。既有会话日志保持不变。

### 选择失败

当会话被其他写句柄占用时，模型选择失败提示用户退出其他正在运行的 DSH 后重试。

会话级列表 slot `conversation.input.model.options` 在弹窗页脚渲染条目，位于快捷键提示旁。贡献项调用 `openPane({ key, title })`，在入口自身下方展开注册到会话级 keyed slot `conversation.input.model.pane` 的内容：面板出现在同一张卡片内，上方的模型列表保持可见可选，再次以相同键调用 `openPane` 会收起面板。入口按钮的 `data-model-menu-pane` 必须与注册键一致，其 `openPaneKey` 所有者字段指明当前展开的面板。页脚与面板贡献项均收到 `locked`、`reportFailure(message)` 和 `dismiss()`：锁定包含模型或推理强度保存中状态，失败由模型位的 toast 提示，关闭时同步聚焦触发按钮，供贡献方随后打开其他浮层。设置与确认逻辑由贡献插件负责。面板保持弹窗宽度并在自身高度上限内滚动，同时自行设置初始焦点；一次 Escape 收起面板，并聚焦打开它的条目。

-----

<a id="understand-the-implementation"></a>
## 理解实现

选择器采用共享的 `Modal` 卡片：带遮罩、焦点陷阱与 Escape 处理的 body portal；自定义内容遵循[菜单规则](../../../docs/web-styling.zh.md#component-rules)。它相对对话列居中，而非视口，因为侧面板会让该列的中心偏离窗口中心：模型位每次打开时只读取一次 composer 卡片的矩形，并用 translate 平移卡片。卡片在两个方向上都随模型行调整尺寸，宽度上限为 800px，同时止于窗口的内边距边界，因此目录较短时无需滚动，较宽的行也不会被截断；头部与页脚保持不动，只有行再也放不下时，列表才在二者之间滚动。每一行的推理强度共用一列，起点对齐最宽一行的强度集合，因此强度沿列表上下对齐；模型名称以省略号截断，角标保持可见。展开的插件面板会加长页脚，于是让出这段高度的是列表，而不是让卡片离开窗口。

<details>
<summary>实现细节——点击展开</summary>

composer 的 `ModelSelect` 与 `/model` 选项构建器共用[提供方排序](src/client/provider-order.ts)，两个搜索框均在每个提供方内使用共享的[文本搜索](../../util/text-search/README.zh.md)。命令通过 [popupSelect API](../ui-commands/README.zh.md#use-this-package) 提供可选分组；两个入口均使用 `MenuGroup`，并在渲染分组变化时重建其吸顶观察器。命令弹窗撑满 composer 浮层，按钮则保留紧凑菜单。

两个入口共用一份由 `ModelDirectoryResolver`（`ctx.modelDirectories`）持有的会话级目录：`/model` popupSelect 贡献项（经 `ctx.commandUi` 注册）与 composer 的具名 `conversation.input.model` 位都经 `models.catalog` 加载会话的可用目录、通过同一个 `ModelDirectory` 实例提交，因此任一入口所做的切换正是另一个入口接下来显示的。目录加载与选择共享一个代次计数器，旧响应不会覆盖新结果。目录把最近一次提交的选择发布为 `pending`，直到它完成或被连接重置作废；连接重置丢弃所有常驻投影，并在显示前重新拉取 Host 恢复的选择。目录按会话惰性解析，随会话作用域一并 dispose（资源释放）；普通 Session 调用 `session.selectModel`，本地可继续子代理携带子 Session id 调用 `subagents.selectModelByUser`，并读取子代理自身的 `modelSelection` 投影。每份常驻目录都会直接在转发的 `llm/adapters-updated`、`llm/models-updated`、`settings/document-updated` 与凭据更新事件上重拉。

两个入口都订阅 Session control 流上的 `modelSelection` 更新。冷态子代理的选择通过短暂恢复的子级 Agent 记录，因此每个已打开的 Client 都能收到，无需再次请求投影。释放或重连会使待完成的选择失效。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

当仅了解模型界面还不够时，请阅读以下页面。这些页面从浏览器界面逐步深入到命令弹窗外壳与选择约定。

- [ui-commands](../ui-commands/README.zh.md)——`/model` 贡献项注册进的 popupSelect 外壳。
- [ui-conversation](../ui-conversation/README.zh.md)——声明 composer 的 `conversation.input.model` 位。
- [dsh-agent-default-model](../../core/agent-default-model/README.zh.md)——为从未选择的会话提供默认模型的默认模型服务。
- [客户端包映射](../README.zh.md)——相邻的浏览器 UI 包。

-----

<a id="model-experience"></a>
## 模型体验

两个入口提交的模型选择会间接影响模型：Host 会在下一次提示词组装边界为完整的 `ModelSelection` 创建快照，并负责使其对模型生效；运行中的步骤则保留已组装的选择。

#### KV Cache 影响

切换路由可能减少提供方侧后续请求的缓存复用，或使其失效；提示词前缀本身不受影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些限制界定了当前模型选择界面。它们是当前包约束，不是通用模型路由器对比或任务积压。

- **选择需要既有会话**——普通 Session 和本地可继续子代理支持选择；一次性、未知模式和外部子代理保持只读。子代理选择要求拥有可恢复的本地子 Session 的访问权。
- **目录名仅供呈现**——选择与持久化使用提供方／模型／推理强度 id；目录查询或确切模型元数据查询失败的提供方以不可选失败行列出，重新加载前保持原样。
- **不能任意输入推理强度**——composer 仅提供确切模型由适配器公布的推理强度，表现为 chip 与弹窗中的列；适配器没有推理元数据时完全不显示 chip。
- **角标只出现在 composer 模型位**——`/model` 弹窗各行、触发按钮的无障碍名称及其提示仍只显示目录名称。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
