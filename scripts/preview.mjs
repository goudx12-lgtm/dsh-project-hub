/**
 * 不装进 DSH 也能看标签页长什么样：假 ctx + 静态服务 + 真接口 + 真 React。
 *
 *   node scripts/preview.mjs                 # 读 demo/.project-hub，起在 5178
 *   node scripts/preview.mjs <项目目录> 5200
 *
 * 页面里 React 从 esm.sh 取（预览工具需要联网）；插件本体不联网。
 * 截图：msedge --headless=new --window-size=460,1100 --screenshot=out.png http://127.0.0.1:5178
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = process.argv[2] ? resolve(process.argv[2]) : resolve(here, '..', 'demo')
const port = Number(process.argv[3] || 5178)
const clientFile = resolve(here, '..', 'client.js')

const { apply } = await import('../index.js')

let apiHandler = null
const ctx = {
  effect(fn) {
    const dispose = fn()
    return () => {
      if (typeof dispose === 'function') dispose()
    }
  },
  sessions: { get: () => null },
  webServer: {
    register(spec) {
      apiHandler = spec.handler
      return () => {}
    },
  },
}
apply(ctx, { projectRoot })

/** Minimal stand-in for the DSH dark theme so the screenshot does not depend on the app. */
const HARNESS = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>Project Hub preview</title>
<style>
  :root{
    --dsw-alias-label-primary:#e8e8ec; --dsw-alias-label-secondary:#a9a9b4; --dsw-alias-label-tertiary:#7b7b88;
    --dsw-alias-border-l1:#26262e; --dsw-alias-border-l2:#35353f;
    --dsw-alias-state-success-primary:#3ddc97; --dsw-alias-state-error-primary:#ff6f6f;
    --dsw-alias-state-warning-primary:#f2b544; --dsw-alias-markdown-code-block:#1c1c23;
    --dsw-font-xs-13:13px;
  }
  html,body{margin:0;height:100%;background:#101014}
  body{font-family:system-ui,"Segoe UI","Microsoft YaHei",sans-serif;color:#e8e8ec;display:flex}
  .rail{width:420px;height:100%;background:#15151b;border-right:1px solid #26262e;display:flex;flex-direction:column;overflow:hidden}
  .label{position:absolute;left:440px;top:14px;font:12px/1.6 ui-monospace,monospace;color:#666}
</style></head>
<body>
<div class="rail" id="root"></div>
<div class="label">preview harness · ${projectRoot.replace(/\\/g, '\\\\')}</div>
<script type="module">
  import React from 'https://esm.sh/react@19.1.0'
  import { createRoot } from 'https://esm.sh/react-dom@19.1.0/client'
  let mod = null
  window.__ModuleLoader__ = { load: (entry) => { mod = entry.factory(() => React) } }
  await import('/client.js')
  const tabs = []
  mod.apply({ effect: (fn) => fn(), betterSidebar: { registerTab: (spec) => tabs.push(spec) } })
  const Tab = tabs.length ? tabs[0].component : () => React.createElement('pre', null, 'no tab registered')
  createRoot(document.getElementById('root')).render(React.createElement(Tab, { scope: {} }))
</script>
</body></html>`

const server = createServer((req, res) => {
  const url = (req.url || '/').split('?')[0]
  if (url === '/project-hub/api') {
    if (!apiHandler) {
      res.writeHead(500).end('api not registered')
      return
    }
    apiHandler(req, res)
    return
  }
  if (url === '/client.js') {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' })
    res.end(readFileSync(clientFile))
    return
  }
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(HARNESS)
    return
  }
  res.writeHead(404).end('not found')
})

server.listen(port, '127.0.0.1', () => {
  console.log(`预览：http://127.0.0.1:${port}/   （项目：${projectRoot}）`)
  if (!existsSync(join(projectRoot, '.project-hub'))) {
    console.log('提示：这个目录没有 .project-hub，先跑 node scripts/make-demo.mjs')
  }
})
