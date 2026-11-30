/**
 * 官方插件把 Connector 的进程生命周期写入 <stateRoot>/logs/connector-output.json：
 *   [{"id":..., "time":"2026-11-07T04:13:04.886Z", "text":"[process] exited (143)"}, ...]
 *
 * 用途：区分「用户刚在面板点了停止（或插件受控重启）」与「早就静默死亡无人处理」。
 * 刚退出（新鲜）→ 只提醒；退出已久（陈旧）→ 自动拉起（#1334 场景）。
 */
export interface ProcessExitInfo {
    at: Date;
    code: string | null;
}
export declare function readLastProcessExit(connectorOutputPath: string): ProcessExitInfo | null;
/**
 * 纯函数：exited 场景是否允许自动拉起。
 *
 * 退出码甄别（区分主动停止与遗留退出）：
 *  - exit=143（SIGTERM——面板停止/受控重启）：任何年龄段都视为主动操作，不自动拉起。
 *    这修复了"用户停止后去吃午饭，回来发现被自动拉起"的对着干场景。
 *  - exit=0（stdin EOF 受控退出——DSH 退出时宿主关闭管道的形态，见 serve_host
 *    wait_for_stdin_eof）：不是面板停止的签名。新鲜时等待宽限（默认 30 分钟），
 *    超过陈旧窗口仍无人拉起 → 判定为遗留退出，自动拉起（#1334 场景）。
 *    v0.3.2 及以前"exit=0 任何年龄都不拉起"造成本事故：DSH 重启后官方插件未
 *    自启 Connector，插件只能永久提醒，设备离线直到人工干预。
 *  - 其他退出码（1/信号名等）或无退出记录：视为异常死亡，经陈旧窗口（默认 10 分钟）后自动拉起。
 */
export declare function shouldAutoRelaunchExited(exitInfo: ProcessExitInfo | null, now: number, staleMinutes?: number, cleanExitStaleMinutes?: number): {
    auto: boolean;
    reason: string;
};
//# sourceMappingURL=exitlog.d.ts.map