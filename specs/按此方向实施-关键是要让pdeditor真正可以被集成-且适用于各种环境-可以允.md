# SPEC: pdeditor 通用嵌入契约与 pi-toolkits 多行输入接入

## Context

`ask-spec`、`ask-talk`、`ask-uat` 的浏览器页面目前都直接使用原生 `<textarea>`。目标是在这些多行输入框里启用 `@andares/pdeditor`，同时保留宿主已有的外观、布局和保存/提交工作流。

pi-toolkits 中有四类输入面：spec 的全局与段落批注共用 `NoteEditor`，talk 有段落批注，talk 底栏有带聚焦展开/失焦收缩的 `Composer`，UAT 有 72–180px 自动增高的打回备注。它们不是同一种尺寸模型，不能用同一个固定高度样式笼统替换。

对 `pdeditor@0.5.0` 的源码检查和真实 Chromium 探针已经发现：同值受控回写会移动光标并重置撤销历史，固定高度下短内容不能填满输入区，手动拖拽只增大宿主而不增大内部输入区，超过 `max-height` 后删短内容不会自动收回，PD Enter 插件可以绕过 `maxlength`，custom element 也不能传工厂的 `styles.padding`。

因此本工作先修通用组件，再做宿主 bridge。不能通过在三个页面里复制隐藏 sizer、直接操作 shadow 内部结构或堆叠 `!important` 来规避库缺陷。

## Goal

让 `pdeditor` 成为可预测、可验证、可嵌入现有界面的多行文本组件：宿主可以用很薄的框架 bridge 接入，保留原有输入框的 chrome、字体度量、占位符、焦点态、手动/自动伸缩和提交流程，同时获得完整 PD 高亮与编辑行为。

pi-toolkits 的 spec、talk、UAT 四类输入面全部切换到该组件；除 PD token 高亮本身外，用户不应看到界面样式变化，现有数据协议和服务器行为保持不变。

## Scope

### In

- 修 `pdeditor` 的 headless core、custom element 和现有 React 包装中与受控值、布局、样式传递、编辑限制有关的契约。
- 提供可重复的三引擎浏览器测试，覆盖真实几何、滚动、伸缩和键盘交互；jsdom 只继续负责非几何逻辑。
- 在 pi-toolkits 内实现一个无视觉的 Solid bridge，并接入 spec、talk、UAT 的全部多行文本输入。
- 保留并验证 PD 高亮、Enter 列表续行/缩进保留、Tab/Shift+Tab 缩进、Escape 释放下一次 Tab、undo/redo。
- 更新两仓文档、demo、测试、构建产物和变更记录。

### Not in

- 不新增官方 Solid、Vue、Svelte 等框架包；这些环境由宿主依照同一契约实现自己的 bridge。
- 不增加工具栏、格式化按钮、语言切换器、行号或任何新的可见 UI。
- 不做 PD→JSON 转换，不修改批注/备注的消息格式、API、账本或服务器路由。
- 不修改 PD 语法、parser、foundation，也不接入单行的 radio/checkbox 等控件。
- 不支持 IE，不把 jsdom 的几何结果当作浏览器兼容证据。
- 不在本轮建设 CI 的三浏览器基础设施；提供本地可重复的三引擎测试命令，并作为本次验收硬闸。
- agent 不执行 push 或正式发布；两仓的提交、推送和发布仍按各自权限边界执行。

## Decisions

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 通用化停在 core + custom element + 现有 React 包装；Solid bridge 放在 pi-toolkits | 框架适配保持薄层，不为每个宿主扩张官方包和 peer 依赖 |
| D2 | 四个输入面全部启用完整 PD 编辑行为 | 崔总已确认；Tab/Shift+Tab 缩进与 Escape 释放属于预期变化，不再按“纯高亮”处理 |
| D3 | 现有 Cmd/Ctrl+Enter、保存、禁用、关闭和提交流程继续由宿主拥有 | PD 编辑行为不能抢走宿主快捷键或改变交付语义 |
| D4 | 视觉回归以原界面为基线；只有 PD token 的颜色变化是预期结果 | 高亮是功能，其余 chrome、几何和状态样式不是可自由改写的区域 |
| D5 | `pdeditor` 在 Chromium、Firefox、WebKit 做真实几何/交互测试；pi-toolkits 页面至少做 Chromium 端到端回归 | 崔总已确认三引擎验收范围，同时避免把宿主页面矩阵无边界扩大 |
| D6 | pi-toolkits 只使用 `@andares/pdeditor/element` 的 pd-only 能力，不引入 Prism | 只需要 PD；避免无关体积和第二套高亮器 |
| D7 | 输入值始终是原始字符串，外部不同值写入保持程序化 setValue 语义，同值回写必须 no-op | 兼顾受控框架、光标/undo 稳定性和已有程序化重置语义 |
| D8 | 最终依赖指向已发布的 `pdeditor` 独立 editor 版本；本地 pack 只可用于联调 | 防止把 `file:`、`link:` 或 workspace 路径意外提交给使用方 |
| D9 | 随实现同步更新既有 demo、README 与集成 skill，而不是另写一套互不一致的接入说明 | 现有 README/skill 已是集成入口，必须在发布前修正其中过度承诺的契约 |

