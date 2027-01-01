# pi-toolkits Project Guidelines

## 记忆与索引

本仓按 agent-framework v1 放东西：给 agent 看的记忆在 `.agents/`，计划在 `specs/`（人审）。

| 想知道 | 读 |
| --- | --- |
| 记忆的写规则、预算、压缩办法 | `.agents/memory/README.md`（契约，写之前先读） |
| 分层、版本基线、仍生效的决策记录 | `.agents/memory/ARCHITECTURE.md` |
| 已收口的里程碑（摘要 + 证据指针） | `.agents/memory/FINISHED.md` |
| 延期项与各自的触发条件 | `.agents/memory/FUTURE.md` |
| 还要做什么、欠着什么债 | `specs/PLAN.md` |
| 改过什么、证据在哪 | `.agents/implementations/`（一次一记，不改写） |

本文件只放：不变量、命令、宿主兼容纪律、各 feature 的现行规格与已验证结论。AGENTS.md 当前超预算，
压缩计划（按章节列了去处）记在 `specs/PLAN.md`。

## Package Management

- **This project uses `pnpm` as the sole package manager.**
- Use pnpm equivalents for everything:
  - `pnpm install` / `pnpm add -D <pkg>` / `pnpm remove`
  - `pnpm publish` (never `npm publish`)
  - `pnpm dlx <pkg>` instead of `npx`
  - `pnpm typecheck` / `pnpm test` for scripts
- Do **not** run `npm install`, `npm publish`, `npx`, or `npm whoami` in this
  project — always use the pnpm form. **One exception, in CI only**: the release
  workflow publishes with `npm publish` because pnpm's own OIDC exchange is
  rejected by the registry (see Release); that token never touches this machine
  and no dependency is installed with npm there.

## 文案语言（不变量）

- **运行时能看到的文本一律英文**：`ctx.ui.notify`、选择器标题/选项、footer 状态、拒绝理由与
  审计报告、工具声明（`description` / `promptGuidelines` / 参数描述）、发给模型的提示词
  （如 `REVIEW_PROMPT`、`scratchpad` 声明）与系统提示横幅。测试断言写对应英文子串。
  唯一例外是下一条的 UAT 浏览器页面；终端通知与命令面板仍保持英文。
- **全仓禁止对模型的语言指令（每一字节）**：不得在任何提示词、工作单、落盘字段里要求模型
  用某种语言写文件或沟通——语言由模型自判（看项目文档自然跟随）。库内文案用英语是我们
  自己的输出选择，不是对模型的要求（2026-11-06 崔总定稿；init 曾在工作单里写
  `Prose language for anything you write: English.`、在 state.toml/plans 落盘 `lang`/
  `language` 字段，模型把它们连成「用英语」的证据链，全部清除并加了 `/ask-init scrub`）。
- **窄例外（UAT 页面与它的摘要段，2026-12-08 崔总定；2027-01-01 扩到 changelog 工作单）**：
  `/ask-uat` 的浏览器页面整页双语，文案跟随项目账本里的 `lang`（`en` / `cn`，默认 `en`）；
  `buildRoundSummaryStep` 与 `buildChangelogKickoff` 是全仓**仅有的两处**允许写「用某种语言写这份清单」的地方
  （后者固定中英双语：每条一行中文 + 缩进一行英文，不跟随页面语言开关）。聚类工作单、验收项字段说明、
  其它任何工作单都不带语言要求；`lang` 只作为 UAT 账本事件存在，不进 state.toml/plans。例外之外仍按上面两条执行。
- 中文只保留在：源码注释、`README.zh-CN.md`、`AGENTS.md` 与本仓内部维护脚本；以及 init 按
  `--lang` 渲染的框架生成文件（见 Feature: init）。

## 设计稿（`design/`）

界面设计稿的唯一目录是仓库根的 `design/`（没有就建），格式一律 `.ptr`，文件名 `<feature>.ptr`
（一块 board 一个界面）。`design/` 与其中的设计系统文件一起进 git，但不进构建产物。

- **只走 paintress**（MCP `paintress_*` / CLI `paintress`）。`design/__preset.ptr` 与
  `design/__components.ptr` 是 paintress 维护的项目设计系统（token / 组件库），**不手写、不挪走、
  不改成 `.pen`**；画之前先 `preset list` + `component list`，能用 token 就不贴裸值。
- 开工先 `paintress web`（幂等）；改完 `validate`（errors 必须 0）并 `screenshot` 自己看一眼；
  收工 `paintress_clear_changes`。
- **设计稿不是运行时资产**：先给崔总看截图/查看器，他确认后才改 `ui/` 下的实际代码。
- board 内文案用英文（与运行时文案同语言），中文只放在看板的说明注释里。

## pi 宿主兼容

**核心纪律：兼容区间是实测结论，不是愿望——而且只能往回测。** 上游只会向前发版，
未来版本尚不存在、无从验证，所以对未来的任何“兼容到 X”都是无据的许愿，**不进声明**。
策略是两条方向相反的规则：

1. **强制窗口 = 最近 4 条已发布中版本线**：窗口内每个已发布版本必须绿。做不到就改
   我们自己的代码——硬编码老形状、继续用即将废弃但还能用的宿主接口，无论用什么办法。
   **窗口红不是抬下限的理由**（抬下限 = 对使用者毁约）。
2. **向后探针 = 窗口之下再最多 6 条线（合计 10 条）**：窗口绿了以后继续往更老的方向
   探。能兼容就继续往下，**一旦某条线兼容不上就停在那里，不为它改代码**。
   探针比窗口长（6 vs 4）是崔总 2026-12-12 定的：上游发版速度变快，窗口每滑一格就丢一条
   实测线，探针不加长的话 floor 会被发版节奏推着往上走；多两条让“早就不动了的老宿主”
   继续留在声明里。

**对外只展示一个数：实际兼容下限（public floor）** = 从最新已发布版本向下**连续全绿**的
最老版本。使用者不需要知道 4 版强制政策，只需要知道 `pi >= <floor>`。它写进
`peerDependencies`（`>=<floor>`，**不写上界**）和 README 的 Requirements / badge。

**对外文案的写法（与内部政策严格分开）**：宣传面只给「实测结论」——`pi >= <floor>`、
已验证区间 `<floor> – <最新实测版本>`、无上界；**窗口 / 探针 / 「窗口红改代码不抬下限」
这一整套内部规则只住在本文件**，不得写进 README（含 Requirements、命令速查、贡献者须知）、
CHANGELOG、npm description/keywords 等任何对外文案。理由：这些规则是我们的工作方式，
对使用者既无用又会被读成承诺（一旦某轮窗口因故未跑满，用户会当成毁约而不是维护节奏）。

（当前：强制窗口 1.9 / 1.10 / 1.11 / 1.12，1.9 线含 1.9.0 与 1.9.1，1.10 / 1.11 / 1.12 各只有 .0；
向后探针（6 条）1.8 / 1.7 / 1.6 / 1.5 / 1.4 / 1.3 **六条线全绿**（矩阵每版 1194 项全过，无跳过），
1.3.0 已是本轮探针额度的最老一线；再往下的 1.2.x / 1.1.x / 1.0.x / 0.99.x 本轮不在探针预算里
（1.2.0 上一轮刚实测全绿，但本轮没重测，所以不进声明——
没实测过的版本不上对外文案）；更早的向后探针停在 0.87.x（`defaultActive` /
`parentToolCallId`，不为它改代码），逐轮历史见 `.agents/memory/FINISHED.md`；
**public floor = 1.3.0**，peer 写 `>=1.3.0`，实测覆盖 1.3.0 → 1.12.0。）

- 窗口每随一条新版本线发布向前滑一格（窗口恒定 4 条），掉出窗口的老线不是“坏了”，
  只是不再被强制保持绿色；它还在不在对外下限里，由**探针**说话：探得到就继续算兼容，
  探不到就停。历史：0.86.x → 0.87.x（2026-10-10，1.1 发布）→ 0.99.x（2026-10-13，
  1.2 发布）→ 1.0.x（2026-10-17，1.3 发布）→ 1.1.x（2026-10-23，1.4 发布）→
  1.2.x（2026-11-04，1.5 发布）→ 1.3.x（2026-11-20，1.6 发布）→ 1.4.x（2026-11-30，1.7 发布）→
  1.5.x（2026-12-05，1.8 发布）→ 1.6.x（2026-12-10，1.9 发布）→ 1.7.x（2026-12-11，1.10 发布）→
  1.8.x（2026-12-23，1.11 发布）→ 1.9.x（2026-12-28，1.12 发布）。
  README 的 Requirements 段、badge、源码注释里的「已验证区间」都随实测结果同步修改。
- **peer 声明规则**（pi ≥ 0.99 启动时校验）：宿主提供的包（`@earendil-works/pi-*`）
  **只能**放进 `peerDependencies`，进 `dependencies` 会被 pi 告警
  「Host-provided extension packages must be declared in peerDependencies」。
  其中 `pi-tui` 用 `"*"`（运行时由宿主 virtual modules 重定向到宿主副本，值导入
  也不需要 `dependencies`）；`pi-coding-agent` 用实测支持区间——pi 托管安装禁用
  peer 解析（`--legacy-peer-deps` / `--omit=peer`），区间不参与安装求解，只作兼容声明。
  **`typebox` 同样是宿主提供包**（`resource-loader.js` 的 `HOST_PROVIDED_EXTENSION_PACKAGES`
  同时含 `typebox` 与 `@sinclair/typebox`）：`peerDependencies: "*"` + `devDependencies`
  放具体版本供 typecheck，进 `dependencies` 会触发同一条告警（2026-10-23 按 1.4.0 源码
  复核；2026-12-28 逐版本哈希复验：`HOST_PROVIDED_EXTENSION_PACKAGES` 这段声明在
  1.3.0 → 1.12.0 全区间逐字节相同（10 个成员、顺序一致），所以规则不变。文件本身在
  1.5.0、1.6.0、1.10.0、1.11.0 各变过一次（1.10.0 改的是 context 文件按 realpath + 平台大小写
  去重；1.11.0 只把 `resolveExtensionLoadPath` / `loadExtension` 的 `resolvePath` 调用去掉
  `{ normalizeUnicodeSpaces: true }` 选项，`normalizePath` 同次移除了该选项），动的都不是这段集合）。
  peer 区间 = `>=<public floor>`，**没有上界**——上界只能是“兼容到未来某版”的许愿，
  而我们没有能力兼容未来版本。不要在区间里手推任何与 probe 无关的数字；
  下限由 `pnpm check:compat` 算出并校验（不一致直接判失败）。
  （规则按 pi 1.4.0 源码核实：`resource-loader.js` 只校验 `dependencies` 成员，
  peer 区间不被检查；pi 升级时重新确认。）

### 一条命令跑完纪律：`pnpm check:compat`

`scripts/check-compat.mjs` 从 npm 枚举已发布版本、自己推导目标集合，逐版本验证：

| 集合 | 范围 | 判定 |
| --- | --- | --- |
| window（强制） | 最近 4 条中版本线内**全部已发布版本** | 必须全绿；红 = **改我们的代码**（硬编码/沿用老接口），**不得抬下限** |
| probe（只探测） | 窗口之下最多 6 条线（合计 10 条），按线从新到老走 | 红 = **停**，不为它改代码；绿就继续往下 |
| public floor | 从最新版本向下连续全绿的最老版本 | 写进 peer（`>=floor`）与 README，是使用者唯一看到的数 |

每个版本跑：`pnpm install`（`@earendil-works/*` 家族用 `overrides` 钉在宿主同版本）
→ `tsc --noEmit` → `vitest run` → `check-keybindings`（`PI_HOST_PKG` 指向该沙箱）
→ 对 patch/mirror 目标的宿主 dist 文件做哈希比对（基线 = 最新窗口版本）。
脚本校验 `package.json` 的 peer 区间 == `>=<实测下限>`，不一致即失败——**声明必须跟着实测走**。

- `--skip-tests`（只装 + dist + 键位，快速回归）、`--versions a,b`（只测指定版本，跳过策略判定）、
  `--keep`（保留沙箱排查）、`--window/--probe`（显式改策略旋钮，默认 4/6）
- 沙箱落在 `os.tmpdir()`：**不要在 `/mnt/c` 等 Windows 挂载盘上跑 pnpm/vitest**，
  那里 1 秒的测试要跑 2 分钟（I/O 慢两个数量级）
- 家族钉版本的由来（2026-10-13 实测）：老宿主的 `^1.0.x` 依赖会把 `pi-codemode`
  等兄弟包浮动到最新版，而新版删掉了老宿主 dist 仍在 import 的
  `MCP_TYPESCRIPT_PREAMBLE`，vitest 在 import 阶段就炸——那是上游浮动解析的噪声，
  不是宿主兼容性问题。`overrides` 必须写在 `pnpm-workspace.yaml`（pnpm 12 不再读
  package.json 的 `pnpm` 字段，写了会静默失效），脚本按此生成沙箱配置。
- 脚本报「resolved X, expected Y」或「deps floated」= 该次验证无效，先修沙箱再谈结论。

### 版本迁移流程（上游发布新版本后逐条执行）

触发条件：`npm view @earendil-works/pi-coding-agent dist-tags` 的 `latest` 变了。

1. **先读上面的策略，不要现场推演区间**：窗口 = 最近 4 条已发布中版本线（强制；小版本不单独占窗口名额，但线内每个已发布小版本都进强制矩阵），探针 = 再往老
   最多 6 条（只探测），对外只有 public floor 一个数。任何「上界 / 兼容到未来某版」都不该
   出现在声明里。
2. **升依赖**：`pnpm add -D @earendil-works/pi-ai@^X.Y.0 \
   @earendil-works/pi-coding-agent@^X.Y.0 @earendil-works/pi-tui@^X.Y.0` → `pnpm install`
   （本项目只用 pnpm；`pnpm-workspace.yaml` 里 pnpm 自己写的字段不要手工改）。
3. **本地门禁**：`pnpm typecheck && pnpm test`。新宿主导致的红属于窗口义务，先修到绿。
4. **跑矩阵**：`pnpm check:compat`（默认 window 4 + probe 6）。它自己从 registry 推导集合、
   沙箱钉家族版本、逐版本 install/tsc/test/键位/dist 哈希，并在 peer 下限与实测不符时判失败。
5. **窗口红 → 改代码，不许改策略**。手段按优先级：① 运行时能力探测（有就用新 API，没有走旧
   路径）；② 类型层兼容（结构化类型 / `satisfies` / 新字段当可选处理）；③ 保留旧 API 调用点。
   **禁止**：删测试、放宽断言、把失败版本移出窗口、抬下限、加「仅旧版本静默跳过」的旁路。
6. **探针红 → 只记录，不改代码**。记下第一个失败版本、首个错误与原因分类（缺字段/类型/行为），
   写进提交信息与 AGENTS.md 的「当前」行；public floor 就停在它上面那条线的最老版本。
7. **dist 漂移人工判读**（脚本只报哈希不同，不判性质）：`npm pack <pkg>@<旧> <pkg>@<新>`
   解包后 diff —— ① 运行时 patch 目标：`modes/interactive/components/model-selector.js`、
   `core/agent-session.js`（`cycleModel`）；② 镜像源：`core/compaction/compaction.js`、
   `core/compaction/utils.js`、`core/usage-totals.js`；③ 我们 import 的扩展 API 类型
   `core/extensions/types.d.ts`。有变化 → 同步代码，或按「两类区间声明」规则改注释。
   pi-tui 也 diff 一次（`components/select-list.js` / `settings-list.js` / `tui-alt-screen.js`）。
