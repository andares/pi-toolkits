# 2026-12-11T15:43+08:00 — Record that the agent commits but never pushes or releases

崔总 2026-12-11 定的纪律：**推送与发版由他本人执行，agent 只提交。**

现状核对：本仓 AGENTS.md 此前没有任何「agent 不得 push / release」的约束，兼容迁移流程第 11 步还写着「随后 `pnpm release patch`」，所以 1.9.1 迁移那一轮 agent 照着执行了发版。本次补齐：

- `AGENTS.md` → `## Release` 首条新增硬规则：`git push`（分支或 tag）、`pnpm release <bump>`（含 `--prepare-only`——它会跑门禁、bump、提交并打本地 tag，只差推送）、`pnpm tag-current`、`pnpm release:github`、`gh workflow run publish.yml`、`pnpm publish` 一律由崔总执行；agent 的活到「代码写完、门禁绿、本地提交完成、物料齐备」为止，自检物料只跑 `pnpm release <bump> --dry-run`。理由写明：推 tag 就是对外发版且不可撤销（npm 不允许重发同一版本、tag 推送后不可改），且 `--prepare-only` 会留下「本地已 bump + 已有 tag、远端什么都没有」的中断态，只能由推送的人接着完成。
- `AGENTS.md` → 版本迁移流程第 11 步由「**提交与发布**…随后 `pnpm release patch`」改为「**提交（发版由崔总本人按）**…agent 的工作到本地提交为止——不推送、不发版」。

全仓 `grep` 复核：其余 `pnpm release` 出现处都是命令行为描述或故障恢复指引，不再包含「agent 去发版」的指令。

验证：`grep -n 'release patch\|pnpm release' AGENTS.md` 逐条读过；仅文档改动，未跑测试。
