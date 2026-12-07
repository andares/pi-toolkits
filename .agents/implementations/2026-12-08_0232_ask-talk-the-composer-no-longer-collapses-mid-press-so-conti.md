# 2026-12-08T02:32+08:00 — ask-talk: the composer no longer collapses mid-press, so Continue submits on the first click

`/ask-talk` 页面底部的输入框在多行草稿时是展开的（聚焦时按内容长高）。点 `Continue` 时，浏览器在 mousedown 之后把焦点从 textarea 移走，触发 `blur` → `resize(false)` 立刻把输入框收成一行；footer 是 `position: fixed; bottom: 18px`，按钮在网格里垂直居中，于是 footer 高度减少的一半变成了按钮的下移量（四行草稿实测 26px：`button.top 796 → 822`，而鼠标停在 818）。mouseup 落在按钮外面，click 事件被丢掉 —— 按钮看上去正常可用，却吞掉了第一次点击。

## 修法

`ui/src/shared.tsx` 的 `Composer` 不再在按压过程中收缩：

- `pointerdown`（window，捕获阶段，先于 blur）标记 `pressed`，`pointerup` / `pointercancel` 释放；
- `blur` 若发生在按压期间，只记 `collapsePending`，等 `pointerup` 再收；
- `pointerup` 时 click 的目标已经按 press/release 配对确定，之后收缩动不了它，所以按钮照常收到 click；
- `onFocus` 清掉待收缩；`window` 的 `blur` 兜住「在窗口外松开导致没有 pointerup」的情况；`onCleanup` 里全部解绑。

键盘引起的失焦（Tab 移出）不经过按压，仍然立即收缩；`Cmd/Ctrl+Enter` 提交、空草稿的本地拒绝、`locked` 态都没动。

## 证据

- 构建：`pnpm ui:typecheck` 绿，`pnpm ui:build` 重新产出 `src/features/review-page/assets/`（`index-DIRz72Vd.js` → `index-RisfhEQw.js`）。
- 门禁：`pnpm typecheck` 绿；`pnpm test` 64 文件 / 1106 测试全绿。
- 浏览器实测（mock `/api/state` + 构建产物，Chromium 1228，真实 mouse down/up，脚本在 `/tmp/talk-repro/`）：
  - 修前：四行草稿点 Continue → 请求只有 `/api/notes`，`CONTINUE REQUESTED: false`；
  - 修后：同样操作 → `/api/continue` 发出，输入框在 press 结束后照常收缩；
  - 其余回归全 PASS：单行草稿点 Continue 提交、点正文 / Tab 移出仍收缩、`Ctrl+Enter` 提交、空草稿不发请求并在页面上报错、700px 单列布局（footer 竖排）同样一次点击提交。
- 未跑 `pnpm check:compat`：只改浏览器 UI，没有触碰宿主 API。

## 其它

工作区里 `.agents/framework/state.toml` 与 `.agents/uat/README.md` 的改动来自此前的 `/ask-init refresh`（1.4.0 的 reject/unreject/send 事件文档与模板哈希），不是本轮产生的，未改动。
