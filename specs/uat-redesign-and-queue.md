# SPEC: UAT 验收页重做 + 队列四修

> 状态：**已实现**（2026-12-02）。设计稿：`design/ask-uat.ptr`（已确认）。实施记录：`.agents/implementations/2026-12-02_1516_ask-uat-page-redesign-queue.md`。本文覆盖 `specs/ask-uat.md` 的「页面外观」「pending 口径」与「重开语义」三处，账本模型、相位机制、端口池不变。

## Context

`ui/uat` 是 2026-11-12 的深色临时样式（`#191d24` 底、系统字体），与 `/ask-spec` 的暖纸排版完全两个世界；崔总要求按 `design/ask-uat.ptr` 重做，色调走明亮绿，与 spec 的玫瑰色区分开。

真实使用暴露了五个逻辑问题。在 vue-admin 仓（178 个记录文件）上实测：页面显示 177 条待归类，而其中 1 条是 `README.md`；四个问题叠加后，跑一轮只清 12 项，剩下的数字永远不降，看起来像功能坏了。

## Goal

页面与设计稿一致，pending 数字反映真实待办：不断增长的只有「有 behaviour 的新记录」，没有用户可见效果或已退休的记录不占队列；补挂历史证据不会把已验收项重开。

## Scope

- 重写 `ui/uat/App.tsx` 与 `styles.css`，落地设计稿：页头 + 验收进度头 + 待验收列表（展开测试方案）+ 右侧概览栏 + 底部证据抽屉。
- 队列侧四处修复：目录过滤、`none:` 出口、按记录退休（drop by reports）、pending 分「新记录 / 历史文件」两段。
- 新增 `/ask-uat legacy`：显式把历史段也纳入一轮聚类。
- `reopened` 判定改为按证据记录自身的时间，补挂老记录不再重开已验收项。
- README / README.zh-CN / AGENTS.md / CHANGELOG 同步。

## Not in scope

- 不改账本文件格式版本（仍是 `v: 1`，只新增可选字段，旧账本照读）。
- 不改相位机制、`record_change` 的激活条件、端口池与 `web-review` HTTP 壳。
- 不做「批量选记录退休」的页面交互；退休只有 `uat_item` 一条通道（页面只显示计数）。
- 不碰 `/ask-spec`、`/ask-talk` 的页面与共享组件（`ui/src/shared.tsx` 不复用：两套独立构建，tokens 不同源）。
- 不做历史记录的一次性 behaviour 回填。

## Decisions

- **D1**（崔总 2026-12-02）：UI 重做与四个逻辑修复进同一个 spec，实施分四个里程碑。
- **D2**：`hint: "none: …"` 的记录在派生层过滤，不进 pending、不写账本；历史记录不受影响（它们没有 candidate 事件）。随时可逆。
- **D3**：无 behaviour 的历史记录默认不进聚类，页面分两行显示；需要时用 `/ask-uat legacy` 显式纳入一轮。
- **D4**：`reopened` 按证据记录自身的时间判定，`link` 不再一律重开；时间按分钟对齐（见 Risks R1）。
- **D5**：`README.md` 与 `_` 前缀文件不是变更记录，`listRecords` 直接跳过。
- **D6**：`uat_item op="drop"` 允许只给 `reports`（不建项直接退休记录），也可与 `item` 同时给。
- **D7**：`pending` 保持单一数组（向后兼容），每个候选项带 `hasBehavior` 标记；`counts` 另给 `pendingNew` / `pendingLegacy` / `retired` 三个数。
- **D8**：新增记录一律回填 `evidenceUpdatedAt`，但它不再参与 `reopened` 判定，只作展示用。

## Approach

### 1 队列分层（`src/features/uat/`）

`listRecords` 在遍历目录时跳过 `README.md`（大小写不敏感）与 `_` 开头的文件；其余逻辑不动，档案子目录本来就跳过。