8. **真机冒烟**：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`
   —— 无 Extension 警告、回 `OK`（1.2+ 起输出被截断会 exit 1，看到非 0 先查这一点）。
9. **键位**：`pnpm check:keybindings`。有 🔴 或真机按不出来 → **只上报崔总，不动键**（见下节）。
   真机把声明的每个键各按一次（当前：`ctrl+a` 选择器内、`ctrl+j` 仅收藏列表、`ctrl+alt+y` 全局）。
10. **同步对外展示（逐项核对，缺一不可）**：

    | 位置 | 要写的内容 |
    | --- | --- |
    | `package.json` → `peerDependencies["@earendil-works/pi-coding-agent"]` | `>=<public floor>`，**无上界** |
    | `README.md` / `README.zh-CN.md` 的 badge | 文案 `pi >= <floor>` + badge URL 里的版本号 |
    | README 的 `Requirements` / `版本要求` | floor + 已验证到的版本范围 + 无上界（**用户向**：不解释 4 版政策） |
    | README 功能段（如 compact 的镜像/预算描述） | 第 7 步的漂移若影响该功能，同步描述 |
    | README 命令速查里的 `pnpm check:compat` 一行 | 只写「校验声明的下限与实测一致 / 可复现该结论」，**不写窗口与探针的数量**（内部政策不进对外文案，见上文「对外文案的写法」） |
    | AGENTS.md 的「当前」行 | 窗口线 / 探针线 / 停在哪个版本及原因 / floor / peer |
    | AGENTS.md「内建行为同步义务」 | 新窗口 + 逐文件变化结论 |
    | AGENTS.md 各 feature 的「已验证」块 | 窗口 + 探针结果 + floor + 测试数 |
    | 源码注释 | 支持声明跟 floor；逐版本事实按实际 diff（两类分开写） |

    **收尾公示（完成判据，不是可选项）**：矩阵跑完后，把**这一轮实测出来的最终兼容范围**
    写到对外可见的地方——`peerDependencies` = `>=<floor>`；README badge 与
    `Requirements` / `版本要求` 首句 = `pi >= <floor>`；同段写明已验证区间
    `<floor> – <最新实测版本>`（每次升级后**重算并改写**，不是累加历史）与「无上界」。
    漏改或留着上一轮的版本号 = 这一轮没做完：对外宣称的区间必须与 `pnpm check:compat`
    的 verdict 逐字对得上（脚本会校验 peer，badge/正文靠人核对）。

11. **提交（发版由崔总本人按）**：提交信息必须包含：新窗口线、窗口为何绿（或改了哪些代码）、
    探针停在哪 + 原因、public floor 与 peer、对外公示的区间、dist 漂移结论、键位结论、冒烟结果。
    **agent 的工作到本地提交为止**——不推送、不发版；`pnpm release patch`（纯兼容性维护走
    patch）由崔总执行，不要自己跑（见 Release 节首条）。

**脚本测不到、必须人工补的三件事：**

1. **判断 dist 漂移的性质**——脚本只报「哪些文件与基线不同」，不判断是否影响我们，
   要人读 diff。重点：运行时 patch 目标 `ModelSelectorComponent`
   （`modes/interactive/components/model-selector.js`）与 `AgentSession.cycleModel`
   （`core/agent-session.js`）、镜像源 `core/compaction/{compaction,utils}.js`、
   以及我们 import 的扩展 API 类型（先例：1.2.0 把 `BeforeAgentStartEvent` 拆成
   user/custom 判别联合、`ToolInfo` 新增 `reachesTools`；1.3.0 只新增
   `supportsMidConvoEffort`/`sessionShareDestination` 与 `formatReadLineRange` 导出，
   全为增量；1.4.0 的 `types.d.ts` 一字未动，但 `compaction.js` 改了摘要输出预算与
   split-turn 的 `/compact <instructions>` 传递 —— 两处都属镜像义务，已同步）。
   取 tarball 用 `npm pack <pkg>@<ver>`（只下载不解包安装，不属
   Package Management 禁止的 install/publish；不要用 `npx`）。
2. **真实 pi 冒烟加载**：
   `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`
   ——无 Extension 警告、正常回包。沙箱跑的是 mock，冒烟才是真宿主加载路径。
3. **真机按一次键**——宿主表空闲 ≠ 机器层空闲（见下节）。

**键位冲突检查义务（每次宿主升级必跑，结论必须上报）：**

pi 升级本身就能把「我们没动过的键」变成死键——先例一：`favorites` 的 `ctrl+f`。
pi 1.0 起 `tuiMode` 默认 `fullscreen`（0.87–0.99 默认 `regular`），fullscreen 下
`TuiAltScreen.handleViewportInput()` 先于对话框消费 `tui.altScreen.search`，而该绑定在
Windows/WSL 上解析为 `ctrl+f` —— 于是选择器永远收不到按键。**升级前能用 ≠ 升级后能用，
「我机器上按一下」不算验证。**

先例二：`ctrl+alt+f` 在 pi 层全绿（脚本审计通过、字节可区分），却被 Windows 侧
截图工具作为全局热键截走——**宿主表空闲 ≠ 机器层空闲**。候选键除了跑脚本，
还必须在真机按一次，确认按键真的到得了应用。

**冲突/疑似冲突发现后的顺序：先上报崔总，再动键。** 升级时若矩阵的 keys 列出现
红项，或真机按不出来，升级这一轮只做「发现 + 候选键审计 + 影响面」——换键是产品决策
（键位族、记忆点、机器层习惯都参与），等崔总定。上报内容至少包含：哪个键、被谁在哪层
消费（tier + 具体 binding id）、`pnpm check:keybindings <候选...>` 的候选审计结果。

- **跑 `pnpm check:keybindings [候选键...]`**：它用宿主自己的 `matchesKey` + 已解析键位表
  （含平台/WSL 差异与用户 `keybindings.json`）核对插件声明的每个键；新增键位时把候选键
  一并传入审。审的是 `devDependencies` 里那版宿主；要审别的版本就传
  `PI_HOST_PKG=/abs/path/to/@earendil-works/pi-coding-agent`——**必须指向装好的副本
  （有 `node_modules`）**，解包 tarball 里 dist 会因缺 pi-tui 而 import 失败；
  该失败是硬错误（旧行为是静默改用仓库那版宿主却照报目标路径，会毁掉审计证据）。
- **判定口径**（脚本按 pi-tui 真实分发顺序建模，注释里有依据）：
  - 🔴 不可接受：被 `tui.altScreen.search` 无条件消费；或非 kitty 终端下 legacy 字节等于
    可打印字符（`shift+f` = `"F"`，会偷走搜索框的输入）。有 🔴 就是死键，必须换键。
  - 🟠 可接受但不依赖：仅会话记录搜索框聚焦时才生效（`searchNext/Previous/Close`），
    对话框打开期间不生效。
  - 🟡 仅在选择器作用域内可接受：`tui.editor/input/select.*` 的绑定会被我们的
    `patch-selector` 遮蔽（先于搜索框消费）。**全局快捷键（`registerShortcut`）不得与
    宿主任何绑定重叠**，只能选完全空闲的键。
  - 🔵 需人工判断屏属（`app.*`、其余 `tui.altScreen.*`，多为树/会话/滚动屏幕专用）。
- **键位族选择**（按作用域分两类）：
  - **全局快捷键（`registerShortcut`）**：优先 `ctrl+alt+<字母>`——pi 层整个 1.0→1.3
    区间只被 `ctrl+alt+]` 占用，且 `ESC + ctrl-<字母>` 编码不依赖 kitty 协议。但
    Windows 侧截图/效率工具常绑 `ctrl+alt+<字母>`（先例二），Windows Terminal 默认占
    `ctrl+v`（粘贴）与 `ctrl+shift+f`（查找）——定键后必须真机试按。
  - **选择器作用域键**：可选「仅 🟡 遮蔽 `tui.editor/input/select.*`」的 `ctrl+<字母>`
    ——patch 在选择器内先于搜索框消费，编辑器等其它场景不受影响（先例：favorites
    的 `ctrl+a`，遮蔽的只是搜索框内的行首跳转）。注意 legacy 字节恒等：`ctrl+i` ≡ Tab
    （选择器内置的 scope 切换）、`ctrl+m` ≡ Enter（确认）——这类键不可选；
    `ctrl+j` ≡ LF 属可接受遮蔽（搜索框里换行无意义）。
- 键位变动的依据（为何不选其它候选：如 `ctrl+f` 被上游消费、`ctrl+alt+f` 被截图工具
  占、`ctrl+v` 是 Windows Terminal 粘贴、`ctrl+i` ≡ Tab）必须写在键位常量旁的注释里，
  并在 README「Implementation notes / 键位」段落同步。

**内建行为同步义务**：`compact` 的摘要 prompt 与预算公式逐字复刻 pi 内建实现，
`favorites` 的两个 patch 复刻内建语义——pi 升级时看矩阵里的 dist 漂移列，
对 `core/compaction/compaction.js`、`core/compaction/utils.js`、`model-selector.js`、
`agent-session.js` 逐文件 diff，有变化就同步代码或改正注释里的版本声明。
两类区间声明要分开写：**支持声明**（「supported window」等）必须与 peer 下限一致 /
或注明是强制窗口；**逐版本事实**（某函数在哪个区间字节级一致）按实际 diff 结果写，
不得为了对齐下限而外扩（例如 `compaction.js` 只在这里说 1.4.0 变过一次）。当前窗口 1.9.0 → 1.12.0（`compaction.js` / `compaction/utils.js` / `usage-totals.js` / `model-selector.js` 与 `core/keybindings.js` 全窗口未动；`agent-session.js` 的 1.9.1 / 1.10.0 / 1.11.0 变化（1.9.0 与 1.12.0 未动）与 `compaction.js` / `usage-totals.js` 的 1.7.0 变化见下）：
`usage-totals.js` 在 1.5.0 给 `cost` 加了 `totalFromProvider` 合并规则（已镜像；数值字段未动），窗口内再变一次是 1.7.0 的 `imageOutput`（见下），`utils.js` 最后一次变化是 1.5.1（`truncateText` 换 `sliceHead`，
只影响我们从宿主导入的序列化器），`agent-session.js` 在 1.2.0（prompt 处理
重构成 `_prepareRun`/`_startRun`）、1.3.0（tool-restore 路径）、1.4.0（溢出恢复与
tool-restore）、1.5.0（摘要请求的 auth 解析改走 stream 函数自带的 runtime；`_applyToolLoadout`
按「保留顺序 + 追加新增」稳定下来，#11495）、1.5.1（五处，见下）各变一次，
但 `cycleModel` 在 1.2.0 → 1.12.0 字节级一致（1.8.0 重构了 `prompt()` 的排队与鉴权顺序、1.9.0 只给 `getAllTools()` 加了 `outputSchema`、1.9.1 只给系统提示加了 `model` 段、1.10.0 只加了刷新该段模型的 `_currentBaseSystemPromptOptions()`、1.11.0 只加了工具直调报错钩子 `_directCallError` 并把 loadout 构造抽成 `_toolLoadout()` 供 `_applyToolLoadout` 调用、1.12.0 未动 `agent-session.js`，`cycleModel` 都不在其中），`compaction.js`
只在 1.4.0 变了一次点——摘要不再按 `reserveTokens` 设 `maxTokens` 上限（#9512），
且 `/compact <instructions>` 也追加到 split-turn 前缀（#11058）；两处都按 1.4.0 语义
镜像到全窗口，注释里写明了为何不做按版本分支。`model-selector.js` 在 1.5.0 变过一次
（翻页键、`capturesViewportInput = true`、模型 id 后的去重品名），`updateList` 的布局已
镜像（品名规则 `getDistinctModelName` 不在包导出面，按源码复刻），翻页键与
`capturesViewportInput` 由宿主自行生效、我们的 prototype patch 不需处理；1.9.0 又变了一次
（模型 `label` 列进 `updateList`、`filterModels` 给模糊过滤传 `rank` 惩罚），label 列已
按同一布局镜像（旧宿主 `label` 未设，同一布局服务全窗口），惩罚参数在宿主 `filterModels`
内部、我们的 override 原样转发。`types.d.ts`
在 1.5.0 全为增量（`KeybindingHints` 混入 `ToolRenderContext`/`MessageRenderOptions`/
`EntryRenderOptions`、`ui.custom` 的 `blocked`、消息渲染的 `messageId`/`timestamp`）。
pi-tui 1.5.0：`SelectList`/`SettingsList` 新增 `tui.select.pageUp/pageDown` 与
`capturesViewportInput`，`tui-alt-screen.js` 把 `shouldDeferViewportInputToOverlay()` 改名
`shouldDeferViewportInput()` 并让聚焦组件截获视口键——但搜索键分支仍在其**上面**，
所以 `ctrl+f` 对模型选择器依然是死键。注意 `compact` 的
`serializeConversation` 是**从宿主导入而非镜像**，自动跟随宿主实现：1.2.0 起它不再把
assistant thinking 写进摘要请求（thinking 可能不在模型活动上下文里，会让请求比被摘要
内容还大）。升级 diff 到这类变化时，确认「跟随宿主」仍是预期行为，并同步 README/
注释里对它的描述。

1.5.1（补丁线，窗口内新增一个版本）逐文件结论：

- `compaction.js`、`usage-totals.js` 未动；`compaction/utils.js` 只把 `truncateText` 换成
  `sliceHead`（截断不再劈开代理对）——`serializeConversation` 是**从宿主导入**的，自动跟随，
  没有要镜像的字符串。
- `agent-session.js` 动了五处：`sendUserMessage` 的其余部分抽进 `_preparePrompt`
  （`_promptPreflightCount` 预留上下文，#9154），扩展命令分支仍是包装层最前面的早退；
  `_cycleScopedModel`/`_cycleAvailableModel` 抽出 `getNextCycleIndex`，并让「当前模型不在
  列表里」走 forward 第一 / backward 最后（单条目列表也会选中它，#11806）——`cycleModel`
  本身在 1.2.0 → 1.5.1 仍字节级一致，我们的 favorites patch 自带索引逻辑（语义与新 helper
  相同），不受影响；队列中消息的图片改为投递时归一化（#11738）；`_recordSelection` 拆成
  `_recordModelSelection` + `_recordThinkingLevel`（#11451）；`reload()` 在流式/压缩中直接
  抛错，`prompt()` 在压缩中同时拒绝 branch summary 进行中的提交。
- `model-selector.js`：`updateList` 布局一字未动；`filterModels(query, preferredModel)` 多了
  第二个参数，后台刷新落地时保持高亮行（#9109），刷新前先取 `filteredModels[selectedIndex]`
  ——我们的 `filterModels` patch 现在原样转发该参数（1.5.1 之前宿主忽略多余实参），
  否则会把「跳回顶部」的老行为偷偷带回来。
- `types.d.ts` 全为增量/语义澄清：`registerMarkdownTransformer(transformer, options?)`、
  `MarkdownMessageType` 新增 `custom`/`summary`/`changelog`、扩展状态里的
  `markdownTransformer` 变成 `{ transformer, messageTypes }` 注册对象、`ui.custom` 的
  `blocked` 对 overlay 改为「显示到 `done()` 为止」（含 `setHidden()` 期间）。我们都不使用。
- `interactive-mode.js` / `agent-session-runtime.js`：收尾仍是无超时的
  `await runtimeHost.dispose()`；`dispose()` 新增 `await session.abort()` 与
  `await settleCredentialWrites()`，即同一条无界链上又多了两个 await（宿主至今没有收尾
  超时；我们自己的看门狗已于 2026-11-26 移除，见 FINISHED）。
- pi-tui 1.5.1：`SelectList`/`SettingsList`/键位相关文件**一字未动**；变化只有编辑器粘贴占位符
  修复、Markdown/Mermaid、终端图片、光标标记清理，以及 `tui-alt-screen.js` 的 Kitty 图片
  绘制顺序（搜索键分支仍在最上面，`ctrl+f` 依旧是选择器的死键）。键位表唯一变化是
  Windows/WSL 的 `app.clipboard.pasteImage` 变成 `["alt+v", "ctrl+v"]`（与我们三个键无关）。
- 破坏性变更两条均不涉及我们：`GrepOperations.readFile` 不再为上下文行回调（我们没实现
  GrepOperations）；OpenAI 兼容模型在「本轮禁用全部工具」时不再发 `"tools": []`（属宿主行为）。

1.6.0（新窗口线）逐文件结论：

- **三个镜像文件全部未动**：`compaction.js`、`compaction/utils.js`、`usage-totals.js` 与 1.5.2
  字节级相同，`keybindings.js` 也未变——compact 的镜像无需任何同步，键位表无新增冲突。
- `agent-session.js` 三处，均不影响我们：`_restoreToolsFromTranscript` / `setActiveToolsByName`
  新增 `_restoredToolNames`，把「放弃 pending 工具」的条件改成「被停用的工具属于恢复的 loadout」
  （扩展自己新注册、又被停用的工具不再清空 pending；MCP 工具恢复继续生效）；`reload()` 用
  `_extensionsBound` 取代四个字段的猜测来决定是否重发 `session_start(reload)`；
  `getLastAssistantText()` 改为跳过「非正常结束且无文本」的回复（#12119，影响 /copy，对我们无影响）。
  `cycleModel`、`sendUserMessage`、`_preparePrompt`、`_tryExecuteExtensionCommand` 逐函数哈希
  与 1.5.2 一致→ **favorites 的 cycle patch 与 autostart 的命令派发不变**。
- `model-selector.js` 与 pi-tui `settings-list.js` 同一处：搜索框收到光标键时只在 query 真变了才
  重新过滤（光标不再滑动选中行）。我们 patch 的是 `filterModels` 本身及其参数转发，调用点变化
  不改语义；权限面板的 Enter-anywhere 拦截与 SettingsList 的按键无关。
- `types.d.ts` 全为增量：runtime 绑定新增 `reportError(error)`（runner 用它向未失效的会话报错），
  `Component.render` 从 `string[]` 放宽为 `readonly string[]`（pi-tui `tui.d.ts`）。后者是**类型层
  变宽**，但我们的三个自写组件声明 `string[]`，`panel.ts` 里直接返回 `SettingsList.render()` 会在
  1.6.0 报 TS4104——已改为返回副本（`[...]`），两侧类型都成立，不做按版本分支。
- pi-tui `tui-alt-screen.js`：滚动/选中改用新 `requestViewRender()`（复用上一帧组件输出，滚轮不再
  重渲长转抄），`tui.requestRender()` 仍在；kitty 图片在全屏重绘时保留上传。搜索键分支仍在
  `shouldDeferViewportInput()` **之前**（`handleViewportInput` 第 541 行 vs 563 行），所以 `ctrl+f`
  对选择器仍是死键，我们的键位结论不变。
- `interactive-mode.js` / `agent-session-runtime.js`：收尾链仍是无超时的
  `await runtimeHost.dispose()`（交互式路径：drainInput → stop → dispose → flushStdout → exit；
  信号路径仍是先 dispose 后 stop）；新增的只是 `await flushStdout()`。Ctrl+Z 现在也走
  `ui.setSuspendSignalHandler()`（外部 SIGTSTP 同效）。
- 其他：`extensions/runner.js` 只加了上面那个 `reportError`（ask 的拒绝结果路径未动）；
  `resource-loader.js` 只加了包管理器进度回调，`HOST_PROVIDED_EXTENSION_PACKAGES` 仍含
  `typebox` / `@sinclair/typebox` / 四个 `@earendil-works/pi-*` —— peer 声明规则不变。

1.6.1（补丁线，窗口内新增一个版本）逐文件结论（2026-11-26 实测 diff）：

- **三个镜像文件、`keybindings.js`、`model-selector.js` 全部未动**，pi-tui 的 `select-list.js` /
  `settings-list.js` 也未动——compact 镜像与 favorites 的两个 patch 无需任何同步。
- `agent-session.js` 只多一行：bash 结果对象带 `fullOutputError`（宿主工具输出字段，与我们无关）。
- `types.d.ts` 全为增量：`ui.confirm/select/input` 的选项新增 `blockedKind`（OSC 7501 程序状态），
  以及 provider 响应事件的注释改写。我们都不用。
- pi-tui `tui-alt-screen.js`：新增 `RIGHT_CLICK_PASTING_TERMINALS`（vscode / tabby）判断，
  终端自己粘贴时不再合成粘贴。搜索键分支仍在 `shouldDeferViewportInput()` 之前
  （1.6.1 第 548 行 vs 570 行）——`ctrl+f` 对选择器依旧是死键，键位结论不变。

1.7.0（新窗口线）逐文件结论（2026-11-30 实测 diff；`npx npm pack` 解包逐字节比对）：

- **我们 patch 或镜像的文件几乎全部未动**：`keybindings.js`、`model-selector.js`、
  `agent-session.js`、`compaction/utils.js`、`types.d.ts`、`interactive-mode.js` 的收尾链、
  `agent-session-runtime.js`、`extensions/runner.js`、`resource-loader.js` 与 1.6.1 字节级相同
  → favorites 的两个 patch、autostart 的命令派发、compact 的镜像与宿主验证上下文无需同步。
- `compaction.js` 只多一处：token 估算里 `bashExecution` 若带 `excludeFromContext` 记 0 字符
  （bash 输出不进模型上下文时不再污染压缩预算）。这是宿主内部的估算器：我们只从
  `SessionBeforeCompact` 事件拿 `tokensBefore`，没有对应镜像要改。
- `usage-totals.js` 只多一处：`imageOutput` 也进 `combineUsage` 的合并规则（可选字段，两侧都没报就
  不写进结果）。我们的 `combineUsage` 是**镜像**（`compact/prompt.ts`，`UsageLike` 也是本地结构类型），
  所以 1.7.0 这一条要同步镜像；1.9.0 迁移轮补上了（含 `imageOutput` 用例）。
- pi-tui：`select-list.js`、`tui-alt-screen.js`、`keybindings.js` 全部一字未动（键位表与分发顺序不变，
  `ctrl+f` 对选择器依旧死键）；`settings-list.js` 只改了提示行文案（`Space/Enter to change · Esc to cancel`
  改为按键位表拼出来），我们只借用组件、不复制文案。
- `interactive-mode.js` 动了 101 行，均与本插件无关：安装遥测移除（`core/telemetry.js` 整文件删除、
  `settings-defaults.js` 去掉 `enableInstallTelemetry`，`tuiMode` 默认值未变）、新增 OSC 7577
  「怎么恢复这个会话」上报（`ProgramResumeReporter`）与 `--agent-dir` 参数、`models.json` 错误
  处理改写。收尾链（drainInput → stop → dispose → flushStdout → exit）未动；`resource-loader.js`
  未变，所以「宿主提供包只能用 peerDependencies」的规则不变。

1.8.0（新窗口线）逐文件结论（2026-12-05 实测 diff，tarball 解包 + 逐函数提取比对）：

- **我们 patch 或镜像的文件全部无需同步**：`usage-totals.js`、`compaction.js`、`compaction/utils.js`、
  `model-selector.js`、`resource-loader.js` 与 1.7.0 字节级相同；`keybindings.js`（core）只把内联的
  WSL 判断换成 `isWSL()` 工具函数，键位表一字未变；`extensions/runner.js` 只有一行 import 归置；
  `agent-session.js` 里 `cycleModel` / `sendUserMessage` / `_tryExecuteExtensionCommand` /
  `_restoreToolsFromTranscript` / `setActiveToolsByName` / `reload` / `getLastAssistantText` /
  `_applyToolLoadout` 逐函数与 1.7.0 一致 → favorites 的两个 patch、autostart 的命令派发、
  compact 的镜像与宿主验证上下文全部无需改动。
- `agent-session.js` 的 8 处 hunk 都是宿主自身重构：`prompt()` 的排队与鉴权顺序重排
  （`_preparePrompt` 只做输入钩子与模板展开、新增 `_validateModelAndAuth` / `_queuePrompt`，
  修 #12186 的双 prompt 竞态——扩展命令早退分支的位置与语义不变）、`resolveTreeNavigationTarget`
  抽出（树导航对 user/custom 消息的叶子落点）、`appendUsage` 通道（子代理用量入会话，配合
  `pi.appendUsage`）。均不影响我们。
- `extensions/types.d.ts` 全为增量：`pi.appendUsage(record)` / `UsageRecord` / `AppendUsageHandler`。我们不用。
- `interactive-mode.js` 动了 140 行：死终端路径重构（`emergencyTerminalExit` → `handleTerminalLost`，
  #12317——会走完 `runtimeHost.dispose()` 再 exit 129，对扩展的 `session_shutdown` 语义不变）、
  `getCustomSessionDir()` 取代 `getSessionDir()` 决定新会话目录、llama.cpp 登录后的选择状态、
  启动时对 `terminal_lost` 的 crash 提示。收尾链（drainInput → stop → dispose → flushStdout → exit）未动。
- `agent-session-runtime.js`：resume/new/fork 全部改传 `getCustomSessionDir()`（自定义会话目录显式
  传播）、fork 时保持当前 cwd。keep 的 `switchSession` 走宿主公开 API（`ctx.switchSession`），
  不在这条内部路径上，实测矩阵 1101 项全过佐证。
- pi-tui 1.8.0：`select-list.js`、`settings-list.js`、`tui-alt-screen.js` 一字未动；`keybindings.js`
  只给 `tui.input.deleteLeft` / `deleteRight` 各加一个 `shift+backspace` / `shift+delete` 默认键。
  插件三键（ctrl+a / ctrl+j / ctrl+alt+y）与 keep 的 `ctrl+r` 均重新审计通过：后者仍只是
  `app.session.rename` 的 🔵 屏属提示，没有新增冲突。

1.9.0（新窗口线）逐文件结论（2026-12-10 实测 diff，tarball 解包 + 逐函数提取比对）：

- **镜像源三件套（`compaction.js` / `compaction/utils.js` / `usage-totals.js`）与 `resource-loader.js`、
  `extensions/runner.js`、`agent-session-runtime.js`、`main.js` 全部与 1.8.0 字节级相同**——compact 的
  镜像、peer 声明规则、宿主验证上下文无需同步。键位表（core + pi-tui）也未新增/改绑任何键，
  三个插件键与 keep 的 `ctrl+r` 的冲突结论不变。
- **`model-selector.js` 变了**（我们唯一需要跟的布局）：`updateList` 在品名与 `[provider]` 之间插入
  模型自身的 `label`（` · preset` 一类短注），`filterModels` 给模糊过滤多传一个
  `getModelSearchPenalty(item.model)`（按新增的 `model.rank` 压低次要条目）。已按同一布局镜像
  `label` 列（`labelNote`，旧宿主 `label` 未设→空串，同一布局服务全窗口）；`rank` 惩罚在宿主
  `filterModels` 内部、我们的 override 原样转发，无需处理。回归：`favorites.test.ts` 的
  `pi 1.9.0's model label` 用例钉住列序（id → name → label → provider）。
- `agent-session.js` 只动一处：`getAllTools()` 返回的 ToolInfo 多带 `outputSchema`（配合上面
  `types.d.ts` 的 `ToolInfo` 扩展）——纯增量；`cycleModel` / `sendUserMessage` / `_preparePrompt` /
  `_tryExecuteExtensionCommand` / `_reload` / `_applyToolLoadout` / `getLastAssistantText` /
  `setActiveToolsByName` 逐函数哈希与 1.8.0 一致（favorites 两个 patch、autostart 派发不变）。
- `core/keybindings.js` 只改键位文件解析的错误上报（非法 JSON / 非对象现在给出具体错误并展示在
  启动警告里），**绑定表一字未动**。
- `types.d.ts` 全为增量/搬运：`ToolInfo` 加 `outputSchema`；`ProviderModelConfig` 家族搬到
  `provider-composer.ts` 再 re-export（成员不变）；codemode 文档提到 `api()`。我们都不用。
- `interactive-mode.js` 4 处 hunk 均与插件无关：模型补全列表改用 `getModelSearchPenalty` 并按
  `model.label` 展示、启动/重载时展示键位文件加载错误、登录/认证文案可由 provider 自带
  （`loginLabel` / `signedInLabel`）。收尾链（drainInput → stop → dispose → flushStdout → exit）未动。
- pi-ai 1.9.0 的 `Model` 新增两个可选字段 `rank` / `label`（`BaseModel`），旧宿主没有它们；
  `pi-tui` 1.9.0 只有 `fuzzy.js` 新增 `getPenalty` 参数，`select-list.js` / `settings-list.js` /
  `tui-alt-screen.js` / `keybindings.js` 一字未动。

1.9.1（补丁线，窗口内新增一个版本）逐文件结论（2026-12-11 实测 diff，tarball 解包 + 逐函数哈希）：

- **我们 patch 或镜像的七个文件里只有两个变了，且都不在关键路径上**：`model-selector.js`、
  `compaction.js`、`compaction/utils.js`、`usage-totals.js`、`core/keybindings.js`、`resource-loader.js`
  与 1.9.0 字节级相同（compact 的镜像、favorites 的布局 patch、peer 声明规则、键位表全部无需同步）；
  pi-tui 的 `select-list.js` / `settings-list.js` / `tui-alt-screen.js` / `keybindings.js` 也一字未动。
- `agent-session.js` 只有一组 hunk（3 处）：系统提示新增 `model` 段——`systemPrompt` getter 与
  `_preparePromptAndToolLoadout` 都塞入新的 `_promptModel()`（返回 `{ id, name, provider }`），
  让「当前请求要发给哪个模型」显式写进提示（上游注释：Qwen4 这类模型不点名本体时推理更少）。
  `_preparePromptAndToolLoadout` 是唯一哈希变化的函数；`cycleModel` / `sendUserMessage` /
  `_preparePrompt` / `_tryExecuteExtensionCommand` / `_prepareRun` / `_reload` / `_applyToolLoadout` /
  `getLastAssistantText` / `setActiveToolsByName` / `_restoreToolsFromTranscript` /
  `_extensionsBound` 逐函数哈希与 1.9.0 一致 → favorites 两个 patch、autostart 派发、
  spec 裸命令在 `input` 钩子里开场的路径（`_prepareRun` 顺序）全部不变。我们的横幅走
  `before_agent_start` 返回的 `systemPrompt` 文本，照旧追加在重建后的提示末尾，实测冒烟无异常。
- `types.d.ts` 全为增量：`system-prompt.ts` 多一个 `SystemPromptModel` 类型的 re-export（等价于
  上面那个 `{ id, name, provider }`），`core/extensions/index.d.ts` 随之 re-export。我们不用。
- 其余变化全是 Radius provider 与彩蛋：`model-resolver.js` 把 `radius` 的默认模型从 `balanced`
  换成 `deepseek-v4.1-flash`；`settings-schema.js` / `settings-manager.js` 新增
  `radiusIntroShown`（启动动画只放一次）；`interactive-mode.js` 新增 `/radius` 内建命令与
  `playRadius()`，并在启动渲染后播放 Pi→Radius morph。`/radius` 是宿主内建命令，autostart 的
  预校验只接受 `source: "extension"`，不会误派；收尾链（drainInput → stop → dispose →
  flushStdout → exit）未动。
- `export-html/template.js` 给导出的 HTML 加了 `addUsage()` 汇总（会话页与 footer 计数口径统一）、
  `package-manager-cli.js` 加了「已安装 launcher 路径」判断——都不在我们的镜像面内。
- 键位审计（`pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r`）结论与 1.9.0 相同：
  `ctrl+alt+y` 两层皆空闲，`ctrl+a` / `ctrl+j` 仍只是 🟡 选择器作用域遮蔽，`ctrl+r` 仍是
  `app.session.rename` 的 🔵 屏属提示。

1.10.0（新窗口线）逐文件结论（2026-12-12 实测 diff，tarball 解包 + 逐函数哈希）：

- **patch / 镜像目标六个文件全部未动**：`model-selector.js`、`compaction.js`、`compaction/utils.js`、
  `usage-totals.js`、`core/keybindings.js`、`extensions/runner.js` 与 1.9.1 字节级相同，
  `agent-session-runtime.js` 与 `main.js` 也一字未动 → favorites 的布局 patch、compact 的镜像、
  键位表、autostart 的会话生命周期全部无需同步。pi-tui 的 `select-list.js` / `settings-list.js` /
  `tui-alt-screen.js` / `keybindings.js` 同样一字未动（键位分发顺序与搜索键分支位置不变，
  `ctrl+f` 对选择器依旧是死键）。
- `agent-session.js` 只有 3 处 hunk、落在两处调用点：新增 `_currentBaseSystemPromptOptions()`，
  在把 `_baseSystemPromptOptions` 交给 `emitBeforeAgentStart` 与 `getSystemPromptOptions()` 之前，
  先把 `model` 段刷成 `_promptModel()`（修「切模型后扩展拿到的系统提示仍点名上一个模型」）。
  `_prepareRun` 是唯一哈希变化的函数（就是那行 emit 实参），其余 `cycleModel` / `sendUserMessage` /
  `_preparePrompt` / `_tryExecuteExtensionCommand` / `_preparePromptAndToolLoadout` / `reload` /
  `_applyToolLoadout` / `getLastAssistantText` / `setActiveToolsByName` / `_restoreToolsFromTranscript`
  逐函数哈希与 1.9.1 一致 → favorites 两个 patch、autostart 派发、spec 裸命令在 `input` 钩子里开场的
  路径（`_prepareRun` 顺序）、我们横幅的追加位置全部不变。
- `types.d.ts` 全为增量：`PendingNamespace` 接口、`pi.registerPendingNamespace(namespace, ready)` /
  `pi.getPendingNamespaces()`、runtime 绑定的 `pendingNamespaces: Map`，以及 `reachesTools` 的注释澄清。
  我们一个都不用（唯一的行为性破坏是 codemode 的 `reachesTools` 返回 `[]`，与插件无关）。
- `resource-loader.js` 改 context 文件去重（按 realpath + 平台大小写，修 `PI_CODING_AGENT_DIR` 指向
  符号链接/大小写不同的同一份 `AGENTS.md` 被注入两次）；`extensions/loader.js` 是同一套
  `getResourcePathKey` 加上 pending namespace 的注册表。`HOST_PROVIDED_EXTENSION_PACKAGES` 集合
  （含 `typebox` / `@sinclair/typebox`）一字未动 → peer 声明规则不变。
- `interactive-mode.js` 只有一组 hunk：新增 `RADIUS_INTRO_ENABLED = false`，启动 morph 与 `/radius`
  都被它关掉（半径登场动画不再播放）。收尾链（drainInput → stop → dispose → flushStdout → exit）未动；
  autostart 的预校验本来只接受 `source: "extension"`，`/radius` 消失不影响派发。
- `cache-stats.js` 改用 `responseModel ?? model` 判缓存命中归属（provider 回的 id 与配置不同不再误报
  「切了模型」）；`tools/file-mutation-queue.js` 的队列键加平台大小写归一（Windows 新文件）。都不在我们的
  镜像面内。
- pi-tui：`tui.js` 把 `SEGMENT_RESET` 导出来、把 `applyLineResets` / `resolveFakeCursors` 拆出单行版本
  （`prepareTextLine` / `resolveFakeCursor`，签名向后兼容）；`tui-main-screen.js` 重写常规模式的帧复用
  （未变行沿用上一帧、`REDRAW_LINE` 占位；长转抄 50k 行 57ms → 8ms）；`utils.js` 给希腊/西里尔字母
  加了单码点快路径（`Intl.Segmenter` 只在混排时用）。我们只用 `Text` / `Spacer` / `matchesKey` /
  `SelectList` / `SettingsList`，均未改。
- 键位审计（`pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r`）结论与 1.9.1 相同：
  `ctrl+alt+y` 两层皆空闲，`ctrl+a` / `ctrl+j` 仍只是 🟡 选择器作用域遮蔽，`ctrl+r` 仍是
  `app.session.rename` 的 🔵 屏属提示。

1.11.0（新窗口线）逐文件结论（2026-12-23 实测 diff，tarball 解包 + 逐函数哈希）：

- **镜像源三件套 + patch 目标未动**：`compaction.js`、`compaction/utils.js`、`usage-totals.js`、
  `model-selector.js`、`core/keybindings.js` 与 1.10.0 字节级相同（`extensions/runner.js` 也未动）
  → compact 镜像、favorites 两个 patch、键位表无需同步。pi-tui 的 `select-list.js` /
  `settings-list.js` / `tui-alt-screen.js` / `keybindings.js` 一字未动 → `ctrl+f` 对选择器的死键
  与键位结论不变。
- `agent-session.js` 变化只在两处工具 loadout 机制，均与我们的 patch 无关：新增
  `_directCallError()`（`AgentTool.missingToolError` 钩子，经 `ToolDefinition.directCallError`
  给「本回合未声明工具」的自定义报错）与 `_toolLoadout()`（把 `_applyToolLoadout` 里内联的
  loadout 对象构造抽出复用）。`cycleModel`、`sendUserMessage`、`_preparePrompt`、
  `_tryExecuteExtensionCommand`、`_prepareRun`、`reload`、`_preparePromptAndToolLoadout`、
  `setActiveToolsByName`、`_restoreToolsFromTranscript`、`getLastAssistantText` 逐函数哈希与 1.10.0
  一致 → favorites 两个 patch、autostart 派发、spec 裸命令在 `input` 钩子里开场的路径全部不变。
  只有 `_installAgentToolHooks`、`_applyToolLoadout` 及新增函数哈希变化。
- `types.d.ts` 全为增量：`ToolLoadout` 注释提及 `directCallError`、`ToolDefinition.directCallError?`、
  动态 `ProviderModelConfig.getDefaultModelId?()`。我们都不用。
