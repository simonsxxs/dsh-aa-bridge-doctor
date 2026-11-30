import { MeshCallServer, method, service, z } from 'meshcall'

/** Connector 控制面的本地测试替身。真实通过 Unix 套接字接收启动与状态查询。 */
@service('aa.local.v2.Control', { description: 'Connector 控制面测试替身' })
class FixtureControl {
  readonly calls: string[] = []

  constructor(private readonly response: { running?: boolean }) {}

  @method({ request: z.object({ config: z.null() }), response: z.object({}), description: '启动测试桥接', idempotent: true })
  start() {
    this.calls.push('start')
    return {}
  }

  @method({ request: z.object({}), response: z.object({ running: z.boolean().optional() }), description: '读取测试桥接状态', readOnly: true })
  getState() {
    this.calls.push('getState')
    return this.response
  }
}

export async function startFixtureControl(unixPath: string, response: { running?: boolean } = { running: true }) {
  const control = new FixtureControl(response)
  const server = new MeshCallServer({ services: [control], unixPath })
  await server.start()
  return { calls: control.calls, close: () => server.close() }
}
