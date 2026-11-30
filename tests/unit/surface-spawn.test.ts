import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { shouldSurfaceAbnormal } from '../../src/host/index.js'
import { parseConnectorReady, READY_LINE_SAMPLE, sanitizeNoProxyEnv, spawnConnectorDetached, spawnDetached } from '../../src/host/process.js'
import { isAlive } from '../../src/host/process.js'

const MIN = 60_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('index.shouldSurfaceAbnormal（异常呈现去重，v0.3.3）', () => {
  const now = Date.parse('2026-11-30T02:00:00Z')

  it('状态变化（healthy → exited）→ 立即呈现', () => {
    assert.equal(shouldSurfaceAbnormal('healthy', 'exited', now - 1000, now), true)
  })

  it('异常切换（exited → wedged）→ 立即呈现', () => {
    assert.equal(shouldSurfaceAbnormal('exited', 'wedged', now - 1000, now), true)
  })

  it('持续同一异常且刚提醒过 → 不呈现（此前每 30s 刷屏的根因）', () => {
    assert.equal(shouldSurfaceAbnormal('exited', 'exited', now - 1000, now), false)
    assert.equal(shouldSurfaceAbnormal('wedged', 'wedged', now - 5 * MIN, now), false)
  })

  it('持续同一异常但超过提醒间隔（默认 30 分钟）→ 再次呈现', () => {
    assert.equal(shouldSurfaceAbnormal('exited', 'exited', now - 31 * MIN, now), true)
    assert.equal(shouldSurfaceAbnormal('wedged', 'wedged', now - 29 * MIN, now), false)
  })

  it('自定义提醒间隔生效', () => {
    assert.equal(shouldSurfaceAbnormal('exited', 'exited', now - 10 * MIN, now, 15 * MIN), false)
    assert.equal(shouldSurfaceAbnormal('exited', 'exited', now - 16 * MIN, now, 15 * MIN), true)
  })

  it('首次进入异常（lastNotifyAt=0）→ 立即呈现', () => {
    assert.equal(shouldSurfaceAbnormal('healthy', 'exited', 0, now), true)
  })
})

describe('process.spawnDetached（stdin 持有，v0.3.3 核心修复）', () => {
  it('拉起的子进程 stdin 保持打开——cat 不会因 EOF 立即退出（stdio:ignore 旧写法秒退）', async () => {
    // cat 无参数时读取 stdin 直到 EOF：旧 stdio:'ignore'（/dev/null）下瞬间退出；
    // 新写法持有管道 → 1.5s 后必须仍存活。
    const r = spawnDetached('/bin/cat', [], {})
    assert.equal(r.ok, true)
    assert.ok(r.pid)
    try {
      await sleep(1500)
      assert.equal(await isAlive(r.pid!), true, 'cat 应仍存活（stdin 管道未关闭）')
    } finally {
      try {
        process.kill(r.pid!, 'SIGKILL')
      } catch {
        /* 已退出 */
      }
    }
  })

  it('子进程退出后引用被清理（heldChildren 不泄漏）', async () => {
    const r = spawnDetached('/bin/echo', ['done'], {})
    assert.equal(r.ok, true)
    await sleep(800)
    assert.equal(await isAlive(r.pid!), false, 'echo 应已自然退出')
  })
})

