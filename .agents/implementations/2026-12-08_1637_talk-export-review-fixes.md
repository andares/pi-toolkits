# 2026-12-08T16:37+08:00 — 复核修复：关闭后仍可导出，统一无效时间戳的兜底时刻

第三方复核本轮 `/ask-talk` 导出实现后修掉两个确认的边界问题：

1. 原实现与 README 声称手动 Close 后仍可下载，但 `TalkPage` 的 `manualClose` fallback 只渲染 `ManualCloseNotice`，下载按钮随之消失。给现有 `ManualCloseNotice` 增加可选的 `onDownload` / 文案属性，只有 talk 页传入下载动作；spec 页不传，行为不变。关闭终态现在仍提供本地下载，不发消息、不写服务端。
2. 回复时间缺失或不可解析时，文件名与题头各自调用一次当前时间，跨分钟可能不一致。`TalkPage.download()` 现在每次点击只取一次 `new Date()`，同时传给 `exportFilename` 与 `buildTalkMarkdown`。

验证：`pnpm test` 66 文件 / 1151 测试全绿；`pnpm typecheck`、`pnpm ui:typecheck`、`pnpm ui:build` 绿；`git diff --check` 绿。Playwright 对重新构建的页面实测：确认 Close 后仍出现 Download 并成功保存原回复；空时间戳时文件名与 `Time` 题头逐字一致；无 pageerror。

范围说明：未触碰既有的 SVG 属性告警、`design/ask-uat.ptr` 或其它非本轮文件。
