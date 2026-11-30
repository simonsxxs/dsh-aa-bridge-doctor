import type { Context } from '@deepseek-ai/cordis';
import { Config, type Config as ConfigType } from './config.js';
import { type AaPaths } from './paths.js';
export { Config };
export declare const name = "dsh-aa-bridge-doctor";
/**
 * 纯函数：持续异常状态是否需要对外呈现（写日志 + 系统通知）。
 * 状态变化（转入新的异常态）→ 立即；持续同一异常 → 按提醒间隔重发。
 * v0.3.3 修复：此前每轮轮询（30s）无条件通知，导致通知中心被灌满（2026-11-30 事故）。
 */
export declare function shouldSurfaceAbnormal(prevState: string, state: string, lastNotifyAt: number, now: number, remindMs?: number): boolean;
export declare function apply(ctx: Context, config: ConfigType): (() => void) | undefined;
/** 可注入路径的核心启动逻辑（便于测试与复用） */
export declare function startDoctor(config: ConfigType, paths: AaPaths, registerDispose?: (cleanup: () => void) => void): () => void;
/** 纯函数：日志是否需要轮转（超过上限滚动为 .1 单备份） */
export declare function shouldRotateLog(sizeBytes: number): boolean;
export declare function appendLog(file: string, line: string): void;
//# sourceMappingURL=index.d.ts.map