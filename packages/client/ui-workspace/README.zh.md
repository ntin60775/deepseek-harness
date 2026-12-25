---
description: "dsh web client 的共享工作区界面：分组式工作区侧边栏、左侧会话面板、打开的会话标签条、由插槽组合的会话行操作与目录选择。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-workspace

[English](README.md) | 中文

桌面端产品事件使用可选的[产品分析服务](../product-analytics/README.zh.md)；普通 Web 交互不计入。

## 概述

本包组合 web client 的工作区界面：`sidebar.workspaces` 分组浏览器、左侧 `main.sessions` 会话面板、`main.tabs` 打开的会话标签条、主区域 Workspace 选择器，以及合成的“无分组”和“未分组”分组。选择 Workspace 会打开其会话面板，其中包含搜索、新会话、归档切换、行内重命名和始终可见的行操作。打开的会话会以标签卡片出现在每个主面板页面上方，并保持打开直到关闭；会话行操作始终可见，插件可以添加行操作按钮与会话菜单项。待处理交互显示警告点，来源隐藏的会话保持隐藏；添加 Workspace 需要已组合的目录选择器。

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

使用侧边栏把 Workspace 组织成彩色分组并浏览其会话，使用会话面板打开与管理某个空间的会话，使用打开的会话标签条在打开的会话之间切换。使用会话意图主区域中的选择器为新会话选择 Workspace。当选择器有至少两个 Workspace 时，列表上方会出现 **搜索工作区**。用鼠标或键盘打开时会聚焦输入框；触摸设备上轻点输入框即可搜索。每个搜索词都必须匹配显示的名称或目录路径。名称还支持从词首开始的模糊匹配。搜索忽略大小写、字符宽度与变音符号。结果按名称前缀、名称子串、模糊名称、再按路径子串排序。在输入框中按 Enter 选择第一个可用结果。删除搜索文本恢复完整列表。即使输入框中有文本，按 Escape 也会关闭选择器。下次打开时查询为空。列表一次最多显示六行，并滚动显示其余内容。可用时 **添加工作区** 保持在列表下方。同名选择器条目还会显示区分彼此的最短尾部路径，悬停显示完整路径。

### 侧边栏中的分组与 Workspace

侧边栏按存储顺序列出 `workspaceGroups` 中的持久分组，然后是合成的 **无分组** 分组，包含不属于任何分组的已登记 Workspace，最后是 **未分组**，包含不属于任何 Workspace 的可见会话。真实分组头显示颜色、折叠控件、成员数、拖动把手、删除控件和标题；双击标题或选择“重命名”会进行行内编辑。分组可拖动重排，空分组保留到被删除；删除分组会按原有顺序把其中 Workspace 追加到“无分组”末尾。合成分组不能重命名、重排或删除；“无分组”的标题只做折叠。Workspace 卡片显示 Workspace 标题、至少一个可见会话正在运行或等待输入时显示的无数字旋转活动指示器、带数量提示的非归档可见会话数以及“更多”菜单。选择卡片或按 Enter/空格会打开其会话面板，但不选中会话；Workspace 可在分组之间或分组内拖动，并显示插入标记。卡片菜单与右键上下文菜单按访问权限提供移至分组、新分组、新会话、重命名、由 `ui-open-in-app` 贡献的显示目录位置以及删除；选择“新分组”会以客户端生成的临时名称“新分组”或“新分组 N”创建分组并立即打开行内重命名。分区标题提供会话搜索、添加工作区和新分组。添加 Workspace 会运行目录流程，通过 `workspace/create` 登记所选目录，并将其追加到“无分组”末尾。分组命令失败时显示本地化通知，布局保持不变。

### 会话面板

选择 Workspace 卡片或“未分组”标题会在主区域上方打开左侧会话面板，但不选中会话；主会话、激活标签和打开的标签列表保持不变。在窄布局中，侧栏是抽屉；打开面板会关闭该抽屉，使面板保持可见。行仅在其是激活标签时显示为选中，即主会话是打开的标签且不是来源隐藏会话。点击一行会打开或激活该会话的标签；用中键或 `Ctrl`/`Cmd`+点击一行会在后台把该会话的标签打开到打开列表末尾，且不改变主会话或激活标签；搜索结果、新会话和启动恢复使用同一打开路径。面板标题显示空间名称、该空间的非归档可见会话数（归档视图下显示归档会话数）、名称搜索、新会话（“未分组”没有）以及关闭按钮；点击面板外或关闭按钮会隐藏面板。会话按活动优先、每个分区内已置顶优先、再按最近更新时间排序；没有存储标题的行显示本地化的“未命名”。**归档 N** 按钮切换到该空间的已归档会话，**返回会话** 切回；“未分组”有自己独立的已归档会话切换。已归档会话不进入普通列表、打开的会话标签与搜索。会话与 Workspace 重命名均为行内编辑：Enter 或失焦通过 `session/rename` 或 `workspace/rename` 提交，Escape 取消；空值或未改变的值不写入，Host 失败时保留旧标题并显示本地化通知。删除 Workspace 或会话保留现有确认，包括“停止并归档”对话框。新会话通过现有流程打开或复用该空间的空白会话；“未分组”没有新会话按钮。

### 打开的会话标签条

