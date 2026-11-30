# dsh-aa-bridge-doctor (English)

**AA Bridge Doctor** — a [DeepSeek Harness](https://www.deepseek.com) plugin that detects and auto-recovers the **Agents Anywhere bridge "persistent offline" wedge**: the Connector process is alive but its connection is permanently stuck, so your phone shows the device offline until someone restarts the process by hand.

> 中文文档见 [README.md](./README.md)（含完整根因分析链接与配置说明）。

## The problem

Confirmed upstream issues:

- [Agents-Anywhere#381](https://github.com/anywhere-labs/Agents-Anywhere/issues/381) — auth requests enter a **60–120s empty-timeout retry loop**, device offline permanently until restart
- [dsh-desktop#1334](https://github.com/anywhere-labs/dsh-desktop/issues/1334) — the Connector process **silently exits and nothing respawns it**
- [#501](https://github.com/anywhere-labs/Agents-Anywhere/issues/501) — DSH Runtime stuck at "Syncing DSH sessions…" forever

The common shape (regardless of the internal failure class): **process alive + repeated auth failures + device offline**. The built-in reconnect reuses the same (possibly wedged) HTTP client forever — it never rebuilds, so "retry every 3s" becomes "hit the same wall every 63–120s" until a human intervenes. Triggers include proxy/node switching, sleep/wake, and Wi-Fi changes — i.e., almost every laptop user.

## What this plugin does

A read-only watcher runs every `pollSeconds` and combines three signals:

1. **Process**: pid from `~/.agents-anywhere/connector-runtime.json`, liveness-checked
2. **Logs**: separate counts for DNS lookup failures and other authentication request failures from `~/.agents-anywhere/logs/runtime-*.jsonl`
3. *(optional)* **Cloud**: device/runtime status from the AA server API (`checkDeviceApi`)

| Verdict | Condition | Default action |
|---|---|---|
| `exited` | record exists, process dead. **Exit-code triage (v0.3.3)**: exit=143 (panel stop / SIGTERM) never auto-relaunches at any age; exit=0 (stdin-EOF controlled exit — the shape produced when DSH quits and the host closes the pipe) waits fresh, then auto-relaunches after `cleanExitStaleMinutes` (default 30) if nobody handled it; abnormal exit codes auto-relaunch after a 10-minute stale window (dsh-desktop#1334); no exit record = unknown death, relaunch allowed immediately. A newer `[process] running` event invalidates the old exit record. First 60s after plugin start is a grace period (avoids racing the official plugin's own boot-time autostart) | notify (immediately on state change, then every 30 min while it persists); auto-relaunch when `autoRestartExited` and triage passes |
| `wedged` | process alive and authentication failures within the configured window ≥ `failureThreshold` | notify (same dedup); auto-restart when `autoRestartWedged` (identity check → preflight → SIGTERM → liveness verification) |
| `dns-failure` | process alive and DNS lookup failures within the configured window ≥ `failureThreshold` | prompt the user to check network, DNS, and proxy settings while the Connector retries |
| `stuck-syncing` | (needs `checkDeviceApi`) DSH Runtime stuck at "Syncing DSH sessions…" ≥ 15 min | notify with recovery guidance (#501 shape) |
| `healthy` / `not-installed` | otherwise | no action |

Guardrails: cooldown between heals, per-day cap, PID-reuse protection (never kills a process whose command line isn't the Connector), full action log at `~/.agents-anywhere/bridge-doctor/`.

Relaunch path: prefers the **uv bundled with DSH NEXT** (`app.asar.unpacked/@dataiku/uv`), falls back to `PATH`, constructs argv directly (spaces-safe). Before terminating, the doctor verifies the PID identity (fail-closed: unverifiable means no kill) and pre-flights the launch prerequisites; after launch it verifies the new process survives an 8-second window. **v0.3.3: the relaunched process keeps its stdin pipe open** — the Connector treats "stdin EOF" as its exit signal (`serve_host → wait_for_stdin_eof`); the old `stdio:'ignore'` made it exit right after ready (spawn-then-die, previously masked by the exit=0 policy). The pipe now lives with this plugin's process, so when DSH quits the Connector sees EOF and exits cleanly — matching the official plugin's lifecycle. **v0.3.4: after launch the doctor also starts the actual bridge via local MeshCall (`meshcall@0.3.0`, same version as the official plugin) calling `aa.local.v2.Control.start`** — in rpc mode the Connector is only a local control shell; without this step the bridge is never established. The ready line is validated against the official parseReadyLine rules; any failed step reaps the shell process. Process-liveness reads `runtime.pid` from the run record first, falling back to the pid this session launched when the record is v2 (no pid field).

## Install

Requires DeepSeek Harness + `@agents-anywhere/dsh-bridge-next` (logged in).

In DSH, open **Plugins → Add plugin** and enter the absolute path to the prebuilt `dsh-aa-bridge-doctor-0.3.6.tgz`. For a source install, run `npm ci` and `npm run check`, then enter the project directory instead. Enable the bundle, follow the DSH restart prompt, and check that Connector is running.

Once the revised package is published to npm, use its name `dsh-aa-bridge-doctor` in the same dialog or run `dsh plugin --profile web add dsh-aa-bridge-doctor` for a CLI-managed Web instance.

## Configuration (DSH settings page)

| Key | Default | Meaning |
|---|---|---|
| `enabled` | `true` | master switch |
| `uvPath` | `''` | custom uv path (must be an executable file; empty = auto-discover) |
| `autoRestartExited` | `true` | auto-relaunch after process exit (guarded) |
| `autoRestartWedged` | `false` | auto-restart on wedge (default notify-only) |
| `cleanExitStaleMinutes` | `30` | stale window (minutes) for exit=0 (stdin-EOF controlled exit): auto-relaunch after it if unhandled; exit=143 (panel stop) never auto-relaunches |
| `failureThreshold` / `windowMinutes` | `4` / `10` | wedge signature (derived from the #381 60–120s cadence; the old 5/5 missed it) |
| `cooldownMinutes` / `maxRestartsPerDay` | `60` / `6` | anti-flapping |
| `logSilenceMinutes` | legacy configuration | Log timestamps are used for diagnostics |
| `pollSeconds` | `30` | check interval |
| `checkDeviceApi` | `false` | cloud cross-check incl. #501 detection |


## Platform support

| Platform | Status | Notes |
|---|---|---|
| macOS (Apple Silicon / Intel) | ✅ First-class | All features tested (detect/notify/heal/guardrails) |
| Linux | ⚠️ Best-effort | Detection & healing work; notifications via `notify-send` (silent if absent); uv discovery falls back to PATH, untested |
| Windows | ❌ Untested | Code paths exist (PowerShell toast, process ops); no real-machine verification — feedback welcome |

## Privacy

Everything runs locally. The only network access is the optional `checkDeviceApi` read-only status query; credentials are read from your local `account.json`, used solely for that query, and never logged.

## Development

```bash
npm install
npm run check   # typecheck + build + full unit suite
npx tsx scripts/smoke-apply.mjs   # lifecycle integration smoke (tmp fixtures)
npx tsx scripts/smoke-heal.mjs    # hermetic kill→relaunch mechanics smoke
```

Pure-tsc build, no native bundler, Node ≥ 22.19.

## Mirror

Gitee mirror: [gitee.com/simonsxx/dsh-aa-bridge-doctor](https://gitee.com/simonsxx/dsh-aa-bridge-doctor) (read-only mirror for faster access in China; GitHub is authoritative)

See the [incident investigation](https://github.com/simonsxxs/dsh-aa-bridge-doctor/blob/main/docs/ROOT_CAUSE.md) for the project background.

## License

MIT © simon (https://simonsxx.com)

## 作者

- **作者**：simon，一个不懂代码的AI极客
- **微信交流群**：simonsxxs
- **个人网站**：https://simonsxx.com
- **AI 聚合平台**：https://aiapio.com
- **GitHub**：https://github.com/simonsxxs
- **Gitee**：https://gitee.com/simonsxx
