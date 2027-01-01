# SPEC: `/ask-uat` 第三个页签 `Changelog` —— 把已聚类的变更写进 changelog

## Context

`/ask-uat` 的页面今天只有两个视图：`Checklist`（验收清单）与 `Shipped this round`（本轮交付）。前者是待办，后者是给同事看的轮次摘要；两者都不写 `CHANGELOG.md` / `CHANGELOG.dev.md`。

变更记录（`.agents/implementations/`）加验收项已经具备写版本条目的信息量，但缺一个把它们落成 changelog 条目的入口。现在只能人工抄，或者等到发版那一步被门禁挡住（本仓 `pnpm release` 的物料预检会因 `## Unreleased` 没有顶层条目而中止）。

两个文件的约定在项目之间并不一样。本仓是单文件：`CHANGELOG.md` 里写 `## Unreleased`，`pnpm release` 把这个标题改名成版本号，空段落直接拒绝发版。moonbaby 是双文件：开发期条目写 `CHANGELOG.dev.md`，发版脚本把条目归档成 `CHANGELOG.md` 顶部的新版本章节并删掉 dev 文件。页签要按项目里实际存在的那一套走，不要求项目二选一。

`/ask-uat` 可以随时打开，不一定刚跑完一轮聚类。所以 Changelog 页签必须相对独立：没有 pending 记录、没有本轮摘要、没有新内容时也能用。

## Goal

`/ask-uat` 的页面多一个 `Changelog` 页签，位置在 `Shipped this round` 右边。打开它能看到项目当前 changelog 的现有条目（只读），以及一份由模型根据「已聚类的变更记录 × changelog 现有内容」起草的条目草稿。每条默认选中，可以逐条排除；选好目标（`Unreleased`，或 changelog 里已有的某个版本）后点「更新」，未排除的条目被追加进对应文件，已写入的条目从草稿里消失。

## Scope

In：第三个页签（同一服务器、同一条 SSE、同一份状态）；现有 changelog 内容的只读预览；模型起草工具 `uat_changelog`；条目草稿与写入记账两种账本事件；`/api/changelog/generate` 与 `/api/changelog/write` 两条路由；写入 `CHANGELOG.md` / `CHANGELOG.dev.md`（只追加）；页面双语文案；设计稿新增一块板。

Not in：新版本递增按钮与手动版本号输入（因此不需要 semver 校验）；在 `CHANGELOG.md` 里新建 `## <新版本>` 段落；改写或删除已有行、重排段落；自动创建缺失的 changelog 文件；改发版脚本（`pnpm release` 的门禁与归档逻辑不动）；给别的项目加发版门禁；终端命令（见 Open questions）。

## Decisions

D1 — 页签是页面内的第三个 tab，不另开页面：同一个服务器、同一条 SSE、同一份状态，切视图不丢正在编辑的打回备注。

D2 — 页签相对独立：不读 `features`（本轮交付摘要），不依赖 pending 记录，不依赖本轮聚类。`/ask-uat` 随时打开都能用；没有新内容时页签照常显示现有 changelog 与「没有可写条目」的空状态，且不发模型回合。

D3 — 条目来源是**已聚类的变更记录**（记录已挂在存活验收项上，不管勾没勾、打没打回），减去已经写进 changelog 的部分。判定用两把尺子：账本记账是权威（记住本页签写过的记录 id），工作单同时把 changelog 现有内容交给模型，让它不重复人工已写的条目。

D4 — 条目文案由模型写：新增 `uat_changelog` 工具，一次调用写整份草稿（原子，最新一条生效），与 `uat_features` 同一套形状。

D5 — 条目格式固定：无模块名前缀、无连接符；中文是顶格的短横线加空格开头的一行，英文是缩进两个空格后同样以短横线加空格开头的一行，每条恰好两行（字节形状见 Data & contracts）。

D6 — 固定中英双语，不跟随页面语言开关，也不跟随目标文件的现有写法。后果：升级后的 whats-new 启动提示只显示中文那行（既有解析器只读顶格 bullet）。

