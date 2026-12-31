# SPEC: ask-uat 逐项打回即时派发（主进程后台 subagent 执行）

> 状态：**已实现**（2026-12-31，含第三方复核修正）。设计稿：`design/ask-uat.ptr`（更新后的 `dec-page` 板 + 新增 `sendback-page` 板，validate 0 error）。

## Context

`/ask-uat` 现在的打回是批量的：页面把所有打回备注攒在账本里，底部 `Continue` 一次性打包成一条消息交给 agent，然后关页退出 `/ask-uat`。验收量大的时候，操作员想挂在页面上逐条验收：打回一条就立刻让原 pi 会话去改，页面不关，继续验收下一条。

同时存在两个会话侧问题：主 agent 可能正在运行（甚至正在等一个 subagent），新打回必须还能送达；即使送达了，主 agent 也很可能自己动手改代码，或者在主进程里阻塞等待 subagent，导致下一条打回无法及时处理。需要显式要求主 agent 把每条打回交给一个后台 subagent 开发，并在工具层拦住会阻塞主进程的等待方式。

已核实的宿主事实（pi 1.12.0 + pi-subagents 0.91.0）：

- `pi.sendUserMessage(content, { deliverAs: "steer" })` 在会话空闲时直接启动一轮；在流式运行中则排队为 steering，按宿主文档「当前 assistant turn 的工具调用全部结束后、下一次 LLM 调用前」注入。`followUp` 则要等当前回合没有更多工具调用/steering 时才投递，更慢。
- pi-subagents 的 `subagent` 工具默认就是后台运行（省略 `async` 即后台，完成会唤醒会话）；`async: false` 才会前台阻塞。`subagent_wait` 工具当前只对 `event.source !== "extension"` 的输入中止等待——扩展发来的 `sendUserMessage` 不会打断它，所以不能依赖消息本身唤醒一个正在 `subagent_wait` 的主进程。

## Goal

操作员在页面上对单条验收项填完备注点 `Send back`，这一条就立刻以独立消息投递给原 pi 会话；主进程无论空闲还是运行中都能收到，并被要求为每一条打回启动一个后台 subagent 去开发；页面保持打开，操作员继续验收其余项，后续打回继续逐条投递、各自开 subagent；子代理完成后主进程自动 `record_change` 并把新证据挂回原打回项，等操作员复验。

## Scope

- 改动 `ui/uat` 页面与 `src/features/uat` 服务端：逐项即时打回、草稿态与已交付态、底部批量 `Continue` 替换为 agent 状态；对照设计稿 `design/ask-uat.ptr` 的 `dec-page` 与 `sendback-page`。
- 新增单条打回消息构造与派发：主进程回调显式要求后台 subagent；更新 UAT 系统提示横幅。
- 在共享 gate bus 上增加 UAT 守卫：/ask-uat 激活期间硬拦会阻塞主进程的 subagent 调用（`subagent_wait`、`async: false` 的前台启动）。
- 子代理完成后的收尾指令：主进程 `record_change` + `uat_item op="link"` 挂回原项，不自动勾通过。
- 页面语言表 EN / CN、README / README.zh-CN / AGENTS.md / CHANGELOG、init 的 `uat-readme` 模板与本仓 `.agents/uat/README.md` 同步。

**不在 scope 内：**

- 不改 `pi-subagents` 本身，也不把它加成本仓依赖；它是运行环境里的可选扩展，缺失时降级。
- 不阻止主进程直接使用 `write` / `edit`（已确认只做「提示 + 硬拦阻塞等待」这一层）。
- 不自动创建 git worktree，不串行化子代理；多个打回可以并行改同一工作区（已确认）。
- 不改账本版本 `v: 1`、相位机制、端口池、`/ask-uat --clean` / `legacy` / `summary` / `--lang` 语义。
- 不自动替操作员勾选通过任何打回项；复验仍由人点。
- 不改 tick / unreject / 记录聚类（clustering）语义。

## Decisions

