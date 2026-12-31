<!-- markdownlint-disable MD033 -->
<!-- Inline <a name> anchors are the only reliable TOC targets for CJK headers on GitHub. -->
# ⚙️ @andares/pi-toolkits

[English](README.md) · **中文**

> pi 编码代理的集成扩展工具包 — 一个包,持续生长新能力。

[![npm version](https://img.shields.io/npm/v/@andares/pi-toolkits?label=npm&logo=npm)](https://www.npmjs.com/package/@andares/pi-toolkits)
[![Pi package gallery](https://img.shields.io/badge/pi.dev-package%20gallery-6f42c1)](https://pi.dev/packages/@andares/pi-toolkits)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-pnpm-orange?logo=pnpm)](https://pnpm.io)
[![pi >= 1.3](https://img.shields.io/badge/pi-%3E%3D1.3.0-blueviolet)](https://github.com/earendil-works/pi)
[![GitHub](https://img.shields.io/badge/github-andares%2Fpi--toolkits-181717?logo=github)](https://github.com/andares/pi-toolkits)

一句话介绍:目前包含十三个开箱即用的功能——**只读咨询模式** `ask`、**会话级边界权限** `ask-perm`、**模型收藏** `favorites`、**提示词暂存** `stash`、**第三方代码评审** `ask-review`、**独立压缩模型** `compact-model`、**会话启动自动化** `autostart`、**agent 记忆框架** `ask-init`、**浏览器内规格评审** `ask-spec`、**回复批注** `ask-talk`、**验收台账与浏览器页面** `ask-uat`、**并行任务的会话暂存** `keep`、**升级后首次启动的版本变更提示** `whats-new`,后续持续追加。

**版本要求**:pi `>=1.3.0`。1.3.0 到 1.12.0 的每一个已发布版本都用完整门禁实测过(install → `tsc --noEmit` → 全量测试 → 键位审计 → 对 patch 目标宿主文件做哈希比对),每个版本都在沙箱中把整个 `@earendil-works/*` 家族钉在同一版本。没有上界:更新的版本随发布逐个验证,下限只在实测结果允许时移动;`pnpm check:compat` 可复现该结论。注:pi ≥ 0.99 的宿主要求「宿主提供的包」一律声明为 peerDependencies `"*"` —— `@earendil-works/pi-tui` 与 `typebox`(ask 的 `scratchpad` 用它构造参数 schema)都按此声明;若放进 `dependencies`,pi 会告警。

---

## 📦 安装

<a name="install"></a>

```bash
# 从 npm 安装(推荐) —— 也已收录进 pi 官方包编目
# https://pi.dev/packages/@andares/pi-toolkits
pi install npm:@andares/pi-toolkits

# 本地开发安装
pi install .

# 单次会话加载,不安装
pi -e ./src/index.ts
```

安装后在任意 pi 会话中验证:

- `/ask` → footer 出现灰色 `ask` 状态,`write`/`edit` 被硬禁用,同时出现 `scratchpad` 工具用于草稿笔记
- `/model`(或 `ctrl+l`)→ 选择器顶部出现收藏提示行;对选中模型按 `ctrl+A` → 文字变**加粗亮黄**、收藏计数 +1(这一步同时就是真机按键检查,见「键位」约定)
- 输入框内按 `ctrl+alt+y` → 当前提示词被暂存并清空输入框
- 完成一个开发任务后输入 `/ask-review` → 切换到评审模型执行查+修
- `/compact-model` 选一个便宜快模型 → 之后 `/compact` 与自动压缩的总结都由它执行(footer 出现灰色 `compact` 状态)

---

## 📚 目录

- [安装](#install)
- [功能总览](#features)
  - [🛡️ ask — 只读咨询模式](#ask)
  - [🔐 permission — 会话级边界权限](#permission)
  - [⭐ favorites — 模型收藏](#favorites)
  - [📥 stash — 提示词暂存](#stash)
  - [🔎 review — 第三方代码评审](#review)
  - [🗜️ compact — 独立压缩模型](#compact)
  - [🚀 autostart — 会话启动自动化](#autostart)
  - [🧠 init — agent 记忆框架](#init)
  - [🧷 keep — 会话暂存](#keep)
  - [🆕 whats-new — 升级后的版本变更提示](#whats-new)
- [开发](#development)
- [贡献](#contributing)
- [许可](#license)

---

## ✨ 功能总览

<a name="features"></a>

| 功能 | 入口 | 一句话说明 |
| --- | --- | --- |
| 🛡️ **ask** 只读咨询模式 | `/ask` | 进入咨询模式:`write`/`edit`/`powershell` 硬禁用,`bash` 只读沙箱,临时启用 `grep`/`find`/`ls`,并开放 `scratchpad` 把草稿写进会话临时目录 |
| 🔐 **permission** 会话级边界权限 | `/ask-perm` | 项目内/外 × 读/写四格模式,默认关闭且从不落盘;项目外写询问、凭据路径硬拒、破坏性命令必问;与 `/ask` 并行组合;另有滚动 JSONL 审批日志供事后挖规则 |
| ⭐ **favorites** 模型收藏 | `/model` 内 `ctrl+A` / `ctrl+J` | 收藏常用模型(加粗亮黄标记),`ctrl+p` 仅在收藏间循环 |
| 📥 **stash** 提示词暂存 | `ctrl+alt+y` | 一段提示词的暂存槽,按键交换 / 连按两次暂存并清空输入框 |
| 🔎 **review** 第三方代码评审 | `/ask-review` | 召唤配置的评审模型,对刚完成的任务做查+修,重点检查「本轮需求实现 / 是否有遗漏 / 是否有错误」 |
| 🧭 **spec** 浏览器内规格评审 | `/ask-spec` | 先调研、写 spec、在浏览器里逐段评审并逐块批注,批准之后才动代码 |
| 💬 **talk** 回复批注 | `/ask-talk` | 把 agent 最近一条正式回复摊在浏览器里,逐块写批注、底部写一句话,合起来作为一条短消息发回,而不是把原文再贴一遍 |
| ✅ **uat** 验收台账 | `/ask-uat` | `/ask-init` 之后：把待归类的实施记录聚成用户视角的验收项，在页面里勾选（只追加、无提交），看清哪些已交付但还没验过 |
| 🗜️ **compact** 独立压缩模型 | `/compact-model` | 给 `/compact` 与 auto-compact 配一个便宜快模型做总结,主模型专注对话;未配置零开销、任何异常回落 pi 默认 |
| 🚀 **autostart** 会话启动自动化 | `.pi/autostart.toml` | 项目内声明启动时自动执行的斜杠命令(首批用例:`/add-dir` 多仓库挂载);未信任不执行、未注册命令跳过不发给模型 |
| 🧠 **init** agent 记忆框架 | `/ask-init` | 安装或接管一套固定的记忆结构(`AGENTS.md` + `specs/` + `.agents/memory` + `.agents/implementations`),带快照与覆盖表迁移旧文档,之后可随时审计/刷新漂移、预算与重复事实 |
| 🧷 **keep** 会话暂存 | `/keep-quit` · `/keep-load` · `/keep-drop` | 退出时一条命令把当前会话标记为未完成,下次进来直接看这个待办列表(已载入的置灰但仍可选);做完的用 `/keep-drop` 或列表里的 `ctrl+r` 移出。只追加账本,没有锁,也不读宿主的会话列表 |
| 🆕 **whats-new** 升级后的版本变更提示 | 自动 | 升级后的首次 `pi` 启动展示「从你上次运行的版本到现在改了什么」，只展示一次；不注册斜杠命令，不占用宿主的全局命令命名空间 |

---

## 🛡️ ask — 只读咨询模式

<a name="ask"></a>

用 `/ask` 进入(再按一次退出)。适合只想要「问问题、读代码」的场景:模型不能改项目,但不会被剥夺思考的落点。

ask 是独立的（不需要 `/ask-init`）。规格评审或 UAT 页面开着时先退出它们——ask 不会叠在另一个相位上启动，因为那个相位的 `before_agent_start` 会把写工具重新加回来。

**进入后**:

- **项目文件写入仍然机制上不可能** —— `write` / `edit` / `powershell` 从活跃工具集中移除,pi 对未激活工具的调用直接拒绝("Tool not found");闸门还会二次拦截,防止有东西把它们重新打开
- **只留一个写通道:`scratchpad`** —— 参数是**相对**笔记名(`plan.md`、`notes/api.md`),只能落到 `<os.tmpdir()>/pi-ask/<session-id>`。它注册时处于未激活状态(`defaultActive: false`),只在 ask 模式里启用,所以它的声明与「笔记不是交付物」的 guidelines 恰好在适用时才进入请求。单文件上限 256 KiB,路径上已存在的符号链接会被拒绝,里面的东西永不被执行—— bash 沙箱因此完全不需要写权限。宿主没有可写临时目录时工具保持未激活,模式降级为旧的纯只读(进入时的提示会说清楚,不做半开)
- **临时启用只读检索工具** —— `grep` / `find` / `ls`(宿主已注册但默认不激活)在 ask 期间打开,让模型有正规搜索工具而不是只能走 bash;退出时按进入前快照完整恢复
- **`bash` 保留但只读沙箱** —— shell 分词 + 逐段校验 + 写盘意图检测。除常见读取命令外,放行 git 考古族(`blame`、`grep`、`rev-parse`、`describe`、`shortlog`、`reflog show`、`stash list`、`tag -l`、`cat-file` 等)、包元数据查询(`pnpm view`、`pip show/list`、`python -m json.tool`),以及网络读取 `curl -s <url>` / `wget -O - <url>`。仍拦截:重定向、`tee`、`dd`、`sed -i`、安装/构建、git 变更类命令、命令替换、会启动其它程序的选项(`find -exec`、`git grep -O`、`rg --pre`),以及一切写盘目标(`curl -o`、`wget -O file`、`git diff --output=`、`tree -o`)。启发式,非安全边界
- **短横幅而不是清单** —— 系统提示词只追加三行:咨询模式、草稿通道、退出方式。**不再重述 bash 白名单** —— 那是沙箱的职责,被拦时的拒绝理由会直接指出可用的替代,所以细节只在真用到的那一轮付费(旧横幅每个请求都要重申一遍,约 300 token)。横幅不含路径与时间戳,会话内字节稳定,可以稳定命中 provider 的提示词缓存
- **拒绝理由指向下一步** —— 被拦的 `write` / `edit` 会说明草稿用 `scratchpad`、真正改动要 `/ask` 退出;被拦的重定向也同样指路,而不是只说「不能写」
- **灰色 `ask` footer 状态** —— 常驻提示当前处于咨询模式

**草稿生命周期**:每个会话一个目录,位于系统临时目录(`os.tmpdir()`,所以 Windows 的 `%TEMP%` 也适用);进入时创建、退出时**不删**——续会话(`pi -c`)还能找回笔记,进程内切换会话(/new、/resume、fork)会重新绑定到新会话的目录;进入时清掉超过 7 天的旧目录。开启提示会打印路径;里面的内容不属于项目,也不会出现在 `git status` 里。

**退出**:再按 `/ask`,完整恢复进入前的工具集快照(含 scratch 工具与临时启用的只读工具)。

---

## 🔐 permission — 会话级边界权限

<a name="permission"></a>

`/ask-perm` 只在**当前会话**开启边界检查。开关状态、四项模式、会话授权全部只存在扩展内存里:权限**状态**不落盘、默认关闭、关闭后不留任何状态。开启一次不会悄悄跟到下一个会话。另外,值得留档的判定会追加到本地**审批日志**(见下),供事后挖规则用;它是只写的遥测数据,判定时永远不会被读取。

**开启**

- `/ask-perm` —— 打开模式面板。顶行按回车即应用,四行用空格循环、↑↓ 移动;光标默认在最上面,所以「输入指令 + 回车」就是按默认值开启
- `/ask-perm allow allow allow ask` —— 位置参数形式(`in-read in-write out-read out-write`),不弹窗直接开启;没给全的参数回落到默认值。这也是 autostart 使用的形式
- 再输入一次 `/ask-perm` —— 关闭

参数形式重复执行、且四项模式与当前一致时是**空操作**:不会再出一条「ON」提示,也不会清掉已经攒下的会话授权。只有模式真的变了才会提示并清空授权——那些授权是按旧策略给的。

**默认值**:项目内读/写全放行,项目外读放行,项目外写询问——但 `os.tmpdir()`、`/var/tmp`、`/dev/shm` 下的临时写入直接放行。显式把 `out write` 设为 `deny` 时仍然拒绝。

| 作用域 | 读 | 写 / 执行 |
| --- | --- | --- |
| 项目内(工作目录 + `/add-dir` 加入的目录) | `in read` | `in write` |
| 项目外 | `out read` | `out write` |

`exec` 折进 `write`:任何产生变更的执行都算写。

**临时写入区**:项目外、但落在操作系统临时根(`os.tmpdir()`、`/var/tmp`、`/dev/shm`)的写入,在 `out write = ask` 时直接放行(审计层记 `temp`)。`/tmp` 是共享草稿空间,这条是便利规则,不是隔离边界;**删除临时根本身**(`rm -rf /tmp`)仍然走破坏性表。

**检查方式**

- **bash** 先拆成简单命令 —— `&&`、`||`、`;`、管道、`$(…)`、反引号、`bash -c`、`eval`、常见间接包装(`sudo`、`env`、`xargs`、`find -exec`…)、heredoc —— 再逐条判定;`cd` 向前折叠,取最严格的结果,所以 `cd /tmp && rm x` 不会靠第一段蒙混过关
- **带路径的工具**(`read` / `write` / `edit` / `grep` / `find` / `ls`)按自己的路径判定;其它工具按工作目录判定
- **无法解析的输入** —— 非字面量 `cd` 或 `git -C`、路径里的未知 shell 变量、未闭合的 heredoc/命令替换 —— 一律询问,不看模式(fail closed),绝不猜测。有两种形状**不是**路径:`curl` 的操作数是 URL(`curl "$API/list"` 不询问),`scp`/`sftp`/`rsync` 的 `host:path` 是对方机器上的路径。文件 flag 仍是目标,且解析不了时 fail closed(`curl -o "$X"`、`sort -o "$X"`)
- **字面量赋值与 for 循环** —— `PI=/opt/pi; grep x "$PI/docs"` 与 `for f in a b; do grep x "$f"; done` 都按字面量展开(这正是 bash 的行为)。赋值只在**纯顺序命令**里被替换:`&&`/`||` 之后、管道或子 shell 里、循环体内、`if`/`case` 块里、以及调用 `read`/`eval`/`source`/`export`/`unset`… 的命令,所有 `$VAR` 仍按 fail-closed 处理;值非字面量(`$(…)`、含空白的通配)同样不替换。换行是命令分隔符(`ls⏎rm x` 是两条命令,不是一条),反斜杠+换行是续行
- **shell 结构不是命令** —— `if`/`then`/`fi`、`while`、`!`、`[[ ]]` 与分组花括号 `{` `}` 在段首段尾被剥掉,循环里 `if [ -d "$d/x" ]; then echo "$d"; fi` 不会再被当成一条叫 `if` 的写命令
- **模式与 flag 不是路径** —— `grep`/`rg`/`ag` 的第一个位置参数是模式(`grep -n '</div>\s*$' file` 不会询问),引号内的结尾 `$` 是字面字符;`-o` 只在定义如此的命令里是输出文件:`find … -o -name x`、`grep -o PATTERN` 是读,`sort -o out.txt`、`docker compose config --output f` 是写
- **通配与拷贝** —— 通配解析到字面前缀(`/tmp/snap*.txt` → `/tmp/snap`)而不是所在目录,所以 `rm -f /tmp/snap*.txt` 不算「删除临时根」,而 `rm -rf /tmp/*` 仍然算。拷贝读源、只写一个目标(`cp`/`ln`/`install`/`rsync`/`scp`,含 `-t DIR`);`mv` 两端都算写,因为它会删掉源;`rsync --remove-source-files` 的源与 `install -d` 的每个操作数同样算写
- **`git -C <dir>`** 按局部 `cd` 处理:相对路径参数(和仓库本身)按 `<dir>` 判定,而不是工作目录
- **设备 sink 与数据参数** —— `/dev/null`、`/dev/stdout`、`/dev/stderr` 无论是重定向(`cmd > /dev/null`)还是普通操作数(`curl -o /dev/null`),都不算边界目标;`echo` / `printf` 的参数是数据,`curl -w` / `-H` / `-d` 这类已声明的 data flag 同理。未解析的输入与输出重定向都保持 fail closed
- **容器只读子命令** —— `docker`/`podman` 的只读子命令(`ps`、`logs`、`inspect`、`images`、`compose ps/logs/config` 等)算读;`exec`、`run`、`rm`、`build` 以及未列出的子命令算写

**回答**:`a` 本次允许 · `s` 本会话允许该目录 · `d` 拒绝 · `f` 本会话拒绝该目录。会话授权在内存中按 `(读|写, 目录)` 保存、按包含关系匹配,关闭模式或会话结束时清空;**会话授权优先于破坏性表**——你按了 `s` 之后,重复同一操作不会再弹;解析不了完整路径的命令则按**完整命令文本**授权,重复同一条命令不会再问。

**固定安全表**(与四格模式无关):

- **凭据路径任何模式都拒绝** —— `~/.ssh`、`~/.gnupg`、`~/.aws`、`~/.pi/agent/auth*.json`、`.env` 文件(模板除外)。没有这一条,默认的「项目外读放行」就等于把 `~/.ssh/id_rsa` 交出去
- **破坏性命令永远询问** —— 对 `/`、家目录、工作目录或临时根(`/tmp`、`/var/tmp`、`/dev/shm`)的 `rm`;`git reset --hard`;`git clean -f`;`git push --force`;包 `publish`;`dd` 写裸设备;`mkfs*`;关机/重启;`chmod -R 777`;任何经 `sudo` 的命令。作用域本身表达不了「破坏性」

**审批日志**(只写遥测,默认开启)

每个值得留档的判定都会写成一行 JSON(JSONL),落在 `~/.pi/agent/approval-log/audit-NNNNNN.jsonl`。策略层从不读它:删掉日志或把目录改成只读,不会改变任何判定结果。

- **范围**:`/ask` 模式的拦截同样算审批决定,也会记录(带闸门名与模型可见理由)。
- **记录什么**:交互弹窗(用户看到的原始行、bash 拆解结果、答复、授权与决策耗时)、自动拒绝/拦截、会话授权放行、`/ask-perm` 模式切换,以及每个会话一条 `session` 摘要(调用/弹窗/拦截计数)。普通自动放行的 `read`/`grep` 默认不记,避免把环形缓冲淹在噪声里;`PI_APPROVAL_LOG=all` 连普通自动放行也记,`PI_APPROVAL_LOG=off` 关闭日志。
- **滚动**:每文件 1000 条**或** 8 MiB,最多 10 个文件;创建第 11 个时删掉序号最小的那个。典型体积 15–30 MB(硬上限 80 MB),约保留最近 1 万条判定。
- **保真度**:四格模式、会话根目录、工具调用、每个命令单元(含 `opaque` 单元与解析器备注)、每个目标规范化后的路径/读或写/项目内或外、命中哪条规则层、弹窗原文、答复与产生的授权。`write`/`edit` 的文件**正文永不记录**(只记路径与字节数);bearer token、`token=`/`password=`、URL 内嵌凭据与已知密钥前缀会脱敏。
- **失败与隐私**:目录 `0700`、文件 `0600`,只在本机,可随时删除。日志故障只警告一次并被吞掉——判定链路不会因为日志不可用而失败。`PI_APPROVAL_LOG_DIR` 可改目录。

```bash
# 只看"本会话允许"的弹窗
jq -r 'select(.event=="ask" and .answer.choice=="allow-session")
       | [.ts,.tool,.verdict.target,.input.command] | @tsv' \
  ~/.pi/agent/approval-log/*.jsonl

# 目标根目录 × 答复 —— 找「临时目录直接放行」规则的最短路径
jq -r 'select(.event=="ask") | [.verdict.grantRoot,.answer.choice] | @tsv' \
  ~/.pi/agent/approval-log/*.jsonl | sort | uniq -c | sort -rn

# 解析不了的单元:定位 units.ts 的缺口
jq -r 'select(.event=="ask") | .units[] | select(.opaque) | [.command,.note] | @tsv' \
  ~/.pi/agent/approval-log/*.jsonl | sort | uniq -c | sort -rn
```

仓库内可用 `pnpm approval-report` 生成只读汇总(答复分布、目标根目录、候选规则、opaque 缺口、playwright 模式)。

**与 `/ask` 的组合**:两者是同一总线上的独立闸门,各自只回答自己的问题 —— ask 回答「会不会产生变更」,permission 回答「有没有越过边界」,任一拦截都生效。所以 ask 模式下凭据仍然读不到,permission 在只读沙箱下也照常工作;两个功能互不需要知道对方存在。

**每个会话自动开启**(状态本身不落盘,这就是持久化的替身;审批日志独立于它、默认开启):

```toml
# <项目>/.pi/autostart.toml;想对所有项目生效则用 <agent-dir>/autostart.toml
[command]
run = ["/ask-perm allow allow allow ask"]
```

> **实现说明**:新会话在 `session_start` 重置状态(同一会话的重复 emission 保持状态);开启时 footer 显示 `perm i:A/A o:A/ask`(`A` allow、`a` ask、`D` deny)。子代理会话有自己的状态、不继承父会话的模式;需要子会话也受控时,通过项目 autostart 再开启一次。审批日志由闸门总线(弹窗/拦截/会话摘要)与 permission 闸门(模式切换、会话授权放行)追加;写入器懒初始化、不跨进程保存状态,也从不参与判定。实测目标是 POSIX 宿主(Linux/macOS/WSL);原生 Windows Git-Bash 的路径拼写只做了近似,未验证。bash 拆解使用 `shell-quote`;未知变量会展开成哨兵而不是空字符串,使该命令转为询问而不是被悄悄当成空路径。add-dir 目录从 pi-add-dir 的会话条目 `add-dir:state` 读取。启发式,不是沙箱:项目内的破坏性操作由固定表兜底,而不是靠沙箱。已知盲区都在**读**侧(读不会写,四格模式的写侧不受影响):读命令的裸文件名参数(`cat notes.txt`)不被收集为目标,所以把 `out read` 调成 `ask` 时只有绝对路径形状的目标会被问;`curl` 的 URL 从不被当作本地文件打开,只判它的 `-o`/`-D`/`-c`;远端 `host:path` 是别人的文件系统。

---

## ⭐ favorites — 模型收藏

<a name="favorites"></a>

标记常用模型,让模型切换「粘」在收藏上。收藏**跨会话、跨项目全局持久化**。

**在 `/model` 选择器内**(`/model` 或 `ctrl+l` 打开):

- 顶部提示行显示按键与当前过滤状态
- `ctrl+A` —— 对当前选中模型开/关收藏;收藏的模型文字显示为**加粗亮黄**
- `ctrl+J` —— 开/关「仅显示收藏模型」过滤(可与内置搜索叠加使用)

**模型循环**:只要存在 ≥1 个收藏,`ctrl+p` / `ctrl+shift+p` 就**只在收藏模型间循环**。当前模型不是收藏时,`ctrl+p` 跳到第一个收藏、`ctrl+shift+p` 跳到最后一个;收藏仅 1 个时停在原地(`Only one model available`)。`ctrl+l` / `/model` 始终可自由选择任意模型(含非收藏)。在状态文件中设 `"cycleOnlyFavorites": false` 可恢复全量循环。

**状态文件**:`<agent-dir>/pi-toolkits-favorites.json`(默认 `~/.pi/agent/`,与 auto-naming-session 配置同目录):

```json
{
  "favorites": ["anthropic/claude-sonnet-4"],
  "config": { "cycleOnlyFavorites": true }
}
```

`/favorites` 命令列出当前收藏与循环模式。

> **实现说明**:pi 的 `app.model.cycleForward`(`ctrl+p`)与 `cycleBackward` 是**保留键位**,扩展快捷键无法覆盖;且扩展快捷键只在编辑器聚焦时生效。因此本功能不重绑任何按键,而是在运行时 patch 两个内置原型(带版本守卫、`/reload` 幂等):`ModelSelectorComponent`(提示行、`ctrl+A`/`ctrl+J`、亮黄渲染、仅收藏过滤——按键仅在选择器内消费,编辑器里 `ctrl+j` 换行不受影响)与 `AgentSession.cycleModel`(收藏循环)。若 pi 升级导致 patch 无法应用,会 warn 并优雅降级,不影响其它功能。
>
> **为何是 `ctrl+A` 而不是 `ctrl+F`**:pi 自 1.0 起 `tuiMode` 默认 `fullscreen`(0.87–0.99 默认 `regular`),而在 Windows/WSL 上宿主把 `tui.altScreen.search` 解析为 `ctrl+f`;`TuiAltScreen.handleViewportInput()` 在**把输入交给聚焦覆盖层之前**先检查该绑定,于是 `ctrl+f` 打开了会话记录搜索、根本到不了选择器。曾过渡性地选过 `ctrl+alt+f`——pi 层完全空闲,却被 Windows 侧截图工具作为全局热键截走:**宿主表空闲 ≠ 机器层空闲**。最终从 "favorite" 一词里逐字母审计:`v` 是 Windows Terminal 的粘贴键,`o`/`r`/`t` 是宿主 app 层动作,`i` 与 Tab 字节恒等(选择器的 scope 切换),`e` 可用但无记忆点;`a` 仅遮蔽搜索框内的行首跳转、读作 *add favorite*,且选择器上游无任何消费者。完整依据见 `src/features/favorites/constants.ts` 与 `pnpm check:keybindings`。

---

## 📥 stash — 提示词暂存

<a name="stash"></a>

一个热键 + 一个暂存槽,在「当前提示词」与「暂存提示词」之间腾挪,方便把一段提示词先放一边、空出输入框写新的,需要时再取回。

| 操作 | 效果 |
| --- | --- |
| 按一次 `ctrl+alt+y` | 当前提示词 → 入缓存;缓存内容 → 填入输入框(**交换**) |
| 间隔再按 | 在两段提示词之间**来回切换** |
| **400ms 内连按两次** | 当前提示词入缓存 + **清空输入框**(旧暂存被丢弃),直接开写新提示词;之后按一次取回 |

缓存为空时,单按一次即「暂存 + 清空」。缓存为**进程内内存、不落盘**(提示词可能含敏感内容);`/new` 切会话不清缓存,`/reload` 清空。选择器(`/model`、`/tree` 等)打开时按键不生效(焦点在组件,不在编辑器)。

**为什么是 `ctrl+alt+y`**(四级兼容性调研结论):

| 层面 | 状态 | 说明 |
| --- | --- | --- |
| pi 键位 | ✅ | 无默认 `ctrl+alt+字母` 绑定;扩展快捷键在编辑器内最先分发 |
| Linux 终端 | ✅ | `alt` 以 ESC 前缀编码(`ctrl+alt+y` = `ESC + ctrl+y`),不依赖 kitty 协议即可区分 |
| Windows Terminal | ✅ | 无默认 `ctrl+alt` 绑定 |
| Windows 操作系统 | ✅ | 系统级仅保留 `ctrl+alt+del` |

**被排除的候选**:`ctrl+shift+字母` —— Linux 与 Windows 的终端 emulator 都占用复制/粘贴/标签页;且无 kitty 协议的终端上会坍缩成 `ctrl+字母`(`ctrl+shift+m` 即回车,会直接提交提示词,危险)。纯 `ctrl+字母` —— pi 几乎全部占用,唯一空闲的 `ctrl+q` 是 XON 流控字符,有历史包袱。

---

## 🔎 review — 第三方代码评审

<a name="review"></a>

开发任务完成后,输入 `/ask-review` 指令召唤**另一个模型**以第三方身份,对刚完成的代码做「查 + 修」:评审模型拥有**完整工具权限**,确认的问题直接改,不是只读审计。评审回合留在当前会话记录里,评审完成后**会话保持评审模型**(不自动切回)。

> **仅指令触发**:只有 `/ask-review` 能发起评审。聊天中直接输入 `ask-review` 不会触发(作为普通消息发给模型),避免误发。

**评审提示词重点检查三点**(逐项给出结论):

1. **本轮需求实现** —— 需求是否已完整、正确地实现,与需求描述是否一致
2. **是否有遗漏** —— 功能点、边界情况、异常处理、兼容性、测试等
3. **是否有错误** —— 逻辑错误、潜在 bug、类型/编译错误、安全与性能隐患等

**范围强约束** —— 评审仅限**当前本轮修改内容**,避免扩大范围;本轮改动范围内确认的问题才直接修复,范围外的历史遗留/无关问题只记录提示、不动手改。

**评审模型选择**(每次 `/ask-review` 都会弹出选择界面):

- `/ask-review` → 弹出 **`/model` 同款选择器**(限高滚动 + 模糊搜索):**默认选中当前配置的模型**(✓ 标记),直接**回车**即用它开始评审
- **换选其他模型** → 立即写回配置(**落盘 + 内存**),**下次默认使用该模型**
- **取消**(Esc)→ 不执行评审,配置不变
- 配置持久化于 `<agent-dir>/pi-toolkits-review.json`(默认 `~/.pi/agent/`):

```json
{ "model": "anthropic/claude-sonnet-4" }
```

- **未配置 / 配置的模型已不可用**(如在 pi 的 models.json 里删掉了该模型)→ 提示后照常弹出列表(此时无默认项)
- 任务仍在进行中(agent 未空闲)时触发 → 提示等待,不执行;同一时间只允许一个评审
- 规格评审期 → 拒绝(评审中的 spec 不能被改);ask 模式会自动退出,因为查+修需要完整工具集
- footer 出现灰色 `review` 状态 = 已配置评审模型

---

## 🧭 spec — 先写规格，浏览器里评审，批准后再动手

<a name="spec"></a>

`/ask-spec [主题]` 进入规格评审期：模型先调研、把代码里看不出来的问题问清楚，然后写一份 spec——评审期间不改代码。写完调用 `spec_submit`，评审页在**你的浏览器**里打开，你**逐段**批注：每个空行分隔的块都可以挂批注，批注会作为下一条消息回到模型。改名前的 `/ask-plan` 别名已移除。

- **一整段需求塞不进命令行。** 不带参数执行 `/ask-spec` 只是**武装**：什么都不启动、什么都不改，你发下的**下一条消息**——多行、粘贴、带列表和代码的整篇需求——才是这次评审的依据，默认文件名 `specs/<slug>.md` 也取自它的第一行。再执行一次裸命令或用 `/ask-spec off`，在任何东西开始前取消。

- **块是评审单位。** 每个空行分隔的段落是一块，徽标告诉你相对上一版改了什么：`new`、`modified`、`moved`、`removed`。未变的块会折叠，三行小改不会看起来像整篇重写；围栏代码块保持完整。
- **批注框是 promptdown 编辑器。** PD 语法随打随高亮，Enter 续 `-` 列表并保留缩进，Tab/Shift+Tab 缩进，Esc 后一次 Tab 移焦；
高度、边框、padding、焦点态与手动纵向拖拽保持原样。

**两级批注。** 段落级，或全局；没有更细的文本范围批注，改完不需要重新锚定。

- **评审页一直看得见。** 双栏布局：左边是 spec，右边是本版统计和可点击的批注索引；全局批注即使编辑框关着也常显在正文上方。
- **批准和提意见都携带批注。** 它们只决定下一步：批准是「开始实施」（所有批注都带上），提意见是「改完 spec 再提交一版」。
- **历史留档。** 每次提交都存在 `<agent-dir>/ask-spec/<slug>/`，页头可以只读回看任意一版；旧的 `<agent-dir>/ask-plan/` 历史会在第一次使用时迁移。
- **比会话活得久的评审。** 终端（或网络、机器）在评审中途挂掉时，`/ask-spec --restore` 会找回本项目的未完成评审：重新进入评审期、重开评审页，并告诉模型从原处继续而不是从头重写 spec——若崩溃发生在驳回之后，恢复消息会整段重发上一轮批注；若 spec 文件已不在磁盘上，会附上留档的最新文本。多个未完成评审弹选择列表，一个都没有则提示后什么都不做；已批准的评审视为已结束，不参与恢复。
- **评审期走边界检查。** `/ask-perm` 在评审开始时按默认值开启，结束时恢复；评审期唯一能写的是 markdown。
- **每一版都有自己的新窗口。** 你提交决定后评审服务很快关端口，所以下一次提交修订会重起服务（从共享的 7600–7699 端口池取下一个空闲端口）并弹新窗口，而不是把你指向一个死链接。重启的是页面，不是评审：每一版、每条批注和决定都保留，历史抽屉里前几轮仍在。
- **可以不回复直接关闭。** 顶栏右侧的「关闭」会先二次确认，然后停止本次评审服务并尝试关闭标签页，不向 agent 发送决定或任何消息。如果 `/reload` 后服务已经消失，页面也会进入关闭终态，不会一直重连。
- **目录与回到顶部。** 阅读列右缘有一列暖灰小横杠，指向即展开标题索引（一根横杠对应一个标题，当前章节高亮），点击跳转；单栏布局下整组隐藏。右侧栏整体滚出视口后，页脚上方出现「回到顶部」。两者与 `/ask-talk` 共用。
- **切模型只发生在你明确要求时。** 没有任何流程会在背地里换模型——现在你也可以直接在提交区为本次提交挑一个模型。底栏的模型按钮在 **提交意见 / 批准规格** 左侧（`/ask-talk` 里在 **继续** 左侧），默认选中唤起页面时的当前模型；模型名过长时用尾部渐隐而不是 `...` 省略号。点击后选择框浮在底栏上方：上面是按供应商分组、固定 340px 高的列表（**已收藏模型不在这里重复出现**），独立滚动；下面是紧贴按钮的 **收藏** 区，没有收藏时整段隐藏，最多显示 6 行、超出后自己滚动——收藏变多不会挤占上面的列表，鼠标从按钮移到收藏区的距离也永远不变。配了 `--models` / `enabledModels` 会话范围时，列表只列该范围内的模型。点选只改页面上的选择，按下 **提交意见 / 批准规格 / 继续** 时才先把会话切到所选模型再发送；若切换失败（模型失效或鉴权缺失），消息仍用当前模型发出并在终端给出警告。不提交直接关页面不会改会话模型。收藏本身仍用 `/model` 里的 `ctrl+A` 管理。

**WSL 下的浏览器**：评审服务器绑 `0.0.0.0`，URL 用 WSL 的地址打印，因为 Windows 连不到 WSL 里只绑 loopback 的服务器。打开器优先用 Windows 侧启动器（`wslview`、`cmd.exe /c start`、`powershell Start-Process`），其它平台才回落到 `xdg-open`——这决定了是「打开你的浏览器」还是「在 WSL 里打开一个你看不见的浏览器」。

```text
/ask-spec 做导出功能     # 用一行主题进入规格评审
/ask-spec                # 空闲时：武装——下一条消息作为需求
/ask-spec                # 评审中：退出评审期
/ask-spec off            # 退出评审期（草稿留在原处）
/ask-spec open           # 重新打开评审页
/ask-spec --restore      # 恢复上次没做完的评审（会话掉了之后用）
```

spec 落在 `specs/<slug>.md`——与 `/ask-init` 放 spec 的地方相同，slug 取自主题或武装时那条
需求的第一行。没有 agent 框架时评审仍可用，
但 `record_change` 与 `/ask-uat` 不可用，直到 `/ask-init`；命令在评审开始时会说明。
UAT 页面开着时先退出：两个相位不叠在一起跑。

---

## 💬 talk — 给最近一条回复写批注

<a name="talk"></a>

`/ask-talk` 把 agent **最近一条正式回复**（当前回合最后一条 assistant 消息的正文，不含 thinking 与工具调用）用与 `/ask-spec` 相同的评审页打开：当文档读，任意段落写一条批注，底部输入一句话，按 **继续**。

不注册工具、不改工具集、不动权限、不进系统提示：不用它时零成本，且在 `/ask` 等相位期间都能用。

- **只发批注。** 消息是 `## Notes on your last reply`（每条批注 + 它引用的块，引用裁到 600 字符）加 `## Operator's message`；回复原文不重复，因为它本来就在模型上下文里。若中途 compact 把它挤掉了，才整篇附一次。
- **每个段落一条批注、无 verdict。** 对话里的批注就是「这段我想说这句」，点开可改；标题只做索引导航，不带批注。
- **没有版本、没有 diff、没有批准。** 这是快照不是待修订的文档；再跑一次等于刷新：同一条回复保留批注，换了回复就清空。
- **可以选择进入 spec 模式。** 输入框左侧的 **Spec 模式**开关开启后，「继续」会进入 `/ask-spec`，把批注与输入框内容作为 spec 需求；关闭时仍按普通回复发送。开关状态刷新后保留，换了回复则重置。若 spec 模式无法开启，批注仍会发送，并显示原因警告。
- **可以指定本次回复用的模型。** **继续** 左侧的模型按钮与 `/ask-spec` 里的相同（上面是非收藏的供应商分组列表，下面是上限 6 行、超出自滚的收藏区，长名称渐隐）：点选只改按钮，按「继续」时先把会话切到所选模型再发送；切换失败则用当前模型发送并给出警告。
- **标题就是会话标题，且每次都开窗。** 页面以当前会话命名（会话还没名字时用第一条 prompt），并行开发时几个窗口一眼分得清；每次 `/ask-talk` 都会重新打开窗口——同一条回复也一样，因为上一个标签页可能已经关了。
- **可以下载成 markdown。** 顶栏「下载」把这条回复写成 `ask-talk-YYYY-MM-DD-HHmm.md`：题头是会话标题、模型、回复时间与体量（字符 / 块 / 批注），然后是回复原文、每条批注紧跟在它批注的那段之后，最后是输入框里那段话（没写就不加）。题头标签跟随页面语言，回复原文永远不翻译。正在编辑还没保存的批注也会算进去——文件取的是此刻屏幕上的内容，所以那条批注即使最终没保存也只存在这份文件里；Continue 或用「关闭」之后依然能下载，因为文件是在浏览器里拼的。
- **继续只提交一次。** 保存批注与输入框、发一条消息、关掉端口；页面随后提示可以关闭（外部打开的标签页脚本关不掉）。
- **也可以不走继续直接关闭。** 顶栏右侧的「关闭」会先二次确认，再停止评审服务，不把批注、草稿或任何消息发给 agent。若 `/reload` 后服务已不可达，也会进入关闭终态。
- **agent 还在跑时拒绝。** 宿主在回合结束才落盘 assistant 消息，跑到一半打开只会静默显示**上一轮**。

```text
/ask-talk        # 打开（或刷新）最近一条回复的批注页
/ask-talk off    # 关掉
```

---

## ✅ uat — 验收台账与浏览器页面

<a name="uat"></a>

`/ask-uat` 只回答一个问题：**这一批交付的东西，哪些还没验过？**
它存在的原因是：agent 驱动的开发一周产出的行为变更，人根本记不住；
「回头再测」就是验收债变成返工的方式。

验收的单位是**行为**，不是提交。实施会话每轮用 `record_change` 写一条实施记录，
附一句「用户视角能做什么」；UAT 侧把多条记录聚成少数验收项——一条行为可能要十条记录，
一条记录也可能碰到多个行为。

**需要框架。** 项目缺少框架状态、`AGENTS.md`、记忆合同或 `.agents/implementations/` 时，
`/ask-uat` 直接拒绝；先跑 `/ask-init`。此时 `record_change` 也不可用。判定按特征而非字节：
你对这些文件的小改不会挡住页面。

```text
record_change（实施）→ /ask-uat（聚类）→ 浏览器（勾选）→ 台账
```

| 命令 | 做什么 |
| --- | --- |
| `/ask-uat` | 把有新行为句的待归类记录聚成验收项，然后打开页面 |
| `/ask-uat legacy` | 同上，并把没有行为句的旧记录也纳入一轮（聚类它们意味着逐个读文件） |
| `/ask-uat open` | 只重开页面，不走模型回合 |
| `/ask-uat summary` | 按本轮的项重写「本轮交付」清单（页面关着也能用） |
| `/ask-uat --clean` | 清掉所有未勾选（含重开 / 打回）的项与未归类记录，并清空「本轮交付」清单（先确认；已验收项保留） |
| `/ask-uat --lang cn\|en` | 切换页面语言；选择写进项目账本 |
| `/ask-uat off` | 关掉页面服务 |

**开始新一轮是显式动作。**`/ask-uat --clean` 把验收欠账退休掉，而不是藏起来：每个未勾选
（或已重开、已打回）的项写一条 `drop` 事件，未归类的记录合并写一条，再追加一条空的「本轮交付」清单。
执行前先弹确认，已验收项保留，清完照常打开页面。账本只追加，所以这些退休决定都留在流里可查。

**页面**顶部是验收进度（已验收 / 已打回 / 总数，以及还有多少记录未归类），下面按时间倒序列出未验收项与打回项：
每条 2–3 句摘要，可展开测试方案（步骤、边界、「这次不用测什么」），证据记录点一下就在底部抽屉里看原文。
勾选即写一条 `check` 事件；**Send back** 把它判为打回并展开整改备注——备注随输入增高，**打字期间不写盘**：在编辑器里点 **Send back**、**Hide note**（只存草稿不发送）、勾选通过、撤销打回或 `Close & exit` 时才写一次（光标不会再被保存响应晃走），关页仍然不会丢已写下的备注。
备注框本身就是 promptdown 编辑器：PD 语法高亮、Enter 续列表、Tab 缩进；72px 起步 / 180px 封顶 / 2000 字上限都没有变。

在编辑器里点 **Send back** 会保存备注并立刻把这一条作为独立工作单交给 agent，页面保持打开，可以继续验收后面的项。
主会话空闲时它会直接开一轮；正在运行时消息按 steering 排队。消息要求主 agent 把修复交给后台 `subagent`（不要 `async: false`，不要 `subagent_wait`），启动后结束回合；子代理完成并唤醒它后，再用 `record_change` 记录改动并把新证据挂回原打回项。`/ask-uat` 激活期间，阻塞等待与前台启动子代理会被拦下。
已打回项发送后显示 `Delivered` 徽标与「已交付给模型」；只存过草稿的显示草稿未交付状态，行内保留 **Send back** 按钮。底部改为显示主会话忙碌/空闲与已打回/已交付计数，不再有批量按钮。**Close & exit** 什么都不发，草稿留在账本里。
已验收项折叠在底部，展开可反选；右侧栏显示本批次、队列命令、最近验收与已退休记录。

**页面有两个 tab。**「验收清单」就是上面这些；「本轮交付」是最近一次聚类批次的
两列清单，一级是**模块短标题**（这轮碰到的模块/大面各一行；中文约 10 个汉字、最多 12 个，
只说哪个模块大致新增/修复/调整了什么），点开看这一模块的具体要点。
标题里不展开细节，具体改动都在二级 `details`；按模块合并、不按界面合并，列表长度跟随变更集，
不会一条记录一行。右上角 **Regenerate** 按当前项重写，不碰验收清单；页面关着时用
`/ask-uat summary` 做同一件事。

**整页双语。**顶栏的 `中文 / EN`（或 `/ask-uat --lang cn|en`）切换文案、日期与生成清单的语言；
选择是账本里的一条 `lang` 事件，所以重启不丢、同事拉下来也一样。切换不改已有标题与要点，
下一次生成才跟随新语言。验收项本身仍跟随项目语言——只有这份摘要是按你选的语言写的。

**它靠这几条站得住**：

- **只追加的台账，决定即时写入。** `.agents/uat/ledger.jsonl` 是事件流（`candidate`、`batch`、`item`、
  `link`、`check`、`uncheck`、`reject`、`unreject`、`send`、`amend`、`merge`、`drop`、`features`、`lang`），进 git，
  按事件 id 去重，两个进程同时追加也不丢事件。勾选当场落账；`Send back` 为当前这一条写入 `reject` 与 `send`，
  改过备注会清掉「已交付」标记，需重新发送。打回清掉勾选，勾选清掉打回。
- **更新的证据会重开验收项。** 「已验收」只对勾选当时的证据成立：挂上一条时间比勾选更新的记录，
  页面标 `reopened`；补挂更早的历史记录不会重开。
- **退休是一条正经出口。** `uat_item op="drop"` 可以给验收项 id、记录 id 列表，或两者都给——
  只给记录时直接退休，不必先建一个项。`record_change` 的 hint 以 `none:` 开头的记录根本不进队列
  （过滤在派生层，不写台账）。两者都会在页面的「已退休」里列出来，队列变短不等于记录丢了。
- **队列分两条车道。** `record_change` 写的记录带行为句，普通 `/ask-uat` 就能聚类；只有文件、
  没有行为句的旧记录留在 pending 但不进这一轮，因为聚类它们要逐个读文件——
  `/ask-uat legacy` 才显式纳入。两种情况下一轮都最多 12 个项、40 条记录。
- **台账只属于主仓。** 在 git worktree 里跑的会话，实施记录与事件都写主仓，验收历史不会被分裂。
- **目录本身就是兜底索引。** 手写的实施记录同样会出现在待验收列表；`record_change` 只是补上
  行为句与测试提示，不是闸门。
- **其他都不做。** 不编辑、不排序、不评论、不指派。聚类不合适就在对话里要求 agent
  调整（页面开着时 `uat_item` 可用：link / amend / merge / drop）。

**实施记录格式**（`record_change` 写的就是这个）：

```text
.agents/implementations/YYYY-MM-DD_HHMM_<slug>.md
# YYYY-MM-DDTHH:MM±HH:MM — 标题
```

旧记录（`YYYY-MM-DD_<slug>.md`、秒级首行）照样能读：读取端宽容，只有写入端严格。
新写的不合规记录由审计报 `W-REC-01`。

---

## 🗜️ compact — 独立压缩模型

<a name="compact"></a>

pi 的 `/compact` 与 auto-compact 默认**用当前会话模型**做上下文总结——主模型往往贵且慢,而压缩总结是典型的「便宜快模型就能干好」的任务。本功能配置一个独立模型接管**全部三种压缩触发**的总结:

| 触发 | 接管后 |
| --- | --- |
| 手动 `/compact [instructions]` | 压缩模型总结,自定义 focus 照常注入 |
| auto-compact 阈值触发 | 压缩模型总结 |
| context overflow 恢复 | 压缩模型总结,重试行为不变 |

**接管后与 pi 内建行为完全一致的部分**(逐字同步 pi 内建实现,复制自 0.87.1;除了此处采纳的两项 1.4.0 修正——摘要请求使用模型自身的输出上限而非 `reserveTokens` 的固定比例,以及 `/compact <instructions>` 也会进入 split-turn 前缀——之后 `compaction.js` 只在 1.7.0 变过一次,那是宿主侧的 token 估算;镜像的用量统计另外跟随 1.5.0 的 `cost.totalFromProvider` 与 1.7.0 的 `imageOutput` 合并规则;只换执行模型;对话序列化函数(`serializeConversation`)是直接从宿主导入的,因此跟随宿主行为 —— 例如 1.2.0 起不再把 assistant thinking 回填进摘要请求):

- **摘要格式** —— Goal / Progress / Key Decisions 结构化 checkpoint;已有摘要时用迭代更新版 prompt,信息延续不丢
- **切分行为** —— 保留最近 `keepRecentTokens` 的策略、`firstKeptEntryId` / `tokensBefore` 原样回传,不动
- **输出预算** —— 摘要请求使用模型自身的输出上限,与 1.4.0 起的内建一致(#9512:过去按 0.8×/0.5× `reserveTokens` 设上限,长思考会把摘要顶到 "generation hit the token cap" 而失败);`reserveTokens` 只决定何时开始压缩
- **文件清单尾部** —— `<read-files>` / `<modified-files>` 标签照常拼在摘要尾部,details 同形状维护
- **用量统计** —— 压缩模型的 token/cost 计入 session 统计
- **可取消** —— 压缩进行中 `Esc` 干净取消(信号透传到底层调用)

**配置**(`<agent-dir>/pi-toolkits-compact.json`,默认 `~/.pi/agent/`):

```json
{ "model": "google/gemini-2.5-flash" }
```

- `/compact-model` —— 查看/更换:`/model` 同款选择器(限高滚动 + 模糊搜索),**默认选中当前配置的模型**,回车即确认;换选即写入;取消则不变(清除配置:编辑 `pi-toolkits-compact.json` 把 `model` 置为 `null`)
- 未配置 = 功能未启用,全部走 pi 默认,零开销;footer 出现灰色 `compact` 状态 = 已配置

**无损回落**(本功能永远不会把压缩「做挂」):

| 情形 | 行为 |
| --- | --- |
| 未配置 | 直接回落 pi 默认压缩 |
| 配置的模型不可用(如从 models.json 删除) | warning 提示 + 回落 |
| 总结失败 / 摘要为空 / 命中 token 上限 | 提示 + 回落 pi 默认压缩 |
| 用户取消(`Esc`) | 干净取消,无错误刷屏 |

> **实现说明**:接管点是官方的 `session_before_compact` 扩展事件(三种触发都会先经过);返回压缩结果即完全接管,返回 `undefined` 即回落内建。auto-compact 路径绝不弹任何对话框(handler 内只 notify)。`/tree` 分支总结(`session_before_tree`)是另一个事件,本期不接管,留作后续迭代。

---

## 🚀 autostart — 会话启动自动化

<a name="autostart"></a>

多仓库项目的第一步:在项目内声明「开新会话时要自动执行的斜杠命令」,首批用例是 `/add-dir` 挂载兄弟仓库——新会话无需手动重放。

**配置**(`<项目根>/.pi/autostart.toml`,随项目进 git;`.pi/` 是 pi 的项目级配置惯例,先例 `.pi/mcp.json`):

```toml
version = 1

[command]
run = [
  "/add-dir ../shop-frontend",
  "/add-dir ../shop-api",
]
```

无文件 = 功能未启用,零开销、静默跳过。

**两个来源,按序执行,不做合并**:

| 来源 | 路径 | project trust |
| --- | --- | --- |
| 全局(操作者默认) | `<agent-dir>/autostart.toml`(默认 `~/.pi/agent/autostart.toml`) | 不需要 —— 文件属于操作者本人 |
| 项目 | `<项目根>/.pi/autostart.toml` | 需要 |

全局列表先执行,项目列表后执行,因此项目可以覆盖此前的设置(例如后面再执行一条不同参数的 `/ask-perm`)。只有希望所有项目都用同一套命令时才用全局文件;仍然建议以项目级配置为主。

**完全相同的命令行**若同时出现在两个来源,一次重放里只执行一次:重复项跳过,所以把全局的 `/ask-perm ...` 复制到项目里不会再跑一遍、也不会再提示一遍。不同的命令仍然各跑一次——这正是「项目覆盖全局」得以成立的原因。

**执行时机**:

| session_start reason | 是否重放 | 原因 |
| --- | --- | --- |
| `startup` / `new`,空会话 | ✅ | 新会话,按声明重放 |
| `startup`,但会话已有历史 | ❌ | 这是「进程启动即带着旧会话」(`pi -c` / `-r` / `--session` / `--fork`),其分支已携带重放本该重建的状态 |
| `fork`(进程内) | ✅ | 分支点可能早于配置出现 |
| `resume`(进程内 `/resume`) | ❌ | 恢复的分支已携带当时的挂载状态,重放反而会冲突 |
| `reload` | ❌ | 扩展重建,重放会重复副作用 |

> `startup` 这一行为什么要拆开:pi 对**每一次进程启动**都报 `startup`,包括「启动即打开旧会话」的情形;`resume` 只在进程内切换会话时发出,`pi -c` 永远不会报它。所以前两行的判定依据是**会话内容**(是否已有消息),不能只看 reason。

**安全门**(按序):

1. **project trust** —— 未信任目录不自动执行任何命令(warning 提示);配置解析失败同样不执行(error 提示)
2. **命令预校验** —— 只执行「扩展注册的命令」;未注册的命令名**跳过并警告**,绝不发给模型(sendUserMessage 对未处理的 `/x` 会当作普通消息发给 LLM,这是必须预校验的原因)

**关键约束:只支持扩展命令**。`/add-dir`(pi-add-dir)、`/cd`(pi-cd)等 `registerCommand` 注册的命令可以;内置命令(`/compact`、`/reload`、`/resume`…)在 TUI 层分发,扩展层触发不了;skill 命令(`/skill:name`)是展开机制而非执行机制。依赖的目标扩展(如 pi-add-dir)需要先安装。

> **实现说明**:执行用 `sendUserMessage(cmd, { expandPromptTemplates: true })` —— 该选项把 `/cmd args` 路由到命令分发而不是模型 prompt 路径(包装层默认 `false`;`_tryExecuteExtensionCommand` 在 1.2.0–1.6.1 全区间字节级一致,1.5.1 虽把 `sendUserMessage` 其余部分重构进 `_preparePrompt`,扩展命令分支仍是它最前面的早退路径,见 AGENTS.md 宿主兼容纪律)。预校验用 `pi.getCommands()`(只认 `source: "extension"`)。依赖 `smol-toml`(零依赖、~10KB、TOML 1.0)。

---

## 🧠 init — agent 记忆框架

<a name="init"></a>

`/ask-init` 给项目安装一套有明确立场的记忆结构,或者接管项目里已经存在的文档。
重点不是目录名,而是把三样混在一起必然腐烂的东西分开:

| 家庭 | 位置 | 回答什么 | 生命周期 |
| --- | --- | --- | --- |
| **计划** | `specs/`(`PLAN.md` + `<unit>.md`) | 要做什么、怎么验收 | 开工前写,结项时更新状态 |
| **记忆** | `.agents/memory/` | 已知什么、定过什么、为什么 | 长期;只追加、只压缩 |
| **证据** | `.agents/implementations/` | 改了什么、什么时候、证据在哪 | 一次写定,不再改写 |

只有「纯给 agent 看」的东西进隐藏目录 `.agents/`,所以仓库根仍然清爽:
`AGENTS.md`、`specs/`、`design/`、`docs/`、`legal/` 都留在外面可读可审。

**命令**:

| 命令 | 作用 |
| --- | --- |
| `/ask-init` | 首次：检测 → 出计划 → 确认 → 移动/脚手架/快照 → 派发；已安装：先刷新框架文字，再审计（不派模型） |
| `/ask-init plan [--deep]` | 只打印计划，不写任何盘（`--dry-run` 同义），含框架对等检查段 |
| `/ask-init check` | 审计已装的框架，含框架文字与模板的对等检查（只读；只在 `.agents/framework/reports/` 留下运行期报告） |
| `/ask-init roots` | 把 `pi-add-dir` 添加的目录同步进框架状态 |
| `/ask-init refresh [--adopt]` | 单独执行刷新（`/ask-init` 也会跑）：框架拥有文件 + `AGENTS.md` 里的工作流块；手工改过的文件一概不动。`--adopt` 在你核对过之后，把没有锚的旧文件认作框架拥有并接管 |
| `/ask-init --yes` | 跳过确认面板 |
| `/ask-init --lang zh\|en` | 框架生成文件的渲染语言（单次生效；默认按项目自身文档判定） |

**重复运行是安全的。** 已安装框架时，`/ask-init` 先对比项目里的框架文字与当前版本：
缺失或落后的框架拥有文件会刷新，手工改过的保持原状，然后跑审计。没有任何漂移时
会明确说「已是最新」，不修改框架文件——也不会派模型回合（审计仍写运行期报告）。升级包之后运行 `/ask-init`
（或 `/ask-init refresh`），工作流块变了再 `/reload`。

**ask 循环说的「已安装」**：`.agents/framework/state.toml`、`AGENTS.md`、
`.agents/memory/README.md`、`.agents/implementations/` 存在。内容是用户的——小改
不会让 `/ask-uat` 或 `record_change` 拒绝；需要框架的命令会把缺失项列出来。
mutating 运行（含 `refresh`、`roots`）在 `/ask`、规格评审或 UAT 页面开着时拒绝；
`check` 与 `plan` 仍可用。

旧工具写的项目没有模板锚。`/ask-init` 把这些文件报成 `I-FW-01` 并保持原状——它分不清
旧模板和你的手改。核对一份之后运行 `/ask-init refresh --adopt` 接管当前字节；之后的
refresh 就会正常更新它。

**机械那一半保证什么**:

1. **先快照再动** —— 本次可能写的每一条路径(包括所有会被改写的引用文件)都复制到
   `.agents/framework/snapshots/<stamp>/`,并带 sha256 清单与当时的 `git status`。
2. **只写仓内** —— 扩展代码绝不写 added root;在那里建 scope card 是普通工具调用,
   因此会经过权限闸门。
3. **不覆盖** —— 创建时已存在的文件跳过;移动时目标非空则拒绝,并转成人工任务。
4. **计数对账** —— 引用改写与检测用同一个「裸路径」判定,计划里的「N 处 / M 个文件」
   就是运行时报告的数字(并附逐文件清单)。
5. **不静默丢内容** —— 迁移的每个源章节在覆盖表里都有一行:命中、声明去向、或标记
   OPEN 并写理由;只要还有 OPEN,审计就不算通过。

正文那一半是一份带验收标准的工作单:填空入口、合并旧计划、把 `todos/` 收敛进 specs、
去重章节、登记预算债务、填覆盖表。模型用只在本轮激活的 `framework_audit` 工具自检收口。

**迁移既有项目**会把 `memory/`、`implementations/`、`prompts/` 移到 `.agents/` 下
(逐个 `git mv`),把 `memory/PLAN.md` 原样搬到 `specs/PLAN.md`,再改写路径引用,
前后计数都会报出来。`todos/` 退役:需求原文原样进对应单元的 spec。默认是**保守 pass**:
装框架、修机械漂移(墓碑、重复章节、附录顺序),超预算的 `AGENTS.md` 只登记成债务;
`--deep` 才允许结构性改写。

**审计码**（稳定，可跨次对比）：

- **路径** —— `E-PATH-01` 旧目录仍存在时的裸旧路径（移动会断）；`W-PATH-01` 旧目录已不存在时的同类引用。
- **结构与状态** —— `E-STATE-01` 记忆被 gitignore、`W-STATE-01` 记忆尚未提交、`E-STATE-02` 状态版本不符、`E-INDEX-01` 索引与实际文件不一致、`E-LINK-01` 内部链接失效、`E-CONTRACT-01` 缺记忆合同。
- **记忆卫生** —— `W-BUDGET-01/02` `AGENTS.md` / 记忆文件超预算、`W-DUP-01` 同一章节出现在两个文件、`W-ORDER-01` 附录之后又追加章节、`W-COV-01` 覆盖表仍有 OPEN、`W-META-01` `FUTURE.md` 条目缺触发条件、`W-EVID-01` `FINISHED.md` 条目缺证据、`W-PLAN-01` spec / 计划漂移、`W-OVERRIDE-01` `AGENTS.override.md` 顶替入口、`W-SCAFFOLD-01` 未填的 `TODO(ask-init)` 标记。
- **根与退役目录** —— `W-ROOT-01` 根下 agent-only 目录、`W-ROOT-02` 根下零字节文件、`W-ROOT-03` 登记的 root 缺失、`W-ROOT-04` scope card 过大、`W-TODO-01` 仍存在退役的 `todos/`。
- **框架文件** —— `W-FW-01` 受管文件被手工改过、`W-FW-02` 受管文件缺失或落后于当前模板、`W-FW-03` 工作流块缺失/落后/marker 不一致/手写无 marker、`W-FW-04` 必需框架文件缺失、`I-FW-01` 无模板锚（无法区分手工编辑与旧模板；核对是框架原文后跑 `refresh --adopt`）。
- **验收** —— `E-UAT-01` 台账行不可解析、`W-UAT-01` 项指向不存在的记录、`W-UAT-02` 候选等待过久、`W-UAT-03` 项超 30 天未勾、`W-REC-01` 近期记录首行/文件名不合规、`I-UAT-01` 验收台账未安装。
- **信息** —— `I-AGENTS-01` `.agents/skills` 存在、`I-INSTALL-01` 尚未安装框架。

**多仓库工作区**:记忆只住主仓。`pi-add-dir` 会把每个 added root 的 `AGENTS.md`
全文注入每次请求,所以根里的入口只能是 **scope card**(≤30 行:这里放什么、它的命令、
去主仓哪个记忆文件读),绝不能是规则的第二份副本。

装进项目的框架契约用英文(给模型读、也随 npm 发布);框架生成的文件按项目语言渲染。
本包不会指示模型用哪种语言写文件或回复。

> **跑完记得 `/reload`**,让新的 `AGENTS.md` 进入提示词。框架版本记在
> `.agents/framework/state.toml`;若项目的状态版本比当前工具新,则拒绝迁移。

## 🧷 keep — 并行任务的会话暂存

<a name="keep"></a>

**做什么。** `/keep-quit` 把「退出」和「这个任务还没做完」合成一次动作:走的时候顺手记下来,不用第二天再凭记忆翻会话。
`/keep-load` 只列这份待办。**载入不会把会话移出待办**——出列只有 `/keep-drop` 和列表里的 `ctrl+r` 两条路。

「已入账」和「已载入」故意分成两个维度:入账表示没做完,载入表示某个 pi 进程正开着它。后者是**记账不是锁**——
进程被硬杀会留下脏标记,所以已载入的行仍然可以选中、可以强行重载;那个进程真的没了之后,下一次读取会发现 pid 不在了,
自动补一条解锁记录。

状态是 `<agent-dir>/pi-toolkits-keep/keep.jsonl` 里的只追加事件流(`keep` / `drop` / `load` / `unload`),
列表是它的纯函数折叠,所以两个 pi 进程可以同时追加,不需要加锁。这里**不调用宿主的会话列表**(本项目 109 个会话要 576 ms,
整个 agent 目录 648 个要 9.8 s)——日常只读账本,只有 `rebuild` 会在恢复时读每个会话文件的尾部 16 KB。

| 命令 | 作用 |
| --- | --- |
| `/keep-quit [note]` | 标记当前会话未完成并退出;note 省略时依次回落到会话名、首条用户消息 |
| `/keep-load` | 打开待办:↑↓ 移动、enter 载入、`ctrl+r` 移出、esc 取消;已载入的行置灰但仍可选中 |
| `/keep-load <序号\|id>` | 按 1 起序号或会话 id 前缀直接载入 |
| `/keep-load --all` | 含其他项目,并多一列项目名 |
| `/keep-load rebuild` | 从会话文件里的面包屑重建账本(账本丢了之后的兜底) |
| `/keep-drop` | 把当前会话移出待办 |

下次交互式启动时,待办只占一行:`2 not loaded · /keep-load`。载入会话后,当初留下的那句备注会作为一条
**模型能看到、但不触发回合**的消息注入,所以 agent 一上来就知道上次停在哪。列表里永远不出现当前会话本身——
它的命令是 `/keep-quit` 和 `/keep-drop`。

**不是锁。** 两个进程仍然可以同时打开同一个会话文件;这里只记录发生过,不阻止。`pi -ne` 与 headless 运行不写 `load`,
在这里是不可见的。

## 🆕 whats-new — 升级后的版本变更提示

<a name="whats-new"></a>

**做什么。** 升级后第一次进入交互式 `pi` 时，展示「你上次运行的版本 → 刚装上的版本」之间每个版本的变更要点,**只展示一次**。版本号记在 `<agent-dir>/pi-toolkits-whats-new.json`,同一版本之后再怎么进入都不会再弹;全新安装也不弹(没有「上一个版本」可对比),降级不算升级。

变更内容来自随包发布的 `CHANGELOG.md`:`pnpm release` 会把 `## Unreleased` 改名成即将发布的版本号(`--skip-changelog` 可跳过这道闸),所以提示里的内容永远对得上真正发出去的那一版。启动提示是一个会话条目 —— 主题切换/invalidate 不会冲掉它,也不进模型上下文(不花 token)。启动提示最多展示 4 个版本、每个版本 6 条;全文始终在 `CHANGELOG.md` 里。不提供斜杠命令:插件只负责自动提示,不占宿主的全局命令命名空间。

**边界** —— 只覆盖交互式 TUI:print/JSON/RPC 模式没有可追加的 transcript,会把这次提示留给下一次交互式启动,而不是白白消耗掉。只有版本**升高**时才会提示;重装或降级什么都不记。若 `CHANGELOG.md` 没有当前版本的段落,提示仍会报告版本变化,并明确写「没有内置变更记录」,不会编造内容。

---

## 🛠️ 开发

<a name="development"></a>

**pnpm 是本仓库唯一受支持的包管理器** —— 本仓库内不得使用 `npm install` / `npm publish`。

```bash
pnpm install      # 安装依赖
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest(全部功能单元测试)

pnpm check:keybindings   # 用宿主自己的分发表审计本插件的按键
pnpm check:compat        # 用真实宿主实测声明的 pi 区间(与声明不符即判失败)
pnpm approval-report     # 汇总本地审批日志(答复分布、目标目录、候选规则)
```

### 项目结构

```text
src/
├── index.ts              # 入口:聚合各功能模块
├── lib/                  # 共享基础设施(工具集快照/恢复、
│                         # 组合 tool_call 策略的闸门总线、
│                         # 边界闸门会查询的自封闭工具登记表、
│                         # 滚动 JSONL 审批日志、
│                         # review 与 compact 共用的模型 key 解析)
└── features/             # 功能模块 —— 一个功能一个目录
    ├── ask/              # ask 模式:命令 + 状态机、bash 沙箱、
    │                     #           草稿空间(临时目录 + scratchpad 工具)、
    │                     #           系统提示词横幅、测试
    ├── autostart/        # 会话启动自动化:autostart.toml 解析、
    │                     #           命令预校验 + 重放、测试
    ├── compact/          # 独立压缩模型:session_before_compact 接管 +
    │                     #           /compact-model、配置存储、prompt、测试
    ├── favorites/        # 模型收藏:选择器与循环 patch、
    │                     #           持久化存储、测试
    ├── init/             # agent 记忆框架:检测/计划/应用/审计、
    │                     #           模板对等检查 + refresh、工作流 marker、
    │                     #           模板、测试
    ├── permission/       # 会话级边界权限:模式、面板、bash 拆解、
    │                     #           策略、会话授权、确认对话框、
    │                     #           审计 payload、测试
    ├── spec/             # 浏览器内规格评审:相位、块级 diff、
    │                     #           评审服务器、UI、测试
    ├── review/           # 第三方评审:指令触发、
    │                     #           评审模型配置存储、提示词、测试
    ├── stash/            # 提示词暂存:热键状态机 + 测试
    ├── uat/              # 验收台账:记录/台账、页面服务器、
    │                     #           record_change + uat_item、UI、测试
    └── whats-new/        # 升级后的版本变更提示:CHANGELOG 解析、
                          #           已见版本存储、启动提示、测试
```

**新增功能**:新建 `src/features/<name>/`,导出 `registerXxx(pi)`,在 `src/index.ts` 中调用;已有模块保持不变。每个功能自带 `*.test.ts`(vitest)——保持确定性(时钟/状态可注入,不写真实 agent-dir)。

**发布**(一条命令;上传由 CI 执行):

```bash
pnpm release patch   # 0.1.2 → 0.1.3
pnpm release minor   # 0.1.2 → 0.2.0   (patch 清零)
pnpm release major   # 0.1.2 → 1.0.0   (minor + patch 清零)
pnpm release patch --dry-run        # 预览,不做任何改动
pnpm release patch --prepare-only   # 准备到本地 tag,打印推送命令
pnpm release:github                 # 为当前版本创建/校验 GitHub Release(幂等)
pnpm release:github --audit         # 列出 npm 版本 vs GitHub Release vs 远端 tag
```

**发版 = 推 tag。** `pnpm release` 跑完门禁(`typecheck`、`test`、UI 检查)、把 `CHANGELOG.md` 的 `## Unreleased` 提升为即将发布的版本号(段落为空则中止,`--skip-changelog` 可跳过)、改版本、commit、打 `vX.Y.Z` tag、推分支和 tag,然后等 GitHub Actions 的 `publish` 工作流。该工作流用 **npm trusted publishing(OIDC)** 发布:不需要 npm token、不需要交互式 2FA,每个版本自动附 provenance。**workflow run 绿了就是发版成功的判据** —— 脚本之后不再去查 npm;registry 的传播与 provenance 点开包页面自己看。

`--prepare-only` 是「都准备好、发不发最后再说」的开关:停在 commit+tag 后,打印确切的推送命令。`--no-wait` 推完就返回;`--local` 是应急路径(本机用旧 token 发布)。工作流失败后重跑同一个 tag 即可(`gh workflow run publish.yml -f tag=vX.Y.Z`):已发布的版本会跳过,所以重跑是幂等的。

维护者一次性配置(交互式 2FA):`npm trust github @andares/pi-toolkits --repo andares/pi-toolkits --file publish.yml --env npm --allow-publish`。GitHub Release 仍是 best-effort(需要 `GITHUB_TOKEN`);`pnpm release:github` 可以不动 npm 补建。

---

## 🤝 贡献

<a name="contributing"></a>

欢迎提交 PR 与 issue。几条约定:

- **只用 pnpm** —— 不得 `npm install` / `npm publish`;用 `pnpm add` / `pnpm publish`
- **功能模块模式** —— 一个功能一个目录(`src/features/<name>/`),导出 `registerXxx(pi)`,在 `src/index.ts` 注册;共享基础设施放 `src/lib/`
- **测试** —— 每个功能自带 vitest 用例;保持确定性(时钟/状态可注入),不写真实 agent dir
- **内建 patch**(favorites)必须保持**版本守卫 + 幂等** —— 打 patch 前先确认目标原型成员存在,防止重复应用,失败时用 `console.warn` 降级而不是把扩展搞挂
- **内建提示词同步**(compact) —— `src/features/compact/prompt.ts` 里的总结 prompt 逐字抄自 pi 内建压缩;升级 pi 依赖时 diff `dist/core/compaction/compaction.js`(及 `utils.js`),同步字符串与组装辅助函数,保持接管输出与内建字节级一致
- **键位** —— 定新快捷键前先查 pi 默认键位 + 保留键、终端控制字符、OS/终端模拟器占用;跨平台安全优先选 `ctrl+alt+<字母>`。**不得只验证「主屏下我这台机器能用」**:自 pi 1.0 起默认 `fullscreen`,alt-screen 层在对话框看到按键**之前**就消费 `tui.altScreen.*`,且 Windows/WSL 上多个绑定与 Linux 默认值不同。用 `pnpm check:keybindings [候选键...]` 核查(pi 升级后跑 `pnpm check:keybindings --all`),它用宿主自己的 `matchesKey` 探测已安装宿主的**已解析**键位表。**宿主表空闲 ≠ 机器层空闲**:Windows Terminal 默认占 `ctrl+v`(粘贴)与 `ctrl+shift+f`(查找),第三方 Windows 工具常绑 `ctrl+alt+<字母>`(截图工具占过 `ctrl+alt+f`)——定键后必须在真机试按,确认按键真的到得了应用。
- **宿主兼容** —— peer 区间是实测结论而非愿望:`pi >= <floor>`,无上界;下限是仍能通过完整门禁的最老版本,下限到「已验证的最新版本」之间的每一个已发布版本都实测过。宿主依赖只在 `pnpm check:compat` 全绿时一起升——它用真实宿主重测声明区间,声明与实测不一致会直接判失败。详见 AGENTS.md「pi 宿主兼容」;升级中发现的键位冲突**上报崔总决策**,不得顺手换键。
- **质量门禁** —— 提交前必须通过 `pnpm typecheck && pnpm test`

---

## 📄 许可

<a name="license"></a>

MIT © 2026 Andares Cui. 见 [LICENSE](LICENSE)。