`deriveState` 分三步派生 pending：先剔除被任何存活/已 drop 项引用过的记录，再剔除 `candidate.hint` 以 `none:`（容忍 `none：` 与前后空白）开头的记录，剩下的按时间倒序，并为每条打上 `hasBehavior`（该记录是否有 candidate.behavior）。

`counts` 增加三个数：`pendingNew`（有 behaviour）、`pendingLegacy`（历史文件）、`retired`（被 none 或 drop 退休的记录条数）。`counts.pending` 语义不变（= pending 数组长度 = 两者之和）。

### 2 出口

`uat_item` 的 `drop` 接受两种形态：`{ op: "drop", item }` 保持现状；`{ op: "drop", reports: [...] }` 只退休记录、不建项；两者同时给时先 drop 项再退休这些记录。校验：`item` 或 `reports` 至少一个，`reports` 必须是存在的记录 id。

`DropEvent` 的 `item` 变可选、新增可选 `reports`；`deriveState` 把 drop 事件里的 reports 计入「已退休」，它们不出现在 pending，也不产生任何 item 视图。

`/ask-uat legacy` 与 `/ask-uat` 走同一套开页逻辑，区别只在派发的聚类工作单：`legacy` 把历史段也纳入（先新记录、后历史文件，总数仍受 `MAX_CANDIDATES_PER_RUN` 约束），并在工作单里说明「这些历史文件没有行为句，需要先读文件再聚类」。

### 3 页面（`ui/uat/`）

重写 `App.tsx` 与 `styles.css`，结构照设计稿：页头（品牌标签 + 衬线标题 + meta 行 + refresh）、进度头（`accepted / total` 大数字 + 进度条 + 图例 + SSE 状态）、未归类提示（两行：新记录 / 历史文件）、待验收列表（勾选框 + 徽标 + summary + 展开测试方案 + 证据 chips）、已验收折叠条、右侧概览栏（本批次 / 规则 / 待归类命令 / 最近验收 / 项目根）、底部证据抽屉。

颜色与排版从设计稿 token 落到 CSS 变量（`--paper #F4FAF6`、`--paper-deep #E8F3EC`、`--surface #FFFDFB`、`--line #D8E7DD`、`--ink #16281E`、`--muted #5B7465`、`--leaf #2E9B63`、`--leaf-deep #1B7A4B`、`--leaf-soft #DCF0E4`，警告 `#A9741B`、危险 `#C4483C`）；字体栈与设计稿一致（`P052` 衬线标题、`Ubuntu Sans` 正文、`Noto Sans Mono` 记录 id）。

数据全部来自 `/api/state`，SSE 变化即重拉；右栏「本批次」的条数、关联记录数、耗时由前端从 `batches[0]` 与 `items[].batch` 计算，不改后端形状。SSE 断连时页面顶部出现一条错误条，而不是静默停更。

### 4 语义与文档

`reopened` 改为：`item.checkedAt` 存在，且任一证据记录的 `epochMs` 不早于「勾选时间所在的那一分钟」。`evidenceUpdatedAt` 仍在事件里写入、仍在 `UatItemView` 上，但不再参与判定。

README 的「New evidence reopens an item」改写为「一条比勾选时刻更新的记录会重开它」，并补三处：命令表加 `legacy`、页面段落按新结构重写、规则段加 none/分段/退休三条。README.zh-CN 同步，AGENTS.md 的 Feature: uat 段补决策与已验证块，CHANGELOG 的 `## Unreleased` 加一行。

## Data & contracts

```text
PendingCandidate       + hasBehavior: boolean
UatState.counts        + pendingNew, pendingLegacy, retired
DropEvent              item?: string  reports?: string[]        （至少一个）
UatEvent               其余不变；v 仍为 1
```

`/api/state` payload 就是 `UatState` + `root` / `skipped` / `records`，`counts` 的新字段自动透传；前端不解析账本。

命令面：

```text
/ask-uat                 开页 + 只聚类新记录（有 behaviour）
/ask-uat legacy          开页 + 新记录与历史文件一起聚类（一轮上限 40 条）
/ask-uat open|off        不变
uat_item op=drop         item 或 reports 至少一个
```