## Approach

### 1. 统一值写入与受控语义

在 core 内收敛值规范化、长度限制、选区校正和历史处理，避免普通输入、PD 插件、`setValue`、`update({value})`、`insertText` 各自实现一套边界规则。原生 `maxlength` 只是辅助，不能作为正确性的唯一来源。

custom element 的 `value` property setter 和 `value` attribute 更新先比较规范化后的当前 DOM 值；同值只同步元素/表单状态，不调用核心写值。这样 Solid 的 signal 回显、React 的受控回显以及其他框架的同类写法都不会逐键把光标移到末尾或清空 undo。

核心显式 `setValue(v)` 仍默认重置历史，外部真正不同的值也仍按程序化回填处理。元素 `setValue` 增加 `{resetHistory}` 可选参数透传，与现有 core 和集成文档保持一致。

`maxlength` 在所有编辑路径生效，包括 Enter 自动续行、Tab/Shift+Tab、多行选区、粘贴、undo/redo 和程序化写入。达到上限且编辑没有产生值变化时，事件仍按预期阻止默认动作，但不制造空历史或多余回调。

### 2. 修复 auto-grow、确定高度和内滚的状态切换

保留现有 in-flow `pre` 负责内容高度的 overlay 架构，不引入第二份隐藏文本 sizer。布局仍分 auto-grow 与内部滚动两种状态，但状态切换必须同时响应宿主尺寸变化和内容长度变化。

内容 render 后通过 rAF 合并安排布局刷新，即使 `ResizeObserver` 存在也不能跳过。这样从内滚状态删短内容时，即使宿主/root 的像素尺寸没变，也能退出内滚并恢复内容高度；同步强制测高不进入每键热路径。

宿主有确定高度时，root 和内部 textarea 必须填满可用区域，短内容不能只留下第一行可点击。优先采用已用 Chromium 探针验证过的 root `min-height:100%` 方向，并在三引擎确认它不妨碍 auto-grow、max-height 和手动 resize。

core 与元素公开同步 `refreshLayout()` 和 `getContentHeight()`。`getContentHeight()` 返回包含编辑器内部 padding、排除宿主 border 的内容高度；bridge 在宿主切到 `height:auto` 后先刷新再读取，从而复用原 textarea 的测高算法，而不是直接读取内滚状态下被高度下限污染的 `pre.scrollHeight`。

### 3. 让样式传递跨入口一致且不穿透 shadow 做 Hack

给 custom element 增加 `styles` property，并在初始化和后续更新中传给 core；React 包装也转发该 property。`styles.padding` 由 core 同步应用于 highlight/input/placeholder，宿主不能把 padding 同时写在外层而造成双份几何。

新增 `--pd-placeholder-color`，与现有 `--pd-placeholder-opacity` 一起控制占位符。pi-toolkits 显式恢复原生输入框当前的 placeholder 色彩口径，不使用“继承正文色 + 默认 0.5 透明度”的近似结果。

工厂专属的 `historyLimit`、`historyDebounce`、`highlightThreshold` 等选项在本轮不强行变成可响应式 element 属性。README 和 skill 改为明确列出 core/element/React 的支持矩阵，删除“所有选项在工厂与元素 property 中同义”的过度承诺；本次宿主需要的 `styles` 必须真实可用。

### 4. 保留完整 PD 编辑，同时让宿主拥有命令键

core 继续提供 Enter 续行、缩进保留、Tab/Shift+Tab 和 undo/redo。pi-toolkits 使用默认 `tabBehavior="indent"`，并保留 Escape 后下一次 Tab 移焦的逃生通道；这是已确认的编辑行为变化。