`main.tabs` 插槽始终在主面板上方渲染打开的会话标签条，包括对话、插件页面与任务页面。框架将标签条放在网格第一行的第 `2 / -1` 列，因此标签条从左侧边栏轨道延伸到窗口右边缘，每个右侧面板都从标签条下方开始。无论标签数量多少（包括零个标签），会话条高度均为 60px，上下内边距均为 2px。会话目录进入 `ready` 之前，它显示空白的 60px 表面；就绪后若打开的标签为零，则显示本地化的空态文案（`tab.empty`，英文为 “No open sessions”）。

`uiWorkspace` 拥有有序的打开会话 id 列表，并以 JSON 字符串数组持久化到 `localStorage` 的 `dsh.sessionTabs.v1` 键下；非法结构按空列表读取，且在会话目录与 Workspace 列表都进入 `ready` 之前，自动列表变化既不清空也不重写该列表。两者就绪后，未知、已归档与来源隐藏（`subagent`、`side`、`mission`；`rewind` 保持可见）的 id 会被丢弃，有效标签保持原顺序。主区域显示的可见会话按默认的首次打开顺序获得标签；重复打开会激活其标签而不移动位置，活动状态、`updatedAt`、置顶与阅读状态变化都不会重排标签。拖动卡片主按钮会重排列表：`reorderTabs` 只接受与当前打开列表长度相同且 id 集合相同的顺序，更新列表并立即写入 `dsh.sessionTabs.v1`，即使目录尚未就绪也写入，因此启动对账会保留手动顺序。用中键或 `Ctrl`/`Cmd`+点击会话面板的一行会在后台把该会话的标签追加到末尾，不改变主会话或激活标签；重复打开已打开的会话不会追加。主区域显示来源隐藏的会话时，没有标签处于激活态，其余打开的标签保留。关闭最后一个标签会清除主会话，进入仅在刷新前保持的空态：保存选择为空时的现有启动仍会打开空白会话，并按普通规则为其添加标签。

每张标签卡片尺寸为 220×55px，包含两行与 1.5px 分组颜色边框（“无分组”中的 Workspace 为 `#6e6e76`，“未分组”为 `#8f7f6a`）。第一行放置 10px 状态点与会话标题，标题由 `MarqueeText` 裁剪并使用 `useHoverMarquee`；状态点使用主题警告色表示等待中、业务色表示运行中、成功色表示非激活标签的未读完成、中性空闲色表示空闲，不显示状态胶囊，完整状态文案保留在提示框中（未读完成使用 `status.unread`）。第二行放置所属空间标题（无 Workspace 的会话使用 `group.loose`）与相对更新标签。非激活卡片降低不透明度；激活卡片直接跟随主会话的 `mainView` 保留而不映射祖先行，获得更亮背景、深色主题下的白色标题，以及 55% 分组色与 45% 白色（深色主题）或 45% 黑色（浅色主题）混合的底部线条（`light-dark()`）。

主选择按钮（`data-tab-main`）承载两行文本。关闭按钮（`data-tab-close`、`tab.close`）是独立的控件，位于右上角并只覆盖第一行。非空白卡片还会在右下角渲染独立的操作容器（`data-tab-actions`）覆盖第二行，包含归档、删除与会话菜单 `⋯`；归档需要 `workspace/archiveSession` 访问权限，删除需要 `session/delete` 访问权限并使用危险色，菜单按钮来自 `contextMenu.button`，与卡片的右键菜单共用一个 opener。空白卡片只渲染关闭按钮；没有任何可用操作的卡片不渲染空操作容器。操作容器在静止时隐藏，在悬停或 `:focus-within` 时可见，同时隐藏时间尾部，并给第二行 68px 的尾部内边距，为空间标题留下至少 130px。归档与删除调用与会话面板相同的共享回调与确认，绝不调用 `closeTab`；归档失败时显示 `toast.archiveFailed` 警告并保持标签打开。

点击标签卡片的主按钮会打开其空间与会话，让主区域回到对话，且不打开会话面板。拖动卡片的主按钮会让卡片越过相邻卡片并使用本地变换，在松开时保存新顺序；按下关闭按钮或操作容器不会开始拖动，按 Escape、指针取消、窗口失焦或外部改变打开的标签都会取消拖动且不保存。本地化的关闭按钮（`tab.close`）与鼠标中键只关闭该打开的标签，不归档也不删除会话：关闭激活标签会依次激活右侧邻居、左侧邻居，若没有剩余标签则清除主会话。批量归档或删除会在整批应用后一次性选择邻居。标签条横向滚动并隐藏滚动条，将激活标签滚入可见区域，并支持在标签按钮上使用 ArrowLeft、ArrowRight、Home、End、Enter 与空格键。滚动容器 `.tabs` 通过边缘箭头（`tab.scrollLeft`、`tab.scrollRight`）翻页，箭头只在该方向还有内容时渲染；垂直滚轮会转换为水平滚动；全部标签菜单（`tab.menu`）按当前顺序列出每个打开的标签并激活所选项。固定的右侧块位于滚动容器之外，还包含新会话按钮（`tab.new`），通过共享的新会话路径启动空白会话。

