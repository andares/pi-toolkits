# 2026-12-02T14:19+08:00 — UAT 验收页设计稿：绿色明亮版，按 ask-spec 质感重做

按崔总要求重做 `/ask-uat` 页面设计稿：质感对齐 `design/ask-spec.ptr`（暖纸 + 衬线标题 + 细边卡 + 柔和阴影的排版语言），布局按 UAT 自身功能重排，色调改为明亮绿（验收感），与 spec 的玫瑰色明显区分。

## 结构拆解（先拆后画）

界面来自 `ui/uat/App.tsx` 的现有功能，拆成五层：

1. **页头**：品牌 mark + 「ACCEPTANCE · UAT」标签 + 大衬线标题 + meta 行（项目名 / open / accepted / waiting）+ refresh。
2. **进度头**（新增，验收场景的核心反馈）：`4 of 12 verified` 大数字 + 进度条 + 图例（仍待验收 / 已验收 / 未归类）+ SSE live 状态。spec 那里是版本历史条，这里换成了验收进度。
3. **待验收列表**：未归类提示条（amber）→ 列表标题 → 待验收卡（勾选框 + 标题 + 记录数/领域/日期徽标 + summary + 「show test plan」展开：steps / edge cases / evidence chips）→ 已验收折叠条（可反选）。
4. **右侧概览栏**：THIS BATCH（批次 id / 条数 / 关联记录 / 耗时）、HOW THIS WORKS（三条规则）、70 RECORDS WAITING（`/ask-uat` 命令样式）、RECENTLY ACCEPTED、项目根路径。
5. **底部证据抽屉**：fixed 底栏，记录 id（mono）+ close，正文 mono 预览，只读说明。

## 设计系统

- 复用现有 spacing / radius / font token 与 `$font-display`（P052 衬线）保持 spec 的排版质感。
- 新增 9 个绿色 token（不改任何既有颜色，避免影响 ask-spec.ptr）：`color-mint-paper #F4FAF6`、`color-mint-paper-deep #E8F3EC`、`color-mint-border #D8E7DD`、`color-mint-ink #16281E`、`color-mint-muted #5B7465`、`color-leaf #2E9B63`、`color-leaf-deep #1B7A4B`、`color-leaf-soft #DCF0E4`、`color-leaf-wash`（未用到，最终只用了 8 个）。
- 警告色复用 `$color-warning`（未归类提示条），未新增红色系。

## 验证

- `paintress_validate design/ask-uat.ptr`：0 error / 0 warning。
- 76%→72% 缩放截图目检 4 轮，修掉：item 卡高度与内容不符（500→385）、抽屉遮住第三条列表项（删掉 item3 并把列表收成 2 项 + accepted）、右栏过短（补 RECENTLY ACCEPTED 卡）、item1 summary 单行留白。
- 结构：168 节点（frame 73 / text 72 / ellipse 14 / icon 9），单 board 1440×1590。

## 组件登记（`__components.ptr`）

- `item1`（待验收卡：勾选框 + 标题徽标 + summary + 展开入口）。
- `card-batch`（右栏信息卡骨架：标签 + mono id + 分隔线 + 键值行 + 说明）。

## 已知债务

- `paintress_audit` 报 82 处裸值（fontSize 12/14/20/40、gap、radius、padding），其中 fontSize/radius/spacing 全部有对应 token；`establish` 的自动命名（`color-00000000`、`spacing-10`）会把命名带偏，本轮未 apply，留到实现阶段或单独一轮收敛。
- 设计稿只覆盖「默认态 + 一个展开项 + 抽屉打开」；空状态、错误条（malformed ledger）、已验收态的完整展开未单独出图。
- 1 个 board 单页；未出 1024px 窄屏布局。

## 产物

- `design/ask-uat.ptr`（新）
- `design/__preset.ptr`（+9 个绿色 token）
- `design/__components.ptr`（+2 个组件）