宿主通过 composed `keydown` 处理 Cmd/Ctrl+Enter。PD 插件不得处理带宿主修饰键的 Enter；真实浏览器测试必须证明该键仍只执行保存/提交且不额外换行。

pi-toolkits 显式启用 `spellcheck="true"`，保持原输入面能力。中文 IME 期间允许 core 延迟 `pd-input`，但保存、Continue 和提交快捷键必须读取元素当前值，确保组合中的最新文本不会因 signal 尚未回显而丢失。

### 5. 在 pi-toolkits 只增加一个无视觉 Solid bridge

新增 `PdTextarea`，集中负责元素注册、Solid JSX 类型、受控值、事件桥接、禁用/只读/ARIA、focus/blur、命令式测高和销毁。它不渲染边框、背景、按钮或其他 chrome。

spec 继续复用 `NoteEditor`，talk 继续复用现有块编辑区，底栏继续复用 `Composer`，UAT 保留现有打回面板和 `resizeField` 算法。四处只替换底层文本控件，不平行再造批注或提交组件。

原 textarea 的 border、radius、background、width、height 和 resize 移到 host；字体、字号、行高与 padding 精确传递。关闭 pdeditor 自己的默认焦点 outline，宿主的 `:focus-within` 继续使用既有 box-shadow。

token 配色使用 pdeditor 基于 `currentColor` 的中性派生默认值，不为 spec/talk/UAT 新增三套品牌高亮主题。视觉验收分别比较高亮区域与非高亮区域，避免把预期 token 色差误判为布局漂移。

### 6. 用真实浏览器形成长期回归，而不是只靠 jsdom 和一次目检

promptdown 增加基于 Playwright 的 `test:browser`，复用并扩展 demo 的真实几何自检，再补必要的真实键盘交互。Chromium、Firefox、WebKit 是三个独立 project；缺少浏览器二进制时命令必须明确失败并给出安装命令，不能静默跳过。

pi-toolkits 增加 Chromium 浏览器回归，使用构建后的真实 assets 和 mock API，分别覆盖 spec、talk、UAT。几何断言、截图和实际 mouse/pointer/keyboard 共同作为证据，不能只断言“custom element 存在”。

## Data & contracts

### 值与命令契约

| 能力 | core | custom element | React/宿主 bridge |
| --- | --- | --- | --- |
| 原始字符串值 | LF 归一化；所有写入统一限制 | `value` property；同值 no-op | 受控回显不得移动光标或重置 undo |
| 程序化设置 | `setValue(v, {resetHistory})` 保留现有默认 | 同名方法透传 options | 外部不同值写入；保存边界读取当前元素值 |
| 用户值通知 | `onValueChange` | 现有 `pd-input` | React `onValueChange` / Solid 事件适配 |
| 布局刷新 | `refreshLayout()` | 同名透传 | 宿主 resize 算法显式调用 |
| 内容测高 | `getContentHeight()` | 同名透传 | 含内部 padding，不含宿主 border |

### 样式与编辑契约

| 契约 | 本次定义 |
| --- | --- |
| `styles` | element property 与 React prop 可用；core 统一应用排版和 padding；不要求字符串 attribute |
| `--pd-placeholder-color` | 新增；与 placeholder opacity 独立，默认仍继承现有行为 |
| `tabBehavior` | 库默认 `indent` 不变；pi-toolkits 使用完整 PD 行为，Escape 释放下一次 Tab |
| 宿主命令键 | Cmd/Ctrl+Enter 不进入 PD Enter 续行插件，由宿主保存/提交 |
| 数据边界 | API 和存储只收到原始字符串，不包含高亮 HTML、selection 或布局状态 |

### 尺寸验收基线

| 输入面 | 保留的基线 |
| --- | --- |
| spec 批注 | `min-height:62px`、`resize:vertical`、13px/1.5、padding 10px 12px |
| talk 批注 | `min-height:84px`、`resize:vertical`、13px/1.55、padding 12px 14px、Cmd/Ctrl+Enter 保存 |
| talk Composer | 静态约 35px；聚焦最高 `min(40vh,220px)`；失焦一行；收缩延迟到 pointerup；Cmd/Ctrl+Enter 提交 |
| UAT 打回备注 | 72px 起、180px 封顶后内滚、2000 字、500ms 防抖、blur/Hide/Close/Continue flush |

