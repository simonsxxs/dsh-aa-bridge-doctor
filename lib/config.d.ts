import z from '@deepseek-ai/schemastery';
export interface Config {
    enabled?: boolean;
    uvPath?: string;
    autoRestartExited?: boolean;
    autoRestartWedged?: boolean;
    cleanExitStaleMinutes?: number;
    failureThreshold?: number;
    windowMinutes?: number;
    /** @deprecated 日志静默仅用于诊断。保留此字段以兼容现有配置。 */
    logSilenceMinutes?: number;
    cooldownMinutes?: number;
    maxRestartsPerDay?: number;
    pollSeconds?: number;
    checkDeviceApi?: boolean;
}
export declare const Config: z<Config>;
//# sourceMappingURL=config.d.ts.map