标签切换与关闭使用为全部六个 `ShortcutProfile` 键（包括 `web:linux`）提供默认值的快捷键，用户可在键盘参考中重新分配。`Mod+Alt+1` … `Mod+Alt+9` 激活该位置的打开标签；`Mod+Alt+]` 与 `Mod+Alt+[` 循环切换到下一个和上一个打开标签；`Mod+Alt+Shift+W` 关闭激活的打开标签，但不归档或删除其会话。这些命令在所有配置的页面与可编辑输入区域生效；它们在所有 Web 配置与 Linux 桌面端的终端中放行，Windows 与 macOS 桌面端保持现有绑定优先级。全部标签菜单与前九个打开标签的卡片提示显示来自快捷键目录的实时 `session.tab1` … `session.tab9` 绑定；缺少命令或按键列表为空时不添加提示。

### 搜索

搜索快捷键在聚焦侧边栏搜索框前会展开已折叠的侧边栏。侧边栏搜索在本地匹配会话标题，并在 250 毫秒停顿后通过 `session/search` 向 Host 请求排序后的内容匹配；每个新查询都会中止前一个请求。本地标题匹配按布局顺序排前，仅内容匹配按 Host 顺序排后，重复行采用 Host 摘要，结果最多 20 条，且列表中绝不含空白、已归档或来源隐藏的会话。内容搜索失败时保留标题匹配并显示本地化通知。选择结果会打开其空间与会话；查询非空时，搜索结果替换分组列表。Host 内容搜索需要已挂载的 `session-query` 插件。

### 管理会话

面板中每个非空白会话行的下行始终显示操作条：“更多”菜单触发器、置顶/取消置顶、归档/取消归档与删除，按插槽顺序并遵循 `useSessionAccess`。操作条是 `sidebar.workspaces.session.row.action` 插槽列表，因此客户端插件可以贡献按钮。空白会话不显示操作。打开行会激活其会话；“更多”触发器与右键上下文菜单针对捕获的该行。会话菜单通过共享的 `session` 上下文菜单目标保留置顶/取消置顶、重命名、标记已读/未读、分叉、复制 Session ID、归档/恢复、删除与插件条目。复制 Session ID 直接复制，显示全局 toast，且从不加载历史。分叉遵循现有分叉规则，在 Host 需要时提供迁移通知，并作为普通会话按面板排序放置。安静会话归档不弹确认，并保留其账本位置；有工作在跑会导致 Host 拒绝，“停止并归档”对话框按族列出这些工作——进行中的回合、运行中的子代理、后台任务、定时提醒——并提供停止后归档。删除会永久移除会话日志、账本位置、归档项与置顶；确认框会说出会话名称并在失败时保持打开，有工作在跑时提供“停止并删除”。删除的日志无法恢复，分叉出的子会话、子代理会话与存储附件不会被级联删除。

会话菜单中的**标记为已读 / 标记为未读**会把共享阅读状态保存到 Host；已归档会话视为已读，两者都不提供。未读提醒在 Host 运行期间能跨浏览器刷新保留，并在 Host 重启或插件重载时重置；它与实时活动并列显示，但不意味着任务成功完成。窗口获得焦点会确认自然未读内容。手动未读会保持到主视图切换到该会话或收到显式已读标记，自动确认则始终等待内容到达。同步与生命周期限制见[会话状态](../ui-session-status/README.zh.md)。

会话更新时间使用三级标签颜色，包括已归档行。标题宽于行时静止状态以省略号截断。悬停该行会把标题滚动到远端——例如分叉后递增的标题——并完整显示；离开行后标题回到起点。

键盘参考公开新会话、搜索会话、添加工作区、重命名会话、分叉会话、归档会话、切换已读/未读，以及十二个打开的标签命令（`session.tab1` … `session.tab9`、下一个、上一个与关闭）。桌面端默认使用平台主修饰键，搜索为 Mod+K；Windows 与 macOS Web 使用[快捷键服务的平台默认值](../shortcuts/README.zh.md)；Linux Web 在配置前不绑定这些命令。按钮提示与会话行菜单显示生效的绑定。点击菜单项针对该行；按快捷键针对主会话。桌面端与 Windows/macOS Web 的重命名使用 Mod+Alt+G，把 Mod+Shift+R 留给浏览器刷新。导航抽屉允许这些命令；其他对话框遵循命令的模态限制。重命名要求存在非空白主对话，且没有其他模态遮挡它。其他 Windows 与 macOS 桌面端绑定也能从终端输入与模态对话框执行；其他环境遵循命令的区域与模态限制。搜索与重命名请求属于本包；输入草稿保留在浏览器中。目录选择器在还有一次选择或 Workspace 采用未完成时拒绝再次打开。分叉捕获保留的主视图会话（导航已请求打开其历史），并保留自动迁移。它使用行操作的 Host 操作选择最后一个已完成回合，不加载更早的客户端历史。缺失或空白会话不可用；Host 会拒绝没有已完成回合的源。被拒绝的快捷键分叉保留当前选择，显示本地化通知并可重试；意外失败也保留诊断日志。它的通知共享整帧级 Workspace 通知通道：只保留最新通知，移除浏览区域不会关闭它。

切换已读/未读在桌面端与 Web 的 macOS 上使用 Command+Shift+U，Windows 上使用 Control+Shift+U。Linux 保留为未绑定以便自定义。它针对非空白主对话，要求同步的阅读状态与权限，且不布局在另一个主面板或模态之后。菜单操作针对各自行。成功与过期的阅读变更保持静默；只有写入失败才弹出 toast。

### 待处理交互

