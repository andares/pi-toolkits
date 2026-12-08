# 2026-12-08T18:40+08:00 — ask-uat 本轮交付评审修复：批次、授权与双语文案

1. `Regenerate` / `/ask-uat summary` 原来按上一份 `features` 事件的批次取项；出现新批次而摘要尚未重写时会概括旧批次。现在优先使用当前聚类批次，其次最新 `batch` 事件，最后才回退旧摘要批次。
2. 单轮摘要授权在 `sendUserMessage`（或工具集设置）抛错时无法靠 `agent_end` 回收，导致 `uat_features` 在相位外仍可写。现在 dispatch 失败会同步清除 `summaryTurn`，相位关闭时同时移除工具。
3. `features` 账本事件的读取校验只限制条数，没有执行 spec 的单句 200 字上限；现在与工具写入校验一致。
4. 交付页页脚原来硬编码 `pi-toolkits`，现在使用当前项目名；语言/进度 aria 标签与退休原因也进入双语字典，终端语言通知恢复纯英文。
5. 修正文档中两条语言不变量与 UAT 例外的衔接，以及 prompt 顶部已过时的「全英文」注释。

新增回归：两个摘要命令测试、一个手写信封长度测试、`ui/uat/i18n.test.ts` 的字典键/错误码一致性与项目名测试。

## 证据

- 先在原实现上复现：旧批次与授权残留两个测试均失败；修复后相关测试通过。
- `pnpm vitest run src/features/uat ui/uat`：11 文件 / 143 用例全绿。
- `pnpm vitest run --exclude ui/tests/multiline-pd.spec.ts`：70 文件 / 1201 用例全绿。
- `pnpm typecheck`、`pnpm ui:typecheck`、`pnpm ui:build`、`git diff --check` 全绿。
- 全量 `pnpm test` 仍会收集另一会话新增的 `ui/tests/multiline-pd.spec.ts`（Playwright spec 被 Vitest 当套件加载）；该文件不属于本轮，按评审范围只记录未修改。
