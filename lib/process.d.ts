export declare function isAlive(pid: number): Promise<boolean>;
/** 捕获进程的真实可执行文件路径（macOS `ps -o comm=`）——不受 argv 伪装影响，
 *  是身份校验的第二因子（argv 可被带空格的文件名伪造，comm 不行）。 */
export declare function getExecutablePath(pid: number): Promise<string | null>;
/** 捕获进程的完整启动命令行（macOS `ps -ww -o command=`）。注意：仅用于日志诊断，
 *  输出不还原引号，路径含空格时不可安全切分 —— 重启请用 spawnDetached 构造 argv。 */
export declare function getCommandLine(pid: number): Promise<string | null>;
/** 极简 shell 词法切分（支持成对单/双引号）。仅作 ps 命令行的兜底解析，且必须校验 args[0] 存在 */
export declare function splitCommandLine(line: string): string[] | null;
export interface RelaunchResult {
    ok: boolean;
    pid?: number;
    error?: string;
}
/**
 * 以分离进程方式直接 spawn（argv 数组，不经 shell —— 路径含空格也安全）。
 * 必须挂 error 监听：spawn 的失败（如 ENOENT）以异步 error 事件到达，
 * 不监听会导致未捕获异常崩溃宿主；进程死亡本身由调用方的存活验证兜底。
 *
 * v0.3.3 核心修复：stdio 从 'ignore' 改为 ['pipe','ignore','ignore'] 并持有 stdin。
 * 旧写法的 stdin=/dev/null，Connector 启动即读到 EOF、打印 ready 后立刻 exit 0——
 * "自动拉起"实际是"拉起即死"，此前被 exit=0 永不拉起策略掩盖。
 */
export declare function spawnDetached(prog: string, args: string[], env: Record<string, string>): RelaunchResult;
/** ps 命令行兜底路径：切分后校验 args[0] 真实存在才返回（防空格切坏） */
export declare function safeArgsFromCommandLine(commandLine: string): string[] | null;
/** connector.ready 就绪行（TECHNICAL.md：stdout 只用于 `anywhere-cli rpc` 启动时的一行就绪信息） */
export interface ConnectorReady {
    instanceId: string;
    pid: number;
    endpoint: {
        unixPath?: string;
        pipe?: string;
    };
    key: string;
}
/**
 * 纯函数：解析并校验 connector.ready 行。形不符（协议错误/伪造）→ null。
 * 校验规则对齐官方插件 lib/index.js parseReadyLine：kind/version/endpoint/pid/key(mk_ 前缀)。
 */
export declare function parseConnectorReady(line: string): ConnectorReady | null;
/** 正常就绪行（本机 connector 实测样本形态） */
export declare const READY_LINE_SAMPLE = "{\"kind\": \"connector.ready\", \"version\": 1, \"instanceId\": \"0a715db127e4a0cb\", \"pid\": 7610, \"endpoint\": {\"unixPath\": \"/Users/u/.agents-anywhere/router/0a715db127e4a0cb.sock\"}, \"key\": \"mk_host_2f3202acf0c07ccce66ce7b01f84622fbb61e7d5d9e936d40a48cdca78e91eaa\"}";
/**
 * spawn Connector（rpc 模式）：stdin 持有（生命周期语义，见 heldChildren）+ stdout 管道捕获
 * connector.ready 行。v0.3.4：仅 spawn 不够——rpc 模式的 Connector 只是本地控制壳，
 * 真正的桥接要由调用方经本地 MeshCall 调 aa.local.v2.Control.start（等价面板「启动」）。
 */
export declare function spawnConnectorDetached(prog: string, args: string[], env: Record<string, string>): {
    ok: boolean;
    pid?: number;
    ready?: Promise<ConnectorReady>;
    error?: string;
};
/**
 * 优雅终止：先 SIGTERM，等待最多 10 秒，仍存活则 SIGKILL。
 * 评审修复 #3：传入 verify 时，SIGKILL 前复核进程身份——SIGTERM 后 PID 若被
 * 复用为无关进程，绝不升级到 SIGKILL（返回 'identity-lost'）。
 */
export declare function terminate(pid: number, verify?: (pid: number) => Promise<boolean>): Promise<'exited' | 'killed' | 'not-running' | 'identity-lost'>;
//# sourceMappingURL=process.d.ts.map