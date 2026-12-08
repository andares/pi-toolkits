# 2026-12-08T18:04+08:00 — ask-uat 本轮交付视图 + 全页中英双语

- **本轮交付 tab**：`/ask-uat` 页面多一个 `Shipped this round` 视图。最近一次聚类批次的功能被写成 6–14 条（硬顶 16）一句话清单，左右两列排布，一屏放下；行高按内容自适应，窄屏自动单列。每条 = 编号 + 一句话 + `area · N 记录`（记录数由关联的验收项反算，不是模型数的）。
- **生成入口**：新工具 `uat_features` 一次调用写整份清单（账本 `features` 事件，最新一条生效，随 git 走）。聚类工作单末尾追加摘要段；`Regenerate` 与 `/ask-uat summary`（页面关着也能用）复用同一份 `buildRoundSummaryKickoff`，只重写清单、不建项。
- **语言**：`lang` 事件（`en`/`cn`，默认 `en`）落在项目账本；顶栏 `中文 / EN` 与 `/ask-uat --lang cn|en`（接受 `zh`/`zh-CN`/`english` 别名）等价。整页文案、日期格式、生成清单全部跟随；切换不重写已有句子，下一次生成才跟随。验收项本身仍跟随项目语言。
- **宽度**：两个视图统一内容宽 1360（shell max-width 1408），清单从 1112 放宽、交付页从 1536 收窄，切 tab 时顶栏控件不位移（Playwright 量过：`.head-actions` / `.viewtabs` 右缘恒为 1400）。
- **服务端**：`/api/lang`、`/api/regenerate`，所有页面可见错误带稳定 `code`；`round` 与 `lang` 进 `/api/state`。
- **文档**：README ×2、CHANGELOG、AGENTS.md（两条不变量的窄例外 + Feature: uat 新决策/落位/已验证/边界）。

## 为什么

验收清单回答「还有什么没验」，答不了「这一轮做完了什么」。截图给同事看时需要一份成果清单，而页面全英文对不读英文的人不友好。语言指令是全仓两条不变量的窄例外，写在 `buildRoundSummaryStep` 一处并同步进 AGENTS.md；聚类工作单与 items 字段说明都不带语言要求。

## 证据

- `pnpm typecheck` 绿；全量 `pnpm test` **69 文件 / 1195 测试**全绿（UAT 9 文件 / 132 例，新增 `features-tool.test.ts` 7 例、`prompt.test.ts` 6 例、`ui/uat/round.test.ts` 10 例、server/index/ledger 补 20+ 例）；`pnpm ui:typecheck` / `pnpm ui:build` 绿。
- Playwright（mock state + 构建产物）：英文/中文两套截图；12 条两列（01–06 / 07–12）、1024px 单列；空状态 + Regenerate 禁用；备注编辑器回归（自动增高、`saved`/`note required` 状态、失焦保存、撤销打回）；切 tab 顶栏右缘不变。
- 真实 pi 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` → `OK`，无 Extension 警告。
- 设计稿：`design/ask-uat.ptr` 第三块板 `Acceptance — shipped this round`（1440 板、1360 内容宽、右上角语言开关）。