- `interactive-mode.js` 改动较多但均与插件无关：`onThemeChange` 监听提前到 `ui.start()` 之前、
  compaction 保留条目上方新增 `CompactedHistoryNoticeComponent`（`renderKeptEntriesBelowNotice`）、
  外置编辑器改走 `stopForExternalEditor`、Markdown 主题新增 `resolveLink`/`showLinkUrls`、
  选择器收起时 `editor.invalidate()`、认证选默认模型改走 provider `getDefaultModelId` /
  `findProviderDefault`（`persist: !accountDefault`）、会话替换后忽略旧 runtime 的 refresh 结果、
  footer 费用标签走 `getBillingLabel`。收尾链（drainInput → stop → dispose → flushStdout → exit）未动；
  autostart 的 `source: "extension"` 预校验与派发路径不变。
- `resource-loader.js` / `extensions/loader.js`：只把 `resolvePath` 调用里的
  `{ normalizeUnicodeSpaces: true }` 去掉（`normalizePath` 同次移除该选项，`stripAtPrefix` 也被删）。
  `HOST_PROVIDED_EXTENSION_PACKAGES` 集合（10 个成员，含 `typebox` / `@sinclair/typebox`）
  逐字节未变 → peer 声明规则不变。
- `agent-session-runtime.js`：会话替换时若换了新的 `modelRuntime` 就 dispose 旧的并把 credential
  write 记入 `retiredCredentialWrites`，`dispose()` 再一并 wait 它们。收尾 `dispose()` 仍是无超时
  await，与我们的 `ctx.shutdown()` 路径相同。
- `main.js`：`--help` / `--list-models` 判断提前到创建会话之前，terminal capability overrides /
  HTTP proxy 配置也提前；`initialRuntime` 的 `sessionStartEvent` 默认不变（autostart 的
  「启动即旧会话 = startup」事实不变）。
- `session-manager.js`：`getSessionName()` 加缓存（按 `fileEntries` 数组 + 长度失效）；语义不变
  （talk 依赖的行为相同）。`model-resolver.js`：`findInitialModel` 重构 + 新增 `findProviderDefault`、
  动态 provider 推荐默认（`getDefaultModelId`）；`settings-manager/schema` 新增
  `markdown.showLinkUrls`；`package-manager.js` 的捕获命令统一走 `getNonInteractiveGitEnv`
  （防 ssh/git 提示画到 TUI 上）；`utils/shell.js` 新增 `cacheShellConfig`（Windows-only）。
  均不在我们的 import 面（我们的 `ModelRuntime` facade 只被未变的 `ModelSelectorComponent` 使用）。
- pi-tui：渲染管线大改 —— `ChildLines` 结构改为 `entries`（`lines` / 嵌套 `nested`）并加
  `anchorAt` / `rowOf` 锚定滚动，`Container.render()` 对嵌套普通容器延迟 join；帧调度按最近 5 帧
  成本自适应渲染间隔（16–100ms，`requestViewRender` 走最短间隔），`spacer.js` 缓存输出数组，
  `fuzzy.js` 改进对齐（anchor 起步），`utils.js` 宽度缓存 512 → 4096，`autocomplete` / `editor` /
  `markdown` / `box` / `scroll-view` / `undo-stack` 均有改动。我们使用的 `Text` / `Spacer` /
  `SelectList` / `SettingsList` / `matchesKey` 与 `Component.render(): readonly string[]` 签名不变；
  `tui.d.ts` 的 `ChildLines` 公开字段变了（我们不用）。
- 键位审计（`pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r`）结论与 1.10.0 相同：
  `ctrl+alt+y` 两层皆空闲，`ctrl+a` / `ctrl+j` 仍只是 🟡 选择器作用域遮蔽，`ctrl+r` 仍是
  `app.session.rename` 的 🔵 屏属提示。**规范要求的真机逐键实测本轮未执行**，仍需人工补做；
  上述自动审计只覆盖宿主键位表，不能替代机器层验证。

1.12.0（新窗口线）逐文件结论（2026-12-28 实测 diff，tarball 解包 + 逐文件哈希）：

- **patch / 镜像目标全部未动**：`compaction.js`、`compaction/utils.js`、`usage-totals.js`、
  `model-selector.js`、`core/keybindings.js`、`extensions/runner.js`、`core/extensions/types.d.ts`
  与 1.11.0 字节级相同；`resource-loader.js`、`agent-session.js`、`agent-session-runtime.js`、
  `main.js`、`session-manager.js` 也一字未动 → compact 镜像、favorites 两个 patch、autostart
  派发、peer 声明规则与键位表全部无需同步。pi-tui 的 `select-list.js` / `settings-list.js` /
  `tui-alt-screen.js` / `keybindings.js` 同样一字未动（pi-tui 只有 package.json 版本号变化）。
- 其余变化均与插件无关：Radius MCP 安装提示文案（`auth-login.js` / `interactive-mode.js`）、
  `compareProviders` / `isPreferredProvider` 从 coding-agent 挪到 pi-ai
  `providers/preferred`（只影响 provider 列表排序内部实现）、Google AI Ultra 登录/过期文案、
  bash 工具超时计时起点修正（1.12.0 CHANGELOG #11613）与 `semver` 升到 7.8.6（ReDoS 修复）。
  `types.d.ts` 未变。
- 键位审计（`pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r`）结论与 1.11.0 相同：
  `ctrl+alt+y` 两层皆空闲，`ctrl+a` / `ctrl+j` 仍只是 🟡 选择器作用域遮蔽，`ctrl+r` 仍是
  `app.session.rename` 的 🔵 屏属提示。

## Release

**谁按发版：崔总本人。agent 只提交，不推送、不发版**（2026-12-11 定）。`git push`
（分支或 tag）、`pnpm release <bump>`（**含 `--prepare-only`**：它会跑门禁、bump、提交并打本地
tag，只差推送）、`pnpm tag-current`、`pnpm release:github`、`gh workflow run publish.yml`、
`pnpm publish` 一律由崔总执行。agent 的活到「代码写完、门禁绿、本地提交完成、物料齐备」为止；
要自检物料只跑 `pnpm release <bump> --dry-run`（纯只读，不写盘不中止）。理由：推 tag 就是对外
发版且不可撤销（npm 不允许重发同一版本，tag 推送后不可改），这不是 agent 该代按的按钮；
而 `--prepare-only` 制造的是「本地已 bump + 已有 tag、远端什么都没有」的中断态，只有推的
人能接着完成。

**发版 = 推 tag。**（2026-11 迁移）`pnpm release` 不再直接写 registry：它做门禁、bump、
commit、打 `vX.Y.Z` tag，然后推分支 + tag；`.github/workflows/publish.yml` 被 tag 触发后
用 **npm trusted publishing（OIDC）** 发布——不需要任何 npm token、不需要交互式 2FA，
并自动附 provenance。工作流里的 `environment: npm` + 文件名 `publish.yml` 是 npm 侧信任
配置的一部分，改名会让发布拿不到凭据。

- **一次性配置（人工，交互式 2FA）**：

  ```bash
  npm trust github @andares/pi-toolkits \
    --repo andares/pi-toolkits --file publish.yml --env npm --allow-publish
  ```

  要求 npm ≥ 11.15.0、账号级 2FA（安全密钥/通行密钥）；用 bypass-2FA 的 granular
  token 执行会 E401。信任关系只在 npm 网页/这条命令里改，本仓不存任何 token。

- **CI 门禁**（与本地一致）：`pnpm install --frozen-lockfile` → `pnpm typecheck` →
  `pnpm test` → `pnpm ui:typecheck` → `pnpm ui:check` → 校验 tag == `package.json`
  version → 该版本已在 npm 则跳过（重跑幂等）→ `npm publish --provenance
  --access public --ignore-scripts`（`--ignore-scripts`：门禁已作为显式步骤跑过）。
  **发布器必须是 npm CLI，不是 pnpm**：pnpm 12 自己实现 OIDC 交换，拿到 404 后只
  记一条 warning 就回落成**匿名**发布（v0.13.0 首次尝试即如此，最后 `Failed to publish
  ... 404`）。npm CLI 走同一条交换、同一组 claim。
- **`OIDC token exchange error - package not found` 是 registry 的遮蔽响应**：仓库 /
  workflow 文件名 / environment 任一比对失败都是这一句，看不出是哪项。所以先查 npm
  上的 trusted publisher 记录（字段对照见上），**不要**往客户端（pnpm 还是 npm）或
  GitHub 的 claim 格式上找——v0.13.0 卡了整整一轮，两次误判（先归因 GitHub 的
  immutable subject claims 上游 bug、再归因 pnpm），真因只是记录没配好/字段不匹配。
  可用对照实验辨伪：同一账号下已能 OIDC 发布的仓（`aliciai-dev/paintress`）与出事的
  仓 claim 形态相同（immutable `sub`），它能发就说明不是平台侧故障。
  只读探针：同一 workflow 文件路径 + `npm publish --dry-run --loglevel verbose`，
  能看到完整交换过程且不会真发；换文件名探针会让 `job_workflow_ref` 必然不匹配。
- **重跑同一个 tag 要用 `--ref master`**：`publish.yml` 按 `ref: inputs.tag` 检出，
  workflow 定义取自被 dispatch 的分支。代码修复若只在 tag 内，重跑才会带上；
  若修复在 tag 之后又要发同一版本，只能先 `git tag -f` 重指（0.13.0 如此）。

- **前置条件：工作区必须干净**——release 提交只含版本号（`git add package.json`），
  有未提交变更时脚本会在任何改动前直接中止。未提交内容会被打包进 npm 包却不进
  tag，造成「tag 内容 ≠ 实际发布内容」（v0.4.0 事故）。现在 CI 从 tag 的提交重新
  checkout，已发布内容 = tag 内容，但这道闸仍保留：本地门禁必须针对将要发布的
  同一份工作树。

- **发版物料预检 = 硬闸，且跑在一切之前**（`scripts/lib/release-materials.mjs`，纯函数、
  有测试）：`pnpm release` 先把下列五项一次查齐、一次报齐（每项 ✅ / ⚠ / ❌，❌ 带 `⇒`
  下一步），**任何一项不齐就 0 步中止**——不跑门禁、不写盘、不提交、不推 tag，也不留下
  要回滚的东西：

  | 物料 | 不齐时 |
  | --- | --- |
  | 工作区干净（`git status --porcelain` 为空） | ❌ 中止 |
  | `CHANGELOG.md` 的 `## Unreleased` 至少 1 条**顶格** `- ` | ❌ 中止 |
  | `package.json.files` 含 `CHANGELOG.md` | ❌ 中止 |
  | 本地没有 `v<next>` tag | ❌ 中止 |
  | 上一版的远端 tag 已完成（尾部校验，见下） | ❌ 中止 |

  **为什么必须在门禁之前**：门禁要两分钟，物料缺口两秒就能查出来；而发版往往是在
  **没有 agent 的终端**里按的，缺物料时最需要的是「现在去补齐」，而不是等两分钟再读一条
  报错。`--dry-run` 打同一份清单但不中止；`--skip-changelog` / `--skip-tail-check` 是仅有
  的两个显式旁路（降为 ⚠，收尾摘要里仍会说）。
  先例（2026-11-26，v1.2.3）：`## Unreleased` 在改动提交里漏写，脚本却是在
  `typecheck + test + UI` **跑完之后**才报，白等两分钟，且提示只有一句「去改文件」。

- **「提交」= 变更写完、写对、写清 + 物料齐备**（崔总 2026-11-26 定）：`CHANGELOG.md` 的
  `## Unreleased` 条目属于**这次变更本身**，必须与它同一个提交；不允许「先提交、发版时
  再补备注」——v1.2.3 就是这么空掉的。agent 收尾时若发现没写备注，补完再提交，不要把它
  留给发版那一刻的预检。

- `pnpm release <patch|minor|major> [flags]`：
  **物料预检**（见上，0 步中止）→ typecheck + test + UI → **CHANGELOG.md 提升**
  （`## Unreleased` 改成 `## <next> — <date>`；预检已保证有备注，写盘前再读一次，
  中途被外部改动则中止）→ bump → commit（`package.json` + `CHANGELOG.md`）+ tag
  （`scripts/tag-current.mjs` 打 `vX.Y.Z`）→ **自检：tag == HEAD 且工作区干净**
  （否则中止）→ `git push origin <branch>` + `git push origin refs/tags/vX.Y.Z`
  （**这一步就是发版**）→ 等 CI（只看 tag 触发的 workflow run：分阶段打印进度、排队
  卡死的 run 自动补发、失败立即中止并给 run URL；**run 绿了就算完成**）
  → 远端 tag 校验 + 幂等创建 GitHub Release → 收尾摘要（tag / run / Release，不查 npm）。
  - `--dry-run`：只打印计划。
  - `--prepare-only`：停在 push 之前并打印推送命令——「准备都做完、发不发由人按
    最后一次」用这一档。
  - `--no-wait`：推完 tag 就返回，不轮询、不建 Release。
  - `--local`：应急路径，本机 `pnpm publish`（旧行为，需要 token）。2027-01 起
    bypass-2FA granular token 失去直接发布能力，届时应改用 `npm stage publish` +
    网页端 2FA 审批。
  - `--skip-tail-check`：跳过「上一版尾部必须完成」的硬闸。

- **等 CI 的那一步（`scripts/lib/ci-publish.mjs`）**——三个实测结论换来的写法：
  - **判据只有「run 绿了」**（2026-11-26 崔总定）：不再回头轮询 npm 上的版本与
    provenance attestation。Action 之前也没有人问过 npmjs「处理好了没」；registry 的
    传播与扫描是 npm 的事，想看就点开包页面（脚本最后会打印链接）。workflow 自带
    「已发布则跳过」，所以绿 = 这一版发出去了。
  - **进度按阶段打印**：run 未出现 / `queued` / `in_progress`，每行带 `t=Ns`。旧版只有
    一行 30 s 节流的日志，「run 还没被创建」与「run 卡住了」看起来一模一样。
  - **僵尸 run 自动补发**：run 是 `queued`、`started_at` 为空、创建已超 60 s
    （`PI_RELEASE_RESCUE_QUEUE_MS` 可调，`0`/`off` 关闭；需要 `GITHUB_TOKEN`，没有就
    明确打印「不会自动补发」）→ 补发**一次** `workflow_dispatch`（同 tag、ref=当前分支），
    并接管新 run；新 run 按 **run id** 跟踪（dispatch run 的 `head_sha` 是分支头，
    不一定是 tag 的提交，按 sha 找会找丢）。只补发一次，新 run 也卡住就走 15 min 超时。
    先例：v0.13.0 的 tag run `43096640287` 至今 `queued`、`started_at` 为空，永远不开始
    也不失败，当时只能人工 `gh workflow run -f tag=v0.13.0 --ref master`。
    幂等靠工作流自带的「已发布则跳过」：两个 run 同时在场最多多一条 publish 步骤被
    跳过的绿 run，不会重发同一版本。真机验证（2026-11-12）：对已发布的 `v0.14.0`
    补发 → run `43282484846` 46 s 绿、`Publish with provenance` 跳过。

- **CI 失败后怎么办**：tag 已推、内容不会变，npm 不允许重发同一版本。修好原因后
  **重跑同一个 tag 的工作流**（幂等，已发布版本会跳过）：

  ```bash
  gh workflow run publish.yml -f tag=vX.Y.Z
  ```

  或 Actions → publish → Run workflow → tag 填 `vX.Y.Z`。不要删 tag 重打，也不要
  `pnpm release` 再 bump 一版来「绕过」——前者毁掉 tag 与发布内容的对应关系，
  后者把一次失败变成两个版本号。

- **上一版尾部校验（发版前的硬闸）**：`package.json` 的当前版本如果本地没有 tag、
  或 tag 没到远端 / 指向别的提交，**直接中止**并指向 `pnpm release:github v<当前>`。
  为什么必须有：一次中断的发版（打断在推 tag / 建 Release 之前）之后，再按一次
  `pnpm release` 就会发出一个与上一版**逐字节相同**的新版本——2026-11-10 的
  v0.12.3 → v0.12.4 实测，两个 tarball 的差异只有 `package.json` 的 version 一行
  （证据：`.agents/implementations/2026-11-10_release-tail-gate.md`）。只看 tag、
  不看 Release：Release 依赖 token，缺 token 的人不该因此发不了版。确实要跳过用
  `--skip-tail-check`（会打印它跳过了什么）。
- **`pnpm release:github [vX.Y.Z]`：补建 / 续跑入口**（默认取当前 package.json
  版本）——不动版本号、不碰 npm，只做「解析本地 tag → 推送/校验远端（带重试）
  → 幂等创建 Release」。**漏掉的 Release 只能用这条命令补**：`pnpm release`
  永远会再 bump 一版，所以以前的提示语「修好 tag 后重跑本脚本（幂等）」是错的
  （已删）。`--audit` 列出 npm 已发布版本 ↔ GitHub Release ↔ 远端 tag 的差集
  （`--allow-gaps` 把历史缺口降为警告）。**日常不需要再手动跑 `--audit`**：
  `pnpm release` 只核实这一版的 tag 与 Release；`--audit`
  是「怀疑历史漂移」时的全量体检（比如某次被打断的发版没人补、或换了机器丢了
  本地 tag）。只在 npm 上、没有 Release 的版本，其提交会被下一版的
  `generate_release_notes` 吞进下一版（对照的是上一个已发布 Release），GitHub
  的版本线就与 npm 对不上。
  唯一的先例是 0.1.0（早期发版时 tag 还不在流程里）：**2026-11-04 已补建完毕**——
  tag 指向 `8a0e2fb`，建 Release 时用 `make_latest: false` + 回填 `created_at`，
  所以 Latest 与 `git describe` 仍是 v0.11.3（证据：
  `.agents/implementations/2026-11-04_backfill-v0.1.0-release.md`）。
- **收尾只报已确定的事实**：tag、run URL、Release URL，外加一条 npm 包页面链接；
  不再探测 npm 版本与 provenance。原先那套四项尾部自检（npm 版本 / attestation /
  远端 tag / Release，缺一项就 exit 1）属于过度设计，2026-11-26 撤掉。
- **子进程一律有上限**（`scripts/lib/github-release.mjs`）：`git` / `curl` 的 spawnSync
  带 20 s 超时 + `SIGKILL`，ssh 补 `BatchMode` / `ConnectTimeout=10` /
  `ServerAliveInterval=5`（让它自己先放手，且保留操作者的 `-i` 等参数）。先例：
  v1.2.1（2026-11-26）尾部自检在标题后静默 47 分钟——`git ls-remote` 卡在一条已死掉的
  ssh 连接上，而 spawnSync 没有超时、事件循环被占住，连定时器都跑不了。**超时一律报
  `unknown`（无法确认），不得报成 `absent`（远端缺失）**：两者含义不同，混用会把网络
  卡顿误诊成「tag 没推上去」。
- GitHub Release 依赖 `GITHUB_TOKEN` 环境变量（classic token 的 `repo` scope 或
  fine-grained 的 Contents: write 都够用；本机用的是 **classic token**）；未设置时
  只提示，npm 发布与 provenance 不受影响，Release 事后用 `pnpm release:github` 补。
  创建失败（403/422/网络等）后脚本会自动 `GET /releases/tags/{tag}` 查询确认：
  200 = 已存在（并发/重试/手动补建过）→ 视为成功跳过；404 = 真失败 → 提示可
  稍后重跑补建。
- `pnpm tag-current` 可独立使用：给当前版本打本地 tag（已存在跳过，不推送）。
- **tag 命名**：本仓是单包，tag = `v<package.json version>`（如 `v0.12.5`）。
  `publish.yml` 会拒绝版本不一致的 tag（tag `v0.12.5` 但 package.json 还是
  `0.12.4` → 失败），也不要手打 tag 绕过 `pnpm release`。tag 一旦推送就不可改：
  npm 不允许重发同一版本，重打 tag 会毁掉「tag 指向发布内容」的对应关系。
- **远端 tag 校验的退避只属于续跑路径**：`pnpm release` 现在自己推 tag，Release
  步骤再校验时 tag 必然存在；「推之前只探一次」是为 `release:github`（tag 还没推
  的补建场景）保留的——那一步的「不存在」是必然事件、不是竞态，套 5 次退避会让
  每次补建白等 ~30 s（2+4+8+16）。重试只对「刚推完 ref 可见性滞后」有意义：
  v0.7.3 出现过「tag 实际已推成功、校验却报不存在」，一次 `ls-remote` 报「不
  存在」不等于失败。脚本区分「远端不存在」与「哈希不同」：前者重试仍失败才提示
  推 tag，后者提示人工确认后才可 `--force`。看到不一致**先手动
  `git ls-remote origin refs/tags/vX.Y.Z` 复核**：哈希一致就说明只是竞态，此时
  **不要** force-push，重跑 `pnpm release:github vX.Y.Z`（幂等）即可。
- 发布失败回滚（**仅限 tag 尚未推送时**）：`git tag -d vX.Y.Z && git reset --hard
  HEAD~1`。tag 已推送就走上面的「重跑同一个 tag 的工作流」，不要 reset。
- 需要覆盖远端 tag（如本地 tag 已重指）时：
  `git push origin refs/tags/vX.Y.Z --force`

## 分发与发现（npm 关键词即注册）

pi 没有「提交注册」这一步：官方编目 https://pi.dev/packages 是爬 npm 的产物，唯一门槛是包
`keywords` 里带 **`pi-package`**（宿主 `docs/packages.md` 原话）。没有表单、没有事前审核，
治理是事后的——每个卡片上有 report 链接（GitHub issue 模板）。

- **实测判定规则（2026-10-19）**：`pi` manifest 只让卡片页可达，**keyword 才进索引/搜索/列表**。
  对照实验：`@themoltnet/pi-extension`、`pi-extension-utils`（有 manifest、无 keyword）→
  卡片 200 但搜索 0 结果；`pi-acp`、`@zooid/pi-extension`，连 `@earendil-works/pi-coding-agent`
  自己（两者都无）→ 卡片 404。本包 0.9.5 正是前者：
  https://pi.dev/packages/@andares/pi-toolkits 打得开、但搜不到，0.9.6 补关键词修掉。
- **社区目录读的是同一批关键词**：awesome-pi.site（`shaftoe/awesome-pi-coding-agent`，每日爬）
  用 `keywords:pi-coding-agent | pi-agent | pi-theme | pi-package`（见其 `src/core/terms.ts`），
  所以两个都带：`pi-package`（官方索引）+ `pi-coding-agent`（社区爬取）。
- **改关键词必须发版**：npm 元数据发布即冻结，回改旧版本无效。发版后自检两件事——
  https://pi.dev/packages/@andares/pi-toolkits 是否出现 Downloads，以及
  https://pi.dev/packages?name=toolkits 能否搜到；爬虫是小时/天级，不是即时。
- qualisero/awesome-pi-agent（1.1k★）**已归档**（最后更新 2026-06），不要往那儿提 PR；
  BubblePtr/awesome-pi → https://piindex.dev/ 仍活跃，可提 PR。

## Feature: ask（`/ask` 咨询模式，2026-10-19 重构）

旧版 ask 把「写临时文件」也一并禁掉：`write`/`edit`/`powershell` 摘除 + bash 只读白名单。
本意是安全的规划环境，实际代价是 AI 连写个提纲、存个草稿都不行，只能把中间产物塞进回复
或绕路；崔总于是干脆改用「提示一句只讨论」，指令本身几乎不用。结论：**ask 该禁止的是
「改项目」，不是「写文件」**。

### 决策（崔总 2026-10-19 定稿）

- 形态取 **scratch 工具**：`scratchpad` 只写会话临时目录；`write`/`edit`/`powershell`
  仍然硬禁、bash 仍然只读（不新增写通道）
- **不保留**旧版「完全无写」行为（不留 `/ask hard` 之类的第二档）
- 模式仍然**粘性**到手动 `/ask` 退出（不做「一次一轮」）
- 评估过但没做的两条：**路径闸门**（保留 `write`/`edit` 只放行临时目录——接口不变、
  TUI 有 diff，但要做 realpath/symlink 判断，bash 想放行重定向还得复制 permission 的
  `units` 拆解（cd 折叠 + 重定向位置语义），代码翻倍、逃逸面最大）；**确认门**
  （不撤工具、写操作弹 a/s/d/f——最软，但对话被打断、工具在手模型更爱尝试，留作将来
  `/ask soft` 的选项）。

### 实现要点

- `src/features/ask/scratch.ts` —— 会话级目录 `<os.tmpdir()>/pi-ask/<sessionId>`
  （Windows 走 `%TEMP%`，所以「没有 /tmp 的系统」天然可用）。
  - 名字只接受相对名：至多两级、逐段 `[A-Za-z0-9][A-Za-z0-9._-]{0,63}`，拒绝 `..`、
    绝对路径、盘符、反斜杠、前导点；拼好后**再做一次包含判断**（纵深防御）。
  - 已存在的路径分量若是符号链接 → 拒绝（防止临时目录里预先埋的链接把笔记写到别处）。
  - 单文件 256 KiB 上限（笔记不是仓库备份，也防止模型读回时淹掉上下文）。
  - 创建时写一个探针文件再删——`mkdir -p` 在只读 TMPDIR 上会假成功；探针失败就抛错，
    由 ask **整体降级**为纯只读（不做半开）。
  - 进入时清理 >7 天的旧目录；退出**不删**（`pi -c` 续会话还能找回笔记）。
- `src/features/ask/scratch-tool.ts` —— `scratchpad`，`op = write|append|read|list|delete`，
  `defaultActive: false`，只在 ask 期间激活。软约束的载体是工具自己的 `description` +
  `promptGuidelines`（这两个字段 1.0.0 起就有，实测全窗口可用），因此「笔记不是交付物、
  真改动要说出来让用户 `/ask` 退出」只在适用时进入系统提示。工具**不接收路径**，模型
  不需要知道绝对路径，也不需要任何路径解析。
- `src/features/ask/prompt.ts` —— 横幅压到 3 行（状态 + 草稿通道 + 退出），**删掉整段 bash
  白名单**：那是沙箱的职责，拒绝理由已按分类指路（`reasons.ts`），细节只在真用到的那轮付费。
  横幅不含路径与时间戳、会话内字节稳定，才能稳定命中 provider 的 prompt 缓存；旧横幅
  1248 字符 ≈ 310 tok/请求，新版 < 500 字符。
