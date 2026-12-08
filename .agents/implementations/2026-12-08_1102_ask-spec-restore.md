# 2026-12-08T11:02+08:00 — ask-spec --restore：会话中断后找回未完成的评审并续跑，避免 spec 被新评审整份覆写

pi 会话因网络等原因在 spec 评审中途掉线后，重新进会话时评审状态已丢；再跑 `/ask-spec 继续`
这类命令会按新主题开评审，`allocateDir` 另起新目录、agent 收到的又是「写一份新 spec」的
kickoff——半途的评审被整份覆写。要求提供 `/ask-spec --restore`：检测有没有未结束的 spec，
没有就提示后不跑（误操作兜底）。

## 语义定义（本轮定稿）

- **未结束** = store 里该会话 latest 版本未被 approve：undecided（评审中）或 deny（修改轮进行中）。
  approved 视为已完成，不参与恢复。
- **项目匹配**：store 是 per-operator 的，必须过滤跨项目会话，否则最新未完成评审可能来自
  别的仓库、其相对 source 路径会静默指向当前项目。规则：新会话记录 `projectRoot`
  （canonicalized cwd，spec_submit 建会话时写入），恢复时相等或 `resolveProjectRoot`
  （git worktree list 主仓根）相同即匹配；**legacy 会话**（无 projectRoot，含崔总手上这份
  中断稿）用「latest.source 解析出的文件存在于当前工作区」判定，恢复一次后由
  `claimSpecProjectRoot` 盖上真实工作区标记（幂等，agent-dir 只读时静默跳过）。
- **恢复动作**：enterPhase 恢复 session（权限默认开、`spec_submit` 激活、restored 通知）→
  发 resume kickoff → 重开评审页。resume 消息首行「Resume spec review — do not start over」，
  并按状态区分：deny 后中断则整段重发上轮 feedback（`decisionMessage` 原模板）；undecided
  则说明批注将以新消息到达、禁止无修订的重复 submit；spec 文件已不在磁盘则附上 store 里的
  最新快照文本让模型照原样重建。后续 `spec_submit` 落在同一 session，续 v(n+1) 而非新目录。
- **多候选**：`ctx.ui.select` 选择列表（newest first，label = slug — vN, 日期, 状态）；取消即
  不跑；无 UI（print/rpc）拒绝替用户猜。单候选直接恢复。
- **守卫**：active 时拒绝（先 `off`）、agent 运行中拒绝、UAT 相位拒绝、空仓提示后不跑。
  接受 `--restore` 与 `restore` 两种拼写（与 `off`/`open` 的裸词风格一致）。

## 落位

- `store.ts`：`SpecSession.projectRoot?`（可选字段，state.json 往返自动兼容旧档）、
  `claimSpecProjectRoot`。
- `restore.ts`（新）：`findRestorableSpecs` / `resolvesInsideWorkspace` / `restoreLabel`，
  纯磁盘逻辑；git 分支只借 uat 的 `resolveProjectRoot`。
- `prompt.ts`：`buildSpecResumeKickoff`（三形态：undecided / 带 feedback / 带快照）。
- `index.ts`：命令分支 + `pickRestorable`（选择器）+ `restoreReview`（流程，抽出来压
  handler 复杂度）+ `enterPhase` 增加可选 restore 参数（restored 通知文案与普通进入不同）。

## 证据

- `pnpm typecheck` 绿；全量 `pnpm test` **65 文件 / 1133 测试全绿**（基线 64/1106；spec
  136 例：新增 `restore.test.ts` 10 例 + `index.test.ts` restore 系列 11 例 +
  `prompt.test.ts` resume kickoff 4 例）。
- 真实 pi 冒烟：`pi -p --no-extensions -e ./src/index.ts --tools ''` 回 `OK`，无 Extension
  警告。本轮未引入新宿主 API（只用 `ctx.ui.select` / `ctx.hasUI`，floor 1.1.0 内已有原语），
  未重跑 `pnpm check:compat`。
- 文档同步：README / README.zh-CN spec 段 bullet + 命令速查各一行；CHANGELOG Unreleased；
  AGENTS.md spec 落位表 + 已知边界 + 已验证。

## 已知边界（有意为之）

- approved 但 approve 消息恰在会话死亡前丢失的场景不恢复（那属于会话恢复/实施续跑，不是
  评审恢复）；legacy 会话若 source 文件已删且无标记则不参与恢复。
- 恢复消息里的快照文本交给模型重建文件（走 markdown 写入闸门），插件不直接写项目文件。
