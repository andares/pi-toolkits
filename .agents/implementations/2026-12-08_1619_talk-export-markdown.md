# 2026-12-08T16:19+08:00 — /ask-talk 导出 markdown：题头 + 就地批注 + 草稿

按 `specs/在ask-talk页面中右上角增加一个下载markdown的功能-点击后将内容存.md` 实施（2026-12-08 批准，同日完成）。

**数据通道。** `TalkStateItem` 多一个 `markdown: string`，`buildTalkState` 直接填 `block.text`——页面能批注渲染后的块，却没法从 HTML 反推 markdown，而导出正好就是这一步反推。`ui/src/api.ts` 的 `SpecItem.markdown` 是可选的，所以 spec 页与其它使用者不受影响。

**导出逻辑。** 新增 `ui/src/talk-export.ts`：`buildTalkMarkdown`（题头 + `---` + 正文 + 就地批注 + 非空草稿）、`formatStamp`（本地 `YYYY-MM-DD HH:mm`）、`exportFilename`（`ask-talk-YYYY-MM-DD-HHmm.md`，取 `reply.at` 而非点击时刻）、`downloadMarkdown`（唯一碰 DOM 的函数）。块按原顺序用一个空行连接——这是唯一被允许的偏差（原回复里块间空行数与「标题块后没有空行」被归一），围栏内字节与块内文本原样保留。批注写成 `> **批注**：…`，多行逐行加 `> `，空行写 `>` 而不是 `> `。题头里的批注数按真正写进文件的条数算。

**按钮。** `TalkPage` 顶栏 `.top-actions` 最左（语言开关之前）一个 `.ghost` 按钮，不新增组件；点击时用 `notesForSubmit()` 合并「编辑框里还没 Save」的批注（与 Continue 同口径，只读、不触发保存），`sent` 之后仍可用。沿用 D1：不开服务端路由，Continue / 手动关闭 / `/reload` 之后端口没了也照样能导出。

**验证。**

- `pnpm typecheck` 绿；`pnpm test` 66 文件 / 1151 测试全绿（新增 `ui/src/talk-export.test.ts` 17 例；`server.test.ts` 补 `markdown` 等于块原文的断言）。
- `pnpm ui:typecheck`、`pnpm ui:build` 绿（assets 已重建：新增 `index-DC-zob4F.js`，删除 `index-RisfhEQw.js`）；`pnpm ui:check` 的构建段通过，git-clean 断言待 assets 随本轮提交后成立。
- Playwright（mock state + 构建产物 + 真实 `download` 事件）：文件名 `ask-talk-2026-12-09-1530.md`；英文题头 `Model / Time / Characters · Blocks · Notes`，中文题头 `模型：`；批注紧跟所在块、多行批注合成一个引用块；代码围栏含内部空行逐字节不变；草稿节 `## My message` / `## 我的补充`；空草稿不写节；`sent` 态仍能下载。
- 真实 pi 1.8.0 + tmux：模型回答后 `/ask-talk`，`/api/state` 每项都带 `markdown`（首块 `"## Approach"`），Playwright 点真实页面下载，落盘内容与页面一致（题头 `Characters: 217 · Blocks: 4 · Notes: 0`，文件名 `ask-talk-2026-12-08-1616.md` 与页脚时区一致），无 pageerror。
- `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` 回 `OK`，无 Extension 警告。

**文档。** README × 2 的 talk 段加一条（含「未保存的批注只存在这份文件里」这一取舍），AGENTS.md 的 talk 不变量与落位表各加一处，CHANGELOG 的 `## Unreleased` 加一条。

**发现但未动。** `design/ask-uat.ptr` 在工作区里处于已修改状态，不是本轮改的，按纪律只报告不动手。