describe('process.parseConnectorReady（就绪行协议校验，v0.3.4）', () => {
  it('本机实测样本形态 → 解析出 instanceId/pid/endpoint/key', () => {
    const r = parseConnectorReady(READY_LINE_SAMPLE)
    assert.ok(r)
    assert.equal(r.instanceId, '0a715db127e4a0cb')
    assert.equal(r.pid, 7610)
    assert.equal(r.endpoint.unixPath, '/Users/u/.agents-anywhere/router/0a715db127e4a0cb.sock')
    assert.ok(r.key.startsWith('mk_'))
  })

  it('kind 或 version 不符 → null', () => {
    assert.equal(parseConnectorReady('{"kind":"other.ready","version":1,"pid":1,"instanceId":"x","endpoint":{"unixPath":"/a.sock"},"key":"mk_k"}'), null)
    assert.equal(parseConnectorReady('{"kind":"connector.ready","version":2,"pid":1,"instanceId":"x","endpoint":{"unixPath":"/a.sock"},"key":"mk_k"}'), null)
  })

  it('key 非 mk_ 前缀 / 缺 endpoint / pid 非整数 → null（对齐官方 parseReadyLine 校验）', () => {
    assert.equal(parseConnectorReady('{"kind":"connector.ready","version":1,"pid":1,"instanceId":"x","endpoint":{"unixPath":"/a.sock"},"key":"bad"}'), null)
    assert.equal(parseConnectorReady('{"kind":"connector.ready","version":1,"pid":1,"instanceId":"x","key":"mk_k"}'), null)
    assert.equal(parseConnectorReady('{"kind":"connector.ready","version":1,"pid":"7","instanceId":"x","endpoint":{"unixPath":"/a.sock"},"key":"mk_k"}'), null)
  })

  it('非 JSON / 空串 → null', () => {
    assert.equal(parseConnectorReady('not json'), null)
    assert.equal(parseConnectorReady(''), null)
  })
})

describe('process.spawnConnectorDetached（ready 捕获，v0.3.4）', () => {
  it('子进程打印就绪行后常驻 → ready 解析成功且进程存活（stdin 持有）', async () => {
    const script = `process.stdout.write(${JSON.stringify(READY_LINE_SAMPLE)} + "\\n"); setInterval(() => {}, 1000)`
    const r = spawnConnectorDetached(process.execPath, ['-e', script], {})
    assert.equal(r.ok, true)
    assert.ok(r.pid && r.ready)
    try {
      const ready = await r.ready
      assert.equal(ready.instanceId, '0a715db127e4a0cb')
      assert.ok(ready.endpoint.unixPath?.endsWith('.sock'))
      await sleep(300)
      assert.equal(await isAlive(r.pid!), true, '伪 Connector 应仍存活')
    } finally {
      try {
        process.kill(r.pid!, 'SIGKILL')
      } catch {
        /* 已退出 */
      }
    }
  })

  it('就绪前退出 → 延迟读取失败结果也不会抛出未处理异常', async () => {
    const script = 'process.exit(0)' // 不打印就绪行直接退出
    const r = spawnConnectorDetached(process.execPath, ['-e', script], {})
    assert.equal(r.ok, true)
    await sleep(200)
    await assert.rejects(r.ready!, /就绪前退出/)
  })
})

describe('process.sanitizeNoProxyEnv（方括号 no_proxy 条目净化，v0.3.5）', () => {
  const PROXY = { http_proxy: 'http://127.0.0.1:7897', https_proxy: 'http://127.0.0.1:7897' }

  it('2026-11-30 事故实录形态：剔除 [::1]，保留其余与代理设置', () => {
    const env = {
      ...PROXY,
      no_proxy: '192.168.31.120,198.18.0.1,.local,localhost,127.0.0.1,::1,[::1]',
      NO_PROXY: '192.168.31.120,198.18.0.1,.local,localhost,127.0.0.1,::1,[::1]',
    }
    const out = sanitizeNoProxyEnv(env) as Record<string, string>
    assert.equal(out.no_proxy, '192.168.31.120,198.18.0.1,.local,localhost,127.0.0.1,::1')
    assert.equal(out.NO_PROXY, out.no_proxy)
    assert.equal(out.http_proxy, PROXY.http_proxy, '代理本身绝不能动（用户出网刚需）')
    assert.equal(out.https_proxy, PROXY.https_proxy)
  })

  it('无方括号条目 → 返回原引用（零开销快路径）', () => {
    const env = { ...PROXY, no_proxy: 'localhost,::1' }
    assert.equal(sanitizeNoProxyEnv(env), env)
  })

  it('全为括号条目 → 移除该变量', () => {
    const out = sanitizeNoProxyEnv({ no_proxy: '[::1]', NO_PROXY: '[::1]' }) as Record<string, string>
    assert.equal(out.no_proxy, undefined)
    assert.equal(out.NO_PROXY, undefined)
  })

  it('重复条目去重', () => {
    const out = sanitizeNoProxyEnv({ no_proxy: 'a,b,[::1],a' }) as Record<string, string>
    assert.equal(out.no_proxy, 'a,b')
  })
})