## Files

### promptdown

| 文件 | 改动责任 |
| --- | --- |
| `packages/editor/src/core.ts` | 统一值写入边界；修布局状态切换；公开刷新/测高；placeholder 色变量 |
| `packages/editor/src/element.ts` | 同值 no-op；styles 与 setValue options；布局方法透传；类型完善 |
| `packages/editor/src/react.ts` | 转发 styles，复用元素同值契约，不重写现有受控包装 |
| `packages/editor/src/plugins.ts` | 仅在 core 无法独立收口时配合 PD 编辑的长度/选区边界，不新增键位 |
| `packages/editor/test/{editor,element,react,plugins}.test.ts` | 非几何单元回归：同值、undo、IME、maxlength、options 透传 |
| `packages/editor/demo/app.ts` / `demo/index.html` | 扩展现有真实浏览器自检，不改变 demo 产品 UI 结构 |
| `packages/editor/playwright.config.ts` | **新增** Chromium/Firefox/WebKit 三引擎配置 |
| `packages/editor/test/browser/embedding.spec.ts` | **新增** 真实几何、resize、滚动和键盘测试 |
| `packages/editor/package.json` | Playwright 开发依赖与 `test:browser` 脚本 |
| `packages/editor/README.md` / `skill/pdeditor/SKILL.md` | 修正 Solid 示例、选项支持矩阵、布局与 placeholder 契约 |
| `packages/editor/CHANGELOG.dev.md` | 记录 editor 独立版本线的用户可见修复 |
| `packages/editor/demo-dist/index.html` | editor/demo 改动后重新构建的本地 demo 产物，不入库 |

### pi-toolkits

| 文件 | 改动责任 |
| --- | --- |
| `ui/package.json` | 引入发布版 `@andares/pdeditor` 与浏览器测试开发依赖/脚本 |
| `ui/src/PdTextarea.tsx` | **新增** 无视觉 Solid bridge；这是本轮唯一新增组件，其余输入组件全部复用 |
| `ui/src/SpecView.tsx` | `NoteEditor` 内替换底层 textarea，保留 verdict/save/cancel |
| `ui/src/TalkPage.tsx` | 块批注接入 bridge，保留编辑状态和 Cmd/Ctrl+Enter |
| `ui/src/shared.tsx` | `Composer` 保留现有状态机与 pointer 时序，改用 bridge 测高 |
| `ui/uat/App.tsx` | 打回备注接入 bridge，保留长度、自动保存和 72–180px 算法 |
| `ui/src/styles.css` / `ui/uat/styles.css` | 原样式等价迁移到 host/focus-within，设置内部排版变量 |
| `ui/playwright.config.ts` / `ui/tests/multiline-pd.spec.ts` | **新增** 三页面的 Chromium 几何、交互与请求回归 |
| `src/features/review-page/assets/` / `src/features/uat/assets/` | 重新构建的发布资产 |
| `README.md` / `README.zh-CN.md` | 说明三个页面的多行输入具备 PD 高亮和编辑键行为 |
| `CHANGELOG.md` | 在 `## Unreleased` 写入用户可见变更，与实现同提交 |
| `AGENTS.md` | 更新相关 feature 的现行契约和已验证结论 |

两仓各自按 agent-framework 写实施记录；pi-toolkits 完成后调用 `record_change`。不修改任何 spec/talk/UAT server、feedback、ledger 或数据文件。

## Milestones

### M1 — 值、编辑与跨入口契约

完成统一值写入、同值 no-op、maxlength、styles 透传、placeholder 变量和公开类型；补 core/element/React/plugins 单元测试并更新集成文档。

验收：中间光标输入与同值回显不移动光标，undo/redo 连续可用，IME 不丢值，2000 字边界对 Enter/Tab/粘贴一致，promptdown 非几何测试和类型检查全绿。

### M2 — 通用布局与三引擎证明

完成 auto-grow/内滚切换、确定高度填满、refresh/measure API 和 demo/browser 回归；重建 demo，形成可复现的三引擎报告。

验收：Chromium、Firefox、WebKit 全部通过空值、短内容、长内容、删短、max-height、固定高度、手动 resize、滚动对齐和真实键盘用例；没有 skip 充当通过。

M2 到 M3 之间由崔总按 promptdown 的独立 editor 发布流程发布新版本。agent 可以准备本地提交和 `--prepare-only`，但不 push、不运行正式发布命令；pi-toolkits 最终 lockfile 不得指向本地路径。