- **D1**：逐项即时打回。编辑框里的主按钮 `Send back` 保存备注并立即只交付当前这一条；页面不关闭、不退出 `/ask-uat`。批量 `Continue` 与 `Send feedback & continue` 移除。
- **D2**：消息投递统一用 `pi.sendUserMessage(message, { deliverAs: "steer" })`。空闲时宿主直接起新一轮；运行中按 steering 排队，在最近一次工具调用结束后注入。
- **D3**：主进程只做协调。每条打回消息要求主进程调用后台 `subagent`（默认后台，不传 `async: false`），启动后结束回合，保持主进程可接收下一条打回；不得在主会话直接实现修复。
- **D4**：硬拦阻塞等待。`/ask-uat` 相位激活期间，通过共享 gate bus 拦 `subagent_wait`，以及 `subagent` / `subagent_workflow` 的 `async: false` 调用；不拦 `write` / `edit`，不拦后台 `subagent`。
- **D5**：子代理并行、同一工作区。每条打回对应一个自己的后台 subagent，不等前一个；不做 worktree 隔离。
- **D6**：完成后自动收尾。后台 subagent 完成唤醒主进程后，主进程用 `record_change` 记录改动，再用 `uat_item op="link"` 把新记录挂回原打回项；不勾通过、不重建验收项。若页面已关（`uat_item` 不可用）只记 `record_change` 并说明。
- **D7**：页面形态以设计稿为准：编辑器主按钮 `Send back`（红底 send 图标）＋ 次要 `Hide note`（存草稿不发）＋ `Undo rejection`；已打回项分行显示草稿态（amber，未交付，行内带 `Send back`）与已交付态（绿色 `Delivered` 徽标、「sent back … · delivered to agent」）；底部移除批量按钮，改为提示 + Agent 状态卡。
- **D8**：账本不改格式。逐条交付复用 `send` 事件，写 `items: [itemId]`；`deliveredAt` 仍由最新一条覆盖该 item 的 `send` 派生；新 `reject` 清掉 `deliveredAt`（编辑备注后需重新发送）；旧的多项 `send` 事件照常派生。
- **D9**：服务端 `/api/send` 允许在 agent 运行中调用（不像旧的 Continue / exit 检查 busy）；`/api/continue` 与 `onContinue` 移除；`/api/exit` 保留且仍受 busy / closing 守卫；`/api/reject` 继续作为存草稿接口。
- **D10**：`pi-subagents` 是软依赖。派发时检查 `pi.getAllTools()` 是否有 `subagent`；没有时消息改为指示主进程直接修复并说明原因，不阻断打回交付。

## Approach

### 1. 服务端与账本

`server.ts` 新增 `POST /api/send`，请求体 `{ item, note }`：校验 item 存在、note 为字符串且去空白后非空、长度 ≤ `MAX_REJECT_NOTE`、不在 closing 状态；不检查 `isBusy`。处理顺序：先追加一条 `reject` 事件（保存备注并清空派生出的 `deliveredAt`），刷新快照取出最新 item；调用 `options.onSend(item)`；成功后追加 `send` 事件 `{ type: "send", items: [item.id] }` 并广播 state；返回 `{ ok: true, state }`。`onSend` 同步抛错时返回 500 `could-not-send`，不写 `send` 事件，备注已作为草稿保留，页面停留在编辑器可重试。

`/api/reject` 语义收窄为「保存草稿（不交付）」；`/api/continue` 路由与 `onContinue` 选项删除。`buildUatPayload` 增加 `agentBusy: boolean`（来自现有的 `isBusy` 回调，未提供时 false）；server 的 ledger watcher signature 也包含这个布尔值，所以主进程开始/结束运行时通过 SSE 推送 `state`，页面状态卡能更新。`/api/exit` 协议不变。

### 2. 单条消息与回调

`feedback.ts` 把批量 `buildUatFeedback` 换成单条 `buildUatSendBack(item, { subagentAvailable })`（名字可变，职责固定）：块内容保留 title、records（最多 3 个 + `+N more`）、可选 spec、原样多行 note（首行 `- note:`、续行缩进两空格），并新增 `- item: <id>` 供后续关联。

消息正文与系统横幅都写明协作契约：

```text
## UAT send-back — <title>
- item: <id>
- records: ...
- spec: ...
- note: ...

Delegate this rework to a background subagent; do not implement it in the main session.
- Call subagent once with agent "worker" (and the task above). Do not pass async: false and do not call subagent_wait.
- After launching, end your turn so the main session stays free for the next send-back.
- Each send-back is a separate work order: launch a new subagent for it; do not merge items.
- When the subagent completes and wakes you: record the change with record_change, then link that record to this item with uat_item op="link". Tell the operator to re-verify the item on the acceptance page. Do not tick the item and do not create a new item for it.
- If uat_item is not active (the page was closed), only record the change and mention the link was skipped.
```