会话行渲染运行时实时的 `pendingInteraction` 分类：审批显示 **等待审批**，计划审阅显示 **计划待审**，普通问题显示 **等待回答**。行显示主状态点，以及运行中或待处理交互的紧凑状态胶囊；悬停卡片列出全部状态标签与相对时间。待处理交互优先于运行中与未读提醒。失败回合使用红色提醒；其他已结束回合（包括取消）使用绿色。打开会话或标记已读会清除任一提醒。标记会话未读会保留标题粗细与任何待处理交互点。空闲行没有状态点。前导席位只在行的主状态为空闲时渲染，因此其占用者绝不会出现在行自身状态点旁。已归档行保持该单元格空白：既不显示状态点也不显示席位，其实时状态只出现在悬停卡片。

### 活动定时任务标记

当会话有活动定时任务时，会话行显示时钟标记。它是行 `sidebar.session.row.leading` 席位的占用者，因此只在行的主状态为空闲时渲染，且绝不与行自身状态点并列；已归档行保持该单元格空白，搜索结果没有前导席位也不显示标记。它不是按钮，没有 Tab 停靠点，按下其区域不会打开行。标记自身的读取与活动任务条件的含义属于 [ui-schedule](../ui-schedule/README.zh.md)。

Workspace 卡片与会话行在右键与“更多”按钮之间共享已声明的 `workspace` 与 `session` 上下文菜单目标。重命名进行行内编辑，删除在重新检查 Workspace 存在性与访问权限后打开现有确认对话框；显示目录位置由 [ui-open-in-app](../ui-open-in-app/README.zh.md) 贡献。没有变更权限时，Workspace 菜单仍可提供原生与插件操作。打开它既不改变折叠也不改变会话选择。会话行通过 [ui-context-menu](../ui-context-menu/README.zh.md) 在右键与省略号触发器之间共享操作贡献。捕获的会话保持目标且不改变选择；`sidebar.workspaces.session.menu.item` 仍是组件扩展位置。内置分组为置顶、重命名、分叉；复制 session ID 与可选的显示目录位置；然后是归档，在复制 session ID 与归档前有分隔符。会话标题栏的“更多”菜单在导出操作后也提供“复制 session ID”；两个入口复制同一 id 并显示相同反馈。

-----

`ctx.uiWorkspace.openSession(target)` 同步替换其拥有的 `mainView` 引用，并让主区域回到对话，不等待 `reference.ready`，因此历史加载在选中的会话视图内渲染。目标可以是已知会话 id 或持久化的直接父级子代理地址；显式地址不需要预加载的父级目录。`openWorkspace(id, beforeOpen?, options?)` 只在后续导航没有取代请求时打开 Workspace 空白会话；新会话打开与重新打开 Workspace 相同的空白会话，因此会回到该空白会话未发送的草稿。`forkSession(id, onCreated?, options?)` 创建子会话而不导航或取代待导航请求；`allowMigration` 携带调用方的迁移许可，`atSeq` 选择精确的包含式切点。可选的同步准备回调在保留目标后运行，且只对当前 Workspace 请求运行，因此被取代的请求不会移动输入草稿。导航或所有者释放会抑制迟到的 UI 提交，但不会抑制底层的会话创建。

