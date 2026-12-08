# SPEC: `/ask-talk` 导出 Markdown

> 状态：**已实现**（2026-12-08，同日批准同日实施）。实施记录见 `.agents/implementations/2026-12-08_1619_talk-export-markdown.md`。

## Context

回复现在是一个只读的浏览器页面：能逐块批注、能 Continue，但想把这条回复带走（存档、贴进 PR、发给别人）只能手动选中复制——几百行、含代码块和表格的回复在复制时先丢格式，再丢表格对齐。

页面其实早就握着全部素材：块文本、批注、底栏草稿、会话标题、模型名、时间、字数。缺的不是数据，而是「把屏幕上的东西还原成 markdown」这一步——`/api/state` 只把块渲染成 HTML 发过来，页面手上没有可拼回去的源文本。

## Goal

`/ask-talk` 顶栏右上角有一个下载按钮，点一次就得到一份 `.md`：开头是交代「这是什么、谁写的、什么时候、多长」的题头，然后是这条回复的原文，每条批注紧跟在它批注的那一段之后，最后是底栏那段还没发出去的话。文件在任何 markdown 编辑器里打开，就是页面上看到的样子。

## Scope

**做**：`/api/state` 带上块的原始 markdown；一个纯函数导出模块（题头、批注排版、文件名、下载）；顶栏按钮与双语标签；单元测试与 Playwright 下载验证。

**不做**：不给 spec 评审页加导出（它有版本与 diff，导出语义完全不同，另立项）；不做 PDF / HTML / 剪贴板；不加服务端 `/api/download` 路由（见 D1）；不改动 Continue、批注保存、端口生命周期里的任何行为；不把导出的批注写回会话。

## Decisions

D1 **客户端生成，不开服务端路由**。页面已经握着全部数据，`Blob` + `a[download]` 是一行的事；而服务端在 Continue 之后、手动关闭之后、`/reload` 之后都会关端口——那时页面还开着，正是需要导出的时刻。多一条 HTTP 路由只会多一个会失效的入口。

D2 **文件内容 = 题头 + 正文 + 就地批注 + 非空草稿**（崔总 2026-12-09 定）。批注紧跟被批注的块，读的时候不用来回翻；草稿非空时作为最后一节附上。

D3 **题头用可读的 markdown 块**，即 `# 主题` 加一组 `- 键：值`，不用 YAML front matter（崔总 2026-12-09 定）：这是给人读的留档，不是给静态站解析的元数据。

D4 **题头标签跟随页面语言开关**（崔总 2026-12-09 定）。页面切到中文，题头就是「模型／时间／字符」；切到英文就是 Model / Time / Characters。正文永远是那条回复的原文，一个字节都不翻译。

D5 **文件名取回复自己的时间戳**：`ask-talk-2026-12-09-1530.md`（本地时区）。同一份回复下载两次得到同一个名字、同一份内容，不会因为「几点点的按钮」漂移；文件名与题头里的时间是同一个值。

D6 **导出包含正在编辑但还没保存的批注**，口径与 Continue 一致。文件要回答的是「此刻屏幕上是什么」，不是「服务端最后一次收到的是什么」。这条合并只在本地做：不触发保存、不动防抖计时器。

D7 **按钮放在 `.top-actions` 最左边**（语言开关之前），复用现有 `.ghost` 胶囊样式，与「中文 / EN」「Close」同一族。`sent` 之后按钮仍然可用——那时页面还摊着这条回复，正是导出的时机。

## Approach

服务端只加一个字段：`TalkStateItem` 多一个 `markdown: string`，`buildTalkState` 直接用 `block.text` 填。块文本本来就是 `parseBlocks` 的产物，与原始回复逐字相同；spec 页不发这个字段，类型上它是可选的，`SpecItem` 的其它使用者不受影响。

导出的逻辑全部放进新的纯函数模块 `ui/src/talk-export.ts`：`buildTalkMarkdown(input)` 吃 `{ lang, model, at, chars, title, blocks, notes, draft }` 吐字符串；另有 `formatStamp(iso)`（本地 `YYYY-MM-DD HH:mm`）、`exportFilename(at)`、`downloadMarkdown(name, text)`。前三个是纯函数，可以在 node 里直接测；只有最后一个碰 DOM。

正文由块按原顺序用**一个空行**连接而成。这是唯一被允许的偏差：原始回复里块之间可能有两个空行，某个标题块后可能根本没有空行，拼接后一律归一成一个空行。围栏代码块内部（包括其中的空行）与每个块自身的文本原样保留，markdown 渲染结果一致。

批注紧跟所在块，形如 `> **批注**：…`；多行批注的每一行都加 `> `，整段仍是一个引用块。题头里的批注数按「真的写进文件里的条数」算。

