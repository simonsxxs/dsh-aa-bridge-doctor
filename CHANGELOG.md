# Changelog

## 0.3.6 (2026-11-30)

- 修正空闲 Connector 仍正常发心跳时触发卡死通知的问题。故障检测使用进程退出和窗口内的鉴权失败，日志时间保留用于诊断。需要监测云端离线时，可启用现有的 `checkDeviceApi`。
- 单列认证请求期间的域名解析失败。达到现有失败阈值时提示检查网络、DNS 和代理，由 Connector 自行重试。
- Connector 在就绪前退出时，由恢复流程处理失败。只有控制面明确返回运行中，才报告自动恢复成功。
- 补齐独立安装所需的 Schema 校验依赖和 npm 锁文件，更新压缩包安装说明和公开署名。恢复测试覆盖就绪信号、控制面启动与状态复核。

## 0.3.5 (2026-11-30)

0.3.4 端到端验证挖出第三个叠加根因（环境层）：`Control.start` 成功后 runtime **82 毫秒即死**，`getState().lastError = "Invalid port: ':1]'"`。

- **根因**：本机 `no_proxy`/`NO_PROXY` 含**方括号 IPv6 条目 `[::1]`**，httpx 0.28.1 环境代理解析在 Client 构造时即抛 `InvalidURL`（实测：单条 `[::1]` 即崩；不带括号的 `::1` 则 OK）——Connector `_new_http_client` 的 `trust_env=True` 首行就中招。任何带这类条目的用户都会复现，与插件无关但插件能兜住
- **净化（spawn 层）**：新增 `sanitizeNoProxyEnv`——子进程 env 中的 no_proxy 剔除方括号条目并去重，**代理变量本身原样保留**（用户走本地代理出网是刚需，绝不清空）
- **复核（控制面层）**：`Control.start` 返回 ok 只代表命令被接受；start 后等 5 秒用 `getState` 复核 `running=true` 才算恢复成功，失败即回收壳进程并把 `lastError` 带进恢复结果——半死状态比明确失败更误导，0.3.4 的「恢复正常」误报正是被失败日志的"新鲜度"骗过
- 测试 83 项全绿（新增净化 4 场景）

## 0.3.4 (2026-11-30)

0.3.3 同日续作——真机端到端验证发现「拉起的 Connector 只是壳」：进程存活、本地 router 监听，但**无 TCP 连接、无心跳写入**，手机端依旧离线。根因：`anywhere-cli rpc` 模式的 Connector 只是本地控制壳，真正的桥接由控制面触发（官方插件 spawn 后还会等 `connector.ready` → 连本地 Router → 调 `aa.local.v2.Control.restart`，等价面板「启动 Connector」）；0.3.3 及以前只做了 spawn 这一半。

- **Layer-2 起桥（本版核心）**：拉起 → 捕获 stdout `connector.ready` 行（协议校验对齐官方 parseReadyLine）→ 经本地 Router/Mesh（**meshcall@0.3.0**，与官方插件同版本，协议与内置 Connector 兼容）调 `aa.local.v2.Control.start`（幂等：runtime 已在跑则直接返回状态）→ 成功才算恢复。任何一步失败即回收壳进程——半死状态比明确失败更误导
- **v2 运行记录盲区**：本机 `connector-runtime.json` 已升级为 v2 格式（无 `runtime.pid` 字段），旧判定逻辑会永久误判 `exited` → 冷却一过就重复拉起重复实例。现回退到本会话内本 Doctor 拉起的 pid（仅会话内存，防 pid 复用误判）；官方插件拉起时记录带 pid 的老路径不受影响
- 测试 79 项全绿（新增就绪行协议校验 4 场景 + ready 捕获 2 场景）

## 0.3.3 (2026-11-30)

2026-11-30 早高峰事故修复：DSH 重启后官方 AA 插件未自启 Connector，且本插件因「exit=0 永不拉起」策略只能每 30 秒发一条通知干喊，通知中心被灌满，手机离线直到人工干预。排查中挖出两个叠加缺陷与一个被掩盖的核心 bug：

- **拉起即死（核心修复）**：`spawnDetached` 旧用 `stdio:'ignore'`（stdin=/dev/null），而 Connector 以「stdin EOF」为退出信号（`serve_host → wait_for_stdin_eof`）——自动拉起的 Connector 打印 ready 后立刻 exit 0，"拉起"从未真正成功，此前被 exit=0 永不拉起策略掩盖。现改为 `['pipe','ignore','ignore']` 并持有 stdin 管道（不写不关、引用登记防 GC、子进程退出自动清理）：插件进程存活期间 Connector 常驻，DSH 退出时管道关闭 → Connector 收到 EOF 干净退出，与官方插件生命周期一致。回归测试：`cat` 子进程 1.5s 后仍存活
- **exit=0 陈旧窗口**：exit=0 是「stdin 关闭受控退出」（DSH 退出形态），不是面板停止签名。新鲜时等待，超过 `cleanExitStaleMinutes`（新配置项，默认 30 分钟）无人处理即自动拉起——本次事故的直接解药。exit=143（面板停止/SIGTERM）保持任何年龄段永不拉起（尊重显式人工操作）
- **启动宽限期**：实例启动前 60 秒不对 exited 自动拉起，避免与官方插件开机自启竞争造成双实例
- **通知/日志去重**：新增 `shouldSurfaceAbnormal`——状态变化立即呈现，持续同一异常每 30 分钟提醒一次。修复 wedged/exited 每轮轮询（30s）无条件写日志+发通知的刷屏

测试 73 项单测全绿（新增去重 6 场景 + stdin 持有 2 场景 + exit=0 窗口 3 场景）。

## 0.3.2 (2026-11-09)