`subagentAvailable === false` 时把第一条委派请求替换为「本会话没有 `subagent` 工具，请直接着手修复并在回复里说明」，其余收尾指令不变。`prompt.ts` 的 `UAT_MODE_BANNER` 追加同样的委派规则：每收到一条 `__UAT send-back__` 就启动后台 subagent、不要 `async:false` / `subagent_wait`、完成后 `record_change` + link；提示词中不写语言指令。

`index.ts` 的 `onSend` 在闭包里执行 `pi.sendUserMessage(message, { deliverAs: "steer" })`（不 await，宿主 wrapper 返回 void，异步错误由宿主报为 extension error）。`registerUat` 签名改为接收共享 `gates`（与 `registerSpec` 一致：`registerUat(pi, gates, options)`），`src/index.ts` 传入既有 `gates`。

### 3. 硬拦阻塞等待

在 UAT 的 `gates.register` 中注册一个 `order: 30` 的 gate（`ask` 10、`permission` 20 之后；block 会短路并放弃尚未展示的 ask）：

- `event.toolName === "subagent_wait"` → block，理由告知：验收页打开期间不得阻塞主会话，后台 subagent 完成会唤醒会话，直接结束回合等通知。
- `event.toolName === "subagent"` 或 `"subagent_workflow"` 且 `event.input.async === false` → block，理由告知：/ask-uat 激活期间必须后台启动，省略 `async` 或传 `async: true`，保持主进程能接收下一条打回。
- 其他工具（包括 `subagent` 默认后台、`write`、`edit`、`subagent_status`、`subagent_steer`）不拦。
- gate 只在 `active === true` 时生效；`/ask-uat off`、页面退出、会话切换后恢复正常行为。后台 subagent 是独立会话，其 UAT 相位未激活，不会误伤子代理内部操作。

### 4. 页面实现（`ui/uat`）

对齐 `design/ask-uat.ptr` 的 `dec-page` / `sendback-page`：

- **状态**：open 项保留 `Send back`（点开编辑器）；draft（`rejectedAt` 有、`deliveredAt` 无）显示警示色「draft saved … · not delivered」，备注为空时点 `Send back` 打开编辑器，否则直接提交；delivered（`deliveredAt` 有）显示绿色 `Delivered` 徽标与「sent back … · delivered to agent」，操作为 `Edit note · Reopen`。
- **编辑器**：`Send back` 主按钮（红底 + `send` 图标，禁用条件：备注去空白为空或正在提交）；`Hide note` 改为次要描边按钮（只写 `/api/reject` 存草稿并收起，不发送）；`Undo rejection` 不变。点击主按钮时读取编辑器元素当前值（沿用 PdTextarea 边界取值纪律），调 `api.send(item, note)`；成功收起编辑器并保持页面打开，不进入关闭终态；失败显示 error banner、编辑器与备注保留。
- **底部**：移除 `Continue` / `Send feedback & continue` 按钮与批量文案；左侧保留 pills 和逐项提示「Each Send back goes to the agent immediately — the page stays open.」；右侧 Agent 状态卡：`agentBusy` 为真显示 `Agent working`（amber 点），否则 `Agent idle`，第二行显示 sent back / delivered 数量。头部 `Close & exit` 不变（确认框仍提示未交付草稿；`/api/exit` 仍 flush 草稿、受 busy 守卫）。
- **API 层**：`api.send(item, note)` 类型与调用；`continueUat` 及相关类型删除；`UatPayload` 增加 `agentBusy?: boolean`。
- **i18n**：EN / CN 两表同时更新新增键（Delivered、Agent working/idle、draft/not delivered、逐项提示等），删除 Continue 专属按键与提交文案；页面文案跟随 `lang`，终端 notify 保持英文。
- **生命周期**：`Finished` 去掉 `continue` kind 与 SSE `continue` 关闭映射；保留 `exit` / `closed` / `unreachable`。旧 `closedFeedback*` 文案删除。

### 5. 文档与模板

README.md / README.zh-CN.md 的 UAT 段落改写为逐项即时发送、后台 subagent 协作、删除 Continue 描述（保留 Close & exit 与账本说明）；AGENTS.md 的 Feature: uat 决策/落位/已验证块同步，并补主进程委派与 gate 说明；`.agents/uat/README.md` 与 `src/features/init/templates/uat-readme.md` 同步「`send` 由逐条打回写入，不再等 Continue」；CHANGELOG.md 的 `## Unreleased` 加一条用户可见行为。

## Data & contracts

**HTTP 路由变化**

