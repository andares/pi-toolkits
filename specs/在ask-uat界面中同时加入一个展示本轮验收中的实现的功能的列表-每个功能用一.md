# SPEC: ask-uat 本轮交付视图 + 全页中英双语

## Context

`/ask-uat` 今天只回答一个问题：这批交付里还有哪些没验。它把变更记录聚成验收项，操作者勾选或打回。它答不了另一个同样常被问到的问题——**这一轮到底做完了什么**。

要截图给同事看，现在只能截验收清单。那张表是待办，不是成果：它还挂着没验的项、被打回的项，别人看不出哪些是这一轮真正落地的。

页面本身也只有英文。验收项跟随项目语言（中文项目就是中文），但标题、按钮、空状态、弹窗、打回备注框全是英文；截图发给不读英文的同事，读起来很别扭。

最后是宽度：清单页内容区现在 1112px，两列的功能清单需要更宽。两个 tab 各用一套宽度，会让顶栏的 tab、品牌、关闭按钮每次切换都横移，看起来像页面抖了一下。

## Goal

`/ask-uat` 打开的同一个页面多一个「本轮交付」视图：最多十几条、每条一句话的功能清单，左右两列，一屏放下，适合截图；右上角可切换中文与 English，页面文案、日期格式与这份清单的语言一起改变；语言选择落在项目账本里，换会话、换进程、同事拉下代码后仍是同一套语言。

## Scope

In：新增 `uat_features` 工具、聚类工作单里的摘要步骤、页面上的 Regenerate；账本新增 `features`（整份清单，最新一条生效）与 `lang`（页面语言，最新一条生效）两种事件；`/ask-uat --lang cn|en`；页面 tab、两列视图、空状态、右上角语言开关；整页 UI 文案双语；两个视图统一到 1360px 内容宽。

Not in：终端通知（`ctx.ui.notify`）与 pi 命令面板的文案，保持英文；验收项本身的语言，继续跟随项目文档，不因开关翻译；切换语言时自动重写已有句子（崔总定：原样保留）；第三语言、按项目/按用户的双层语言设置；导出 PDF 或「复制为文本」。

## Decisions

D1 — 功能清单是页面内的 tab，不另开页面。同一个服务器、同一条 SSE、同一份状态；切视图不会丢掉正在编辑的打回备注。

D2 — 两个视图统一内容宽 1360px（`shell` max-width 1408 + 24px 内边距）。清单从 1112 放宽，交付页从 1536 收窄，切换 tab 时顶栏的任何控件都不移动。

D3 — 「本轮」= 这份清单自己声明的那个聚类批次。清单带着 `batch`，页头的记录数、验证数都从这个批次的项目算；没有批次时退回当前所有存活项。

D4 — 生成只有一个入口：`uat_features` 工具，一次调用写整份清单。整份写入是原子的，模型中途断掉不会留下半份清单；工具只在 `/ask-uat` 相位激活。

D5 — 每一条 = 一句话 + 可选 `area` + 可选 `details` 要点 + 关联的 item id。句子必须能独立看懂（不发「这个」「上述」），不写文件名与函数名；记录数由关联项反算，不靠模型数数。

D6 — 合并优先：一轮典型 6–14 条，硬上限 16 条。两条句子描述的是同一个界面或同一条命令，就合成一条；绝不一条记录一条功能。

> 2026-12-14 修订（崔总）：D6 的组数配额作废。一级改为按模块/大面归纳（总结整块、挑 1–2 条核心功能、或提炼这批变更共同的方向/效果），二级 `details` 放挑选过的重点；列表长度跟随变更集，不设凑数目标。详见 AGENTS.md 同日决策。

D7 — 清单落 `.agents/uat/ledger.jsonl` 的 `features` 事件，最新一条生效。不新建文件，随 git 走，重开页面不需要重新生成。

D8 — 聚类结束时自动生成；页面右上角 `Regenerate` 可原地重来（只重写摘要，不重新聚类、不建项）。

D9 — 语言是页面设置：`en` 或 `cn`，默认 `en`，落 `lang` 事件（最新一条生效）。页面、日期格式、生成的句子都跟随它。