- `src/features/ask/reasons.ts` —— write/edit/redirect/write/download 类拒绝理由统一指
  `scratchpad`（草稿）与 `/ask`（真改动）；**降级模式（无 scratch）下不再指向
  `scratchpad`**（`ReasonOptions.scratch`，闸门按当前状态传入）。
- **进程内切换会话重绑定**：`/new`、`/resume`、fork 在 ask 开启时触发 `session_start`，
  会话 id 变化即重建 scratch store 绑到新会话目录并通知；同 id 重复 emission 不动
  （`scratchSessionId` 比对）。退出 /ask 时清除绑定。
- `src/lib/tools.ts` 增加**自封闭工具登记表**（`markJailedTool`/`clearJailedTool`/
  `isJailedTool`）：ask 启用 `scratchpad` 时标记、退出时清除；permission 的闸门看到标记
  直接跳过——该工具只能写自己的临时目录，没有「边界」可判（否则 `out-write=ask` 会为
  每份草稿弹框）。这是**按工具名**放行，只有「调用方无法让它指向任意路径」的工具才能登记；
  忘记清除会放宽边界，所以由拥有者在退出时清。

### 已知边界（有意为之）

- scratch 里的东西**永不执行**（bash 只读白名单不因 ask 放宽），所以往 scratch 里写脚本
  只是文本，不是执行通道。
- 不是沙箱：临时目录里若被别的进程放了符号链接，我们**拒绝**而不是跟随（拒绝不等于隔离）。
- 原生 Windows 路径拼写只做近似，实测目标仍是 POSIX 宿主。

### 已验证

- 测试：`pnpm test` 70 个文件 / 1230 测试全绿；`pnpm check:compat` 在强制窗口
  1.9.0–1.12.0 全绿（矩阵每版 1194 项全过），向后探针 1.8.x / 1.7.x / 1.6.x / 1.5.x /
  1.4.x / 1.3.x 也全绿 —— **public floor 1.3.0**，peer `>=1.3.0`。
- 真实 pi 1.7.0 冒烟（`pi -p --no-extensions -e ./src/index.ts --tools ''` 回 `OK`）；
  历史冒烟（1.5.2 同命令回 `OK`；1.4.0 项目 autostart 派发 `/ask` → 模型调用 `scratchpad`）；
  第一轮的工具集里就含 `scratchpad`，`plan.md` 写入 `/tmp/pi-ask/<session>/` 成功。
  **冒烟发现并修掉两处**：① 在 `session_start` 里 `setActiveTools` 会被该轮 loadout
  准备覆盖 → 改为在 `before_agent_start` 里重新断言工具集；② 异步建目录会让第一轮
  看不到 `scratchpad` → 建目录/清理改为同步 fs，`enter()` 内无 await。

## Feature: autostart（已实现并发布）

2026-10-07 立项。会话启动自动化：项目内配置文件声明启动时要执行的斜杠命令，
首批用例是 /add-dir 持久化（多仓库工作区的第一步）。决策均已崔总确认：

- **扩展名**：`autostart`（生态 auto- 前缀惯例：auto-compact、auto-naming-session）
- **配置位置**：两个源，**按序执行、不做合并**：
  1. `<agentDir>/autostart.toml`（默认 `~/.pi/agent/autostart.toml`）——操作者本机默认，
     每个项目都生效；**不需要 project trust**（文件属于操作者，不受项目控制）
  2. `<项目根>/.pi/autostart.toml`（随项目进 git）——项目声明，**需要 project trust**

  全局先跑、项目后跑，所以项目可以覆盖此前的设置（例如后面再来一条不同参数的 `/ask-perm`）。
  之所以不合并：TOML 数组合并语义容易产生「谁覆盖谁」的意外，两条列表各自独立、顺序可预测。
  **同一条命令文本在两次来源里都出现时，一次重放只执行一次**（`dispatched` 集合，按文本去重）：
  把全局那行复制进项目不会再跑一遍，也不会重复提示；不同命令仍各跑一次，项目覆盖照常生效。
- **执行时机**：判定不能只看 reason（见下）——`shouldReplay(reason, hasHistory)`：
  - `startup` 且会话无历史（含 `new`）：重放
  - `startup` 但会话已有历史：**不重放**（进程启动即带旧会话，见「已验证的技术事实」第 6 条）
  - `fork`（进程内）：重放（分支点可能早于配置出现）
  - `resume`（进程内 `/resume`）/ `reload`：不重放（分支已带状态；重放会重复副作用）

### 配置 schema

```toml
# <项目根>/.pi/autostart.toml（或 <agentDir>/autostart.toml）
version = 1

[command]
# 按序执行的扩展命令（仅扩展命令，见约束）
run = [
  "/add-dir ../shop-frontend",
  "/add-dir ../shop-api",
]
```

> 键名是 `[command]`，不是 `[session]`——早期设计稿写的是 `[session]`，实现时定稿为
> `[command]`（schema 以 `src/features/autostart/autostart.ts` 的解析器为准）。

解析器选 `smol-toml`（零依赖、~10KB、TOML 1.0、活跃维护），
加入 dependencies（先例：@dreki-gg/pi-command-sandbox）。

### 已验证的技术事实（pi 1.2.0 源码，agent-session.js）

1. `sendUserMessage("/cmd args")` 走 `prompt()` → `_tryExecuteExtensionCommand()`：
   **扩展命令被立即执行，不发给模型**，streaming 中也可执行。1.2.0 把 prompt 内的
   「准备消息 + 启动 run」重构成 `_prepareRun`/`_startRun`，但扩展命令分支仍是最前的
   同一条早退路径；1.5.1 又把其余部分抽进 `_preparePrompt`（#9154），扩展命令分支的位置
   不变。逐函数事实：`_tryExecuteExtensionCommand` 在 0.99.0–1.6.0 全区间逐字节一致
   （1.3.0 → 1.4.0、1.4.0 → 1.5.0、1.5.0 → 1.5.1、1.5.1 → 1.5.2、1.5.2 → 1.6.0 已逐函数 diff 复核）；`sendUserMessage`
   只在 1.5.1 变过一次（同一次抽取，1.5.1 → 1.6.0 未动），因此不能再声称它全区间一致。
2. **只能支持扩展命令**（/add-dir、/cd、/skill:xxx 等 registerCommand 注册的）；
   内置命令（/compact、/reload、/resume）走 TUI 层，扩展层触发不了；
   skill 命令是展开机制非执行机制——此约束必须写进 README
3. `SessionStartEvent.reason`: `"startup" | "reload" | "new" | "resume" | "fork"`
   （types.d.ts `SessionStartEvent`）——时机过滤的依据
4. `ctx.isProjectTrusted()` 可用——未信任目录不自动执行命令（安全默认，
   与 permission-system 的 project scope gating 同哲学）
5. pi-add-dir 自带 Already added 幂等检查，重复重放不会翻车
6. **`session_start.reason` 在「进程启动即打开旧会话」时是 `startup`，不是 `resume`**
   ——`-c`/`-r`/`--session`/`--fork` 都在创建第一个 runtime 之前就把旧会话装进
   sessionManager，而该 runtime 创建时不带 `sessionStartEvent`，于是落到默认值
   `startup`（`main.js` 的 `isInitialRuntime` 分支 + `agent-session.js:199`
   `{ type: "session_start", reason: "startup" }`）。`resume` 只在进程内切换会话
   （`/resume`、session replacement）时由 `agent-session-runtime.js` 显式发出。
   实测（pi 1.3.0 + 探针扩展，1.4.0 复核默认值仍在 `agent-session.js:199`）：新会话
   `entries=2 messages=0`，`pi -c` 之后 `entries=8 messages=3`，两者都报 `reason=startup`。
   **结论**：判「是不是新会话」必须看会话内容——用 `buildContextEntries()`
   是否含 `message`/`custom_message`/`compaction`/`branch_summary`（扩展侧拿不到
   `buildSessionContext()`，它不在 `ReadonlySessionManager` 的 Pick 里；
   宿主自己判「existing session」用的是 `buildSessionContext().messages.length > 0`，
   语义一致）。**这是 v0.9.0 的 bug**：只看 reason 会让 `pi -c` 也重放，
   用户在项目里配的 `/ask-perm` 于是会在续会话时把权限打开，与其「只在新会话生效」
   的文档承诺不符（2026-10-18 崔总实测发现，v0.9.1 修）。

### 执行流程

```text
session_start(reason 过滤)
  → 每个源依次：读 <agentDir>/autostart.toml → 读 <cwd>/.pi/autostart.toml（无文件静默跳过）
  → 项目源额外要 ctx.isProjectTrusted() 校验（全局源不需要）
  → 逐条命令：预校验命令名存在于注册表 → pi.sendUserMessage(cmd)
  → 结果 notify / 错误日志
```

### 风险与结论（M1 已验证）

- **命令不存在时文本会作为普通消息发给模型**（跑偏风险）——已用 `pi.getCommands()`
  预校验解决（只接受 `source: "extension"`），未注册的命令名跳过并警告，绝不发给模型
- `sendUserMessage` 的 "/cmd" 触发语义在 0.99–1.4 全区间成立（`_tryExecuteExtensionCommand`
  与 `sendUserMessage` 包装逐字节一致，矩阵 typecheck/test + 真实冒烟已过；
  2026-10-23 随窗口迁移复核）
- 2026-12-28 窗口迁到 1.9–1.12：窗口 1.9.0–1.12.0 + 探针 1.8/1.7/1.6/1.5/1.4/1.3 全绿
  （每版 1194 项），floor 1.3.0；1.12.0 未改 `agent-session.js`（与 1.11.0 字节级相同），
  `sendUserMessage` / `_preparePrompt` / `_tryExecuteExtensionCommand` / `_prepareRun`
  逐函数哈希与 1.11.0 一致，派发路径不变。
- 与 pi-add-dir 的 session_start 顺序：命令执行时 pi-add-dir 必已完成注册
  （扩展加载先于全部 session_start）——冒烟确认无问题

### 实施落位（已实现）

- `src/features/autostart/index.ts`，与 ask/compact/favorites/review/stash 同构；
  `registerAutostart(pi, { agentDir })` 的 `agentDir` 可注入，测试用临时目录（不碰真实 `~/.pi/agent`）
- `src/index.ts` 注册；package.json keywords 加 autostart
- 未来新 section（环境变量、模型等）按需扩展，不预设

## Feature: init（`/ask-init` agent 记忆框架，2026-10-26 立项）

目标：一条命令把「纯给 agent 看」的记忆按固定形状装进项目，并把已有文档接管过来；
之后能反复审计腐烂。参考样板是 `~/repos/c-thun/raybend`（只读研究，该仓未被改动）。

### 决策（崔总 2026-10-26 定稿）

- **纯 agent 面进 `.agents/`**，人看的东西留在根：`specs/`（计划与实施方案）、`design/`、
  `docs/`、`legal/` 不变；`memory/`→`.agents/memory/`、`implementations/`→
  `.agents/implementations/`、口述原文 `prompts/`→`.agents/prompts/`（可选、通常 local-only）。
- **`specs/` 是计划的家**：路线级 `specs/PLAN.md` + 单元 `specs/<unit>.md`。原
  `memory/PLAN.md` 用 `move-file` **原样**搬到 `specs/PLAN.md`（零内容改动），模型只做整形。