```text
POST /api/send    { item, note } → { ok: true, state }
                  400 bad-request / note-required / note-too-long
                  404 unknown-item   409 closing   500 could-not-send
                  （不检查 busy；不关页；成功写 reject + send 两条事件）
POST /api/reject  { item, note } → { ok: true, state }   仍为保存草稿（清 deliveredAt）
POST /api/continue  删除（404）
POST /api/exit    { } → { ok: true }                     保留，busy/closing 仍返回 409
GET  /api/state   UatPayload + agentBusy: boolean
SSE  state        事件；agentBusy 变化也触发一次
```

**账本事件（格式不变）**

```text
reject   { type:"reject", item, note }        逐条打回与草稿都写；派生层清除 deliveredAt
send     { type:"send", items:[itemId] }      逐条交付成功写一条；派生层设置 deliveredAt
unreject / check / uncheck                     不变；清空 rejectedAt / deliveredAt
```

**UatPayload（页面侧新增）**

```text
agentBusy?: boolean   主会话是否正在运行（ctx.isIdle() 的否定；不代表后台 subagent 状态）
```

**页面状态映射**

```text
rejectedAt 为空                      → open：Send back 打开编辑器
rejectedAt 有，deliveredAt 空        → draft：amber 状态；行内 Send back 发送已存备注（空备注则打开编辑器）
rejectedAt 有，deliveredAt 有        → delivered：Delivered 绿徽标 + 绿色已交付状态；Edit note / Reopen
编辑中                                → 主按钮 Send back（POST /api/send）、Hide note（POST /api/reject）、Undo rejection
```

**Gate 规则（UAT 激活期间）**

```text
subagent_wait                         → block（不要阻塞主会话，等后台完成唤醒）
subagent / subagent_workflow async===false → block（必须后台启动，省略 async 或传 true）
其余工具                               → 不干预
```

**单条消息关键元素**：`## UAT send-back — <title>`、`- item: <id>`、records（≤3 + `+N more`）、可选 spec、verbatim note、后台 subagent 委派段（含 `async:false` / `subagent_wait` 禁令、启动后结束回合、各自独立处理）、完成后 `record_change` + `uat_item op="link"` 指令、`subagent` 不可用时的直接修复降级句。

## Files

- `design/ask-uat.ptr` — 已完成的设计稿（`dec-page` 更新 + `sendback-page` 新增），实现的视觉与文案依据。
- `src/features/uat/server.ts` — 新增 `/api/send`，删除 `/api/continue`，`agentBusy` payload 与 watcher 签名，`onSend` 回调。
- `src/features/uat/index.ts` — `registerUat(pi, gates, options)`、`onSend` 调 `pi.sendUserMessage(..., { deliverAs: "steer" })`、UAT gate 注册、subagent 工具探测。
- `src/features/uat/feedback.ts` — 用单条 `buildUatSendBack` 替换批量 `buildUatFeedback`，含委派与收尾指令、降级分支。
- `src/features/uat/prompt.ts` — `UAT_MODE_BANNER` 增加后台 subagent 委派规则。
- `src/features/uat/constants.ts` — 如需集中 gate 工具名/理由常量。
- `src/index.ts` — 将 `gates` 传给 `registerUat`。
- `ui/uat/App.tsx` — 编辑器主 `Send back`、草稿/已交付行、底部状态卡、移除 Continue。
- `ui/uat/api.ts` — `send` 接口、删除 `continueUat`、`agentBusy` 类型。
- `ui/uat/i18n.ts` — EN/CN 新增与删除文案键。
- `ui/uat/lifecycle.ts` — 去掉 `continue` 终态。
- `ui/uat/styles.css` — 对齐设计稿：主按钮、已交付/草稿状态、Agent 状态卡。
- `src/features/uat/assets/` — `pnpm ui:build` 产物。
- `src/features/uat/{feedback,server,index}.test.ts`、`ui/uat/lifecycle.test.ts`、`ui/tests/{mock-server.mjs,multiline-pd.spec.ts}` — 更新/新增测试。
- `README.md`、`README.zh-CN.md`、`AGENTS.md`、`CHANGELOG.md`、`src/features/init/templates/uat-readme.md`、`.agents/uat/README.md` — 文档与模板同步。

## Milestones

**M1 逐条交付（服务端 + 消息 + 回调）**：新增 `/api/send`、删 `/api/continue`、`agentBusy`、单条消息构造、`onSend` 以 `deliverAs: "steer"` 派发。验收：server 单测覆盖空备注/超长/未知项/closing/busy 仍可发/同步抛错不写 send 且保留草稿/成功写 reject+send 且不关页；feedback 单测覆盖单条块格式、note 不截断、item id、subagent 可用/不可用两套文案；index 单测断言 `deliverAs === "steer"` 与 `send` 事件。