D10 — 整页双语：页面内所有自有文案（含页面里显示的服务端错误）走同一份字典；终端通知不在其中。

D11 — 只有生成的句子跟随语言；验收项文本不跟随。项是模型的聚类产物，跟随项目文档；摘要才是给外人看的。

D12 — 这是两条仓库不变量的窄例外：运行时文案不再「一律英文」，提示词里允许出现一次「用某种语言写这份清单」。例外只限 UAT 页面的文案与摘要段（`buildRoundSummaryStep`）里那一句目标语言；聚类规则、items 的字段说明都不带语言要求，AGENTS.md 同步写明边界。

D13 — `/ask-uat --lang cn|en` 与页面开关等价：写一条 `lang` 事件并通知；页面开着时靠现有的账本 watcher 自动刷新。接受 `cn`/`zh`/`zh-CN` 与 `en`/`english`。

D14 — 交付视图不显示验收状态（崔总定）。勾选、打回、验证数只留在清单页与页头数字里，截图保持干净。

D15 — 切换语言不动已有句子（崔总定）。旧句子原样留着，下一次生成（聚类或 Regenerate）按新语言写。

## Approach

页面从单视图变成「验收清单 / 本轮交付」两个视图，共用一个 shell 与顶栏。切换只改标题、页头 meta 与主内容，tab、语言开关、关闭按钮位置固定。

数据侧只加两种账本事件，都由现有的事件折叠（`deriveState`）算进状态：`lang` 取最后一条；`features` 取最后一条，把里面的 item id 解析成存活项，算出每条记录数与整轮的汇总数字。

生成侧：聚类工作单末尾追加一段「写本轮摘要」的规约，模型在记完 items 之后调用一次 `uat_features`；手动 Regenerate 走另一份只读工作单（列出本轮 items，要求只写摘要、不建项），由页面 POST 触发。两条路径复用同一个 `buildRoundSummaryStep`，语言指令只写在它里面。

UI 侧：文案收进一份 `ui/uat/i18n.ts` 字典（两张表，键集合由类型约束），所有组件从 `state.lang` 取表；页头加一个 `中文 / EN` 分段开关，POST 后立刻用返回的状态重渲染；`document.title` 与 `<html lang>` 跟着变。服务端错误带稳定的 `code`，页面按 `code` 取文案，取不到才显示服务端的英文原句。

页面默认停在验收清单 tab；交付视图只在点击后才渲染，不改变首屏内容。

## Data & contracts

账本事件（append-only，最新生效）：

```json
{ "v": 1, "id": "e-…", "ts": "2026-12-08T13:54:00.000Z", "type": "lang", "lang": "cn" }
```

```json
{
  "v": 1, "id": "e-…", "ts": "2026-12-08T13:54:00.000Z", "type": "features",
  "batch": "B-20261208-1042",
  "features": [
    { "text": "项目内的读写直接放行，跨出项目边界时由一次询问决定。", "area": "permission", "items": ["U-20261208-1042-…"] }
  ]
}
```

`steps` 里没有语言字段：语言只在生成工作单的**那一刻**从状态里读出来，不落进任何其它 payload。摘要本身的文字已经是目标语言，这就是它被持久化的样子。

校验：`lang` 只接受 `en`/`cn`；`features` 是 1–16 条，每条 `text` 去空白后 1–200 字符；`items` 里不存在的 id 在写入时丢弃并在工具结果里点名，不整单失败（模型可能引用被合并掉的项）。

派生（`deriveState` 新增，纯函数）：

```ts
export type UatLang = "en" | "cn";

export interface UatFeatureView {
  text: string;
  area?: string;
  items: string[];   // 只保留存活项
  records: number;   // 这些项背后的变更记录去重数
}

export interface UatRoundView {
  batch?: string;
  at?: string;       // 生效的 features 事件时间
  features: UatFeatureView[];
  counts: { features: number; items: number; records: number; verified: number };
}
```