D7 — 写入目标跟随项目现有约定。选 `Unreleased`（默认）时：有 `CHANGELOG.dev.md` 就追加到 dev 文件末尾；只有 `CHANGELOG.md` 就追加到 `## Unreleased`（段落缺失时新建）。选已有版本时：追加到 `CHANGELOG.md` 里那个 `## <版本>` 段落末尾（dev 文件存在时这个选项照常保留）。

D8 — 版本选择器的选项 = `CHANGELOG.md` 里已有的 `## <版本>` 段落 + `Unreleased`，默认 `Unreleased`。没有版本段落时只有 `Unreleased`。两个文件都不存在时页签只提示，不自动创建。

D9 — 「更新」由扩展进程直接写文件，不经模型回合、不经工具调用；只写这两个白名单文件，只追加，不重写其它字节。写成功后往账本追加一条写入事件，写入失败的条目不记账、草稿不变。

D10 — 每条默认选中，行首有排除控件；点一下排除，该行加删除线并变灰。排除状态只存在页面里，不写盘，刷新后回到默认全选。

D11 — 生成时机：页签里还没有草稿事件、且存在候选记录时，首次打开自动生成一次；之后只在点「重新生成」时重写。候选为 0 时不发回合。模型判定「没有可写条目」时写一份空草稿，这样自动生成不会每次打开都重跑。

D12 — 点「更新」后，写入成功的条目从草稿里消失（派生时隐藏），被排除的条目留在草稿里，可以换个目标再写。

D13 — 双语固定意味着工作单必须点名「中文一行 + 英文一行」。本仓不变量是「全仓禁止对模型的语言指令」，唯一例外是 UAT 的 `buildRoundSummaryStep`。这一轮需要崔总批准把例外扩到 changelog 工作单，并同步 AGENTS.md。

D14 — `/ask-uat --clean` 清空草稿（追加一份空 `changelog` 事件），但不清除写入记账：已经写进 changelog 的记录仍然算已写。

D15 — 账本只追加，新事件类型进 `.agents/uat/ledger.jsonl`。旧版本插件读到新事件会当坏行跳过并告警，这是既有的向前兼容行为。

## Approach

页签分上下两块：上面是目标 changelog 的现有条目（只读、可折叠），下面是草稿、版本选择器与「更新」按钮。数据全部来自 `/api/state` 新增的 `changelog` 块，页面自己不解析文件。

服务端新增一个薄模块 `changelog.ts`，负责两件事：把两个文件解析成「段落 → 条目」的结构供页面预览与工作单使用；按目标把条目追加进去。解析与插入点计算是纯函数，IO 只有读整文件与写整文件两处，写入前先重新读一次文件，避免用页面打开时的旧快照覆盖别人刚写的字节。

候选集合在服务端算：存活验收项关联的记录，减去写入记账里的记录。派发工作单时把候选记录（id、标题、行为句、hint、area）与两个文件的现有内容一起交给模型，规则写在工作单里，工具只负责校验与落账。

写入时页面把选中的条目连同目标一起 POST 过来；服务端核对每个条目确实在当前草稿里（防止页面拿的是旧快照），写入成功后追加 `changelog-write` 事件并广播 `state`，页面刷新后已写条目自动消失。

## Data & contracts

条目在文件里的字节形状：

```text
- 新增 Changelog 页签，可从未进版本的变更记录生成条目。
  - A new Changelog tab drafts entries from change records that no version covers yet.
```

写入规则：只追加，不重写。插入点 = 目标段落的最后一行非空行之后；段落与下一个 `## ` 标题之间保持恰好一个空行；文件其余字节不动。dev 文件视为扁平条目列表，`#` / `>` 开头的说明行原样保留、不当条目。

段落解析：`## <heading>` 开一段，heading 里第一个 `X.Y.Z` 视为版本号（沿用 whats-new 的口径）；`## Unreleased`（大小写不敏感）是未发版段落；`## Unreleased` 缺失且需要写入时，在 `# Changelog` 标题之后、第一个 `## ` 之前新建（文件没有 `# Changelog` 标题就插在文件顶部）。

