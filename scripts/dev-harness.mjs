/**
 * 不起 DSH 也能验证宿主半：用假的 ctx 挂一个真 HTTP 服务，调 /project-hub/api。
 *
 *   node scripts/dev-harness.mjs            # 读 demo/.project-hub
 *   node scripts/dev-harness.mjs <项目目录>  # 读指定项目的 .project-hub
 */
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = process.argv[2] ? resolve(process.argv[2]) : resolve(here, '..', 'demo')

const { apply } = await import('../index.js')

/** The only slice of Cordis the host half touches. */
const ctx = {
  effect(fn) {
    const dispose = fn()
    return () => {
      if (typeof dispose === 'function') dispose()
    }
  },
  sessions: {
    get() {
      return null
    },
  },
  webServer: {
    register(spec) {
      server.spec = spec
      return () => {}
    },
  },
}

const server = createServer((req, res) => {
  if (!server.spec) {
    res.writeHead(500).end('route not registered')
    return
  }
  server.spec.handler(req, res)
})

apply(ctx, { projectRoot })

await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const { port } = server.address()

const response = await fetch(`http://127.0.0.1:${port}/project-hub/api`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({}),
})
const payload = await response.json()
console.log(JSON.stringify(payload, null, 2))
server.close()