`UatState` 增加 `lang: UatLang` 与 `round: UatRoundView`。`lang` 没有事件时默认 `en`，所以老账本的行为与今天一致。

`features` 事件里的 `batch` 由工具在写入时决定：当前聚类批次优先，没有就跑一次账本取最近一条 `batch` 事件；因此 Regenerate 写出来的清单仍然属于同一轮，页头数字不会跳。`area` 先取事件里写的那一个，没有就取第一条存活项的 `area`。

`counts` 的统计集 = 该批次存活项；批次不存在、或该批次已没有存活项时，退到全部存活项；`verified` = 其中 `checkedAt` 存在且未 `reopened` 的项。

`GET /api/state` 的 payload 直接带上 `lang` 与 `round`，页面无需二次请求。

新增路由：

| 路由 | 行为 |
| --- | --- |
| `POST /api/lang` `{lang}` | 校验后追加 `lang` 事件，返回 `{ok, state}`；`closing` 时 409 |
| `POST /api/regenerate` | `closing`/agent 运行中 409，没有可摘要的项 400，发送工作单返回 `{ok:true}` |

错误响应统一带 `code`：`closing`、`busy`、`bad-lang`、`bad-request`、`unknown-item`、`note-required`、`note-too-long`、`no-items`、`could-not-send`。`error` 字段保留英文原文，日志与测试继续读它。

命令：`/ask-uat --lang cn`、`/ask-uat --lang en`；用法错误仍然打印现有的一行 usage。

页面文案（交付视图，英文 / 中文）：

| 位置 | en | cn |
| --- | --- | --- |
| 页头品牌 | ACCEPTANCE · UAT | 验收 · UAT |
| 页面标题 | Shipped this round | 本轮交付 |
| tab 1 | Checklist | 验收清单 |
| tab 2 | Shipped this round | 本轮交付 |
| 关闭 | Close & exit | 关闭并退出 |
| 页头 meta | pi-toolkits · 2026-12-02 → 2026-12-08 · 38 change records · 12 items · 6 verified | pi-toolkits · 2026-12-02 → 2026-12-08 · 38 条变更记录 · 12 个验收项 · 6 项已验证 |
| 摘要抬头 | ROUND SUMMARY · 12 features | 本轮摘要 · 12 项功能 |
| 生成时间 | generated 2 minutes ago | 2 分钟前生成 |
| 重新生成 | Regenerate | 重新生成 |
| 每条 meta | PERMISSION · 4 RECORDS | PERMISSION · 4 条变更（area 原样，只有标签翻译） |
| 空状态 | Nothing summarized yet — press Regenerate, or run /ask-uat. | 还没有本轮摘要——点「重新生成」，或运行 /ask-uat。 |
| 页脚 | generated by /ask-uat | 由 /ask-uat 生成 |

验收清单视图沿用现有文案，逐条进字典；`How this works` 的四条说明、打回编辑器、底部决策栏、抽屉、关闭终态一并翻译。日期与相对时间（`2 min ago` / `2 分钟前`）按语言格式化。

## Files

- `src/features/uat/ledger.ts` — 两种新事件、校验、`lang`/`round` 折叠、`roundItems()` 共用取数。
- `src/features/uat/language.ts` — 语言类型、解析（`cn`/`zh`/`zh-CN`/`en`/`english`）、默认值。
- `src/features/uat/features-tool.ts` — `uat_features` 工具：写入整份清单、校验、丢弃悬空 id。
- `src/features/uat/prompt.ts` — 语言指令、聚类工作单的摘要段、`buildRoundSummaryKickoff`。
- `src/features/uat/server.ts` — payload 扩展、`/api/lang`、`/api/regenerate`、错误 `code`。
- `src/features/uat/index.ts` — 注册工具、相位工具集、`/ask-uat --lang`、Regenerate 派发。
- `src/features/uat/constants.ts` — 工具名、条数与字符上限。
- `ui/uat/i18n.ts` — 两张文案表与 `t(lang)`。
- `ui/uat/round.ts` — 两列切分、记录数/验证数的页面侧格式化（纯函数，可测）。
- `ui/uat/App.tsx` — tab 状态、交付视图、语言开关、全部字面量换字典。
- `ui/uat/api.ts` — `setLang`、`regenerate`、`ApiError.code`。
- `ui/uat/styles.css` — shell 1360、交付页双列、行高自适应、语言开关。
- `ui/uat/index.html` — 默认标题（运行时按语言覆盖）。
- 测试：`ledger.test.ts`、`server.test.ts`、`index.test.ts`，新增 `prompt.test.ts`、`features-tool.test.ts`、`ui/uat/round.test.ts`。
- 文档：`README.md` / `README.zh-CN.md`、`CHANGELOG.md`、`AGENTS.md`（不变量例外 + Feature: uat）。
- `design/ask-uat.ptr` — 已加第三块板 `Acceptance — shipped this round`，随本轮定稿。