账本事件（`.agents/uat/ledger.jsonl`，只追加，最新一条生效）：

```json
{ "type": "changelog", "entries": [ { "zh": "…", "en": "…", "reports": ["2026-12-31_1200_slug"] } ] }
{ "type": "changelog-write", "target": "unreleased", "file": "CHANGELOG.dev.md", "entries": [ { "zh": "…", "en": "…", "reports": ["…"] } ] }
```

`changelog` 是草稿，空数组合法（= 没有可写条目）。`changelog-write` 是记账，`target` 取 `unreleased` 或 `version`，`version` 目标时带版本号字段。派生规则：所有 `changelog-write` 事件里的 `reports` 并集 = 已写集合；草稿条目若其 `reports` 全部落在已写集合里则从页面隐藏；候选 = 存活验收项关联的记录 − 已写集合。

校验：`zh` / `en` 非空、单行（不含换行）、各不超过 `MAX_CHANGELOG_LINE_CHARS`（400）；`reports` 至少一个 id，未知 id 丢弃并在工具返回里点名（与 `uat_features` 的 `items` 同一口径）；条目数不超过 `MAX_CHANGELOG_ENTRIES`（24，载荷护栏不是目标）。

`/api/state` 新增的块：

```ts
changelog: {
  files: {
    dev: { path: string; exists: boolean; entries: string[] };
    main: { path: string; exists: boolean; unreleased: { exists: boolean; entries: string[] };
            versions: Array<{ version: string; heading: string; entries: string[] }> };
  };
  draft: Array<{ zh: string; en: string; reports: string[] }>;
  generatedAt?: string;
  candidates: number;
}
```

路由：

- `POST /api/changelog/generate` —— 派发工作单。模型忙 → 409 `busy`；候选为 0 → 400 `no-candidates`；派发抛错 → 500 `could-not-send`。
- `POST /api/changelog/write` —— body `{ target, version?, entries }`。页面正在关闭 → 409 `closing`；`entries` 为空 → 400 `nothing-selected`；条目不在当前草稿里 → 409 `stale-draft`；两个文件都不存在 → 409 `no-changelog`；版本段落找不到 → 409 `unknown-version`；写盘失败 → 500 `write-failed`（不记账、草稿不变）。成功 → 追加 `changelog-write`、广播 `state`、返回新 payload。

工具 `uat_changelog`：参数 `entries`（整份草稿），相位内或 generate 的单轮授权内可写，空数组合法。

工作单 `buildChangelogKickoff`：候选记录（id | 标题 | 行为句 | hint | area）+ 两个文件现有内容（各带上限，超出截断并注明）+ 规则（每条中文一行 + 缩进英文一行；无前缀无连接符；已被现有条目覆盖的不重复；没有用户可见变化的不写；相关记录合并成一条；条目数跟随变更集）。这是本轮唯一需要点名语言的地方，见 D13。

## Files

- `src/features/uat/constants.ts` —— 新增 `UAT_CHANGELOG_TOOL`、`MAX_CHANGELOG_ENTRIES`、`MAX_CHANGELOG_LINE_CHARS` 与文件内容上限。
- `src/features/uat/changelog.ts`（新）—— 两个文件的解析、段落定位、条目渲染与追加写入；解析与插入点是纯函数。
- `src/features/uat/changelog-tool.ts`（新）—— `uat_changelog` 工具：整份草稿、校验、落 `changelog` 事件。
- `src/features/uat/ledger.ts` —— 新增 `changelog` / `changelog-write` 事件类型、校验与派生（草稿、已写集合、候选数、已写条目隐藏）。
- `src/features/uat/prompt.ts` —— 新增 `buildChangelogKickoff`。
- `src/features/uat/server.ts` —— payload 增 `changelog` 块；新增 generate / write 两条路由。
- `src/features/uat/index.ts` —— 注册工具、generate 派发（空闲守卫 + 单轮授权）、`--clean` 清草稿。
- `ui/uat/api.ts` —— `changelog` 类型与两个请求函数。
- `ui/uat/App.tsx` —— 第三个页签、现有内容只读预览、草稿列表（排除控件 / 删除线 / 变灰）、版本选择器、更新按钮、错误提示。
- `ui/uat/i18n.ts` —— 新文案键，中英两表都补。
- `ui/uat/styles.css` —— 页签样式。
- `design/ask-uat.ptr` —— 新增 Changelog 板（实施前给崔总看截图）。
- `AGENTS.md` —— 不变量例外扩到 changelog 工作单；`Feature: uat` 补决策与已验证。
- `CHANGELOG.md` —— `## Unreleased` 加一条（提交物料）。

