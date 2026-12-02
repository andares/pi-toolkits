# 2026-12-02T15:38+08:00 — 第三方评审：修复 UAT 证据入口与语义一致性

- `ui/uat/App.tsx`：证据 chips 默认仍显示 6 条，但 `+N` 改为可点击展开/收起全部记录，避免超过 6 条后证据无法打开；保留抽屉只读行为。
- `src/features/uat/item-tool.ts`：`link` 成功提示不再声称「已验收项必定重开」，改为说明只有比最近一次勾选更新的证据才会重开。
- `src/features/uat/ledger.ts`：退休记录排序改用 epoch，避免不同 UTC offset 的 `at` 字符串按字典序排错；更新 `reopened` 注释。
- `specs/ask-uat.md`、`specs/uat-redesign-and-queue.md`、`AGENTS.md`：同步旧 D9、pending 口径、已实现状态与验证说明。

## 验证

- UAT 定向测试：4 文件 / 60 测试全绿。
- 全量 `pnpm test`：61 文件 / 1070 测试全绿（评审时）。
- `pnpm exec tsc --noEmit`、`pnpm ui:typecheck`、`pnpm ui:build` 全绿。
- 真实 pi 1.7.0 冒烟回 `OK`。
- Playwright 手动验证：展开证据后显示全部 chips，点击最后一条记录可打开对应抽屉。

## 范围外记录（未修改）

工作区另有 `src/features/permission/units.ts` 与 `units.test.ts` 的并行修改，与本 UAT 需求无关，本轮未触碰。
