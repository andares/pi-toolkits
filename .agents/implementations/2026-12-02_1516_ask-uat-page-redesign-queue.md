# 2026-12-02T15:16+08:00 — UAT 验收页重做（明亮绿）+ 队列四修与重开语义

四个里程碑全部完成，另按崔总批注加了两处：`_` 前缀约定写明为 `__`、右侧栏新增可展开的「已退休记录」清单，并把「账本迁 SQLite」记进 `FUTURE.md` F7。

### M1 队列隔离与分层

- `records.ts`：`listRecords` 跳过 `README.md`（不分大小写）与 `_`/`__` 前缀文件；注释写明约定前缀是 `__`，单下划线一并跳过以兼容旧草稿。
- `ledger.ts`：`candidate.hint` 以 `none:`（容忍 `none：` 与前后空白）开头的记录在 `deriveState` 里过滤，不进 pending、不写账本；`PendingCandidate.hasBehavior` 标记分段；`counts` 新增 `pendingNew` / `pendingLegacy` / `retired`；`state.retired` 给出可展示的退休清单（`none` / `dropped` 两种原因）。

### M2 两个出口

- `uat_item op="drop"` 接受 `reports`（可不给 `item`）：不建项直接退休记录；`DropEvent.item` 变可选并新增 `reports`；校验「至少一个」「记录必须存在」。
- `/ask-uat legacy`：`planCandidates` 先新后老、总数仍受 40 限制；工作单把历史段单独成段并写明「先读文件再聚类」；默认一轮只喂新记录，末尾标明还有多少条未纳入。

### M3 页面重做

- `ui/uat/App.tsx` + `styles.css` 按 `design/ask-uat.ptr` 重写：页头、进度头（`accepted / total` + 进度条 + 图例 + SSE 在线状态）、两行未归类提示、待验收列表（展开测试方案 / 证据 chips）、已验收折叠、右侧栏（本批次 / 规则 / 队列命令 / 最近验收 / **已退休** / 项目根）、底部证据抽屉。
- 颜色与排版从设计稿 token 落到 CSS 变量；`P052` 衬线标题 + `Ubuntu Sans` 正文 + `Noto Sans Mono` 记录 id；1024 与 680 两个断点单栏。
- `api.ts` 增加 `retired` / `hasBehavior` / 新 counts 与 SSE 连接状态回调；`index.html` 标题改为 `Acceptance — ask-uat`。

### M4 语义与文档

- `reopened` 改为按**证据记录自身的 epochMs**（勾选时刻向下取整到分钟）判定，`evidenceUpdatedAt` 只作展示、不再参与；补挂历史记录不重开，同分钟内的新记录仍重开。
- README / README.zh-CN 同步命令表、页面段、规则段（重开措辞、退休出口、两条车道）；AGENTS.md 补 2026-12-02 决策六条与已验证块；CHANGELOG 加三条 Unreleased；`FUTURE.md` 新增 F7（UAT 账本迁 SQLite 的触发条件与约束）。

### 验证

- `pnpm test`：64 文件 / 1066 测试全绿（新增：records 目录过滤 2、ledger 7、index 5，另把涉及 reopened 的旧用例改成时区无关的本地时间构造——原先硬编码 `+08:00` 在 UTC 机器上偏移 8 小时）。
- `pnpm ui:typecheck` 绿；`pnpm ui:build` 已产出新 assets；`pnpm typecheck` 除外部未跟踪探针 `src/features/permission/__replay.test.ts`（非本轮产物）外无错误。
- 真实 pi 1.7.0 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply exactly: OK'` → `OK`。
- Playwright 目检（mock `/api/state`，1280 与 1024）：页头 / 进度头（4 of 8、50%）/ 两行 banner / 展开态（TEST PLAN、EDGE CASES、NOT UNDER TEST、EVIDENCE chips + 「+11」）/ 抽屉 / 右侧五卡与 root 均与设计稿结构一致。
- `pnpm ui:check` 需在 assets 提交后才有意义（它断言 build 后 `git status` 干净）：当前 assets 尚未提交，故未通过。

### 未做 / 注意

- `uat_item` 的 `drop` 同时给 `item` 与 `reports` 时，一条事件同时带两者；页面只在「已退休」里看这些记录。
- `_` 前缀过滤按崔总「做到这个程度就够了」的批注实现为跳过，文档里把 `__` 写成约定前缀。
- 未提交：本轮改动仍在工作区（含 assets 与新设计稿），发布走 patch。