**M2 主进程委派与硬拦**：`UAT_MODE_BANNER` 规则、gate 注册与 `registerUat` 接线。验收：gate 单测覆盖激活时 block `subagent_wait`、`subagent`/`subagent_workflow` 的 `async:false`，放行默认后台 `subagent` 与 `write/edit`；相位关闭后全部放行；index 单测验证 `getAllTools()` 含/不含 `subagent` 时的消息差异；`src/index.ts` 传 gates 不破坏其他 gate 顺序。

**M3 页面与交互**：按设计稿改 `ui/uat`，i18n 双语、`api.send`、草稿/已交付/发送中状态、底部 Agent 状态、移除 Continue 与关闭反馈终态。验收：`pnpm ui:typecheck`、`pnpm ui:build`；Playwright 用 mock server 覆盖打字不写盘、`Hide note` 写一次 `/api/reject` 且不发 `/api/send`、点主 `Send back` 发一次 `/api/send` 且页面保持打开、已交付态出现、草稿行内 Send back、底部无 Continue 且显示 Agent working/idle。

**M4 文档、门禁与真机**：同步 README×2 / AGENTS / CHANGELOG / uat-readme 模板与本仓 README。验收：`pnpm typecheck && pnpm test && pnpm ui:typecheck && pnpm ui:build && pnpm ui:check && pnpm ui:test:browser` 全绿；`pnpm check:compat` 全绿；真实 pi 冒烟返回 `OK`；真实交互验证逐条打回与后台 subagent 流程。

## Verification

- `pnpm typecheck`、`pnpm test`、`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:check`、`pnpm ui:test:browser`。
- 新增/改写的关键断言：`/api/send` 的全部错误分支与「busy 仍可发送」；`onSend` 同步异常回滚为草稿；单条消息包含 item id、verbatim note、后台 subagent 约束、完成后的 `record_change` + `uat_item link`；`subagent` 不可用降级；gate 只拦阻塞调用；草图/已交付派生；页面 Send back 不关页。
- `pnpm check:compat` 覆盖声明窗口与探针区间（确认 `sendUserMessage` 的 `deliverAs` 与 `tool_call` gate 在全区间可用；脚本校验 peer 下限不变）。
- 真实 pi 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`。
- 真机交互（tmux + 已安装 pi-subagents）手动检查：
  1. 页面打回一条：主进程从空闲被启动，调用后台 `subagent`（tool 参数无 `async:false`）后结束回合；页面不关、该项变 `Delivered`。
  2. 主进程仍在处理/有子代理运行时再打回第二条：消息以 steering 排队并被主进程收到，另开第二个后台 subagent；两次调用的 worker 各自工作。
  3. 子代理完成后主进程醒来，`record_change` 新记录并 `uat_item link` 到原打回项；页面该项仍为打回待复验，新记录不落到 pending。
  4. 主进程若尝试 `subagent_wait` 或 `subagent(async:false)`，被 gate 拦下并收到指向后台/结束回合的拒绝理由。

## Risks

- **R1 投递时机**：`steer` 只保证在当前工具调用结束后、下一次 LLM 调用前注入；主进程若正在跑一个很长的普通工具（非 subagent 等待），新打回仍会延迟到该工具返回。已用 gate 拦掉最典型的阻塞（`subagent_wait` / `async:false`），并在消息与横幅里要求主进程启动子代理后立刻结束回合；页面仍以 `Agent working` 如实显示主会话繁忙，消息在宿主队列里不会丢。
- **R2 同一工作区并行冲突**：按 D5 允许并行子代理同时改同一工作区，两个打回若碰同一文件可能互相覆盖。任务消息限定每条打回只处理对应 item 的范围；这是操作员明确选择的并发策略，不做自动 worktree/串行化。
- **R3 异步派发与软依赖**：`pi.sendUserMessage` 从扩展侧是返回 void 的 fire-and-forget，宿主把异步错误报到 extension error，页面在同步调用返回后就会记 `send`；同步抛错才会回滚为草稿。另 `pi-subagents` 不是本仓依赖，工具改中文名/缺失时降级为直接修复提示。两项都由单测（同步异常、无 subagent 工具）和 `pnpm check:compat` 兜住；真实失败时操作员可 `Edit note` 后重新 `Send back`。

## Open questions

无（已确认：并行同一工作区；提示 + 硬拦阻塞等待；`steer` 投递；完成后 `record_change` + `uat_item link`）。