### M3 — Solid bridge 与 spec/talk 接入

接入发布版依赖，完成 `PdTextarea`、spec `NoteEditor`、talk 块批注和 `Composer`，迁移样式并加入对应 Chromium 回归。

验收：spec/talk 的手动 resize、滚动、高亮、焦点、placeholder、保存/取消、Composer 单行/展开/收缩、延迟收缩和 Cmd/Ctrl+Enter 全部通过；Continue 仍只提交一次。

### M4 — UAT、全量门禁与交付记录

完成 UAT 输入接入、长度/保存回归、三页面构建资产、README/CHANGELOG/AGENTS 与两仓实施记录。

验收：下述所有命令与浏览器矩阵通过，UAT 的 72–180px、2000 字、防抖/blur/Hide/Close/Continue flush 不变；最终 diff 不含 server/schema 改动或本地依赖路径。

## Verification

### 自动门禁

promptdown 按仓库固定顺序执行：

```bash
pnpm build:all && pnpm typecheck:all && pnpm test:all
pnpm --filter @andares/pdeditor build:demo
pnpm --filter @andares/pdeditor test:browser
```

pi-toolkits 执行：

```bash
pnpm ui:typecheck
pnpm ui:build
pnpm ui:test:browser
pnpm typecheck
pnpm test
pnpm ui:check
pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'
```

`ui:test:browser` 必须先构建当前 assets，再启动静态页面和 mock API。`ui:check` 的 git-clean 断言在构建资产随本轮提交后执行；真实 pi 冒烟必须返回 `OK` 且无 Extension 警告。本轮没有宿主 API 变化，不以 `check:compat` 替代浏览器测试，也不要求额外重跑宿主矩阵。

### 几何与交互矩阵

| 用例 | 必过结果 |
| --- | --- |
| 空值与 placeholder | 高度、padding、颜色、透明度、焦点环与改造前基线一致 |
| spec/talk 手动拖拽 | host、root、textarea 同步增高；高亮与光标仍逐字对齐 |
| 固定/ capped 高度删短 | 内容缩短后按规则收回；没有卡在上一次高度 |
| 超长内容内滚 | textarea 与 highlight 的 scrollTop/scrollLeft 同步，无滚动条宽度错位 |
| Composer 失焦点击 Continue | 多行草稿在 pointerup 后才收缩，第一次点击就发出且只发出一次提交 |
| 完整 PD 编辑 | Enter 续行、Tab/Shift+Tab、Escape 后 Tab、undo/redo 均正常 |
| 宿主快捷键 | talk 块批注 Cmd/Ctrl+Enter 只保存，Composer 只提交，不多插入换行 |
| 中文 IME | 组合期显示正常，保存/Continue 不丢组合中的最新文本 |
| UAT 长度与保存 | 1999/2000/超限输入一致，计数准确，防抖与所有 flush 路径不丢草稿 |
| 外部状态刷新 | 不同值回填可更新，同值回显不打断输入；旧编辑器状态不泄漏到新快照 |

### 视觉证据

改造前先在同一数据、viewport、字体环境下保存四类输入面的基线截图和 computed geometry。改造后使用相同条件对比；截图 diff 只允许 PD token 颜色造成的内容差异，不允许 border、radius、间距、焦点态、按钮位置或伸缩轨迹变化。

至少记录宽屏与 700px 单列布局、reduced-motion、多行滚动和 disabled 状态。pi-toolkits 的三页面验收以 Chromium 为硬闸，库级几何矩阵则必须同时有 Firefox 与 WebKit 证据。

## Risks

| 风险 | 缓解 |
| --- | --- |
| overlay 在不同引擎的字体、滚动条或 resize 几何不同 | 三引擎真实测试作为硬闸；token 只改颜色；不以 jsdom 或单一 Chromium 结果推断其他引擎 |
| 受控回显、IME、undo 和 maxlength 相互破坏 | 统一值写入路径；同值 no-op；保存边界读取当前元素值；覆盖中间光标、组合输入与所有编辑入口 |
| 两仓版本顺序导致本地可用、发布不可复现 | 本地 pack 只联调；先由崔总发布 editor，再让 pi-toolkits 的 package/lockfile 指向发布版并跑全量门禁 |

## Open questions

无。通用化边界、完整 PD 编辑行为、三引擎验收范围和两仓发布权限均已确定。