## Files

- `src/features/uat/records.ts` — 目录过滤（README / `_` 前缀）。
- `src/features/uat/ledger.ts` — `none:` 过滤、`hasBehavior`、计数三数、drop by reports、`reopened` 判定。
- `src/features/uat/prompt.ts` — 工作单分两段，历史段要求先读文件。
- `src/features/uat/index.ts` — `/ask-uat legacy` 解析与派发。
- `src/features/uat/item-tool.ts` — drop 接受 reports。
- `src/features/uat/server.ts` — 无代码改动，仅随 `UatState` 类型透传。
- `ui/uat/App.tsx`、`ui/uat/styles.css`、`ui/uat/api.ts`、`ui/uat/index.html` — 页面重写与类型扩展。
- `src/features/uat/assets/` — `pnpm ui:build` 产物（随提交更新）。
- `src/features/uat/{records,ledger,index}.test.ts` — 新增用例。
- `README.md`、`README.zh-CN.md`、`AGENTS.md`、`CHANGELOG.md` — 同步。

## Milestones

**M1 队列隔离与分层**：records 过滤 + `none:` 过滤 + `hasBehavior`/三计数。验收：单测证明 `README.md` 与 `_x.md` 不进 pending、`none:` 记录不进 pending 且计入 retired、178 文件仓的 pending 从 177 降到真实值。

**M2 两个出口**：`drop` 接受 reports、`/ask-uat legacy` 派发含历史段的工作单。验收：单测覆盖「按记录退休」「legacy 工作单先新后旧且带读文件要求」；真实冒烟跑一次 `/ask-uat legacy`。

**M3 页面重做**：`App.tsx` + `styles.css` 按设计稿重写，banner 两行，SSE 状态可见。验收：`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:check` 全绿，Playwright 截图与 `design/ask-uat.ptr` 逐块对齐（页头/进度头/列表/展开态/右栏/抽屉）。

**M4 语义与文档**：`reopened` 判定改造 + README / README.zh-CN / AGENTS.md / CHANGELOG 同步。验收：单测覆盖「补挂三天前的记录不重开」「同一分钟内勾选后写记录仍重开」「新记录重开」；`pnpm typecheck && pnpm test` 全绿；真实 pi 冒烟回 `OK`。

## Verification

- `pnpm typecheck`、`pnpm test`（新增约 15 个用例：records 2、ledger 6、index 4、item-tool 3）、`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:check`。
- 真实 pi 1.7.0 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`。
- vue-admin 仓只读复现：`/ask-uat` 后页面 pending 数 = 有 behaviour 的新记录数，历史段单列；`/ask-uat legacy` 一轮把历史文件纳入工作单。
- Playwright 对构建产物目检：1280 / 1024 两个宽度，展开态与抽屉打开态。

## Risks

**R1 时间精度**：记录头只到分钟，`checkedAt` 到秒。若 14:19:30 勾选、14:19:40 写记录，朴素比较会判「记录更旧」而漏掉重开。对策：判定按分钟对齐（记录时间不早于勾选分钟即重开），宁可多问一次；用例钉住两种方向。

**R2 数字骤降被误读**：pending 从 177 掉到十几条时，看起来像记录被吞了。对策：页面同时显示 `retired` 与 `pendingLegacy` 两个数，提示文案写清「历史文件需要 `/ask-uat legacy`」，不把减少说成完成。

**R3 视觉不可回退**：从深色换成亮色是崔总已确认的方向；页面不保留深色主题开关，避免两套样式长期漂移。

**R4 legacy 一轮变慢**：历史文件没有行为句，agent 要逐条读文件。对策：工作单明确「先读文件再聚类」，沿用 40 条/轮上限，并在返回文案里提示还剩多少。

## Open questions

已在评审批注中收口：`_` 前缀按约定跳过（文档推荐 `__`）；右侧栏加入可展开的只读退休清单；账本后续是否迁 SQLite 记入 `.agents/memory/FUTURE.md` F7，先用 JSONL 收集数据。