## Milestones

M1 账本与派生：`lang`/`features` 事件、校验、`UatState.lang`/`round`、`roundItems()`。验收：单测覆盖「最新一条生效」「悬空 id 丢弃」「批次回退」「verified 计算」。

M2 服务端：payload 带上 `lang`/`round`，`/api/lang`、`/api/regenerate`，错误 `code`。验收：`server.test.ts` 覆盖正常写入、`closing`/`busy` 409、`bad-lang` 400、`no-items` 400；错误响应同时有 `code` 与英文 `error`。

M3 生成：`uat_features`、聚类工作单的摘要段、`buildRoundSummaryKickoff`、相位工具集与 `/ask-uat --lang`。验收：工具在相位外拒绝；语言指令只出现在 `buildRoundSummaryStep`（聚类与 Regenerate 共用），聚类规则段与 items 字段说明里一个语言词都没有。

M4 页面：字典、tab、交付视图、语言开关、宽度统一。验收：`pnpm ui:typecheck`、`pnpm ui:build` 通过；两语言截图各一张；切 tab 顶栏零位移；窄屏单列。

M5 收尾：README / README.zh-CN / CHANGELOG / AGENTS.md、设计稿提交。验收：文档能独立读懂新视图与语言开关；`CHANGELOG.md` 的 `## Unreleased` 有顶格条目。

## Verification

- `pnpm typecheck`、`pnpm test`、`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:check` 全绿。
- 新增单测：语言解析、`lang` 最新生效、`features` 最新生效与悬空 id、`round.counts` 三种回退、`uat_features` 校验（0 条、17 条、空文本、超长）、`/api/lang` 与 `/api/regenerate` 的状态码、聚类工作单前段不含语言词而摘要段含。
- Playwright（mock state + 构建产物）：英文/中文各一张全页截图；12 条时两列、第 7 条起在右列；16 条时仍两列且行高自适应；空状态与 Regenerate 禁用；切 tab 前后顶栏元素坐标一致。
- 真机：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`；再在一个有变更记录的项目里跑 `/ask-uat`，确认清单自动出现、`/ask-uat --lang cn` 能在页面开着时把页面切成中文。

## Risks

工作单里的语言指令可能扩散成模型后来所有输出都用该语言。缓解：这句只写在 `buildRoundSummaryStep` 里，且明确限定「这份清单」；聚类规则与 items 都不带；AGENTS.md 把这个例外写成一句可检查的话，单测断言聚类工作单的前半段没有语言词。

整页 i18n 会漂移：以后新增文案只写英文。缓解：单一字典 + `Record<Key, string>` 类型 + 一条断言两张表键集合相同的单测；缺键在 `ui:typecheck` 就红。

中文与英文的长度差会让两列错位。缓解：行高不固定、按内容长；`text` 上限 200 字符；「一屏放下」是目标不是保证，超出就滚动。

另外记一笔已知代价：旧版本的插件读到 `features`/`lang` 会把它们当坏行计入 `skipped` 并弹警告。这是账本事件向前兼容的既有行为，不额外处理。

## Open questions

1. 终端是否需要一条 `/ask-uat summary` 在页面关着时也能重生成？当前只做了页面按钮。要的话加一个子命令，属小改。