## Milestones

M1 — 解析与写入内核。`changelog.ts` + 单测：版本段落解析、`## Unreleased` 定位与新建、dev 文件追加、条目渲染、同版本内追加。验收：三种目标各有用例，且对现有文件只改动插入点（逐字节比对）。

M2 — 账本事件与工具。`ledger.ts` 的两种事件 + 派生、`changelog-tool.ts` + 单测。验收：草稿最新一条生效、空草稿合法、已写条目隐藏、候选计算、工具校验（空行 / 超长 / 未知记录 id / 整份原子）。

M3 — 路由与派发。`server.ts`、`index.ts`、`prompt.ts` + 单测。验收：generate 的 busy / no-candidates 守卫、write 的 stale-draft / no-changelog / unknown-version / write-failed 分支、失败不记账、`--clean` 清草稿但保留记账。

M4 — 页面。`ui/uat/*` + 设计稿 + 浏览器回归。验收：第三个页签与前两个共存、只读预览、排除控件的删除线与变灰、版本选择、更新后已写条目消失、双语文案；`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:test:browser` 绿；设计稿 `validate` 0 error 并截图给崔总。

M5 — 文档与物料。AGENTS.md、CHANGELOG.md 的 `## Unreleased` 条目。验收：`pnpm typecheck` 与 `pnpm test` 全绿。

## Verification

命令：`pnpm typecheck`、`pnpm test`、`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:test:browser`；本轮不引入新宿主 API，`pnpm check:compat` 是否重跑由崔总定。

真实冒烟：tmux + `pi --no-extensions -e ./src/index.ts`，跑 `/ask-uat` → 打开 Changelog 页签 → 自动生成 → 排除一条 → 点更新 → 核对文件内容与账本事件。

手工检查：单文件项目（本仓形状）与双文件项目（moonbaby 形状）各跑一次；`## Unreleased` 缺失时新建；同版本内追加不产生重复行；候选为 0 时不发模型回合；两个文件都不存在时只提示。

## Risks

写盘绕过权限闸门。`/ask-perm` 管的是工具调用，扩展自己写文件不经过它。缓解：只写这两个白名单文件、只追加、写前重读、失败不记账；这三点写进 `changelog.ts` 的注释与测试。

模型重复生成已覆盖的条目。人工写进 changelog 的条目不在记账里，模型只能靠读文件判断。缓解：工作单带文件现有内容 + 记账双保险；页面保留逐条排除；写入后记账。

旧版本插件把新事件当坏行。同一份账本被老版本打开时会跳过新事件并弹警告。缓解：事件校验严格、老版本行为已知（只跳过不崩）；在 AGENTS.md 的已知边界里写明。

双语工作单与语言不变量冲突。不改不变量就过不了 review。缓解：D13 已经把它变成一次显式批准 + AGENTS.md 同步，实施前先落这一条。

## Open questions

1. 是否需要终端命令（例如 `/ask-uat changelog`），让页签没打开时也能起草？—— 崔总。
2. 「已聚类」当前包含已打回（sent back）项的记录（按「已聚类的都算」）。若要排除打回项，只改候选计算一处过滤 —— 崔总确认。
3. 选「已有版本」写进 `CHANGELOG.md` 的旧版本段落时，是否需要页面上再确认一次？当前按不确认、直接写 —— 崔总确认。