社区审核（awesome-dsh-plugin #12877，判据 A）修复——从条目 URL 直接安装现在可用：

- `lib/` 构建产物入库（不再被 .gitignore 忽略）：git 安装即含入口文件，无需构建
- 新增 `prepare` 脚本（`npm run build`）：即便产物缺失也会在安装时用 tsc 重建（devDeps 已含 typescript）
- 双保险路径：入库产物（零构建安装）+ prepare（自愈构建）

## 0.3.1 (2026-11-08)

第五轮评审（自审复核）收尾：

- **身份锚点补全**：comm 因子新增第三锚点——本机 connector-source 目录内（`uv run` 在项目目录建 `.venv`，DSH Desktop 内置 connector 形态的 venv 解释器位于此，而非全局 `~/.agents-anywhere` 树）。前缀伪造（`<sourceDir>-2/…`）被拒，已有测试
- **冒烟闭环**：每个场景独立的调用记录路径；② 断言记录次数增量与 relaunch 调用内容、③ 断言本夹具记录 ≥1——"假 uv 被调用"从口头声明变为数据断言
- 清理 ③ 中空等的旧 marker 逻辑（无功能影响）

## 0.3.0 (2026-11-07)

codex CLI 两轮评审驱动的安全强化版本（上轮 3 P0 + 本轮身份伪造/补充组穿透全部修复）：

- **身份判定绑定本机安装（四轮评审迭代至锚定级）**：第一因子要求 --config 下一 token 逐字符等于本机 connector.json 路径、--directory 精确等于本机 connector-source 路径、anywhere-cli 接受裸名与 `/anywhere-cli` 后缀；第二因子 comm 必须等于本 Doctor 发现的 uv 二进制或位于 `~/.agents-anywhere/` 树内（venv python 所在地）——系统 python3 携带完整真实参数的伪造样例也被拒（评审四轮穿透关闭）
- **Fail Closed 全链路**：三处身份校验（首查/终止前复核/SIGKILL 前闸）均为双因子，任一无法验证即不自动终止
- **spawnDetached 挂 error 监听**：异步启动失败（ENOENT 等）不再可能崩溃宿主，由 8 秒存活验证兜底检出
- **恢复验证**：终止前预检启动条件（uv 必须是当前用户可执行文件，含补充组判定）；拉起后 8 秒存活验证，"拉起即成功"改为"验证后才算恢复"
- **退出码甄别**：exit=0/143（主动/受控停止）任何年龄段都不自动拉起；异常退出码经 10 分钟陈旧窗口后拉起；退出后若出现过 running 事件，旧记录不再屏蔽
- **限流内存化**：状态构造时加载一次、内存为准、落盘 best-effort——状态文件写失败不再使冷却/配额失效；失败的恢复尝试同样消耗配额
- **logscan 逐条解析 + 毫秒比较**：一行数组多条记录正确计数；混合时区（+08:00/Z）比较不再误判
- **多平台通知**：macOS osascript / Linux notify-send / Windows PowerShell（best-effort）；README 平台矩阵如实标注
- 测试 57 项单测 + 冒烟 5 场景（含身份拒绝、启动即死拦截）

## 0.2.0 (2026-11-07)

外部评审（Kimi）驱动的修复版本——三个硬伤全部修复：

- **检测参数修正**：`windowMinutes` 5→10、`failureThreshold` 5→4。旧默认对 #381 实测的 60~120s 失败节奏（5 分钟窗口仅 2~5 次）会漏检——即对两个上游 issue 的标志性场景沉默。新默认经数学验证同时覆盖 63s 与 120s 两种节奏，并附回归守护测试
- **日志静默检测（新信号）**：进程存活但 AA 统一日志 ≥ `logSilenceMinutes`（默认 15 分钟）无任何写入 → 判定 wedged（事件循环挂死变体）。健康状态下该日志持续有写入（心跳帧 + 30s 同步 INFO），已实证
- **云端交叉验证真正接线**：`checkDeviceApi` 开启时，本机 healthy 但云端设备连续离线 ≥3 次检查 → 提醒"疑似路由/代理问题"（带 10 分钟冷却，不自动重启——该形态重启无益）
- **多平台通知**：macOS osascript / Linux notify-send / Windows PowerShell 弹窗（best-effort）
- **healthy 日志降噪**：状态变化才写 + 每小时一条心跳（旧版每 30 秒一行，一天 2880 行）
- **文档**：平台支持矩阵（macOS 一等/Linux 尽力/Windows 未测）、ROOT_CAUSE.md 增加实现与设计稿差异注记、README 双语同步

## 0.1.0 (2026-11-07)

首次发布。

- 检测：Connector 进程存活 + AA 统一日志鉴权失败签名（窗口计数）+（可选）云端设备/Runtime 状态
  - `exited`：进程退出无人拉起（dsh-desktop#1334）→ 默认自动重新拉起
  - `wedged`：进程存活但连续鉴权失败（#381 空超时死循环形态）→ 默认仅提醒，可开自动重启
  - `stuck-syncing`：DSH Runtime 卡「正在同步 DSH 会话…」（#501 形态，需开启 `checkDeviceApi`）→ 提醒恢复指引
- 恢复：SIGTERM → 等待退出 →（必要时 SIGKILL）→ 重新拉起；主路径为内置 uv 直接构造 argv（空格路径安全），兜底 PATH uv / ps 命令行（校验可执行文件存在）
- 护栏：冷却时间、每日上限、全动作日志（`~/.agents-anywhere/bridge-doctor/`）
- 兼容性：host-only（无客户端半区），不依赖 `@deepseek-ai/dsh-client-ui-slots`（规避 #570）
- 构建：纯 tsc，无原生打包依赖，Node ≥ 22.19