- **`todos/` 退役**：需求即 spec；复杂需求直接写 `specs/<unit>.md` 的「需求原文（照录）」节。
- **框架自带文本英文**（契约、模板、审计码、工作单）；框架生成的文件（骨架、种子、索引表头）
  按 AGENTS/README 的 CJK 比例现算渲染语言，`--lang` 可覆盖。渲染语言**每次现算、永不落盘**
  （所以 `--lang` 是单次生效，下次 run 重新现算）：state.toml 不存 `lang`，plan 工件不存
  `language`；工作单与任务里没有任何语言指令（见上方不变量）。
  旧版落盘过这些字段，已 init 项目用 `/ask-init scrub [--dry-run]`（隐藏维护子命令，不进
  USAGE/README）一次性清除：state 的顶层 `lang` 行、plans/*.json 的 `language` 键与内嵌的
  旧指令行；新的 mutating run 也会自动顺带擦 plans 目录。
  scrub **不写快照、不进表内表**（顶层之外的同名键属于那张表）；`snapshots/` 是 sha256
  背书的不可变备份，含旧指令的历史快照不自动改写——要字节级彻底清干净就整体删掉
  `.agents/framework/snapshots/`（对应源文件都在 git 历史里）。
- **确认后直接派发模型**（`sendUserMessage` 工作单）；`plan` / `check` / `roots` 是分步入口。
- **默认保守 pass**：只装框架 + 修机械漂移（墓碑、重复章节、附录顺序）+ 覆盖表；
  AGENTS.md 超预算只登记债务，`--deep` 才允许结构性改写。
- **迁移必须用户确认**（会动文件）：TUI 面板列出移动/改写/创建/快照计数，
  `d` = 只报告不写盘，Esc = 取消；无 UI（print/json）一律只出报告。

### 机械半边与模型半边

| 类别 | 谁执行 | 内容 |
| --- | --- | --- |
| `actions[]`（确定性） | 扩展代码 | `snapshot` / `create-dirs` / `move-file` / `move-dir` / `create-file` / `rewrite-refs` / `write-state` |
| `tasks[]`（判断） | 模型 | `survey` / `edit-agents` / `edit-plan` / `merge-plan` / `triage-todos` / `root-cards` / `budget-debt` / `coverage` / `dedupe-claude` |

安全不变量（顺序即执行顺序）：① 先快照——**含引用改写会碰到的每个文件**，manifest 带 sha256
与当时的 `git status`；② 代码只写仓内，added root 由模型写、因此走 permission 闸门；
③ 已存在的文件不覆盖、移动目标非空转人工任务；④ 改写与检测用**同一个**裸路径判定，
前后计数对账并出逐文件报告；⑤ 覆盖表还有 OPEN 就不算完成。

### 目录与文件

```text
AGENTS.md                     # 入口：不变量 / 命令 / 路由 / 索引（人也能看）
specs/PLAN.md + <unit>.md     # 计划与单元方案（人审）
design/ docs/ legal/          # 人看的东西（可选模块）
.agents/README.md             # 门牌：这一层放什么
.agents/memory/               # README(契约) + FINISHED/FUTURE/ARCHITECTURE + 可选 DESIGN/TERMS/REVIEW/DEBUGGING/FUNCTION-*
.agents/implementations/      # YYYY-MM-DD_<slug>.md，首行精确到秒
.agents/prompts/              # 口述原文（可选）
.agents/framework/            # state.toml + .gitignore + snapshots/ plans/ reports/（后三者 local-only）
```

### 审计码（稳定，可跨次对比）

`E-PATH-01` 裸旧路径 · `E-STATE-01` 记忆被 gitignore · `W-STATE-01` 记忆尚未提交（新装后正常，属警告） · `E-STATE-02` 状态版本不符 ·
`E-INDEX-01` 索引 ↔ 实际文件不一致 · `E-LINK-01` 内部链接失效 · `E-CONTRACT-01` 缺契约 ·
`W-BUDGET-01/02` AGENTS.md / 记忆文件超预算 · `W-DUP-01` 同章节出现在两个文件 ·
`W-ORDER-01` 附录后又追加 · `W-COV-01` 覆盖表有 OPEN · `W-META-01` FUTURE 缺触发条件 ·
`W-EVID-01` FINISHED 条目无证据指针 · `W-PLAN-01` spec 全勾却仍在 PLAN ·
`W-ROOT-01/02` 根下 agent-only 目录 / 零字节文件 · `W-ROOT-03/04` 登记的 root 缺失 / scope card 过大 · `W-TODO-01` todos 仍在 ·
`W-OVERRIDE-01` `AGENTS.override.md` 顶替入口 · `W-SCAFFOLD-01` 未填的 ask-init 模板标记（`TODO` 占位） ·
`I-AGENTS-01` `.agents/skills` 存在（pi 会要求项目信任） · `I-INSTALL-01` 尚未安装框架。

框架文件对等：`W-PATH-01` 旧目录已不存在时的裸旧路径 · `W-FW-02` 受管文件缺失/落后 · `W-FW-03` 工作流块缺失/落后/malformed/手写无 marker · `W-FW-04` 必需框架文件缺失 · `I-FW-01` 无模板锚。

### 多仓库

记忆只住主仓。**源码事实**：pi 只加载 cwd 及其祖先的 AGENTS.md；`pi-add-dir` 会把每个
added root 的 `AGENTS.md`（含 `.pi/AGENTS.md`）**全文**注入每次请求（`buildContextInjection`）——
所以 root 里的入口只能是 ≤30 行 scope card（这里放什么、它的命令、去主仓哪个记忆文件读），
绝不能是规则的第二份副本。`/ask-init roots` 合并本次会话 `add-dir:state` 与 state 里已登记的
roots；自带完整框架的 root 标记 `independent`，不接管。

### 刷新机制（`/ask-init refresh`，2026-11-12）

`/ask-init` 的既有规则是「已存在就不覆盖」，所以脚本/种子只在缺失时创建；而每加一个功能
都要往项目里补合同、补 `AGENTS.md` 的工作流段。`refresh` 就是唯一被允许重写**框架拥有字节**
的入口，**`/ask-init` 每次运行都会调用它**：audit-only 先 refresh 再 audit；全量 run 在 apply
之后、派发工作单之前 refresh。

- **受管文件**（`.agents/memory/README.md`、`.agents/README.md`、`.agents/uat/README.md`、
  `.agents/framework/.gitignore`）只有当磁盘仍等于「我们上次写出的字节」时才重写。
  锚是 `state.toml` 的 `managed[].template_sha256`（渲染结果的哈希），不是磁盘哈希——
  后者会在每次 run 末尾被回填，证明不了「没被人改过」。旧 state 没有锚时，只有磁盘与当前模板
  逐字节相同才补锚；其余一律跳过（旧磁盘哈希不构成覆盖许可）。`refresh --adopt`
  是显式例外：核对过旧文件后，把它当前的字节认作框架拥有并接管，下一次 refresh 才
  会正常更新；`/ask-init` 的 `I-FW-01` 文案会指到这条命令。
- **`AGENTS.md` 只动 workflow 标记块**：marker 必须**独占一行**、不在 fenced 代码块里，且
  `begin`/`end` 恰好成对；`<!-- ask-init:begin workflow … -->` … `<!-- ask-init:end workflow -->`，
  块外一个字节不动；标记缺失时确定性插入（有 `## 附录` 就插在它前面，否则追加到末尾）；
  不配对/重复时标 `malformed`，**不写** AGENTS.md。文档里内联引用 marker 不会再被误认成块。
- **缺失的可选件会补建**（`.agents/uat/README.md`），所以早期采纳的项目能原地补齐验收台账。
- 幂等：第二次运行报 `current`；`--dry-run` 只报告不写盘。
- **对等检查**：`inspectFramework` 区分 `current` / `stale`（磁盘 == 锚但锚 != 当前模板）/
  `hand-edited` / `missing` / `unverifiable`（旧 state 无锚）；workflow 块分
  `current/stale/missing/malformed/hand-written/missing-agents`。`check` 报告这些码，
  `plan` 预览它们；`/ask-init` 安全时自动补，手工改过的跳过并报告。
- **机械修复**：`layoutOk` 现在也要求 `AGENTS.md`、核心 seed（FINISHED/FUTURE/ARCHITECTURE）、
  `specs/PLAN.md`；只缺文件/目录的 `reconcile` 只产生 create/move 动作，不派模型
  （`applyAndDispatch` 在 `tasks.length === 0` 时只应用并提示 mechanical repair）。
- **ask 循环的「已安装」判定**：`frameworkReadiness` 只查 `state.toml`、`AGENTS.md`、
  `.agents/memory/README.md`、`.agents/implementations/` 是否存在；文件内容小改不挡
  `/ask-uat` / `record_change`，缺失时拒绝并列出缺失项。
- **相位互斥**：`ask` 拒绝叠在 spec/uat 上；`ask-spec` 退出 ask、拒绝 uat、加 `isIdle`；
  `ask-review` 退出 ask、拒绝 spec；`ask-init` 的 mutating 子命令在任一相位下拒绝。
  spec 激活时再执行裸 `/ask-spec` 与 `/ask-spec off` 同样退出（在 `isIdle` 检查之前，误入时可直接退出）。
- **不升 `FRAMEWORK_VERSION`**：UAT 目录是可选增量，`I-UAT-01` 表示「尚未安装」；
  升版本号会要求迁移配方，反而挡住用户。

新审计码：`E-UAT-01` 账本行不可解析、`W-UAT-01` 项指向不存在的记录、`W-UAT-02` 候选超 14 天
未聚类、`W-UAT-03` 项超 30 天未勾、`W-REC-01` 近期记录首行/文件名不合规、`W-FW-01` 框架文件
被人手改（refresh 不会覆盖）、`I-UAT-01` 验收台账未安装。

### 已验证

- `pnpm typecheck` 绿；`pnpm test` **61 文件 / 1049 测试**全绿（init 11 个测试文件 / 122 用例）；
  `pnpm check:keybindings` 全部 ✅（未新增任何键位）。
- `pnpm check:compat`：窗口 1.9.0–1.12.0 全绿（矩阵每版 1194 项全过），探针 1.8.x / 1.7.x / 1.6.x / 1.5.x /
  1.4.x / 1.3.x 全绿，floor 1.3.0（探针额度用满，最老一线就是 1.3.0）。
- 测试稳定性（2026-11-04）：矩阵并发四沙箱时，vitest 默认 worker 数（22 核 → 21）会因内存
  压力让**不同的**测试偶发超时（1.0.2 的 git fixture、1.0.1 的动态 import），把 floor 拖到噪声上。
  已收敛测试环境（`vitest.config.ts`：`maxWorkers: 4`、30s 超时；`detect.test.ts` 的
  `await import("./apply.js")` 改为静态 import），断言未动。
- 第三方评审后修正：相对路径引用（`./`/`../`）、根级与遗留 PLAN 的移动/合并/快照、非计划 legacy 文档任务、
  state 预算键往返、未知参数拒绝、无 upgrade recipe 时不写盘、未提交记忆降为 `W-STATE-01`、
  非 UTF-8 文件跳过、`/ask-init roots` 也先快照。
- 真实样本**只读** dry-run（不写盘，`git status --porcelain` 前后一致）：
  - raybend → `adopt`：1717 处引用 / 395 文件；移动 `memory`(10)/`implementations`(313)/`prompts`(7)；
    `memory/PLAN.md`→`specs/PLAN.md`；6 项任务；AGENTS.md 57KB 判 `budget-debt`；检测 145ms。
  - model-registry（32 行 AGENTS.md + `implementations/`）→ `adopt`；promptdown → `adopt` + `budget-debt`；
    deepseek-harness（AGENTS.md 与 CLAUDE.md 内容重叠）额外得到 `dedupe-claude`；近 1.6 万文本文件时检测 695ms。
  - ⚠️ raybend 当时有 7 项未提交改动（docs/scripts 的其它工作），**未做任何写入**，按要求不碰该仓。

### 边界（有意为之）

- v1 无 upgrade recipe：state 版本旧 → 提示人工迁移；版本新 → 直接拒绝，绝不猜着迁。
- `AGENTS.override.md` 只报不改（它会让 pi 完全忽略 AGENTS.md）。
- 不建兼容软链（Windows `core.symlinks=false` 会把软链 checkout 成文本文件）：真移动 + 重写引用。
- 命令里不自动 `/reload`（会让刚建立的运行状态失效），跑完提示用户 reload。
- 覆盖表能证明「每个源章节都有交代」，**不能**证明改写后事实没出错；后者靠保守 pass + diff 审阅。
- 引用扫描/改写只覆盖 `SCAN.refExtensions` 白名单内的文本类型；白名单外（如 `.lua`）不改写。

## Feature: permission（`/ask-perm` 会话级边界权限，已实现）

2026-10-18 立项。替换/补位第三方 `@gotgenes/pi-permission-system` 的思路：
那个插件把「命令 × 规则 pattern」当主键，规则矩阵是无限的、会话中不可控，
yolo 开关还落全局盘（开一次忘了关，此后所有新会话形同裸奔）。

本功能把主键换成**「边界（项目内/外）× 操作性质（读/写）」+ 会话级例外表**——
边界有限、可解释、可默认，四格加两次切换覆盖日常决策，例外靠会话授权消化。

### 需求（崔总定稿）

- **状态完全不落盘、默认不开**：不操作则对此功能毫无感知；
  持久化的替身是 autostart（想默认开就在配置里写一条 `/ask-perm ...`）
- `/ask-perm` 无参数：关闭态弹模式面板（顶行回车即按默认开启），开启态则关闭；
  开关都输出 notify（对齐 `/ask`）
- 带参数即不弹窗、直接按参数开启（autostart 依赖这条路径）：
  `/ask-perm [in-read] [in-write] [out-read] [out-write]`，
  缺省参数回落**默认值**（不是当前值），如 `/ask-perm allow` ≈ 默认开启
- 默认值：项目内读/写 allow、项目外读 allow、项目外写 ask
- 项目内 2 项可切 `ask|allow`，项目外 2 项可切 `ask|allow|deny`
- 会话不需要精确到命令，**接受精度/成本的平衡**：抓大放小，重点误操作要能识别
- bash 要拆复合命令（管道、`&&`、`;`、`xargs` 等），按拆出的单位分别判定
- 执行位置与目标目录**双重判定**，任何一项撞 ask/deny 都要处理
- 判定**不靠 AI**（纯代码）
- 会话授权四选项 `a/s/d/f`（本次/本会话的 允许/拒绝）
- 与 `/ask` **并行不冲突**——不是互斥切换（互斥会让 `.ssh` 硬拒失效）
- **全部界面与提示文字用英文**

### 架构落位

```text
src/lib/gates.ts               # 闸门总线：多特性 tool_call 策略的组合 + 对话框串行队列
src/features/permission/
├── index.ts        # registerPermission(pi, gates)：/ask-perm、状态机、gate、footer、系统提示
├── constants.ts    # 默认四格 + 凭据表 + 破坏性命令表
├── modes.ts        # 参数解析（缺省回落默认）、格式化
├── panel.ts        # SettingsList + 回车即应用（薄包装 ~40 行）
├── prompt.ts       # SelectList + a/s/d/f 热键；非 TUI 回落 ctx.ui.select
├── paths.ts        # ~ 展开、realpath 规范化、包含判断、add-dir 目录读取
├── session-rules.ts# 内存会话授权（effect × 目录根；opaque 命令按文本）
├── units.ts        # bash 拆解：分段/包装剥离/替换/heredoc/cd 折叠/读写判定
└── policy.ts       # 逐单位判定 → 最严格聚合 → 拒绝理由
```

### 关键实现决策（含为什么）

1. **闸门总线而非互斥**：`ask` 回答「会不会产生变更」，`permission` 回答「有没有越过边界」，
   两者注册到同一条总线，`block` 短路、`allow` 不覆盖别人的 `ask/deny`。
   互斥切换会让 ask 模式下的凭据硬拒失效（那是 perm 的职责），所以并行是唯一正确解。
   总线同时持有对话框串行队列：pi 一条 assistant 消息里的 tool calls 并行执行，
   而 `ctx.ui.custom` 只有一个槽（原插件为此专门写过 `AskDialogQueue`）。
2. **不引入 tree-sitter**（原插件为精确解析引了 4.5MB 的 web-tree-sitter + bash wasm，
   换来 8000 行解析代码）。这里用已有依赖 `shell-quote`（tokenizer，非 AST）：
   分段 → 剥 `VAR=val` 前缀 → 剥 wrapper（sudo/env/xargs/timeout/nice/nohup/setsid/
   stdbuf/watch/flock/parallel/command/builtin/time/exec）→ 递归 `bash -c`/`eval`/`$(…)`/反引号
   → `find/fd -exec` 取内层 → heredoc 正文先剥掉。
3. **解析不了 → 无条件 ask（fail closed）**，不看模式：非字面量 `cd`、未闭合引号/heredoc/替换、
   `$VAR` 出现在路径位置（env 代理把未知变量展开成哨兵而不是空串——否则 `$DIR/secret`
   会静默变成 `/secret` 而被当成项目内），以及 PowerShell（不拆解）。
4. **`git -C <dir>` 按局部 cd 折叠**：`-C` 之后的相对路径按 `<dir>` 解析而不是 cwd；
   否则 `git -C ~/.ssh log`、`git -C ../outside push` 会被当成项目内。
5. **两张固定表在四格模式之外**：
   - 凭据表 deny（任何模式）：`~/.ssh`、`~/.gnupg`、`~/.aws`、`~/.pi/agent/auth*.json`、
     `.env`（模板除外）。没有它，默认 `out-read=allow` 就等于把 `~/.ssh/id_rsa` 交出去。
   - 破坏性表 ask（任何模式）：对 `/`/家目录/工作目录的 `rm`、`git reset --hard`、
     `git clean -f`、`git push --force`、包 `publish`、`dd` 写裸设备、`mkfs*`、关机、
     `chmod -R 777`、任何 `sudo`。**作用域表达不了「破坏性」**——项目内写默认 allow。
   - 优先级：凭据表 > 会话授权 > 破坏性表 > 四格模式。会话授权故意高于破坏性表：
     用户点了 `s`（本会话允许）之后，重复同一危险操作不该再弹——否则就是原插件
     「瘸腿」的老毛病。
6. **加重定向目标必须按 op 的位置解析**：`shell-quote` 对 `>` 给出的是**输出位置**
   （`["ls", {op:">"}, "out.txt"]`），而对 `<` 是**中缀位置**（`["cat", {op:"<"}, "in.txt"]`）。
   早期实现假设「目标在 op 后一位」并按中缀处理，导致 `echo a > /tmp/x` 被判成读；
   已在 `segmentTokens` 里保留 op 交给 `splitRedirects` 修正（评审阶段发现的回归）。
7. **`/dev/null`、`/dev/stdout`、`/dev/stderr` 不算目标**（`cmd 2>/dev/null` 是噪声不是写）。
8. **opaque 命令的会话授权按完整命令文本**（key = 各 unit 的 `raw` 拼接），
   普通命令按 `(effect, 目录根)` 且用包含匹配、不引入 glob——用户批准的是「这个目录」。
9. **UI 组件复用宿主件**：面板用 `SettingsList`（空格循环、↑↓、Esc 由它原生提供），
   我们只加「任意行回车 = 应用」；对话框用 `SelectList` + a/s/d/f 热键。
   非 TUI（rpc/print）无法挂自定义组件，回落 `ctx.ui.select`；`hasUI === false` 直接拒绝（fail closed）。
10. **提示字串一律英文**（崔总要求）：panel/prompt/notify/banner/拒绝理由。
11. **带参数开启是幂等的**：模式与当前一致时直接返回——不重复记录，也不清空会话授权。
    `ask-perm` 既可能被两个 autostart 来源各跑一次，也可能在配置里写了两行；
    旧实现每条都会 `rules.clear()` 并记一次，用户会看到授权被静默清掉。
    现在只有模式**真的变化**才记录并清空授权（旧授权是按旧策略给的）。
12. **只有 `/ask-perm` 的提示采用混合方案**（其他命令如 `/ask` 保持原样，继续用
    `ctx.ui.notify("info")`）：
    - **启动（autostart 派发）** → 自定义会话条目 `ask-perm:notice` +
      `registerEntryRenderer`，自带文本、不受 invalidate 影响，不进模型上下文
      （与 pi-chrome 同款用法）；标记由 `src/lib/startup.ts` 传递，autostart 派发前
      `markStartupCommand("ask-perm")`、`finally` 里清除，permission 消费一次。
    - **手动执行** → 仍用 `ctx.ui.notify("info")`：连续 info 会覆盖上一行，ON/OFF/ON
      原地更新、屏幕不滚动。
    原因是宿主把每条 info 提示渲染成一个 `ThemedText`，其 builder 读的是**共享的**
    `lastStatusMessage` 字段（`interactive-mode.js#showStatus`）；`ui.invalidate()`
    （切换主题、主题文件变更、启动期语法加载完成）会重建**所有**旧状态行，于是
    `/add-dir` 那行也会显示我们的文案，一条命令看起来像执行了两次。这不是重复执行，
    也不是 API 用错（add-dir 的 info 提示同样会被改写）。
    残余限制：手动切换过之后若再遇到 invalidate，旧状态行仍会被改写成最新的手动提示；
    启动阶段因为只追加条目、不新增状态行，不会重复。**两套语义只限 `/ask-perm`**——
    它最常出现在 autostart 里与别的命令混排；不要把该方案扩散到 `/ask` 等命令。
13. **临时目录写直通（2026-10-26 依据真实日志，崔总确认 A+B）**：
    - `/dev/null`、`/dev/stdout`、`/dev/stderr` 作为**普通操作数**也不计目标
      （`curl -o /dev/null`、`sort -o /dev/null`、`dd of=/dev/null`）；重定向早已排除。
      `WRITE_PATH_COMMANDS` 分支仍保留设备节点目标（`rm /dev/null` 照样判），不放过节点操作。
    - `echo` / `printf` 的参数是数据不是路径；跳过它们的通用操作数收集。输出重定向仍单独收集，
      所以 `echo x > /tmp/y` 不受影响。
    - `os.tmpdir()` / `/var/tmp` / `/dev/shm` 下的**项目外写**在 mode 为 `ask` 时直接放行，
      audit layer 记 `temp`；显式 `outWrite=deny` 仍然拒绝；`rm -rf /tmp` 因临时根被纳入
      破坏性表仍会询问。只影响 `scope=out`，项目本身在 `/tmp` 时仍按 `inWrite` 判定。
    - README 的默认值/检查方式/破坏性表已同步；日志报告的 playwright 正则改成只认真实调用
      （`npx/pnpm/node … playwright` 或 MCP 工具），不再把 URL 里的 `playwright-token` 算进去。

### 已实现并验证

- 会话生命周期：新会话的 `session_start` 重置（`enabled=false`、默认模式、清空授权）；
  同一 session id 的重复 emission（启动重绑定）保持状态。`src/index.ts` 里 permission 的
  `session_start` 注册顺序排在 autostart **之前**，保证 autostart 派发的 `/ask-perm ...`
  面对的是干净状态。
- 项目内定义 = `ctx.cwd` + pi-add-dir 会话条目 `add-dir:state` 里的目录
  （pi 无目录列表 API，读它的私有条目是软依赖，读不到就只用 cwd；
  `getBranch()` 按长度缓存，只在分支增长时重扫）。
- 带路径的工具：`read/grep/find/ls` → read，`write/edit` → write（按各自 `input.path`）；
  其余工具（MCP/subagent/…）无路径可判 → 按 write + 工作目录作用域。
- footer 状态 `perm i:A/A o:A/ask`（A=allow、a=ask、D=deny，按等级着色）；
  `before_agent_start` 追加系统提示横幅说明策略与「拒绝是策略决定、不要换等价命令重试」。
- 测试：`pnpm test` 70 个文件 / 1230 测试全绿；`pnpm check:compat` 强制窗口
  1.9.0–1.12.0 + 向后探针 1.8.x / 1.7.x / 1.6.x / 1.5.x / 1.4.x / 1.3.x 全绿（floor 1.3.0）；
  真实 pi 1.12.0 冒烟（`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`）回 OK 无警告。

### 补充：同一会话的 `session_start` 可能发多次

宿主的 runtime 重绑定（启动期出现 `session_shutdown` → `session_start(reason=startup)`
的序列）会让同一会话再次收到 `session_start`。若按「每次 emission 都重置/重放」处理，
autostart 会重放第二遍（提示出两次），permission 会把刚开启的状态清掉。
两个功能现在都**按 session id 去重**：同一 id 的再次 emission 不重放、不复位
（`autostart` 的 `replayedSessions` / `permission` 的 `currentSessionId`）；
`/new`、`fork`、`/resume` 等真正换会话的路径 id 会变，行为不变。

### 审批日志（approval log，2026-10-24）

目标：把「审批请求 → 拆解结果 → 用户选择」完整留下，积累后反哺自动化判定（更准的
目标识别、`/tmp` 一类安全目录直接放行、playwright 常用模式的正则/规则）。

**决策（崔总 2026-10-24 定稿）**

- 默认只记**有价值事件**：ask+答复、自动 deny/block、会话授权放行、模式切换；
  普通 mode 自动放行不进日志（只计入会话 calls 计数），否则 1 万条窗口会被 read/grep 噪声吃掉。
  `PI_APPROVAL_LOG=all` 可全量记录，`off` 关闭。
- 默认脱敏：bearer / `token=` / `password=` / URL 内嵌凭据 / 已知密钥前缀 → `[redacted]`，
  记录标 `redacted:true`；其余原文保留（命令原文是挖掘对象）。
- 单文件上限 = 1000 条**或** 8 MiB；最多 10 文件；创建第 11 个删序号最小的。
  典型 15–30 MB，硬上限 80 MB。
- 分析脚本本期一起做（`scripts/approval-report.mjs`）。

**落位**

- `src/lib/approval-log.ts`：滚动 JSONL 写入器 + 信封（`v/ts/session/pid/pi/ext/os/model/cwd`）
  + 截断/脱敏 + fail-open。**懒初始化**：第一次要写记录才建目录/读计数；没有事件时零 IO。
- `src/lib/gates.ts`：总线是唯一同时看得到「请求 + 答复 + 最终结果」的地方。计数**按 session id
  分槽**（同一进程里父/子会话交替时不会互相冲刷，槽位上限 8，超了按插入序淘汰并先落盘），
  `session_shutdown` 只落盘被销毁的那个会话（子会话结束不会把父会话摘要劈成两半）。
  `answer.ms` 是工具调用被阻塞的总时长，`answer.queueMs` 是其中排在另一条弹窗后面的时长，
  两者相减才是操作者的决策时间（同一 assistant 消息里的并行调用会排队）。
  `AskRequest` 新增 `audit`（功能自带的结构化上下文）与 `settle`（答复后返回补丁，如授权）；
  `block` 支持 `audit`。总线写 `ask`/`block`/`session` 记录；`present` 抛错也走 settle。
  被更早 gate 拦掉、从未弹出的 pending ask 记 `outcome:"not-presented"`，不静默丢失。
- `src/features/permission/audit.ts`：把 units（含 opaque/note/targets 的 canonical、effect、
  in/out）、verdict（action/layer/unit/target/grantScope/grantRoot|grantDigest）和
  `modes`/`roots`/`prompt` 组装成 payload；`PolicyDecision.layer` 是新加的机器可读层
  （`mode/secret/session-allow/session-deny/session-command/danger/privileged/temp/opaque/unresolved/empty`），
  分析时不再解析英文 reason。
- `src/features/permission/index.ts`：ask/deny 附带 payload；会话授权放行写 `event:"allow"`；
  `/ask-perm` 真实状态变化写 `event:"mode"`（source=args|panel|toggle，via=autostart|manual）。
- `src/index.ts`：创建一个 `createApprovalLog()`，同时传给 gate hub 和 permission。

**磁盘与失败**

- 追加用 `appendFileSync`（`O_APPEND`）+ 不 fsync；事件跟工具调用走（秒级），
  顺序追加由页缓存/延迟分配合并，物理写≈逻辑写，SSD 磨损可忽略。
- 每次写入前 `readdir`（≤10 个名字）+ `stat`，用来发现多进程轮转/文件被删；
  轮转 = 新建 + `unlink` 最老文件，不重写、不 compaction。
- 首次写入/启动时读最新文件数一次行（≤8 MiB）；崩溃留下的半行先补 `\n`，读侧跳过坏行。
- 多进程：写入前用 `stat` 比对并只对「新增字节区间」数换行（`countNewlines`），把别的进程写入的行
  并进自己的计数——否则「每文件 1000 条」会静默变成「每进程 1000 条」。两人同时越过边界最多
  各超 1 条（检查在写入前，无法在不加锁的前提下更严）；极端竞态最多丢 1 条。
- 单条记录序列化失败（例如混进一个 `JSON.stringify` 不接受的值）只跳过该条并警告一次，
  **不关闭日志**；只有 IO 失败才 fail-open 停写。
- **fail-open**：日志不可写只警告一次并禁用本进程日志，绝不改变判定；与 gate 的 fail-closed 分开。
- 目录 `0700`、文件 `0600`；`write`/`edit` 正文不落盘（只 path+字节数）。

**分析**

- `pnpm approval-report [--dir …] [--since …] [--top N] [--min N] [--json]`：答复分布/中位耗时、
  层分布、目标根目录 × 答复、候选放行/拒绝规则、opaque 缺口、重复 ask 模式、playwright 专项、
  模式切换、会话计数（ask rate）。
- 记录字段足以离线算命令签名；签名不写进日志，换挖掘口径不用改 schema。

**已验证**

- `pnpm test` 61 个文件 / 1073 测试全绿（permission 157 例；新增 `approval-log.test.ts`、`gates.audit.test.ts`、
  `permission/audit.test.ts` 与 permission 的 mode/payload/session-grant 集成用例）；`pnpm typecheck` 绿。
- 2026-12-02 第二轮日志驱动优化见下节（回放 44 → 25），新增回归 6 例（`units.test.ts` 的
  `approval-log regressions (2026-11 → 12)`）；本轮未重跑 `pnpm check:compat`（只动 `units.ts`，无宿主 API 变化）。
- 轮转（1000 条/8 MiB、10 文件、第 11 个删第 1 个）、崩溃尾部、双写者计数并入、脱敏、记录上限、
  单条不可序列化只跳过不关日志、不可写目录 fail-open、并行调用的 `queueMs`、
  多会话计数隔离、a/s/d/f/cancel/not-presented、临时目录直通、设备 sink 操作数、
  `echo`/`printf` 非路径参数均有用例。
- 真实 pi 1.4.0 冒烟（tmux 交互）：autostart 派发 `/ask-perm` → 模型执行
  `echo … > /tmp/.../out.txt` → 弹窗按 `s` → 文件写出；日志依次出现 `mode`、`ask`
  （`answer.choice=allow-session`、`grant.root`、`ms` 与 `queueMs`）与 `/quit` 时的 `session` 摘要
  （`calls=2 / asks=1`，第二次写由会话授权放行，另记一条 `event:"allow"`、`layer=session-allow`）。
  直通优化后的复测：`/tmp` 写 + `curl -o /dev/null` 无弹窗（`asks=0`）；`/var` 写仍弹窗，
  按 `d` 后文件未创建、日志记 `outcome=blocked / choice=deny`。

### 首轮真实日志（2026-10-26）

本机 `~/.pi/agent/approval-log/audit-000001.jsonl`：7 次弹窗 + 1 次 `.env` 拦截，7 次全部 `s`。

| 次数 | 原因 | 结论 |
| --- | --- | --- |
| 2 | `curl -o /dev/null` 把设备 sink 当写目标 | A 修复；顺带避免误授权整个 `/dev` |
| 2 | `/tmp` 下写（curl 下载、`git show > /tmp`） | B 修复；不再需要 `/tmp` 宽授权 |
| 1 | `echo` 消息里有 `/` + 未解析变量 → opaque | A 修复（echo/printf 参数非路径） |
| 1 | 字面量 `for f in …` 的 `$f` 在路径位置 | **待解析器**：字面量 for 展开；当前仍 opaque |
| 1 | `wc -l < "$f"` 的未解析**输入**重定向 | **待解析器**：只读元数据命令的未解析输入；当前仍 opaque |
| 1 | `grep ... .env` | **正确拦截**，不动 |

A+B 落地后这批 7 次里 5 次免弹；剩余 2 次是解析器能力问题。真实冒烟：`/tmp` 写 +
`curl -o /dev/null` 无弹窗（`session` 摘要 `asks=0`）；`/var/pi-perm-smoke-out.txt`
仍弹窗，按 `d` 后文件未创建。

### 日志驱动优化（2026-11-12）

本机审批日志（`~/.pi/agent/approval-log/audit-000001.jsonl`，491 条记录 / 61 次 ask）回放：
把每条 ask 的 command 重新喂给 `parseCommandUnits` + `decideProgram`（记录里的四格模式与
roots，空授权表），**52 条仍会 ask**。逐类修掉并经第三方复查撤回不安全放宽后剩 **21 条**，
且都属有意 fail-closed：

| 类别 | 修法（`units.ts`） |
| --- | --- |
| 引号内结尾 `$`（`grep "</div>\s*$"`）被 env 代理展开成变量 | 代理对空 key 返回字面 `$` |
| 单引号内的反引号被当成命令替换 | `extractSubstitutions` 改成引号感知 |
| 换行被 shell-quote 当空白 → 跨行命令**合并** | `stripComments` 把未引用换行变 `;`，`\\⏎` 当续行删除。`ls⏎rm -rf x` 曾被解析成一条 `ls`（**漏判写**），这是安全修复 |
| 纯赋值段 `f=…jsonl` 被当写 | 赋值段不产生 unit；普通赋值不跨命令展开（缺控制流分析会误判） |
| `for f in a b; do …"$f"…; done`、`for d in /a /b; do git -C "$d" …; done` | 字面量 for 展开（非字面量/含空白值/组合 >64/变量被重赋值或修改时保持 opaque；嵌套同名变量按内层） |
| `env` / `env FOO=1` 被当 "wrapper runs no visible command" | 读单元 |
| grep 家族的首个位置参数（模式）被当路径/glob | `GREP_VALUE_OPTS` + pattern index；模式不产生目标 |
| `%{http_code}\n`、`\s*` 里的反斜杠被 `looksLikePath` 当路径 | 反斜杠只在盘符/UNC 上认（POSIX 目标是既有一致口径） |
| `curl -w/-H/-d/…` 的值被当路径操作数 | `DATA_VALUE_OPTS` 按命令声明 |
| 未解析的输入/输出重定向 | 均保持 opaque；评审确认跳过输入会绕过 `outRead=ask/deny`，已撤回该放宽 |
| `docker compose ps` 被当写（项目外 → ask） | 容器只读子命令表；`exec`/`run`/`rm`/`build` 仍是写 |

剩余 21 条的组成：`docker exec` + 未解析变量、未解析输入/输出重定向、`node -e` / `python3 -` /
ssh 嵌套引号、`$(basename)` 产生的未知输出目标、`sed -i $FILES`（值来自命令替换）、进程替换、
`cd -`、`sudo`、mysql heredoc（真写 SQL）—— 都是有意询问，不再优化。

回归用例在 `units.test.ts` 的 `approval-log regressions`（23 例）与 `policy.test.ts` 的严格读模式
重定向用例；另有变量遮蔽、条件赋值和 `read` 改值的反向安全用例。

### 日志驱动优化（2026-12-02，第二轮）

同一份日志长到 912 条 / 107 次 ask（本轮只看 2026-11-13 → 12-02 的 47 条）后重跑回放：
**44 条仍会 ask → 19 条修掉，25 条留下且全是有意 fail-closed**（5 条 mysql heredoc 真写 SQL、
4 条同一命令里定义的 shell 函数调用、3 条 `node -e`/`node -p` 在项目外、2 条 `docker exec`、
2 条 `sudo` 写 `/etc/hosts`、3 条 bash 本身就写坏的引号、`python3 -c $F`、`php -l $F`、
`playwright-cli run-code $TOKEN`、`cp t$i.png`（`$(seq)` 列表）、进程替换）。删掉的 19 类：

| 类别 | 修法（`units.ts`） |
| --- | --- |
| `curl "${H[@]}" "$API/x"` → opaque（17 次 ask，最长的一类） | `URL_OPERAND_COMMANDS`：curl 的操作数是 URL 不是路径，带哨兵时跳过；文件侧由 `WRITE_VALUE_OPTS`（`-o`/`--output`/`--output-dir`/`-D`/`-c`）单独收集 |
| `curl -o "$X"` 解析不了时被静默丢弃（写被算到工作目录） | 上述 write opt 遇到哨兵 → `unresolved output target`（opaque）；通用 `-o`/`--output` 同样 fail closed |
| `find … -o -name x`、`grep -o PATTERN` 被当成输出文件（连 pattern 的 glob 都解析成目录） | `DASH_O_IS_FLAG`（find/fd/grep 家族/ps/mount/umount/ssh 家族/tar）；`docker compose config --output` 仍算写 |
| `if`/`then`/`fi`/`{`/`}` 被当成命令名（→ 写 + 工作目录） | `STRUCTURAL_LEADING/TRAILING`：段首段尾的结构词与分组花括号剥掉；`[[` 进 `READ_COMMANDS` |
| `rm -f /tmp/snap*.txt` 被解析成 `/tmp` → 破坏性表 | 通配解析到**字面前缀**（`/tmp/snap`），不再是所在目录；`rm -rf /tmp/*` 与 `rm -rf *` 仍命中 |
| `PI=/opt/pi; grep … "$PI/docs"`（6 次 ask） | 字面量赋值跨段替换，但只在**纯顺序命令**里：`&&` / `\|\|` 之后、管道、子 shell、`(`/`)`、循环体、`if/case` 块、以及含 `read`/`eval`/`source`/`export`/`unset`/`declare`/`set`… 的命令整体关闭替换（`ASSIGNMENT_HOSTILE`）；非字面量值直接忘掉该变量 |
| `ln -sfn <外部>/node_modules /tmp/x/node_modules` 源被算写 | `SOURCE_IS_READ`：`cp`/`ln`/`install`/`rsync`/`scp` 读源、只写最后的目标；`mv` 两端仍算写；`-t DIR` 是写目标 |
| `scp -P 2158 -o BatchMode=yes src host:/tmp/x` | `WRITE_COMMAND_VALUE_OPTS`（scp/sftp/rsync 的取值 flag）+ `isRemotePath`：`host:path` 是远端路径，不是本地目标 |

回归用例在 `units.test.ts` 的 `approval-log regressions (2026-11 → 12)`（6 例，覆盖上面每一类，
外加 `cp -t`、`sort -o`、`docker compose config --output` 的正向断言）。

第三方复核（同日）补掉五处边界：curl 的 `--opt=value` / `-ovalue` 与本地文件选项
（`--cacert`、`--config`、`--upload-file`、`--trace`、`--stderr` 等）不再落入 URL 豁免；
`rsync --remove-source-files` 的源恢复为写；`install -d` 的所有操作数均为写；`cp -tDIR` 与
`--target-directory=DIR` 正确识别目标；赋值替换在 `printf -v` 与算术展开（可能改变量）后
继续 fail-closed。原窗口回放仍为 47 → 25，permission 增至 157 例，全量 61 文件 / 1073 测试绿。

### 已知边界（有意为之，README 已声明）

- 读命令的**裸文件名参数**不判定（`cat notes.txt`）：默认模式下无影响，
  但把 `out-read` 调成 ask/deny 时绝对路径以外的读目标不会被问。这是「读盲区」，不是写盲区。
- 同类读盲区（2026-12-02 明确）：`curl` 的 URL 从不被当成文件打开（只判 `-o`/`-D`/`-c`）、
  `host:path` 是远端路径、拷贝的源只算读。写侧不受影响。
- 启发式，不是沙箱：进程替换走 opaque、相对 Windows 路径拼写（`dir\\file`）落进读盲区
  （绝对盘符/UNC 仍识别；实测目标是 POSIX）、PowerShell 不拆解、子代理会话不继承父会话状态。
- 项目内的破坏性操作靠固定表兜，不靠沙箱。

## Feature: keep（会话暂存：`/keep-quit` · `/keep-load` · `/keep-drop`，2026-11-25 立项并实现）

问题：一个项目里多条任务并行时，会话一多就记不住哪个做完、哪个没做完；`/resume` 把所有会话按时间混排，既不分「做完/没做完」，
也不管同一条被两个进程同时打开。方案是**入账 / 已载入两个正交维度**：`keep` 表示没做完（只有 `/keep-quit` 写、`/keep-drop` 清），
`load` 表示某个 pi 进程正开着它（载入时写、干净退出时清）。载入**不**出列——这是崔总 2026-11-25 定的，理由是自动出列
会让「已载入」无处安放，也没法重开一个判断错的会话。

### 落位

| 文件 | 职责 |
| --- | --- |
| `src/features/keep/ledger.ts` | 四种事件（`keep`/`drop`/`load`/`unload`）、校验、`deriveKeepState` 纯函数折叠、owner 探活与就地补 `unload`、`currentHost()` 用 `os.hostname()` |
| `src/features/keep/store.ts` | 当前会话事实（`getSessionFile` 为空的 in-memory 会话直接拒绝）、笔记缺省三级回退、`rebuild` 的尾部扫描 |
| `src/features/keep/format.ts` | 行文本（`○`/`●` + 年龄 + 笔记）、notice、`[keep] Resumed …` 文案，全部纯字符串 |
| `src/features/keep/picker.ts` | 专用列表组件（分组、置灰、`ctrl+r`、滚动窗口）+ 切换前三选对话框（这个复用 `SelectList`） |
| `src/features/keep/index.ts` | 三个命令、启动 notice、`session_shutdown` 的 `unload`、`keep:resume` 消息渲染 |
| `src/lib/event-ledger.ts` | 追加 / 解析 / 去重 / 自愈换行的通用机制，UAT 账本与本账本共用（UAT 的公开 API 不变） |

### 不变量（易破的几条）

- **载入不出列**：出列只有 `/keep-drop` 与列表里的 `ctrl+r`。
- **「已载入」是记账不是锁**：硬杀会留脏标记，所以列表里已载入的行仍然可以选中、可以强行重载；同 host 上 owner pid
  不存在时，读列表就地补一条 `unload`（幂等，重复读只是多一行空操作）。跨 host 的 owner 不做探活，按「还活着」算。
- **不调用 `SessionManager.list` / `listAll`**：本机实测本项目 109 会话 576 ms、全量 648 会话 9.8 s。日常只读账本。
- **当前会话不出现在列表里**（它的命令是 `/keep-quit` 与 `/keep-drop`），notice 也只统计当前项目、且不计当前会话。
- **`own` 记录必须在 `withSession` 里认领**：`switchSession` 期间旧会话的 `session_shutdown(resume)` 先于 `withSession` 触发，
  在 switch 之前写 `loadedHere` 会让旧会话的收尾把**新载入**的标记解掉（2026-11-25 冒烟实测踩到，账本里出现相邻的 load+unload）。
- **`session_shutdown` 只有 `reload` 不解锁**：其余 reason 都表示会话真的离开了。
- **`/keep-load` 不注册 `getArgumentCompletions`**：pi 会在 Enter 时应用高亮补全，从而吞掉裸命令（实测 `/keep-load 1` 变成
  `/keep-load --all`）。子命令写在 description 与「没有待办」的提示里。
- **`ctrl+r` 只在我们的选择器里消费**：宿主的 `app.session.rename` 属于**会话选择器作用域**，不在 `tui.altScreen.*`
  也不在全局表。升级宿主时必须重跑 `pnpm check:keybindings ctrl+r`；真机按不出来先上报再换键。
- 运行时文案一律英文（notify、列表、notice、拒绝理由）。

### 已实测的宿主事实（pi 1.6.0 / tmux，0.99.0 的 `types.d.ts` 同样具备这些原语）

- `ctx.switchSession(path, {withSession})` 真的切换，事件序 `session_before_switch(resume)` → `session_shutdown(resume)`（旧）→
  `session_start(resume)`（新）→ `withSession`；**切换后旧 ctx 立即 stale**，后续动作只能写在 `withSession` 里。
- `ctx.shutdown()` 走 `/quit` 的同一交互式关停路径（`session_shutdown(quit)` 后退出）；宿主收尾链无超时，别的处理器挂住时这里就只能等。
- 空会话从不落盘：`getSessionFile()` 有值但文件不存在，所以 `/keep-quit` 必须先查「有对话」。
- `pi.appendEntry`（`custom` 条目）不进模型上下文，`sendMessage`（`custom_message`）才进——备注走后者、面包屑走前者。

### 已实现并验证（2026-11-25）

- 2026-12-28 窗口迁到 1.9–1.12：窗口 1.9.0–1.12.0 + 探针 1.8/1.7/1.6/1.5/1.4/1.3 全绿
  （每版 1194 项），floor 1.3.0；真实 pi 1.12.0 冒烟回 `OK`。本轮未引入新宿主 API。
- `pnpm typecheck` 绿；`pnpm test` **61 文件 / 1049 测试**全绿（keep 41 例：折叠/探活/补写/笔记回退/rebuild/四条拒绝理由/取消回滚/`--all` 过滤/picker 键位）。
- 真实 pi 1.6.0 + tmux 冒烟（`-ne -e ./src/index.ts`，独立 `--session-dir`）：`/keep-quit` 后账本落 `keep`、进程退出；重开新会话
  notice `2 not loaded`；`/keep-load` 列表 `○`/`●` 两段（用 `capture-pane -e` 确认置灰色值不同）；enter 载入后注入 `[keep] Resumed …`
  且账本**只有 load 没有 unload**；已载入的行可以强行重载；`kill -9` 持有进程后下一次读取补一条 `unload`（两个 owner 全灭 → 回到 `○`）；
  `ctrl+r` 不载入直接移出；`/keep-drop` 移出当前会话；`/keep-load 1` 与裸 `/keep-load` 都正常；删掉账本后 `/keep-load rebuild`
  从面包屑恢复 2 条（原时间戳保留）；`--all` 跨项目列出并带项目列；切换前三选对话框在真实终端里渲染正常，
  选 `Keep it & load` 先给当前会话入账（账本出现两条 keep + 一条 load）。

### 已知边界（有意为之）

- 不是锁：两个进程仍可同时打开同一会话文件（会静默分支），这里只记录、不阻止；`pi -ne` 与 headless 进程不写 `load`，在这里不可见。
- 账本会长期保留 `missing` 条目（会话文件被删），只能靠 `ctrl+r` 清；不自动清理（自动清理要猜，猜错就是丢任务）。
- 不压缩账本（一次操作一行）；跨机器共享 agent dir 时 `load` 无法探活，按已载入显示。

## Feature: spec（`/ask-spec` 浏览器批注式规格评审，2026-11-11 实现；2026-11-16 由 `/ask-plan` 改名）

`/ask` 讨论 → `/ask-spec` 调研 → 写 `specs/<slug>.md` → 浏览器逐段批注 → 多轮 → 批准 → 实施。
`/ask-plan` 别名已于 2026-11-27 移除（崔总定；旧拼写的 autostart 条目会被预校验跳过并告警）；工具是 `spec_submit`；
裸命令先武装、等下一条消息作为需求（见下），带主题时主题进 `Task:` 行、默认文件 `specs/<slug>.md`。

### 裸命令武装（`/ask-spec` 无参数，2026-11-30）

动机是输入通道：命令行里的参数无法带换行、也撑不住一整篇复杂需求（真实用过的就是这般翻车的），
所以需要一个「先用完整输入框写清楚、再开始 spec」的入口。

- **武装 ≠ 启动**：`/ask-spec` 无参数且未在评审期时，只置一个 `armedForBrief` 标记——不开闸门、
  不改工具集、不碰权限、不发任何消息。再跑一次裸命令或 `/ask-spec off` 取消（都出 notify）。
- **下一条消息就是需求**：`pi.on("input")` 里把这条消息 **transform** 成 kickoff
  （`buildSpecKickoffFromBrief`：`Target file:` + `## Operator's requirement` + 原文逐字 + 收尾指令），
  同时在同一个钩子里 `enterPhase()`（开权限默认值、退 ask、激活 `spec_submit`）。
  是**同一条用户消息**的文本被改写，不是「吞掉再重发」：历史里只有一条用户消息，附图也随
  `transform` 原样保留（不返回 `images` 即沿用）。
- **为什么在 input 里开场而不是收到消息后自己发**：`input` 派发在 `_preparePrompt` 最前面，
  `before_agent_start` 随后才跑并重新断言工具集与横幅（1.7.0 源码：`_prepareRun` 里
  「handler 没改 selectedTools 就以 live loadout 为准」），所以这一轮就已经是 spec 模式。
- **边界**：`source === "extension"` 不吃（autostart 用 `sendUserMessage` 派发整张命令表，
  不能被当作需求）；真实注册的斜杠命令不吃，但 `/tmp/...` 这类路径开头的需求照常启动；
  带主题进入会清除旧武装，避免 `off` 只取消等待却不退出评审。武装期间若 agent 开始运行
  或 UAT 打开，下一条消息不启动 spec、取消等待并告警，不在流式回合改工具、不叠相位。
  会话切换（不同 session id 的 `session_start`）与 `session_shutdown` 都清掉武装。
- **默认文件名**：`specTitleFromBrief` 取第一条非空、非围栏行，去标题/列表标记，
  再经 `specSlug`（40 字符封顶）；拿不到就回落 `spec`。模型可在 `spec_submit` 的 `path` 里改。
- **依赖**：`pi.on("input")` 与 `InputEventResult.transform` 在 1.0.4 与 1.3.0 的 `types.d.ts` 里就
  已存在（`InputEventResult.transform` 自 1.0.4、`pi.on("input")` 自 1.3.0 就有），不靠新宿主 API。

### 不变量

- **绝不静默切模型，但支持提交区显式选模型**（2026-12-30 崔总批准设计稿与 spec 后实现）：
  仍禁止 plannotator 式的流程内自动换模型（`src/features/spec/` 下不出现 `pi.setModel`，由测试钉住）。
  底栏新增共享模型按钮（`ui/src/ModelPicker.tsx`），挂在 talk `Continue` 左侧与 spec
  `Send feedback`/`Approve spec` 左侧。规则：
  - 默认选中唤起时的 `ctx.model`；按钮显示模型 `id`，尾部 28px CSS mask 渐隐，**不用省略号**，chevron 固定。
  - 弹层 360px 宽、底边锚定在按钮上方 10px（向上生长）：顶部列表**固定 340px 独立滚动**、按 provider 分组，
    **收藏模型已从其中剔除**（服务端 `buildModelPicker` 构造 `models` 时按 `provider/id` 排除，前端不再二次过滤）；
    底部收藏区**最多 6 行**（25px 标题 + 6×32px + 8px 底距 = 225px，加 1px 顶分隔线），超出后**独立滚动**、
    标题不滚；0 条收藏整段隐藏；全是收藏时隐藏顶部列表；`selected` 为空且无收藏时不渲染按钮。
  - 模型目录跟随会话范围：`ctx.scopedModels` 非空用它、否则 `ctx.modelRegistry.getAvailable()`
    （`scopedModels` 按可选字段防御性读取，兼容老宿主）；收藏只显示仍在该目录里的项。
  - **点选只改页面选择**（`POST /api/model` + SSE `model` 同步多标签页），不调 `pi.setModel`；
    **提交时**（talk `Continue`、spec `Send feedback`/`Approve spec`）才先经共享辅助函数
    `applyModelSelection`（`src/lib/web-model-picker.ts`）调 `pi.setModel` 再 `sendUserMessage`。
    同模型跳过；模型失效 / `setModel` 返回 false / 抛错 → **英文 notify 警告但仍发送**，不丢批注；
    切换期间相位退出或会话失效则不再发送。收藏本身仍由 `/model` 的 `ctrl+a` 管理，页面只读 `getFavoritesStore()`。
  （原「绝不切模型」防的是 plannotator 在计划流里自动换模型烧额度；显式由人点的提交切换不违背该初衷。）
- **`spec_submit` 立即返回**，回合当场结束；决定稍后以 `pi.sendUserMessage` 作为新消息回来。
- **批注与决策解耦**：approve/deny 都携带批注，只决定「实施 / 改 spec」；批准额外把
  **被批准版本的原文**贴回去（文件可能在提交后被改过），并要求模型把实施任务记进 `todo`。
- **块 = 空行分隔的段落**（围栏代码块不切分），diff 用 同 id → LIS 锚点 → moved，其余按字符二元组
  Jaccard ≥ 0.5 配对为 modified，最后才是 added/removed。改三行不该看起来像整篇重写。
- **WSL 打开器**：绑 `0.0.0.0`、URL 用 eth0 IP、优先 `wslview`/`cmd.exe start`/`powershell`，
  WSL 下不先试 `xdg-open`（本机 `/usr/bin/google-chrome` 存在，xdg-open 会开出看不见的浏览器）。
- **评审期只写 markdown**：gate 拦 write/edit 的非 `.md` 目标；bash 用 permission 的
  `parseCommandUnits` 再拦一道「工作区内、非 `.md` 的确认写入目标」（`echo x > src/a.ts`、`cp a.ts b.ts`）。
  opaque 单位不重复拦（permission 已 fail-closed），项目外临时文件照放。
- **访谈协议**：`INTERVIEW_GUIDE` 要求「一轮 1–4 问、先问再写、能读的不问」；
  提问工具按 `pi.getAllTools()` 探测，装了就点名 `ask_user_question`，没装就说「用纯文本问」——
  那个工具是第三方扩展（`@juicesharp/rpiv-ask-user-question`），不是宿主内建。
- **闸门复用 permission**：进入评审期用 `src/lib/permission-control.ts`（registry，与 startup.ts 同款）
  调用 `enableDefaults`，退出/批准 `restore`；用户中途手动改过以他的手改为准。
- **评审页只保留有用的东西（2026-11-16 重做）**：暖纸底 + 玫瑰/珊瑚色的双栏页面（左阅读列、
  右「本版统计 + 可点击批注索引」）；全局批注卡片即使编辑框关着也常显；底部决策栏左侧是
  `Only changed` / `Global notes`，中间只放笔记总数，右侧 `Send feedback` / `Approve spec`。
  「How review works」「Approve means go」「Two ways out」这类解释性卡片不再实现，顶部红字提示已删。
- **命名**：命令 `/ask-spec`（旧名 `/ask-plan` 的别名已移除）、工具 `spec_submit`、默认文件 `specs/<slug>.md`（slug 取命令行主题，或裸命令武装时需求的首行）；
  相位标记 `SPEC_PHASE_TOOL`，同时识别旧的 `plan_submit`（升级前已打开的会话）；评审历史
  `<agent-dir>/ask-plan/` 在首次使用时迁移到 `<agent-dir>/ask-spec/`，迁移失败就继续用旧目录。

### 落位

| 文件 | 职责 |
| --- | --- |
| `src/features/review-page/blocks.ts` | 段落切分（围栏感知）、归一化哈希、重复段落出现序号 |
| `src/features/spec/diff.ts` | 块级 diff 三态 + moved |
| `src/features/review-page/render.ts` | markdown 子集 → HTML（先转义，无原始 HTML 透传） |
| `src/features/spec/feedback.ts` | 批注 → 固定模板的模型消息（英文） |
| `src/features/spec/prompt.ts` | 评审横幅 + spec 骨架（12 段）+ 段落书写纪律 |
| `src/features/spec/store.ts` | `<agent-dir>/ask-spec/<slug>/vNNN.md` + `state.json`（原子写、50 版上限、旧目录迁移；`projectRoot` 记录评审所属工作区） |
| `src/features/spec/restore.ts` | `--restore` 的找回逻辑：latest 未 approve + 项目匹配（projectRoot 相等或 git worktree 同根；无标记的 legacy 会话用 source 文件存在于当前工作区判定） |
| `src/features/spec/server.ts` | 评审路由（`/api/state`、`/api/annotate`、`/api/decide`）；`active()` 报告句柄死活；HTTP 壳在 `src/lib/web-review.ts` |
| `src/lib/opener.ts` | WSL 探测、绑定地址、打开器选择（spec 与 uat 共用） |
| `src/features/spec/index.ts` | `/ask-spec`、`spec_submit`、gate、系统提示注入、决策回投 |
| `src/lib/phases.ts` | `SPEC_PHASE_TOOL` + 旧 `plan_submit` 识别；phase 名 `spec` |
| `ui/` | Solid 1.9 + Vite 8 单页，产物落 `src/features/review-page/assets/`（`pnpm ui:check` 防过期） |
| `design/ask-spec.ptr` | 已确认的评审页设计稿（暖纸/玫瑰、双栏、批注索引、底部决策栏） |

### 已验证

- 2026-12-08 多行输入换成 `@andares/pdeditor`（`ui/src/PdTextarea.tsx` 是唯一的无视觉 Solid bridge）：批注框保持 62px 高、`resize: vertical`、10px 12px padding（走引擎 `styles`）、原焦点 box-shadow；PD 高亮 / Enter 续行 / Tab 缩进 / `Esc` 后 Tab 移焦。浏览器回归 `pnpm ui:test:browser` 覆盖几何、原文提交（不含高亮 HTML）与手动拖拽。
- 2026-12-08 `--restore`：全量 `pnpm test` **65 文件 / 1133 测试**全绿（spec 136 例：新增 `restore.test.ts`
  与 `index.test.ts` 的 restore 系列——空仓不跑/两种拼写/active 拒绝/同 session 续 v2/deny 后重发 feedback/
  approved 不算/跨项目排除/legacy 恢复/多候选选择与取消/无 UI 拒选/快照引用/工作区盖章；`prompt.test.ts` 补
  resume kickoff 三形态）；`pnpm typecheck` 绿。本轮未引入新宿主 API。
- 2026-12-28 窗口迁到 1.9–1.12：窗口 1.9.0–1.12.0 + 探针 1.8/1.7/1.6/1.5/1.4/1.3 全绿
  （每版 1194 项），floor 1.3.0；真实 pi 1.12.0 冒烟回 `OK`。本轮未引入新宿主 API。
- `pnpm typecheck` 绿；`pnpm test` **61 文件 / 1049 测试**全绿（spec 109 例）；`pnpm ui:typecheck` 绿；`pnpm ui:build` 已更新 assets（`ui:check` 的 git-clean 断言需在提交 assets 后成立）。
- 命令：只注册 `/ask-spec`（`/ask-plan` 别名 2026-11-27 移除）；裸命令武装等下一条消息（`specs/<slug>.md` 取需求首行），
  `spec_submit` 默认不在工具集里，进入评审期才激活；旧 `plan_submit` 仍被相位判定识别。
- 裸命令武装（2026-11-30）：`index.test.ts` 的 `armed bare command` 系列钉住——武装不发消息/不开权限/不激活工具；
  下一条消息被 transform 成 kickoff 且需求逐字保留、同一轮就带横幅与 `spec_submit`；真实注册命令与 `source: "extension"`
  不被吃，`/tmp/...` 开头的需求可启动；带主题进入后 `off` 正常退出且不留旧武装；流式/UAT 下不启动；
  再跑裸命令与 `off` 都取消；会话切换丢弃武装；未武装时 input 钩子不插手。
  `prompt.test.ts` 钉住 `specTitleFromBrief`（去标题/列表标记、跳围栏、全空回落 `spec`）与 kickoff 原文保留。
- 评审期写入边界：`echo x > src/a.ts` / `cp a.ts b.ts` 被 gate 拒；写入 `specs/` 下的
  `.md`、项目外临时文件与纯读命令放行（`spec/index.test.ts` 的 write-boundary 用例）。
- 访谈协议：未装提问扩展时用 "ask in plain text"，装了才点名 `ask_user_question`；
  `INTERVIEW_GUIDE` 断言「一轮 1–4 问 / 能读的不问」。
- 真实宿主探针：`ask-spec[extension]` 已注册，`spec_submit` 默认不在工具集里（进入评审期才激活）。
- 页面：Playwright + mock state 复核双栏、全局批注卡片、批注索引跳转、编辑器、底部
  `Only changed` / `Global notes` / 笔记计数 / 决策按钮；真实 pi 1.7.0 冒烟（`pi -p --no-extensions -e ./src/index.ts --tools ...`）回 `OK`（1.5.2 已复验过评审页）。
- WSL 实测（2026-11-11）：`cmd.exe /c start "" "http://<wsl-ip>:port/"` 能从 Windows 打开到 WSL 内的服务器；
  绑 `127.0.0.1` 或访问 `localhost` 均连不上。
- 历史评审记录：`.agents/implementations/2026-11-11_ask-plan-review.md`（改名前的实现轮）。
- 本轮实施记录：`.agents/implementations/2026-11-17_0144_ask-spec-review-page.md`；
  裸命令武装：`.agents/implementations/2026-11-30_1117_pi-1-7-compat-armed-ask-spec.md`。

### 已知边界

- `/ask-spec --restore`（2026-12-08，崔总立项：会话掉线后半途评审被新评审覆写）：「未结束」= latest 未
  approve（undecided 或 deny）；**approved 不参与恢复**——approve 消息若恰在会话死亡前丢失，恢复入口
  不会重建实施指令（那属于会话恢复，不是评审恢复）。恢复时 spec 文件若已不在磁盘，恢复消息附最新快照
  文本由模型按提示重建文件；legacy 会话（无 projectRoot）恢复一次后由 `claimSpecProjectRoot` 盖上标记。
- 服务器与 pi 同进程：`/reload` 或会话结束即关端口；不支持「关掉 pi 后网页还活着」。
- **决定后服务自杀，下一次提交必须重开**：`/api/decide` 成功后 1.5 s 关端口（`closeDelayMs`），
  句柄的 `active()` 从接受决定那一刻起就是 false。`spec_submit` 只在句柄仍活着时 `broadcast`，
  否则重起一个服务并 `open()` 新窗口——旧句柄广播出去没有任何页面收得到，打印的也只是死端口
  （2026-11-25 的真实故障：v2 提交复用了死句柄，浏览器不再弹窗）。`/ask-spec open` 同理：
  服务已关就重起再开页，而不是对着死 URL 再 `open` 一次。
- **重启不重置评审状态**：版本、批注、决定都在内存的 `SpecSession` 里，并且随每次提交写进
  `<agent-dir>/ask-spec/<slug>/state.json` + `vNNN.md`；重启的只是 HTTP 服务，历史抽屉与
  `?version=N` 回看都还在。重开窗口是「新窗口」，不是「新评审」。
- 批注按版本存放：新版本会清空上一版批注（不做跨版本重新锚定，这是块模型换来的简化）。
- 端口固定从 **7600** 起、**只在本百位段内走**（7600–7699，`portAttempts` 可注入、仅测试用），不做配置项（崔总 2026-11-11 定；段位 2026-11-26 从 34xx 上移到 76xx——34xx 常被 WSL / Windows 端口转发先占掉，页面静默丢端口与没启动长得一模一样）；spec / uat / talk 共用这一池，多个会话/多次重启各自走这条递增链，互不抢端口；整段用尽就报错不启动（`portWalk` 与 `startWebServer` 的用例在 `src/lib/web-review.test.ts`）。
- 命令只有一个名字 `/ask-spec`：旧的 `/ask-plan` 不再注册，配在 autostart 里的旧拼写会被预校验跳过并告警（不会当成普通消息发给模型）。`/third-review` 同理已移除。

## Feature: talk（`/ask-talk` 回复批注，2026-11-25 实现）

对话里最贵的一步是复述：「第三段那个判断不对」要么抄原文，要么绕三句指位置。`/ask-talk` 把 agent **最近一条正式回复**当成文档摊在浏览器里，逐块批注 + 底部一句话，`Continue` 之后作为一条消息回到对话。

### 不变量

- **不是相位**：不注册工具、不改工具集、不动权限、不进系统提示 → 不用时零常驻 token，`/ask`、`/ask-spec`、`/ask-uat` 期间都能用。
- **只回批注与那句话**：`## Notes on your last reply`（每条 = 章节路径 + 引用块 + note）+ `## Operator's message`；**不回原文**——它本来就在模型上下文里。唯一例外见下。
- **每个非标题块一条 note、无 verdict**、无版本/diff/批准；再跑一次 = 刷新（同一回复保 note，换了回复清空，因为块 id 是内容哈希）。
- **每次执行都打开窗口**：新快照、同回复重跑、换回复刷新三条路径都会再调一次 opener——命令本身就是「给我看」，而页面是 OS 打开的标签页，广播到一个已关掉的 tab 等于什么都没发生（`/ask-spec` 每次 submit 也都会开窗）。
- **页面标题 = 当前会话标题**：并行会话里每个窗口都在批注「最近一条回复」，不写会话名就分不清谁是谁。取 `sessionManager.getSessionName()`，没有名字时回落首条 user 消息；两者都没有才显示 "Untitled session"。
- **`!ctx.isIdle()` 一律拒绝**：assistant 消息在 `message_end` 才落盘，跑到一半打开只会静默显示上一轮。
- **`Continue` 只提交一次**：会收集仍在编辑器里、尚未点 Save 的批注；`sent` 之后写路由全 409、端口 1.2 s 后关闭；页面是 OS 打开的标签页，`window.close()` 多半被拦，sent 态才是真正的兜底。
- **导出是浏览器里拼的**：顶栏「下载」用页面手里已有的块原文 + 批注 + 草稿拼 markdown（`ui/src/talk-export.ts` 纯函数 + 一次 `a[download]`），**不开服务端路由**——Continue / 手动关闭 / `/reload` 之后端口就没了，而标签页还在。文件取「此刻屏幕」：正在编辑、尚未 Save 的批注也算进去；块间空行归一为一个，围栏内字节不动；文件名与题头时间都取**回复自己的** `reply.at`（`ask-talk-YYYY-MM-DD-HHmm.md`），缺时间戳才退化为点击时刻。
- 运行时文案英文。

### 取「最后一次正式回复」

`extractLastReply(ctx.sessionManager.getBranch())` 从末尾往前扫：跳过非 `message`；`role === "assistant"` 只取最后一个 thinking/toolCall 边界之后的连续 `text` 段（同一 assistant 消息内的前置过程话也排除）；撞到 `user` / `custom_message` / `compaction` / `branch_summary` 就停（回合边界）。纯工具调用的 assistant 继续往前找，不吃掉上一轮的答案。

引用块裁到 600 字符、按行切、切在围栏里就补闭合（省略号放在围栏内，避免它变成代码块之后的散文）。**Continue 到达时**重查 `entryId` 是否仍在 `buildContextEntries()` 里；被 compact 挤掉才整篇附一次全文——那时引用指向模型看不见的文字，回贴是必要的。off / 换会话后，旧快照的在途 Continue 直接丢弃。

标题块**去掉 `##` 再引用**：`### Alpha` 下面紧跟 `> ## Alpha` 读起来是 blockquote 里的嵌套标题，是纯噪声。

### 页面：一份 bundle，两种模式

`ui/src/App.tsx` 先取一次 `/api/state`，按 `mode` 渲染 `SpecView` 或 `TalkPage`；块渲染、批注卡、索引条、回顶按钮是共享组件（`ui/src/shared.tsx`），分支只在顶栏/右栏/底栏/块头/note 编辑器这几处。服务端两套路由、一套 HTTP 壳（`lib/web-review.ts`），**talk 与 spec/uat 共用 7600 起的端口池**（见 spec 的端口段），页面靠标题区分而不是靠端口段。

**两种模式都有手动关闭**：顶栏语言切换右侧的 `ClosePageButton`（shared）先走原生 `window.confirm` 二次确认；确认后 `POST /api/close` 只关闭该页的 HTTP 服务，**不调用 `onDecision` / `onContinue`、不 `sendUserMessage`，也不改 spec 的决定或 talk 的 `sent` 状态**。响应先返回、下一 tick 关端口；页面取消 SSE，talk 同时取消未执行的 notes 保存防抖。`/reload` 导致服务不可达时仍进入关闭终态（3 秒超时兜底），并区分「服务已关闭 / 无法连接」文案。外部打开的标签页可能拒绝 `window.close()`，此时 `ManualCloseNotice` 是最终兜底。关闭不退出 spec 相位；下一次 `/ask-spec open` 或 `/ask-talk` 可重开同一状态。

### 索引条与回到顶部（两种模式通用）

- 折叠态：16px 宽、2px 高、6px 间距的一列横杠，贴**内容区右缘**（页面右侧留白），宽度按层级递减，颜色 `#D3B3AC`（中性灰在暖纸底上发脏），当前节用品牌色。**不做首尾淡出**：14px 的 `mask-image` 会把第一根和最后一根（以及停在首/尾的红色当前节）直接抹成透明。
- 超过 24 个标题等距抽样（保留首条与当前节）——精度不重要。
- 竖条自身受限：`max-height: min(52vh, 300px)` + `overflow-y: auto`（隐藏滚动条、`flex: none` 防止横杠被压扁），窗口很矮时竖条内部滚动而不是把两端顶出屏幕；当前节的横杠由 `createEffect` 滚进可视区（只改 `scrollTop`，不触发页面滚动）。
- 悬停整组展开 292px 浮窗（180ms 由右向左），复刻底栏面板语言（surface / 1px 边框 / soft shadow / blur）；离开 200ms 后收起，鼠标从横杠移进浮窗不会闪断；滚轮在浮窗内只滚列表。
- 点击：`scrollIntoView` 到块 → 块描边闪 1.2s（`.is-target`）；spec 模式下目标块被「只看改动」隐藏时先展开。
- 回到顶部：`IntersectionObserver` 盯 `.rail`，`!isIntersecting && rect.bottom <= 0`（**右栏整体滚出视口**）才出现；`bottom: calc(var(--footer-h) + 16px)`，`--footer-h` 由 `ResizeObserver` 写回 `:root`（talk 的输入框会长高）。**右缘对齐底栏**（`right: max(24px, (100vw - 1232px) / 2)`，即 footer 的右边）而不是对齐上面的索引条——索引条贴的是阅读列右缘，两者差 4–8px，看起来就是没对齐。≤1040px 单栏时索引条 `display:none`，回顶改判 `scrollY > 0.8 × 视口高`。

### Spec mode 开关（2026-12-18）

底栏输入框左侧新增 `Spec mode` 开关（设计稿 `design/ask-talk.ptr`：35px 胶囊、整枚是一个 `role="switch"` 按钮、沿用暖纸/玫瑰色系；关=纸白细边+中性拨杆，开=腮红渐变+玫瑰拨杆）。状态随 `/api/notes` 存进 `TalkSession.specMode`（刷新不丢），`Continue` 请求体也带 `specMode`（保存防抖还没落时以请求为准）；换新回复重置为关。

- **开**：`Continue` 先用 `src/lib/spec-control.ts` 的 `enterFromTalk` 进入 spec 相位再送消息——talk 的批注+输入框文本作为 brief 原样嵌进 `buildSpecKickoffFromTalk`（目标 `specs/<slug>.md` 优先取会话标题，否则取 brief 首行），talk 的 kickoff 经 `pi.sendUserMessage` 发出，所以这一轮就带 spec 系统提示与 `spec_submit`。
- **已在 spec 相位**：`enterFromTalk` 返回 `already`，按普通 Continue 发送，不重进相位。
- **开不起来**（agent 正在跑 / UAT 相位打开 / control 未注册 / 进入相位时抛错）：警告并仍按普通 Continue 发送——批注永不丢。HTTP 路由已先接受 Continue，所以异常绝不能让它变成「200 但消息没发」。
- **相位归属不变**：talk 自身仍不注册工具/权限/提示；进入 spec 后的工具集、权限与退出全部由 spec 拥有（`spec-control` 只是注册表句柄，同 ask/permission-control 模式）。

### 落位

| 文件 | 职责 |
| --- | --- |
| `src/features/review-page/{blocks,render,headings}.ts` + `assets/` | 两种模式共用的块模型、markdown 子集渲染、标题索引、构建产物（目录名不能用 `review/`——那是 `/ask-review`） |
| `src/features/talk/reply.ts` | 取最后一条正式回复（回合边界、thinking/tool 排除、fingerprint） |
| `ui/src/talk-export.ts` | 导出的纯函数（题头、就地批注引用块、时间戳/文件名）与浏览器下载 |
| `src/features/talk/sections.ts` | 块 → 章节路径（外层在前，` > ` 连接） |
| `src/features/talk/message.ts` | 两段式消息（裁剪、补围栏、标题去 `#`、两种省略、compact 兜底） |
| `src/features/talk/server.ts` | talk 路由（`/api/state`、`/api/notes`、`/api/continue`、`/api/close`）与载荷（含 `specMode`） |
| `src/features/talk/index.ts` | `/ask-talk`（`off` 关闭）、刷新语义、会话生命周期、continue → `sendUserMessage`（`specMode` 开时先经 `enterFromTalk`） |
| `src/lib/spec-control.ts` | talk → spec 的注册表句柄：`enterFromTalk` 返回 `entered` / `already` / `blocked` |
| `design/ask-talk.ptr` | 底栏 Spec mode 开关设计稿（off/on 底栏 + 2× 细节） |
| `ui/src/{App,SpecView,TalkPage,shared}.tsx` | 模式分发、两个视图、索引条/回顶/可伸缩输入框/带二次确认的手动关闭 |
| `src/features/spec/server.ts` | `buildSpecState` 增加 `mode` 与 `headings`（跟随当前查看的版本） |

### 已验证（2026-11-25）

- 2026-12-18 Spec mode 开关：`pnpm typecheck`、`pnpm ui:typecheck` 绿；`pnpm test` **70 文件 / 1229 测试**全绿（spec 控制 3 例、prompt 1 例、talk server 2 例、talk 命令 6 例，含 enterFromTalk 抛错仍发原文）；`pnpm ui:build` 已更新 `src/features/review-page/assets/`；`pnpm ui:test:browser` **23 例**全绿（`ui/tests/talk-spec-toggle.spec.ts` 5 例：1440px 单行 76px 底栏、开关左于 composer 且垂直居中、700px 同排、点击/键盘 Space+Enter、真实刷新保留状态、Continue 请求体 `specMode` true/false；该文件用独立 mock 进程，避免 `/__reset` 清掉并行用例的共享请求日志）。本轮未重跑 `pnpm check:compat`（无新宿主 API：只用到已有 `isIdle` / `setActiveTools` / `sendUserMessage`）。
- 2026-12-08 输入层换成 `@andares/pdeditor`：批注框与底栏 `Composer` 都走 `ui/src/PdTextarea.tsx`；Composer 的「1 行 ↔ 40vh/220px 封顶」「pointerup 之后才收缩」保持不变，`Cmd/Ctrl+Enter` 由宿主处理、PD 不插换行；提交边界读元素当前值而不是可能晚一拍的 signal。

- 2026-12-08 导出 markdown：`pnpm typecheck` 绿；`pnpm test` **66 文件 / 1151 测试**全绿（新增 `ui/src/talk-export.test.ts` 17 例 + `server.test.ts` 的 `markdown` 字段断言）；`pnpm ui:typecheck` / `pnpm ui:build` 绿（`ui:check` 的构建通过，git-clean 断言待 assets 随本轮提交后成立）。Playwright（mock state + 构建产物 + 真实 `download` 事件）：文件名 `ask-talk-2026-12-09-1530.md`、英文题头 `Model/Time/Characters·Blocks·Notes`、中文题头 `模型：`、批注紧跟所在块、多行批注共一个引用块、代码围栏含内部空行逐字节不变、草稿节 `## My message` / `## 我的补充`、`sent` 态仍可下载；真实 pi 1.8.0 会话（tmux）`/ask-talk` → 页面 `/api/state` 每项都有 `markdown`、点下载落盘内容与页面一致；`pi -p … --tools ''` 回 `OK`。
- 2026-11-25：`pnpm typecheck` 绿；`pnpm test` **61 文件 / 1049 测试**全绿（新增 talk 命令生命周期、快照刷新、Continue 时 compact 等回归）；`pnpm ui:typecheck` 绿；`pnpm ui:build` 产物在 `src/features/review-page/assets/`。
- `pnpm check:compat`：窗口 1.9.0–1.12.0 全绿（矩阵每版 1194 项全过），探针 1.8 / 1.7 / 1.6 / 1.5 / 1.4 / 1.3 全绿，**floor 1.3.0**、peer 声明一致（新代码只碰 `getBranch` / `buildContextEntries` / `sendUserMessage` / `isIdle`）。
- 真实 pi 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools ''` 回 `OK`。
- 真实会话端到端（tmux + 独立 `PI_CODING_AGENT_DIR`）：模型回答后 `/ask-talk` → 页面在 3501 打开、`/api/state` 报 `items=4 headings=[(2,Alpha),(2,Beta)]` → `POST /api/continue` 带一条 note + 一句话 → 会话里出现**逐字节符合模板**的两段式消息（`### Alpha` / `> Alpha` / `- …` / `## Operator's message`），模型据此改了标题，端口随即关闭（curl exit 7）。
- Playwright 目检（真实 `buildTalkState` 产的 state + 构建产物）：talk 页 12 块、右栏统计与批注索引、底栏 pill + 输入框 + Continue；索引条 5 根横杠（2px/8px 间距）、悬停展开浮窗（缩进 + 当前节竖条）、点击跳到目标块（`scrollY 970`、`activeRow=2.1 The dialectic`）；回顶在 `rail.bottom=-405` 出现、`rail.bottom=165` 不出现；1024px 下索引条 `display:none`；输入框失焦 24px、聚焦四行 96px。

- 第三方复核后补测：新回复在原页面返回新块且 Continue 不回旧文；Continue 时 compact 会附全文；未保存编辑器内容进入提交；连续跳转只保留一个高亮并在 1.2 s 后清除；30 标题时折叠条不超过 24 根。
- 2026-11-26（实测修复同一轮）：`pnpm typecheck`、`pnpm ui:typecheck` 绿；`pnpm test` **61 文件 / 1049 测试**全绿（新增 `src/lib/web-review.test.ts`：端口池只在本百位段内走、整段用尽抛错；talk 命令新增「标题取会话名 / 回落首条 prompt」与「重跑也开窗」断言）。本轮未重跑 `pnpm check:compat`（无宿主 API 变化：`getSessionName` 已被 keep 在 0.99–1.6 用过）。Playwright 复验构建产物（mock state）：标题 = 会话标题（`document.title` 与 h1 同值，无名字回落 "Untitled session"）；索引条首尾横杠完整可见（去掉了 14px mask），矮窗口（330px）下竖条内部滚动、强制 60px 高时当前节自动滚进可视区（`scrollTop=111` 仍 `inView`）；回顶右缘与 footer 右缘在 1280 / 1920 均 0 偏差；输入框失焦 34.9px（clientHeight 33 ≥ line-height 20.9 + padding 12，单行不再被裁），三行内容聚焦 77px、失焦收成一行。
- 2026-12-05 输入框收缩不再吃掉点击：多行草稿展开后点 `Continue`，失焦收缩把按钮下移 26px（footer 底边固定、按钮在网格里居中 → 位移 = 高度差的一半），click 因此落空，只能收缩后再点一次。`Composer` 现在把收缩推迟到 `pointerup`（click 目标在 press/release 配对时就已确定，之后收缩动不了它），覆盖按着不放、`pointercancel`、窗口失焦（window `blur`）与焦点归还取消待收缩。`pnpm ui:typecheck` / `pnpm ui:build` 绿，`pnpm typecheck` + `pnpm test` 64 文件 / 1106 测试全绿。Playwright 实测（mock state + 构建产物 + 真实 mouse down/up）：4 行草稿点 Continue 发出 `/api/continue`（修前只发 `/api/notes`）、单行草稿照常、点正文与 Tab 仍收缩、Ctrl+Enter 照常提交、空草稿仍不发请求并报错、700px 单列布局同样提交成功。
- 2026-11-26 手动关闭：spec/talk 顶栏语言按钮右侧新增共享 `ClosePageButton`，原生 confirm 二次确认；`POST /api/close` 只关 HTTP 服务，不触发 decision/Continue、不发消息；失联时进入 `ManualCloseNotice`。新增 4 项回归（两个 server 路由 + 两个命令集成），`pnpm test` **61 文件 / 1068 测试**全绿，typecheck / UI typecheck / UI build 绿，真实 pi 1.6.0 冒烟回 `OK`。Playwright 对构建产物实测：取消确认时零关闭请求；确认后两页都进入关闭终态并调用 `window.close`，mock 日志只有 close、没有 decide/Continue；预先停止服务后确认，显示「无法连接评审服务」而非谎称已关闭。

### 已知边界（有意为之）

- 索引只认 ATX 标题；setext（下划线式）与围栏内的 `#` 不算——与 `parseBlocks` 的块判定一致，锚点只到块不到行。
- 标题行即使没有前后空行也独立成块、进入索引，但不开放批注；其后的正文是单独可批注块。
- 同一回复再次 `/ask-talk` 不重载页面（避免覆盖保存防抖中的输入），但**每次都会重新打开窗口**（tab 可能已被关掉）；换成新回复才在原页面 `broadcast("refresh")`，服务端原位替换快照对象并清空 notes。
- 引用不等于原文：600 字符之外的文字要靠模型从上下文回忆；compact 之后那条会明显变贵。
- `window.close()` 关不掉外部打开的标签页——sent 态 + 关端口是唯一保证。

## Feature: uat（`/ask-uat` 验收台账，2026-11-12 实现）

### 定位

`/ask-uat` 只回答一个问题：**这一批交付里，哪些还没验过？** 验收单位是「用户可见行为」，
不是提交。实施侧写记录 + 一句话行为；UAT 侧把 N 条记录聚成 M 个验收项（N ≫ M），
页面只做三件事：看摘要、展开测试方案、勾掉。

### 数据模型

```text
.agents/uat/ledger.jsonl   # 只追加事件流（进 git；只住主仓）
.agents/uat/README.md      # 合同（框架拥有，refresh 可重写）
```

事件（每行一条，带 `v/id/ts/type`，读侧按 id 去重）：

| type | 写入方 | 语义 |
| --- | --- | --- |
| `candidate` | `record_change` | 一条实施记录的行为句 + 测试提示 |
| `batch` | `/ask-uat` | 一次聚类回合 |
| `item` | `uat_item` | 验收项（2–3 句摘要 + 步骤 + 证据记录） |
| `link` | `uat_item` | 新证据挂到已有项（N:M 的桥） |
| `check` / `uncheck` | 页面 | 验收决定，即时落盘 |
| `reject` / `unreject` / `send` | 页面 | 打回（带整改备注，≤2000 字）、撤销打回、逐条 `send` 交付标记（`items: [id]`） |
| `amend` / `merge` / `drop` | `uat_item` | 修订 / 合并 / 作废（`drop` 可只读记录 id 而不建项） |
| `features` | `uat_features` | 整份「本轮交付」清单（一次调用写全，最新一条生效；每条带 `text` + 可选 `area` + 可选 `details` 要点 + 关联 item id） |
| `lang` | 页面语言开关 / `/ask-uat --lang` | 页面语言（`en`/`cn`，最新一条生效，默认 `en`） |

派生（`deriveState`，纯函数）：
- `pending` = 磁盘上未被任何存活项引用、且未被退休的记录。**目录是兜底索引**，手写的记录也算待验收；
  `record_change` 只是补上行为句与测试提示，不是闸门。
- `hasBehavior` 把 pending 分成两段：有 `candidate.behavior` 的新记录（默认聚类对象）与
  只有文件的旧记录（`/ask-uat legacy` 才纳入）；`counts` 给 `pendingNew` / `pendingLegacy` / `retired` 三个数。
- `reopened` = 项内**最新证据记录自身的时间**（分钟对齐）不早于最后一次 `check` 所在分钟。
  `evidenceUpdatedAt` 只记录「最后一次挂证据」，不参与判定——否则补挂历史证据会误重开。
- 项有三种状态：open / rejected（`sentBack`，带 `rejectNote` 与 `deliveredAt`）/ checked。`check` 与
  `reject` 互斥、最新决定生效；`send` 只给当前 rejected 的项打交付标记，新 reject 清掉它。`review` =
  open + sentBack 按证据时间合并排序（页面列表与聚类工作单的「已有开放项」都取它）；`merge` 不静默丢打回：
  目标未接受且源有较新的 rejection 时转移到目标。旧版本读到新事件类型会跳过（计 `skipped`），不崩。
- 退休两条通道：`drop` 事件的 `reports`（不建项）与 `candidate.hint` 以 `none:` 开头的派生过滤（不写账本）。
  两者都不回队列，但都在 `state.retired` 里可见。
- `merge` 把源项的记录并入目标并隐藏源；`drop` 只标记，事件不删。
- `lang` = 最后一条 `lang` 事件的取值，没有就是 `en`（老账本行为不变）。
- `round` = 最后一条 `features` 事件 + 解析后的项：`feature.items` 只保留存活 id（dropped/merged/未知都丢掉，
  标题留着、记录数诚实地缩小）；`area` 取事件自带值，否则第一条存活项的 `area`；`details` 原样保留
  （旧事件没有就是空数组，页面按平铺行渲染）；`counts` 的统计集 = 该清单声明的批次（不存在或已无存活项时
  退到全部存活项），`verified` = 其中已勾且未重开，`details` = 各行的要点总数。

### 决策（崔总 2026-11-12 定）

1. **review 与 uat 分离**：`/ask-review` 只是多模型交叉核验，自由发挥、不落状态；页面不显示「审过」。
2. **实施报告保持散文**，桥另立账本；一条验收项可对应多条实施报告，一条报告也可落进多个项。
3. **聚类只在 UAT 侧发生**：实施会话并行且互相看不见，项的身份必须单点创建，否则必然重复。
4. **没有提交、不勾也行**：勾选即 `check` 事件；关页面不丢；已勾项可反选。
5. **页面只读 + 勾选**：不编辑、不排序、不评论、不指派；聚类不满意就在对话里让 agent 调 `uat_item`。
6. **账本只住主仓**：worktree 里的会话把记录与事件写主仓（`resolveProjectRoot` 走 `git worktree list`）。
7. **分钟精度**：`record_change` 写 `YYYY-MM-DD_HHMM_slug.md` + `# YYYY-MM-DDTHH:MM±HH:MM — 标题`；
   读取端宽容（旧文件名 / 秒级首行照读），审计对 14 天内不合规记录报 `W-REC-01`。
8. **每轮上限**：默认 40 条候选 / 12 个新项（`MAX_*_PER_RUN`），超出的留在 pending；
   页面顶部常显「还有 N 条未归类」。

### 决策（崔总 2026-12-02 定，覆盖前三条旧口径）

1. **`_` 前缀与 `README.md` 不是记录**：`listRecords` 跳过它们（约定前缀是 `__`，单下划线一并跳过以兼容旧草稿）。
2. **`none:` 在派生层过滤**，不写账本、随时可逆；只有 `record_change` 写过 candidate 的记录才有这个信息。
3. **队列分两段**：无 behaviour 的旧记录默认不聚类（聚类它们要逐个读文件），`/ask-uat legacy` 显式纳入一轮；
   页面 banner 分两行显示，避免「再跑一遍就清空」的误解。
4. **按记录退休**：`uat_item op="drop"` 接受 `reports`，不必先建项再收回。
5. **重开按证据时间**：`reopened` 只看记录自身 epochMs（分钟对齐）与 `checkedAt` 的关系，`link` 不再一律重开。
6. **账本存储先进 JSONL**：数据量上来（单仓上千记录 / 上万事件，或需要聚合查询）再迁 SQLite，
   见 `.agents/memory/FUTURE.md` F7。

### 决策（崔总 2026-12-03 定，`specs/按方案开干吧.md`）

1. **备注边打边存，唯一提交是 Continue**（设计稿 `design/ask-uat.ptr` 第二块板已确认；**前半条已被
   2026-12-11 决策取代**——不再自动保存，其余不变）：打回立即写
   `reject`（空 note 允许），Continue 对空 note 是硬闸（按钮禁用 + 服务端 400）。
2. **Close & exit 不发消息**：确认框报「N 条打回备注已保存但未交付」，退出相位但账本保留。
3. **Continue / exit 都要求 `ctx.isIdle()`**：agent 跑着返回 409，页面提示等待、不关页；`closing` 之后
   reject/unreject 同样 409，晚到的写入改写不了刚交付的账本。
4. **消息只给 rejected 项写完整块**（records 最多 3 个 + `+N more`、spec 行、note 原文不截断）；
   accepted / undecided 只报数字；已接受项先 untick 才能打回。
5. **文档口径**从「没有提交」改为「决定即时写入；Continue 是交付步骤」（README × 2、UAT 合同、
   init 模板、CHANGELOG 同步）。

### 决策（崔总 2026-12-08 定：本轮交付视图 + 全页双语）

1. **功能清单是页面内的 tab**（`Checklist` / `Shipped this round`），不另开页面：同一服务器、同一条 SSE、
   同一份状态，切视图不丢正在编辑的备注。
2. **两个视图统一内容宽 1360**（`shell` max-width 1408 + 24px 内边距）：清单从 1112 放宽、交付页从 1536 收窄，
   切 tab 时顶栏控件不位移（Playwright 量过：`.head-actions` / `.viewtabs` 右缘恒为容器右缘）。
3. **「本轮」= 清单自己声明的聚类批次**：`features` 事件带 `batch`，Regenerate 不换批次；批次不存在或
   已无存活项时页头数字退回全部存活项。
4. **生成只有一个入口 `uat_features`**，一次调用写整份清单（原子；模型中断不会留半份）；工具只在相位内或
   `/ask-uat summary` 的那一轮可写（`summaryTurn` 授权 + `agent_end` 收回）。
5. ~~**合并优先**：典型 6–14 条、硬顶 16 条、单句 ≤200 字符；记录数由关联项反算，不靠模型数数。~~ **2026-12-14 修订**：改为按模块两级归纳 —— 列表长度跟随变更集，不设凑数目标（见下节）。
6. **落账本、最新一条生效**：重开页面不需要重新生成，随 git 走。
7. **双语是整页的**：页面自有文案进 `ui/uat/i18n.ts` 两张表（类型约束键集合），日期与相对时间也跟随；
   服务端错误带稳定 `code`，页面按 code 取文案。终端通知与命令面板仍英文。
8. **只有生成的交付文案跟随语言**：验收项继续跟随项目文档；切语言不动已有标题与要点（下一次生成才跟随）。
9. **交付视图不显示验收状态**：一级只有编号 + 模块短标题 + area/记录数 + 要点数；点开才显示 `details` 的几条重点（老账本没有细则就是平铺行、没有箭头），截图保持干净。
10. **页面关着也能重写**：`/ask-uat summary` 走同一份工作单（`buildRoundSummaryKickoff`）。

### 决策（崔总 2026-12-14 定：本轮交付按模块两级归纳；一级文案形态 2026-12-23 改为短标题，见下）

1. **一级 = 大模块/大面，不是功能流水账**：一轮变更先按模块归并，一行说这个模块这轮成了什么样。
   三种口径任选：整块总结这个模块做了什么、只挑这一轮 1–2 条核心功能、或提炼这批变更共同的方向/效果
   （实现了什么、往哪个方向改进）。像项目经理向上汇报，不逐条报工。
2. **二级 = 挑选过的重点**：`details` 每行一条可读改动，通常 2–5 条；改名、依赖升级、内部重构、
   无感的一行修复不列。模块只有一条小改动时可以没有细则；新增系统单独一行说新增了什么。
3. **不设组数配额**：删除「典型 6–14 条、硬顶 16 条」；列表长度跟随变更集（半个月的大轮可以十几行）。
   `MAX_FEATURES_PER_ROUND = 24` 只是账本载荷护栏、`MAX_FEATURE_DETAILS = 6` 同理，都不是生成目标。
4. **旧账本兼容**：`details` 是可选字段；没有它的旧 `features` 事件按平铺行渲染，不出现展开箭头。
5. **交互**：一级行整行是 disclosure（键盘可达、`aria-expanded`），点开只展开该行的细则；
   行尾显示「N 条要点」，页头计数为「N 个模块 · M 条要点」。

### 决策（崔总 2026-12-23 定：本轮交付一级标题再抽象为短标题）

1. **一级 `text` 是模块短标题，不是句子**：只点名「哪个模块 + 这轮大致新增 / 修复 / 调整了什么」，
   不展开具体能力、文件或数字。中文目标约 10 个汉字、**硬上限 12 个汉字**（ASCII 名称不计）；
   英文保持几个词的短标题。
2. **细节仍住 `details`**：具体改动放二级要点，展开才看；不为了标题短而删要点，也不把要点塞回标题。
   2026-12-14 的「按模块两级归纳」分组 / 要点 / 不设组数配额口径不变，仅一级文案形态被本条收窄。
3. **硬闸在 `uat_features`**：`text` 超过 12 个汉字直接拒绝该次写入并指明行号，提示把细节移进
   `details`；`MAX_FEATURE_CHARS = 200` 仍是账本旧数据的载荷护栏。历史 `features` 事件不回写，
   新口径在下次生成或点 Regenerate 时生效。

### 决策（崔总 2026-12-10 定：`--clean` 清掉未确认项）

1. **范围 = 未勾项 + 未归类记录**：live 项中 `checkedAt` 为空**或 `reopened`**（证据比勾选新）的，
   连同 `sentBack` 一起退休；`pending` 里还没聚类的实施记录也一并退休（`drop.reports`）。
   已验收且未重开的项是历史，保留。
2. **「本轮交付」一起清空**：追加一条 `features: []` 事件（最新一条生效）。校验从「至少 1 条」放宽为
   「空数组合法」；旧版本读到空 `features` 会当坏行跳过（账本向前兼容的既有行为）。
3. **先确认再写**：`--clean` 用 `ctx.ui.confirm` 列出将清掉的项数/记录数；无 UI（json/print）拒绝执行，
   不在无提示的情况下写账。取消时一个字节都不写。
4. **执行条件**：框架已安装、`ctx.isIdle()`、不在 spec 相位；清完调用正常 `start()`（页面打开/刷新，
   pending 已空所以不会派发聚类回合）。
5. **只追加、不删行**：每个项一条 `drop` 事件（`reason: "clean"`），记录合并一条；页面的已退休
   区可查。drop 在页面上不可撤销，要恢复只能编辑账本（沿用既有边界）。

### 决策（崔总 2026-12-11 定：打回备注不再自动保存）

1. **取消 500ms 防抖**：打字期间一个字节都不写，也不再有 `saving` / `saved` 指示；备注只在显式动作落盘
   **一次**——`Hide note`、勾选通过、撤销打回、`Continue`、`Close & exit`。Continue 仍是唯一交付步骤，
   Close & exit 仍把备注写进账本（终端照旧报「N 条已保存但未交付」），」关页面不丢备注」的承诺不变。
2. **为什么**：每次落盘的响应都 `setState`，而列表是 `<For each={review()}>` 按对象引用比的——新快照让整行
   重建，正在编辑的 `<pd-editor>` 被销毁重建：光标跳到末尾（Playwright 实测：光标放 5、保存一次后变 62），
   输入法组合被打断；而一次输入停顿就是一条 `reject` 事件进账本。
3. **刷新不再碰正在编辑的输入框**：`review` memo 对 `editing()` 里的项沿用旧对象（`rowsById`），编辑器开着时
   整行保持 DOM；关掉编辑器后下一份快照即接管。代价是钉住期间该行的其它字段停在打开那一刻（备注以
   `drafts` 为准）。

### 决策（崔总 2026-12-31 定：逐项即时打回 + 主进程后台 subagent，覆盖 Continue 批量交付）

1. **逐项即时打回**：编辑器主按钮 `Send back` 保存备注并立即只交付当前这一条（`/api/send`），页面不关不退出 `/ask-uat`；批量 `Continue` / `Send feedback & continue` 与 `/api/continue` 移除。`Hide note` 仍是存草稿（`/api/reject`），草稿行保留行内 `Send back`；`Close & exit` 仍是不发送的静默出口。
2. **投递**：`pi.sendUserMessage(message, { deliverAs: "steer" })`；空闲时直接起一轮，运行中按 steering 在当前工具调用结束后、下一次 LLM 调用前注入。`/api/send` 不做 busy 守卫（旧 Continue/exit 的 busy 守卫中 exit 保留）。
3. **主进程只做协调**：每条打回消息与 `UAT_MODE_BANNER` 明确要求调用后台 `subagent`（默认后台、不传 `async:false`）、启动后结束回合；`/ask-uat` 激活期间共享 gate bus（`order: 30`）硬拦 `subagent_wait` 与 `subagent`/`subagent_workflow` 的 `async:false`，不拦 `write`/`edit`。`pi-subagents` 是软依赖，缺 `subagent` 工具时消息降级为直接修复。
4. **并行同一工作区**：每条打回一个后台 subagent，不等前一个，不做 worktree/串行化（撞同文件的风险已知）。
5. **完成后自动收尾**：子代理唤醒主进程后，主进程 `record_change` 并用 `uat_item op="link"` 把新记录挂回原打回项，不自动勾通过、不重建项；页面已关（`uat_item` 不可用）时只记 `record_change`。
6. **页面**：设计稿 `design/ask-uat.ptr` 的 `dec-page` 更新 + `sendback-page` 新增；已交付态（`Delivered` 徽标 + 绿色状态）、草稿态（amber + 行内 Send back）、编辑器 `Send back` 主按钮；底部移除批量按钮，改为 Agent 状态卡（`/api/state` 的 `agentBusy`，watcher 把 busy 翻转也广播成 SSE state）与提示。

### 决策（崔总 2027-01-01 定：第三个页签 `Changelog`，见 `specs/关于-ask-uat.md`）

1. **页签**：验收页在 `Shipped this round` 右边新增 `Changelog` 页签（同一服务器、同一条 SSE、同一份状态，切视图不丢备注）。页签相对独立：不读本轮摘要、不依赖 pending 或本次聚类，`/ask-uat` 随时打开都能用。
2. **来源**：已聚类的变更记录（挂在存活验收项上的记录，不管勾没勾；**已打回（sent back）排除**，按崔总 2027-01-02 批注），减去已写进 changelog 的部分。判定双保险：账本 `changelog-write` 记账是权威，工作单同时把现有 changelog 内容交给模型防重复。
3. **文案**：新工具 `uat_changelog` 一次写整份草稿（原子，最新一条生效，空数组合法 = 这次没有值得写的）。格式固定：无模块前缀、无连接符；顶格短横线加空格写中文一行，下一行缩进两个空格后同样以短横线加空格写英文一行。**固定中英双语**，不跟随页面语言开关也不跟随目标文件现有写法（升级提示 whats-new 只读顶格 bullet，所以只会显示中文行——已知后果）。
4. **写入目标**：只选 `Unreleased`（默认）或 `CHANGELOG.md` 里已有的版本段落。选 `Unreleased` 时有 `CHANGELOG.dev.md` 就追加到 dev 文件末尾，否则追加到 `## Unreleased`（缺段落时在第一个 `## ` 之前新建）；选已有版本追加到该 `## <版本>` 段落末尾。不提供新版本号 / 递增按钮 / 手动版本号输入（spec 评审后崔总撤掉），不新建版本段落。两个文件都不存在时只提示，不自动创建。
5. **写入**：「更新」由扩展进程直接写文件（`changelog.ts`，白名单只有这两个文件），**只追加、不重写其它字节**，写前重读文件。写成功后追加 `changelog-write` 事件；失败不记账、草稿不变。写已有版本段落不二次确认（崔总 2027-01-02 批注）。无终端命令。
6. **交互**：现有 changelog 内容只读预览（可折叠）；草稿每条默认选中，行首排除控件一点即排除（整行删除线 + 变灰，只存页面不落盘）；未排除的写入后从草稿隐藏，被排除的留在草稿可换目标再写。首次打开页签且没有草稿事件、候选 > 0 时自动派发一次；之后只在点「重新生成」时重写。
7. **事件与清理**：账本新增 `changelog`（草稿，最新一条生效）与 `changelog-write`（写入记账：`target` / `version?` / `file` / `entries`）。候选 = 存活且未打回项关联的记录 − 已写集合。`/ask-uat --clean` 追加空 `changelog` 清草稿，但保留写入记账。

### 落位

| 文件 | 职责 |
| --- | --- |
| `src/features/uat/records.ts` | 记录读写、规范首行/文件名、宽容解析、`readRecordText` |
| `src/features/uat/ledger.ts` | 事件类型、追加（自愈缺尾换行）、解析去重、`deriveState`、`planClean`（`--clean` 的清退计划） |
| `src/features/uat/state.ts` | 主仓解析（worktree）、框架检测、快照加载 |
| `src/features/uat/record-tool.ts` | `record_change`（框架存在时激活） |
| `src/features/uat/item-tool.ts` | `uat_item`（仅 `/ask-uat` 期间） |
| `src/features/uat/features-tool.ts` | `uat_features`（相位内或 summary 那一轮可写；整份原子写入、悬空 id 丢弃；一级模块短标题 ≤12 汉字硬闸 + `details` 要点） |
| `src/features/uat/changelog.ts` | `CHANGELOG.md` / `CHANGELOG.dev.md` 解析（`Unreleased`、版本段落、dev 扁平列表）、双语条目渲染、只追加写入（写前重读、白名单两文件） |
| `src/features/uat/changelog-tool.ts` | `uat_changelog`（相位内或 changelog generate 单轮授权可写；整份草稿、单行/长度校验、未知记录 id 丢弃并点名） |
| `src/features/uat/language.ts` | `en`/`cn` 解析（含 `zh`/`zh-CN`/`english` 别名）、默认值、`langName`（本轮摘要工作单点名页面语言所用；changelog 工作单固定双语、直接点名中英） |
| `src/features/uat/prompt.ts` | 聚类工作单（末尾接摘要段）、`buildRoundSummaryStep` 与 `buildChangelogKickoff`（仅有的两处语言指令）、`buildRoundSummaryKickoff`、阶段横幅、计数行 |
| `src/features/uat/server.ts` | `/api/state`（含 `agentBusy`、`changelog` 块）、`/api/toggle`、`/api/reject`（存草稿）、`/api/send`（逐条即时交付）、`/api/unreject`、`/api/exit`、`/api/lang`、`/api/regenerate`、`/api/changelog/generate`、`/api/changelog/write`、`/api/report`、closed 广播、closing/busy 锁、ledger mtime + busy 监听；错误统一带 `code` |
| `src/features/uat/feedback.ts` | 单条 send-back 消息构建（模块共用的块格式、后台 subagent 委派与收尾指令、无 subagent 降级句） |
| `src/features/uat/index.ts` | 命令（含 `--lang` / `summary` / `--clean`）、相位、工具激活与 summary 单轮授权、空闲关服、`onSend` 以 `deliverAs: "steer"` 发消息、UAT gate 硬拦阻塞等待 |
| `ui/uat/` + `ui/vite.config.uat.ts` | 第二套 Solid 单页（产物 `src/features/uat/assets/`） |
| `ui/uat/i18n.ts` | 两张文案表 + `copyFor` / `localeOf`；新键两边都缺一不可 |
| `ui/uat/round.ts` | 两列切分、相对时间、日期/时间戳、批次取项、meta 行（纯函数，可测） |
| `ui/uat/App.tsx` | 清单/交付/Changelog 三视图；逐条 Send back、草稿/已交付态、Agent 状态卡；交付视图一级模块短标题行 + 可展开的 `details`；Changelog 视图只读预览 + 可排除草稿 + 目标选择 + 更新 |
| `design/ask-uat.ptr` | 五块板：Acceptance — items / decisions / shipped this round / send-back states / changelog |
| `src/lib/web-review.ts` | spec/uat 共用的 HTTP 壳（token、Host/Origin、端口池、静态文件、SSE） |

### 已验证

- 2027-01-02 Changelog 页签：`pnpm typecheck` / `pnpm ui:typecheck` 绿；`pnpm test` **73 文件 / 1312 测试**全绿
  （新增 `changelog.test.ts` 26 例：段落解析 / `Unreleased` 定位与新建 / dev 追加 / 版本段落追加 / 围栏伪标题排除 / 越界 symlink 拒绝；
  `changelog-tool.test.ts` 6 例：整份原子、空草稿、单行与长度校验、未知记录 id 丢弃、超上限；ledger 新增
  8 例：事件校验、草稿最新生效、已写隐藏、候选排除打回项、`planClean` 清草稿；server 新增 7 例路由与
  index 3 例接线）；`pnpm ui:build` 更新 `src/features/uat/assets/`；`pnpm ui:test:browser` **42 例**全绿
  （新增 `ui/tests/uat-changelog.spec.ts` 7 例：第三个页签位置与只读预览、双语文案、预览折叠、排除控件删除线与变灰且不入写入、
  目标选择器与写入目标、全排除时按钮禁用、首次打开自动起草一次）。第三方复核补了围栏伪标题与越界 symlink 的回归，
  以及真实只读文件的 `write-failed` 不记账用例。真实 pi 冒烟（tmux + `/tmp` 单文件项目）：`/ask-uat` →
  `POST /api/changelog/generate` → 模型经 `uat_changelog` 写入一条中英双语草稿 → `POST /api/changelog/write`
  写入 `## Unreleased`，文件只新增两行，草稿清空、候选归零、`changelog-write` 落账。设计稿
  `design/ask-uat.ptr` 新增 `chg-page` 板（`Acceptance — changelog`），validate 0 error，截图已过目。
  本轮未引入新宿主 API，未重跑 `pnpm check:compat`。
- 2026-12-31 逐项即时打回 + 主进程后台 subagent：`pnpm typecheck` / `pnpm ui:typecheck` 绿；
  `pnpm test` **71 文件 / 1261 测试**全绿（feedback 改写 + server `/api/send` 6 例 + index/steer/subagent 降级/gate/banner 用例 +
  lifecycle 更新）；`pnpm ui:build` 更新 `src/features/uat/assets/`；`pnpm ui:test:browser` **35 例**全绿
  （`multiline-pd.spec.ts` 新增/改写：打字不写盘、Hide note 写草稿、行内 Send back 只交付该条且不关页、
  编辑器主 Send back、发送失败保留备注并可重试、两条并行发送各自保持 in-flight、底部无 Continue、Agent idle/working 状态）；`pnpm check:compat` 窗口 1.9.0–1.12.0 +
  探针 1.8/1.7/1.6/1.5/1.4/1.3 全绿（每版 1225 项），floor 与 peer 仍为 1.3.0。
  真实 pi 1.12.0 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` 回 `OK`；
  tmux + `--no-extensions -e ./src/index.ts` 跑 `/ask-uat` → `POST /api/send` 200、`deliveredAt` 写入、
  页面保持可访问、主会话收到单条 send-back 消息并开始处理（该模式未加载 pi-subagents，走直接修复降级句）。
  另以 `-e pi-subagents/bundle/index.js -e ./src/index.ts` 实测：两条打回各启动一个后台 worker，
  第二条在主回合仍运行时按 steering 送达；worker 完成后主进程依次调用 `record_change` 与 `uat_item`，
  新记录通过 `link` 事件挂回原打回项。第三方复核修正了直接修复降级句的完成条件与并行发送的逐项 in-flight 跟踪。
- 2026-12-23 本轮交付一级标题改为模块短标题（约 10 汉字、硬上限 12）：`pnpm typecheck` / `pnpm ui:typecheck` 绿；
  `pnpm test` **70 文件 / 1230 测试**全绿（prompt 口径 1 例改写、`uat_features` 短标题硬闸 1 例新增：
  含 ASCII 标签与恰 12 汉字放行、14 汉字拒绝并指明行号）；UI 构建未变。
- 2026-12-14 本轮交付按模块两级归纳：`pnpm typecheck` / `pnpm ui:typecheck` 绿；`pnpm test` **70 文件 / 1218 测试**
  全绿（新增 features 工具细则写入/校验 2 例、ledger 细则与坏行 2 例、prompt 模块口径 1 例）；
  `pnpm ui:build` 更新 assets；`pnpm ui:test:browser` **18 例**全绿（`ui/tests/uat-round.spec.ts` 6 例：
  点击展开/收起、键盘 Enter 展开、无细则旧行无 disclosure、页头「N 个模块 · M 条要点」计数、
  相同一级文案的两行独立开合、无 area/记录数时展开控件仍右对齐）。
  设计稿 `design/ask-uat.ptr` 的 round board 改为 6 个模块示例（01 展开 4 条细则，其余收起），validate 0 error；
  真实 pi 1.10.0 冒烟（`pi -p --no-extensions -e ./src/index.ts --tools ''`）回 `OK`、无 Extension 警告。
- 2026-12-11 取消备注自动保存：`pnpm typecheck` / `pnpm ui:typecheck` 绿；`pnpm test` **70 文件 / 1212 测试**全绿；
  `pnpm ui:test:browser` **12 例**全绿。Playwright 新增/改写三例：打字 1.2 s 内不产生任何 `/api/reject`、
  `Hide note` 写一次且 `Continue` 只交付一次、页头 `refresh` 之后仍是同一个 `pd-editor` 且光标留在 5。
  反证：把 `review` memo 换回 `state()?.review` 后，refresh 那条以 `sameNode=false` 失败。
- 2026-12-08 打回备注换成 `@andares/pdeditor`：仍然是 72px 起、180px 封顶（超出由内部输入区滚动）、2000 字上限；写入时机见 2026-12-11 决策（无防抖，只在 Hide / 勾选 / 撤销打回 / Continue / Close & exit 各写一次）；`resizeField` 改为「切回 auto → refreshLayout() → getContentHeight()」——内滚状态只会回报被压住的高度。

- 2026-12-08 本轮交付 + 双语：`pnpm typecheck` 绿；全量 Vitest（排除另一会话新增的 Playwright spec）**70 文件 / 1201 测试**全绿
  （UAT 相关 11 文件 / 143 用例，含 `ui/uat/round.test.ts` 10 例与 `ui/uat/i18n.test.ts` 3 例）；`pnpm ui:typecheck` / `pnpm ui:build` 绿，
  `ui:check` 的构建通过、git-clean 断言待 assets 随本轮提交后成立。Playwright（mock state + 构建产物）：
  英文/中文两套截图；12 条时两列、第 7 条起在右列；切 tab 前后 `.head-actions` / `.viewtabs` 右缘恒为容器右缘；
  空状态文案 + Regenerate 禁用；1024px 单列（`grid-template-columns` 单值）。验收项语言不受开关影响。
- 2026-12-10 `--clean`：`planClean` / 清退后重新 derive 的回归（未勾、重开、打回项 + 未归类记录 + 空
  `features`；已验收项保留、无内容时计划为空），命令层 6 例（确认写入并开页、拒绝确认零写入、无 UI 拒绝、
  忙碌拒绝、spec 相位拒绝、无事可清不弹框）；全量 `pnpm test` **70 文件 / 1212 测试**全绿，`pnpm typecheck` 绿。
- 2026-12-28 窗口迁到 1.9–1.12：窗口 1.9.0–1.12.0 + 探针 1.8/1.7/1.6/1.5/1.4/1.3 全绿
  （每版 1194 项），floor 1.3.0；真实 pi 1.12.0 冒烟回 `OK`。`server.test.ts` 去掉
  `portAttempts: 1`，避免四个兼容沙箱并发时撞同一固定端口（EADDRINUSE flake）。
- 2026-12-03 出口与打回轮：全量 `pnpm test` **64 文件 / 1106 测试**全绿（UAT 增至 7 文件 / 128 用例，
  另有 `ui/uat/lifecycle.test.ts` 5 例）；`pnpm typecheck`、`pnpm ui:typecheck`、`pnpm ui:build` 绿，
  `pnpm ui:check` 的构建通过、git-clean 断言待 assets 随本轮提交后成立。Playwright（mock state + 构建产物）：
  Close & exit 原生确认含未交付计数 → 终态「Acceptance closed」；Send back 打开编辑器
  （`72px→82px→180px` 封顶）；清空备注后 Continue 禁用；重新填备注 → 收起 → Continue → 终态
  「Feedback sent」；Hide note 收起编辑器。第三方复核又复现并修掉两个竞态：`closed: continue/exit`
  先于 HTTP 响应到达时终态被误显示为普通关闭；编辑项被另一会话 drop/merge 后，隐藏草稿的 404
  同时卡住 Continue 与 Close & exit。修复后按相同顺序复测通过。真实 pi 1.7.0 冒烟回 `OK`。
- 本轮 UAT 测试 4 文件 / 60 测试全绿；评审时全量 `pnpm test`、`pnpm typecheck`、`pnpm ui:typecheck`、`pnpm ui:build` 均绿。
- 真实 pi 1.7.0 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools ''` 回 `OK`、无 Extension 警告。
- 覆盖：记录解析/命名/同分钟防覆盖、目录过滤（README / `_` 前缀）、`none:` 过滤与 `retired` 计数、
  pending 分段、`drop` 按记录退休、`/ask-uat legacy` 工作单（含「先读文件」）、账本坏行与重复 id、自愈换行、
  N:M、minutes 对齐的重开判定（同分钟重开 / 补挂旧记录不重开 / 新记录重开）、merge/drop/amend、
  命令开页与聚类派发、页面勾选往返、未知项 404、reject/unreject/send 派生（互斥、交付标记、merge 转移、
  review 排序）、路由边界（空/超长 note、未知项、busy 409、closing 409、exit 不发消息）。

### 已知边界

- 一个进程只有一个 UAT 页面；多进程靠端口池（7600–7699，与 spec/talk 共用）并存，页面靠 ledger mtime 轮询收敛。
- 关页面不等于退相位：退出走页面按钮（Close & exit）或 `/ask-uat off`；页面开着时按 `/ask-uat off` 会关页但不发消息。
- 逐条 `send` 的 `onSend` 同步抛错时 `/api/send` 返回 500 且只留下备注草稿（不写 `send` 事件）；扩展侧 `sendUserMessage` 是返回 void 的 fire-and-forget，异步失败由宿主报 extension error，页面已按同步返回记交付。
- 多个后台 subagent 可以并行改同一工作区（按决策不做 worktree/串行化）；两条打回碰同一文件可能互相覆盖。
- `pi-subagents` 不是本仓依赖：`getAllTools()` 没有 `subagent` 时消息降级为直接修复提示，UAT gate 只拦工具名 `subagent` / `subagent_workflow` / `subagent_wait`。
- `record_change` 只在框架完备的项目激活（`state.toml` + `AGENTS.md` + 记忆合同 + `.agents/implementations/`）；缺失时 `/ask-uat` 直接拒绝并列出缺失项。
- 聚类质量由实施侧行为句决定；`hint` 允许写 `none: <理由>`，让「这次不用测」也是明确记录。
- 旧版本插件读到 `features` / `lang` 会当坏行计入 `skipped` 并弹警告（账本事件向前兼容的既有行为）；
  `--clean` 写的空 `features` 在旧版本里同样算坏行（本轮已把本版本的校验放宽为允许空列表）。
- 交付视图是目标不是保证：16 条上限在常见 1080p 屏能一屏放下，更多行就滚页面（行高自适应，不截断）。
- 功能清单不显示验收状态（有意为之）：勾选、打回、验证数只留在清单页与页头数字里，截图保持干净。
- 无 behaviour 的旧记录默认不聚类：它们留在 pending 段（页面显示 unlabeled），要清就得跑
  `/ask-uat legacy`，或用 `uat_item drop reports` / `/ask-uat --clean` 按记录退休。
- `--clean` 退休的项在页面上不可撤销（账本只追加，`drop` 没有反向事件）：确认框是最后一道闸，
  真清错了只能手改 `.agents/uat/ledger.jsonl`。

## Feature: whats-new（升级后首次启动的版本变更提示，2026-11-12 实现）

### 定位与硬约束

升级后第一次进入交互式 pi 时展示「上次运行的版本 → 当前版本」之间的变更，每个版本只展示一次。
**不注册 `/whats-new` 或任何其它斜杠命令**——本包只是插件，不为一个被动提示占用宿主的全局命令
命名空间（崔总 2026-11-13 定）。没有 on/off 命令、没有重播入口；完整内容直接看包内
`CHANGELOG.md`。

触发条件只有 `session_start(reason="startup")` 且 `ctx.mode === "tui"`：

| reason / mode | 行为 |
| --- | --- |
| `startup`（TUI） | 版本严格升高时展示，并记录当前版本 |
| `reload` / `new` / `resume` / `fork` | 不展示；进程内切换不是「重新进入」 |
| `print` / `json` / `rpc` | 不展示，也**不记**版本；留给下一次交互式启动 |

全新安装静默记录当前版本（没有上一版可对比）；同版本、降级、重装都不展示，也不倒退已记版本。
状态只有 `<agent-dir>/pi-toolkits-whats-new.json` 的 `lastSeenVersion`，原子写、损坏回落默认、
写失败不阻断会话。

### 发版前怎么添加更新信息（给实施 agent）

**发版前必须编辑 `CHANGELOG.md`，把这一版的用户可见变更写进已有的 `## Unreleased` 段落。**
一行一条顶层 `- ` bullet，英文，写操作者能看到的行为，不写提交哈希/内部重构/测试流水账。
不要自己改成版本号，也不要新建段落——`pnpm release` 会自动把 `## Unreleased` 改名为
`## <新版本> — <日期>` 并在上方补一个空的新 Unreleased 段。

```md
## Unreleased

- **feature-name** — what the operator can now do, in one sentence.
- **permission** — which prompt or behavior changed, in one sentence.
```

只认**顶格**的 `- ` / `* `；缩进的子 bullet 是给人看的细节，不进启动提示。空段落、缺段落、或
`package.json.files` 不含 `CHANGELOG.md` 都属于**发版物料不全**，`pnpm release` 的预检会在
跑任何门禁之前就以 ❌ 中止（补齐后重跑；`--skip-changelog` 是唯一的显式旁路）。
备注写在**改动那个提交里**，不要留到发版时补——见 Release 一节的「提交 = 物料齐备」。

### 实现

- 内容源是随包发布的 `CHANGELOG.md`，不在运行时拼 git 提交标题；`src/features/whats-new/changelog.ts`
  与 `scripts/lib/changelog.mjs` 共用同一套「顶层 bullet」口径。
- 启动提示最多 4 个版本 × 每版 6 条，超出指向 `CHANGELOG.md`。呈现用自定义会话条目
  （`whats-new:notice`）：invalidate 冲不掉、不进模型上下文；老宿主没有 `registerEntryRenderer`
  时回落 `notify`。
- 文件：`version.ts`（数值比较）、`changelog.ts`（解析/区间）、`paths.ts`（按
  `import.meta.url` 定位包内文件）、`store.ts`（已见版本）、`notice.ts`（文本）、
  `index.ts`（startup 门控与条目渲染）。发布侧提升在 `scripts/lib/changelog.mjs`。
- 测试在 `whats-new.test.ts` 与 `scripts/lib/changelog.test.mjs`；包含「不注册任何命令」的回归断言。

### 已验证与边界

- 2026-12-28 窗口迁到 1.9–1.12：窗口 1.9.0–1.12.0 + 探针 1.8/1.7/1.6/1.5/1.4/1.3 全绿
  （每版 1194 项），floor 1.3.0；真实 pi 1.12.0 冒烟回 `OK`。本轮未引入新宿主 API。
- `pnpm typecheck` 绿；`pnpm test` **61 文件 / 1049 测试**全绿。真实 pi 1.7.0 冒烟（加载回 `OK`）；
  交互式展示行为在真实 pi 1.5.2 上复验过：预置旧版本后首启展示，第二次启动不再展示；
  单元测试断言不注册任何命令。
- print 模式不消费提示。最新修复与复验证据见本轮后续实施记录。
- 只在交互式 TUI 展示；多进程同时首启可能各展示一次（无锁）。提示文本与 changelog 用英文。

<!-- ask-init:begin workflow v1 -->
## Ask workflow

This project uses the `@andares/pi-toolkits` ask workflow. The steps run in this order:

| step | entry | what it does |
| --- | --- | --- |
| discuss | `/ask` | read-only consult; `scratchpad` is the only write channel |
| spec | `/ask-spec <topic>` | research, ask questions, write `specs/<slug>.md`, review it block by block in the browser, implement only after approval |
| record | `record_change` | after the work: write the change record and one user-visible behaviour sentence |
| review | `/ask-review` | optional third-party model cross-check (check + fix); it leaves no state behind |
| accept | `/ask-uat` | cluster pending change records into acceptance items, verify them on the page, tick them off |

Rules that are easy to break:

- Change records live in `.agents/implementations/`; new ones carry the minute in the name (`YYYY-MM-DD_HHMM_slug.md`) and repeat it in the first line (`# YYYY-MM-DDTHH:MM±HH:MM — title`).
- The acceptance ledger is `.agents/uat/ledger.jsonl`, append-only, committed to git, and belongs to the main checkout. Never edit it by hand: the tools and the page write it.
- Acceptance items are created by clustering on the UAT side, never by an implementation session.
- Specs go in `specs`, memory in `.agents/memory/`, evidence in `.agents/implementations/`.

<!-- ask-init:end workflow -->