按钮是 `TalkPage` 里的一个 `<button class="ghost">`，不新增组件：目前只有 talk 页需要它，做成通用组件等于为一个使用者抽象。将来 spec 页要导出时再谈提升。

## Data & contracts

`/api/state`（talk 模式）的每一项多一个字段：

```json
{ "id": "a1b2c3d4e5f6#0", "kind": "text", "html": "<p>…</p>", "label": "Text 1", "markdown": "原始段落文本" }
```

生成的文件形如（页面语言为中文时）：

```md
# 会话标题（未命名时为「未命名会话」）

- 模型：claude-sonnet-4
- 时间：2026-12-09 15:30
- 字符：4213 · 块：12 · 批注：3

---

## Alpha

正文正文……

> **批注**：这里应该改成 X

## Beta

正文……

## 我的补充

草稿原文……
```

排版规则，每条都有对应测试：

- 题头与 `---` 之间、`---` 与正文之间各一个空行；文件以一个换行结尾。
- `model` 缺失时写 `—`（与页面上一致）；`chars` 用 `/api/state` 给的值（页面上显示的同一个数），不重新数。
- 没有批注时题头仍写 `批注：0`，正文里不出现任何引用块。
- 草稿 `trim()` 为空时整节（含标题）不写。
- 批注块与它上面的块、与它下面的块之间各一个空行。

## Files

| 文件 | 改动 |
| --- | --- |
| `src/features/talk/server.ts` | `TalkStateItem` 加 `markdown`；`buildTalkState` 从 `block.text` 填 |
| `src/features/talk/server.test.ts` | 断言每一项的 `markdown` 等于块原文 |
| `ui/src/api.ts` | `SpecItem` 加可选 `markdown?: string` |
| `ui/src/talk-export.ts` | 新增：题头、批注、草稿的排版，时间戳、文件名、下载 |
| `ui/src/talk-export.test.ts` | 新增：上面每条排版规则的用例 |
| `ui/src/TalkPage.tsx` | 顶栏按钮；点击时组装并下载 |
| `ui/src/i18n.ts` | `download`、`downloadHint`、`exportModel`、`exportTime`、`exportChars`、`exportBlocks`、`exportNotes`、`exportNoteLabel`、`exportDraftTitle` |
| `README.md` / `README.zh-CN.md` | `/ask-talk` 段加一条：页面可以导出 markdown，文件里含什么 |
| `CHANGELOG.md` | `## Unreleased` 加一条用户可见变更（与改动同一个提交） |

## Milestones

M1 **数据通道**：`/api/state` 带上块原文。验收：`server.test.ts` 的新断言通过，页面无可见变化。

M2 **纯函数导出**：`talk-export.ts` 的三个纯函数与测试。验收：`pnpm test` 覆盖两种语言的题头、就地批注（含多行）、草稿节的有无、文件名、时间格式、代码块字节不变。

M3 **按钮与端到端**：顶栏按钮接上，i18n 补齐，Playwright 用 mock state 真点一次并检查下载文件。验收：`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:check` 绿；文件内容与上文样例逐行对得上。

## Verification

- `pnpm typecheck`、`pnpm test`、`pnpm ui:typecheck`、`pnpm ui:build`、`pnpm ui:check` 全绿。
- Playwright（mock state + 构建产物）：点按钮 → `download` 事件的文件名等于 `ask-talk-<时间>.md`，保存后逐行比对题头、批注位置、草稿节；切到英文再下一次，题头标签变英文而正文不变。
- 真机：`pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` 回 `OK`；tmux 里跑一次真实 `/ask-talk`，点下载，打开落盘文件确认内容与页面一致。

## Risks

**归一化的空行不是原文的空行**。块间多个空行会被压成一个，标题块后原本没有空行会被补上一个。渲染结果完全等价，但「逐字节等于模型输出」不成立；围栏内容与块内文本不受影响，这一点由测试钉住。要真逐字节还原，就得把整条回复原文也发过来做定位插入，复杂度换来的只是空行数量上的差异。

**未保存的批注只活在这份文件里**。D6 让文件包含编辑框里的内容，但如果操作者随后既没 Save 也没 Continue，那条批注永远没进会话——文件里有、对话里没有。这是选择「文件 = 屏幕快照」的代价，README 里写明。

**题头的时间来自 `reply.at`，可能缺失或不可解析**（早期的会话条目没有 `timestamp`）。届时要退化为点击时刻，否则文件名会变成 `ask-talk-NaN-NaN.md`。

## Open questions

1. 无。内容构成、题头格式、标签语言、文件名四项已在 2026-12-09 的提问轮定稿。
