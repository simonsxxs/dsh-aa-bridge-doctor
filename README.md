# dsh-aa-bridge-doctor

**AA Bridge Doctor（桥接医生）** — 一个 [DeepSeek Harness](https://www.deepseek.com) 插件：检测并恢复 **Agents Anywhere 桥接的"持续离线"故障**（Connector 进程活着但连接永久卡死，手机端一直显示设备离线，只能重启电脑上的进程才能恢复）。

* A DeepSeek Harness plugin that detects and auto-recovers the Agents Anywhere bridge "persistent offline" wedge — the Connector process is alive but its connection is permanently stuck, so your phone shows the device offline until someone restarts the process by hand.

## 它解决什么问题 / What it fixes

已确认的上游问题：

- [Agents-Anywhere#381](https://github.com/anywhere-labs/Agents-Anywhere/issues/381) — 认证请求陷入 60~120s **空超时死循环**，设备永久离线，只能重启恢复
- [dsh-desktop#1334](https://github.com/anywhere-labs/dsh-desktop/issues/1334) — Connector 进程**静默退出后无人拉起**，掉线数小时无人知晓
- [#501](https://github.com/anywhere-labs/Agents-Anywhere/issues/501) — DSH Runtime 永久卡在「正在同步 DSH 会话…」

共同形态（与内部故障类无关）：**进程存活 + 连续鉴权失败 + 设备离线**。官方重连机制只会用同一个（可能已坏死的）HTTP 客户端原样重试，永不重建——所以"每 3 秒重试"退化为"每 63~120 秒撞同一堵墙"。

## 工作原理 / How it works

每 `pollSeconds` 秒执行一次只读检查（三源信号）：

1. **进程信号**：读取 `~/.agents-anywhere/connector-runtime.json` 中的 pid，验证进程存活
2. **日志信号**：扫描 `~/.agents-anywhere/logs/runtime-*.jsonl`，分别统计窗口内域名解析失败和其他认证请求失败
3. （需开启 `checkDeviceApi`）**云端信号**：设备离线交叉验证（连续离线 → 提醒路由/代理问题）+ DSH Runtime 卡「正在同步」检测（#501）

| 判定 | 条件 | 默认动作 |
|---|---|---|
| `exited` | 记录存在但进程死亡。**退出码甄别（v0.3.3）**：exit=143（面板停止/SIGTERM）任何年龄段都不自动拉起；exit=0（stdin 关闭受控退出——DSH 退出时宿主关闭管道的形态）新鲜时等待、超过 `cleanExitStaleMinutes`（默认 30 分钟）仍无人处理即自动拉起；异常退出码经 10 分钟陈旧窗口后自动拉起（#1334 形态）；无退出记录视为未知死亡、立即允许拉起。退出后若有新实例启动过（running 事件），旧记录不再生效。实例启动前 60 秒为宽限期（避免与官方插件开机自启竞争） | 通知（状态变化立即、持续异常每 30 分钟一次）；`autoRestartExited` 开启且通过上述甄别时**自动重新拉起**（无租约冲突，安全） |
| `wedged` | 进程存活且窗口内鉴权失败 ≥ `failureThreshold` | 通知（去重同上）；`autoRestartWedged` 开启时**自动重启 Connector**（身份校验→预检→SIGTERM→存活验证） |
| `dns-failure` | 进程存活且窗口内域名解析失败 ≥ `failureThreshold` | 提示检查网络、DNS 和代理，由 Connector 自行重连 |
| `stuck-syncing` | （需 `checkDeviceApi`）DSH Runtime 卡「正在同步 DSH 会话…」≥ 15 分钟 | 通知恢复指引：设备页对 DeepSeek Harness 重新「一键配置」（#501 形态） |
| `healthy` / `not-installed` | 其余 | 不动作 |

护栏：冷却时间（`cooldownMinutes`）、每日上限（`maxRestartsPerDay`）、所有动作写入 `~/.agents-anywhere/bridge-doctor/bridge-doctor.log`。

拉起方式：优先复用 **DSH NEXT 内置的 uv**（`app.asar.unpacked/@dataiku/uv`）直接构造 argv（空格路径安全），兜底 PATH 上的 `uv`。终止前先做 PID 身份校验（无法确认即放弃——Fail Closed）与启动条件预检；拉起后做存活验证（8 秒窗口）。**v0.3.3：拉起的进程持有 stdin 管道**——Connector 以「stdin EOF」为退出信号（`serve_host → wait_for_stdin_eof`），旧版 `stdio:'ignore'` 会让它秒退（拉起即死，被 exit=0 策略掩盖）；现管道随本插件进程存活，DSH 退出时 Connector 收到 EOF 干净退出，与官方插件生命周期一致。**v0.3.4：拉起后还会经本地 MeshCall（meshcall@0.3.0，与官方插件同版本）调 `aa.local.v2.Control.start` 真正起桥**——rpc 模式的 Connector 只是本地控制壳，缺这一步桥接永远不会建立；就绪行协议校验对齐官方 parseReadyLine，任何一步失败即回收壳进程。进程存活信号优先读运行记录的 `runtime.pid`，v2 记录（无 pid 字段）回退到本会话拉起的 pid。

## 安装与复用 / Install

> 需要：已安装 DeepSeek Harness（社区 DSH NEXT 2.0.x 或官方 0.2.1+）且已安装 `@agents-anywhere/dsh-bridge-next` 并登录。

本插件随 DSH profile 在后台运行，同一 profile 内的会话共用一份桥接监测。可将本地项目作为组合包安装到其他兼容的 DSH profile。

### 从预编译包安装

在 DSH 的 **插件 → 添加插件** 中，输入收到的 `dsh-aa-bridge-doctor-0.3.6.tgz` 的绝对路径，安装并启用。若正在使用旧版，可先在插件页移除旧版 Bridge Doctor，再装新版。随后在远程控制面板确认 Connector 运行中。

### 从本地源码安装

1. 在插件项目目录运行 `npm ci` 和 `npm run check`，生成 `lib/` 并运行测试。
2. 在目标 DSH 实例打开 **插件 → 添加插件**，输入插件项目的绝对路径。安装后启用组合包。
3. 按界面提示重启 DSH，在 `~/.agents-anywhere/bridge-doctor/bridge-doctor.log` 查看启动记录，并在远程控制面板核对 Connector 状态。

组合包的 `cordis.patch.yml` 已声明 Bridge Doctor。各 profile 可在插件配置中调整该条目。

### 使用 npm 包

修正版发布到 npm 后，可在添加插件时输入 `dsh-aa-bridge-doctor`。使用命令行的 Web 实例可以运行 `dsh plugin --profile web add dsh-aa-bridge-doctor`。

> 注：本插件为 host-only（无 `dsh.client` 客户端半区），不依赖 `@deepseek-ai/dsh-client-ui-slots`，因此不存在 [#570](https://github.com/anywhere-labs/Agents-Anywhere/issues/570) 那类"官方桌面端装入后打不开"的兼容风险。

## 配置 / Configuration（DSH 设置页）

| 配置 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关 |
| `uvPath` | `''` | 自定义 uv 路径（必须是可执行文件；留空自动发现） |
| `autoRestartExited` | `true` | 进程退出后自动重新拉起 |
| `autoRestartWedged` | `false` | 卡死时自动重启 Connector（默认仅提醒） |
| `cleanExitStaleMinutes` | `30` | exit=0（stdin 关闭受控退出）陈旧窗口（分钟）：超过后无人处理即自动拉起；exit=143（面板停止）永不自动拉起 |
| `failureThreshold` / `windowMinutes` | `4` / `10` | 失败签名（依据 #381 实测 60~120s 节奏反推；旧 5/5 对 120s 节奏漏检） |
| `logSilenceMinutes` | 旧版兼容项 | 日志静默时间仅供诊断 |
| `cooldownMinutes` / `maxRestartsPerDay` | `60` / `6` | 自动恢复冷却 / 每日上限（失败的恢复尝试同样消耗配额） |
| `pollSeconds` | `30` | 检查间隔 |
| `checkDeviceApi` | `false` | 联网核对设备状态（读取本机 `account.json` 的 token，仅查询、不落日志） |


## 平台支持 / Platform

| 平台 | 状态 | 说明 |
|---|---|---|
| macOS Apple Silicon | ✅ 已验证 | DSH NEXT 2.0.21-next、内置 AA 桥接 2.1 系列，检测及恢复流程已验证 |
| macOS Intel | 待实机复核 | 与 Apple Silicon 共用 macOS 进程检测和通知逻辑 |
| Linux | ⚠️ 尽力支持 | 检测与恢复可用；通知走 `notify-send`（未装则静默）；uv 发现链有 PATH 兜底但未实测 |
| Windows | ❌ 未测 | 代码路径存在（PowerShell 弹窗通知、进程操作），无实机验证，欢迎反馈 |

## 隐私 / Privacy

- 所有检测在**本机完成**；日志内容、会话数据永不离开电脑
- 唯一的网络访问是可选的 `checkDeviceApi`（只读查询设备在线状态），凭据只从本机文件读取、只用于该查询、永不写入日志
- 自动恢复动作与本机文件全部记录在 `~/.agents-anywhere/bridge-doctor/`

## 开发 / Development

```bash
npm ci
npm run check   # typecheck + build + 全量单元测试
```

使用 Node.js 22.19+ 的 22.x 系列，或 Node.js 24 及以上版本构建。

## 镜像 / Mirror

Gitee 同步仓库：[gitee.com/simonsxx/dsh-aa-bridge-doctor](https://gitee.com/simonsxx/dsh-aa-bridge-doctor)（国内访问更快的只读镜像，以 GitHub 为准）

背景与技术分析见 [桥接故障根因报告](https://github.com/simonsxxs/dsh-aa-bridge-doctor/blob/main/docs/ROOT_CAUSE.md)。

## License

MIT © simon (https://simonsxx.com)

## 作者

- **作者**：simon，一个不懂代码的AI极客
- **微信交流群**：simonsxxs
- **个人网站**：https://simonsxx.com
- **AI 聚合平台**：https://aiapio.com
- **GitHub**：https://github.com/simonsxxs
- **Gitee**：https://gitee.com/simonsxx