`mainView` 引用保留 `conversation` 面向。当主视图离开非空白、未归档会话时，导航先把它保留为不带面向的 `recentViews` 引用，使其历史保持加载且返回无需历史请求，同时对话装配在再次显示前停止。正在运行、等待用户或有未读完成的近期视图始终保留且不计入数量；除主视图会话外，最多保留 `recentViewLimit` 个其他近期视图，默认 10。`recentViewLimit` 是插件 Host `Config` 的易变字段，在 `cordis.yml` 行中设置，并通过[客户端模块](../modules/README.zh.md#synced-plugin-configuration)同步到浏览器；修改无需页面刷新即可生效，按新限制释放或保留近期视图，已经释放的会话不会返回。浏览器收到值之前，每个计数的近期视图都保留。超出后先释放最近离开的未置顶近期视图，再释放最近离开的已置顶近期视图；已释放的近期视图只有在主视图再次离开该会话后才会返回。把会话返回到主视图、移除或归档它，或释放插件，都会释放其近期视图。

Workspace 卡片与会话行从浏览器根节点的访问 Hook 推导其可用能力：`useWorkspaceAccess` 控制 Workspace 重命名与面板的新会话操作，`useSessionAccess` 控制会话行的重命名、置顶/取消置顶、归档/取消归档与删除操作。标签卡片的归档与删除控件使用同一组会话访问 Hook。上下文菜单项与分组控件直接检查各自的访问来源，包括 Workspace 删除、Workspace 与分组移动、分叉以及标记已读/未读。被拒绝的动词不渲染，而每个 Host 请求仍具权威性。搜索结果排除已归档会话，因此不提供恢复操作。“未分组”标题没有新会话。启动恢复保留主引用，不改变选中面板也不取消后续导航。归档主会话会移除其打开的标签并激活存活的邻居标签；若没有剩余打开的标签，则释放其主引用并清除主选择。选择失败会保留全局面板可见。

导航与启动恢复从所选会话的 `follow` 获取投影；两者都不会为该系统或其父级单独发出投影刷新，例外是恢复保存的空白会话时会先重新加载该会话的投影，因为列出的值只是缓存提示，在不干净的 Host 退出后可能落后于日志。

新会话、重新打开 Workspace 与显式草稿准备按目录顺序命名第一个符合资格的空白会话。指定预设的请求会跳过列出预设不同的空白会话，因此创建者入口等预设流程不会接管另一个预设的草稿；未指定预设的请求可命名任意符合资格的空白会话，Host 会将其切换到默认预设。复用的空白会话可保留创建时的预设组合。启动恢复命名保存的空白会话。Host 在要求预设下（或未命名预设时的默认预设下）复用命名的空白会话，并在该空白会话已开始、已离开 Workspace 或被另一个写入者占有时创建另一个会话；导航打开返回的会话，不尝试其他空白会话。带草稿选项的 `startSession`、`openWorkspace` 与 `connectWorkspace` 接受 `{ agentPreset }`，供在启动前就知道预设的流程（如创建者入口）使用；连接只在两者请求同一预设时加入对该 Workspace 的最新进行中连接，因此最新请求总能到达 Host。启动恢复传入保存的空白会话日志记录的预设，因此草稿保持该预设；当 Host 报告预设缺失（`agent-preset/not-found`）或激活失败（`agent-preset/invalid`）时，恢复会不带预设再次请求，草稿在 Host 默认预设下继续。其他失败会中止请求：显式新会话或主区域 Workspace 选择会把失败显示为引用 Host 代码与消息的短暂通知（例如无法挂载的预设），或对于不是 Host 拒绝的失败显示失败自身消息；被后续导航或所有者释放取代的请求不显示通知，启动恢复只向控制台报告。已释放的空白会话复用时保留斜杠命令状态。后续导航取消待启动选择，并阻止失败恢复在之后的目录更新时重试。

一旦 Workspace 与会话启动基线都就绪，空安装会调用 `workspaces.initializeDefault` 并创建或复用其空白会话。选中该会话时输入框变为可编辑；不会自动提交消息。后续导航或所有者释放会阻止启动选中其结果。不符合首次使用条件时保留文件夹选择器且不报错。默认 Workspace 创建失败会显示短暂通知引导用户选择工作区，且在下一次启动前不重试。会话创建失败使用普通恢复错误处理。如果会话创建或后续提交失败，已登记的 Workspace 仍然可用。

首次使用目录名及其存储标题是固定的，因此都不跟随读者语言：`workspaces.initializeDefault` 不携带名称，同一安装环境在语言切换间保持一个磁盘路径与一个存储标题。仍携带该自动标题的 Workspace 在本包显示它的所有位置——侧边栏卡片及其悬停卡片、搜索结果元信息、主区域选择器菜单、会话面板标题、打开的会话标签条、行内重命名输入框与删除对话框——都通过控制器的 `workspaceDisplayTitle` 标注为本地化默认名称。行内重命名从显示标题开始，因此确认未更改的自动标题会把本地化默认名称写入存储标题。

本包注入 Client `remoteAccess` 服务，并提供根标准 Hook `useWorkspaceAccess(workspaceId, action)`，回答当前 Peer 是否可以对该 Workspace 资源调用 `action`，以及 `ctx.uiWorkspace.whenAccess(workspaceId, action, callback)`，在该答案成立期间保持回调的副作用安装，语义与 `ctx.remoteAccess.whenAccess` 相同；快照语义属于 [`dsh-api-remote-access`](../../api/remote-access/README.zh.md#client-face)。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

本包是一个组合。`apply` 对其他插件声明的插槽使用 `slots.inject()`：它为每个声明生命周期注册，并在声明插槽恢复后重新注册。浏览器入口把 `WorkspaceGroupsBrowser` 注册到 `sidebar.workspaces`，把 `SessionPanel` 注册到 `main.sessions`，把 `ActiveTabs` 注册到 `main.tabs`，把 `WorkspacePicker` 注册到 `conversation.hero.workspace`，为 `session` 目标注册上下文菜单适配器，并注册本包的 `sidebar.workspaces.session.row.action` 条目。

`SessionPanel` 填充左侧覆盖层，并声明会话行操作列表与三个环境行席位 `sidebar.session.row.leading`、`sidebar.session.row.trailing` 和 `sidebar.session.row.hover`。它们都只接收行的会话身份，占用者用它寻址自己的数据而无需创建会话绑定。会话作用域的席位会激活并保留每个列出的会话。前导席位只在行的主状态为空闲时占用状态单元格，并让已归档行保持空白。尾部席位按升序 `order` 接受时间标签之后、置顶标记之前的非交互图标。空白行省略尾部席位；空席位不增加间距。悬停席位只在行的悬停卡片打开时挂载。

`WorkspaceGroupsBrowser` 从 `ctx.workspaceGroups` 读取布局，从 `ctx.workspaces` 读取 Workspace 行，从 `ctx.sessions` 读取会话目录，并通过 `ctx.workspaceGroups` 调用分组命令。它渲染持久分组、其 Workspace 卡片、“无分组”与“未分组”；分组与卡片拖动调用 `moveGroup` 与 `moveWorkspace`。分组重命名与删除、Workspace 重命名与删除以及目录流程保留现有 Host 命令与访问检查。`SessionPanel` 通过 `workspaceSessionSummaries` 从所选 Workspace 的 `sessionIds` 推导可见行，对“未分组”则从 `orphanSessionSummaries` 推导；它按活动优先、再置顶、再更新时间排序，并在这些行上过滤本地名称搜索。已归档行通过归档集合与对应的归档辅助函数获得，且绝不进入普通列表。`ActiveTabs` 通过 `openTabEntries` 对照会话目录与 Workspace 映射 `uiWorkspace.openTabs`，不按活动状态或更新时间排序，并从 `mainView` 保留状态找出激活标签。

会话行的状态从运行时状态表推导：待处理交互优先，接着是行自身或其后代的运行活动，再是未读完成，最后是空闲。可见普通行从已加载的父级目录中正在运行的直接子代会话显示共享进行中加载标记，绝不从摘要谱系推导。子代活动使用最新 UI 状态，状态未知前回退到会话摘要。侧边栏与面板隐藏 `origin: 'subagent'`、`origin: 'side'` 或 `origin: 'mission'` 的持久摘要；`rewind` 保持可见。主视图显示隐藏来源会话时，面板不选中任何行，因为该会话没有激活标签。

Client 调用方可在 `uiWorkspace.startSession` 的第二个参数中传入 `prompt`、`whenDraftExists` 与 `clearPreviousDraft`。提示是纯文本；结构化草稿在恢复与 Workspace 转移期间内部处理。空草稿采用提示。目标已有文本或附件时，`whenDraftExists: 'keep'`（默认）保留它们，`'replace'` 只用提示替换目标的文本与行内引用（无提示则清空），`'append'` 在现有文本后以新段落追加提示；附件在所有情况下保留。`clearPreviousDraft: true` 仅在省略 `whenDraftExists` 时等同于 `'replace'`。选项值在异步创建前捕获，并在导航提交前应用到精确的保留绑定。被取代的导航不写入内容；被提交阻止的输入拒绝准备并保留先前选择。带或不带选项的调用都会打开上面描述所选的空白会话，因此新会话会回到其未发送的草稿。[ui-conversation](../ui-conversation/README.zh.md) 描述输入所有者的草稿持久化与恢复流程。

### 目录流程孔洞

每个注册声明一个**目录流程子孔洞**（`single` 种类：`conversation.hero.workspace.directoryFlow` / `sidebar.workspaces.directoryFlow`），`workspace.picker` Factory 声明 `workspace.picker.directoryFlow`；已组合的目录选择器包的客户端半边用其选择交互填充这三个孔洞——`-native` 后端的无渲染系统选择器驱动，或 `-browse` 组合下的应用内浏览对话框。扁平的**添加工作区...** 操作只在表面孔洞被占用时渲染；空孔洞意味着该组合没有选择能力。侧边栏“添加工作区”操作保留现有空白会话及其草稿。本包拥有触发器与采用逻辑：占用者每次打开通过孔洞的所有者对话（`open`/`busy`/`onPicked`/`onCancel`/`onError`）报告一个所选路径，所有者通过对象层采用它，只在其列表投影刷新后选择已提交的 Workspace。

### 可复用的 Workspace 选择器

其他插件通过根作用域的 `workspace.picker` Component Factory 渲染主区域的 Workspace 选择器，而不是导入本包的组件。其调用方输入是从 `ui-workspace/client` 导出的类型 `WorkspacePickerInput`，即主区域的所有者属性：`open`、`anchorRef`、`selectedId`、`onPick` 与 `onClose`。调用方拥有锚点控件、打开状态以及选择的含义，并在 `onPick` 中关闭菜单。一次出现会列出已有 Workspace，并在有目录选择器包占用 `workspace.picker.directoryFlow` 时列出**添加工作区...**；后者运行该流程，调用 `workspaces.create({ path })`，把新 Workspace id 传给 `onPick`；采用失败保留在本包的文件夹错误对话框中。定义及其孔洞直接注册在 `apply` 中，因为它们不依赖其他声明，并随本插件离开。

调用方只需要每个已注册组件都会收到的标准 `renderFactorySlot` 属性，以及加载 Factory 声明的仅类型 `ui-workspace/client` 导入；它自己的注册无需为该调用声明任何东西。没有 ui-workspace 时，调用渲染其可选 `fallback`。菜单门户到 document body，并相对 `anchorRef` 定位在 primitives `Modal` 上方，因此一次出现可以渲染在调用方的对话框内。

```tsx
import { useRef, useState } from 'react'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { PropsRenderFactories } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'

function WorkspaceField({ label, renderFactorySlot }: PropsRenderFactories & { label: string }) {
  const anchorRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [workspaceId, setWorkspaceId] = useState<WorkspaceId | undefined>(undefined)
  return (
    <>
      <button ref={anchorRef} type="button" onClick={() => { setOpen(value => !value) }}>{label}</button>
      {renderFactorySlot('workspace.picker', {
        open,
        anchorRef,
        selectedId: workspaceId,
        onPick: (picked) => {
          setOpen(false)
          setWorkspaceId(picked)
        },
        onClose: () => { setOpen(false) },
      })}
    </>
  )
}
```

### 会话行操作

内置会话菜单操作通过 `ctx.contextMenus` 注册结构化贡献：置顶（100）、重命名（200）、已读/未读（250）、分叉（300）、复制 ID（450）、归档（600）与破坏性删除（700）。原生的显示目录位置属于 ui-open-in-app（500）。重命名、已读/未读、分叉与归档关联现有命令 ID 以实时显示快捷键；点击保留捕获的会话并调用现有业务回调。置顶、归档与删除也注册它们的行操作插槽条目。

遗留的 `sidebar.workspaces.session.menu.item` 插槽保留给外部 React 条目。它接收 `sessionId`、`displayTitle` 与用于关闭的 `useMenuOpenState`。遗留条目保持自身顺序，并在归档前一起渲染；其优先级不再替换内置数据操作。新贡献使用[菜单服务](../ui-context-menu/README.zh.md)。内置可见性在菜单打开期间跟踪权限与置顶/归档成员资格；阅读操作同时跟踪提醒与同步就绪状态。对话框与通知保持整帧级覆盖层。

现有通知覆盖层按通知种类派发 `workspace.toast`。键控注册注入本地化显示映射与自己的操作；它们渲染包内的 `workspace.toast.content` Factory，使用一次 Toast 原语呈现所有显示。现有通知状态、显示序列、最新通知替换与关闭保持共享；语言变化不会重启同一通知的计时器。

#### 打包客户端插件

按客户端依赖策略把 `ui-workspace`、`ui-slots`、`ui-renderer`、`client-locale` 与 `ui-primitives` 声明为浏览器/类型开发依赖。仅类型的 `ui-workspace/client` 导入加载本包的 `SlotMap` 声明；没有它，独立编译的插件不知道插槽键。把组件保持在模块作用域，并把可见文案放在贡献包的 locale 命名空间中。

```tsx
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { MenuItemButton } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  InjectFace, LocaleDictOf, PropsLocale, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import { exportSession } from './export-session.ts'

const NS = 'acme.sessionActions'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'acme.sessionActions': 'export'
  }
}

const en: LocaleDictOf<typeof NS> = { export: 'Export {title}' }
const zh: LocaleDictOf<typeof NS> = { export: '导出 {title}' }

interface ExportRowInjected {
  exportSession: (sessionId: SessionId) => void
}

type ExportRowProps =
  PropsRuntime<'sidebar.workspaces.session.menu.item'>
  & PropsLocale<typeof NS>
  & InjectFace<ExportRowInjected>

function ExportRow({ sessionId, displayTitle, useMenuOpenState, exportSession, t }: ExportRowProps) {
  const [, setMenuOpen] = useMenuOpenState()
  return (
    <MenuItemButton separatorBefore onSelect={() => { setMenuOpen(false); exportSession(sessionId) }}>
      {t('export', { title: displayTitle })}
    </MenuItemButton>
  )
}

export const inject = ['slots', 'locale']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'acme-session-actions: dictionaries')

  // Order 500 places the row after the shipped Archive (400); `separatorBefore` opens the plugin group.
  ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
    name: 'sidebar.workspaces.session.menu.item',
    id: 'acme.export-session',
    order: 500,
    locale: NS,
    inject: (): ExportRowInjected => ({ exportSession }),
  }, ExportRow))
}
```

即使所有者通常存在，也必需 `ctx.slots.inject()`：它等待声明，在声明折叠时移除贡献，并在恢复后再次注册。注册的 `inject` 工厂可以闭包访问插件声明的 Cordis 服务；组件只接收投影的数据与回调。行操作按钮以同样方式注册到 `sidebar.workspaces.session.row.action`，并渲染一个图标按钮。

#### 动态客户端包

动态加载的浏览器半边遵循相同的组件契约；它能访问哪些模块取决于其通道。Module Loader 包（`factory(require)`，如真实 Loader/Web fixture）把 `@deepseek-ai/dsh-client-ui-primitives` 作为隐式基线外部模块：通过 loader 的 `require` 解析 `MenuItemButton`，不要把该 primitive 列为运行时依赖或打包另一份副本，只在源码编译需要其类型时声明开发依赖。`cordis-client-runner` 闭包（生成的客户端插槽目录的受众）不能导入任何东西：它用 `React.createElement` 渲染自己的 `role="menuitem"` `<button>`，通过 `styles.insert` 设置样式，并通过相同的 `useMenuOpenState` Hook 关闭菜单，如目录示例所示。

### 视图状态

Workspace 卡片与会话行为 32px 高，共享 16px 前导单元格与 6px 标签间距，尾部内边距 8px。卡片在分组内使用 4px 间距；会话行使用 2px 行间距。内置行操作字形为 14px，操作中心相距 28px，在 24px 目标之间留下 4px。时间标签尾部边距为 -1px。会话插入标记补偿透明侧边框而不移动行内容。会话标题在静止时间戳前留 12px，在标题区域与第一个操作 SVG 框之间留 14px。侧边栏填满固定导航留下的列高，具有稳定的 36px 分区标题；其列表原生滚动，标题保持正常流。浏览器的分区标题带 `data-sidebar-workspace-header`，滚动区域带 `data-groups-scroll`，卡片带 `data-space-id`，分组带 `data-group-id` 或 `data-group-key`，会话面板带 `data-workspace-session-panel`，标签条带 `data-active-strip`，每个标签带 `data-active-tab`。

`WorkspaceView.sessionIds` 提供 Workspace 的会话成员资格，而不是其面板顺序。面板从当前摘要与状态排序，不写入顺序；活动状态、置顶成员资格、更新时间与会话 id 决定行序。打开的会话标签条保持导航服务从 `dsh.sessionTabs.v1` 读取的打开顺序（包括手动重排），不按摘要或布局顺序排序。浏览器仍读写其 `dsh.workspace.view.v5` 记录：旧的分组模式、手动会话顺序与水印不再影响侧边栏或会话列表，而记录的归档筛选标志仍决定归档通知是否提供筛选操作。只有 Host 持久的分组布局定义分组。置顶与归档变更通过 Workspace Controller 写入；置顶与分叉还会更新记录的会话顺序数据，选择卡片或标签绝不写入布局状态。

行动画属于 [AnimatedRows](../ui-primitives/src/client/AnimatedRows.tsx)，在列表成员或顺序变化处使用。它在 React 提交前后测量带键行，并使用原生移动与不透明度动画。动画器没有布局观察器或轮询，也不测量仅内容更新或滚动。

展开时，workspace 浏览器填满固定导航留下的列高，因此短或空的搜索结果绝不会缩短它。工具栏保持正常流在列表区域上方，列表区域是列中唯一的垂直滚动容器，因此行在工具栏底部边缘结束，不会从透明工具栏下穿过。列表支持滚轮、触摸与滚动条拖动的原生滚动，行溢出时滚动条始终保持绘制。打开搜索会聚焦输入框且不滚动。侧边轨道折叠时显示搜索与添加工作区按钮，并在聚焦搜索前展开侧边栏。

### 悬停卡片

Workspace 与会话悬停卡片复制行裁剪的值：激活 Workspace 卡片写入完整目录路径，激活非空白会话卡片写入完整显示标题。临时的空白新会话卡片保持只读，因为其本地化标签是占位符而不是会话内容。会话卡片（包括空白新会话卡片）在标题下显示工作目录，把 POSIX 主目录前缀缩写为 `~`，当 Host 没有目录或目录为空时省略该行。会话卡片还在卡片打开时于相对时间与尾部状态行之间渲染其 `sidebar.session.row.hover` 席位，与行自身状态无关。物理列表中的第一个 Workspace 或会话卡片等待 800ms；显示一个卡片后，移动到同一列表中的另一个 Workspace 或会话会立即替换它。列表与其活动门户卡片构成一个指针交互：进入卡片阅读或复制保持向相邻 Workspace 或会话的立即交接。指针离开两者后，共享停留会在活动卡片通过其现有指针宽限与关闭生命周期关闭时重置，没有单独的分组计时器。离开没有活动卡片的列表会立即重置停留。小操作提示与右侧悬停卡片共存；置顶、归档、删除、Workspace 新会话与搜索结果取消归档提示使用门户保持在卡片上方。悬停操作（包括“更多”）保留卡片；打开“更多”菜单或开始会话拖动会关闭它。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

以下页面覆盖侧边栏宿主、布局框架、主区域表面与选择后端。

- [ui-sidebar](../ui-sidebar/README.zh.md) — 承载 `sidebar.workspaces` 孔洞的侧边栏壳。
- [ui-layout](../ui-layout/README.zh.md) — 声明 `main.tabs` 条与 `main.sessions` 面板席位的框架。
- [ui-conversation](../ui-conversation/README.zh.md) — 承载会话意图主区域选择器孔洞的聊天表面。
- [directory-picker-native](../../host/directory-picker-native/README.zh.md) — 填充目录流程孔洞的系统选择器后端。
- [Workspace Controller](../../api/workspace-controller/README.zh.md) — 拥有 Workspace、成员资格、分组布局与 workspaceGroups 流的 Host 变更与框架无关的 Client 投影。

-----

`workspace/archive-notice` 是客户端 waterfall，为现有归档通知提供本地化后续文本与语气。`workspace/archive-followup-failed` 在已准入的后台操作失败后替换该通知，`workspace/archive-followup-settled` 在宣布的后续工作结束但没有行动时恢复普通通知；两者都保留撤销。归档所有会话只显示数量，然后发出携带归档 id 的 `workspace/sessions-archived`；监听器通过 `workspace/archive-followup-failed` 报告逐会话后续失败。

<a id="model-experience"></a>
## 模型体验

无，因为本包是浏览器端 UI 插件层，不注册任何模型可见内容。

#### KV Cache 影响

无；本包既不装配也不发送提供商请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些限制覆盖搜索、导航、归档、分叉放置与文件夹选择。

- **没有模糊内容搜索或事件深链** — 内容后端使用字面 token/短语匹配，选择结果会打开会话而不是匹配事件。
- **新会话可能短暂出现在“未分组”** — Host 在 Workspace 成员关系变更前就宣布它在 Workspace 中创建的会话，两个流以任意顺序到达 Client，因此分叉或新会话可能先在“未分组”显示，直到成员关系到达。
- **删除不级联，也无法关闭未跟踪的 Agent** — 永久删除移除一个会话的日志与注册表条目，但不移除其分叉子会话、子代理会话或内容寻址附件；不是由会话控制器创建或恢复的活 Agent 必须在删除前关闭。
- **待处理用户交互不聚合到折叠分组** — 折叠分组内的等待行不会点亮分组头指示器，只有展开该分组后才可见。
- **本地文件夹选择依赖本机 Host 载体** — 在 `-native` 组合下，进程内或远程浏览器部署无法打开本地操作系统对话框；远程可用的选择是 `-browse` 组合的应用内流程。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
