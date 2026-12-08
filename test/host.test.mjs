import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { seedDemoHub } from '../lib/demo-hub.mjs'

/** Mount the host half on a throwaway HTTP server, exactly as DSH would. */
async function mount(options = {}, sessionCwd = '') {
  const { apply } = await import('../index.js')
  let spec = null
  const ctx = {
    effect(fn) {
      const dispose = fn()
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    },
    sessions: {
      get: (id) => (sessionCwd === '' ? null : { header: { cwd: sessionCwd }, id }),
    },
    webServer: {
      register(value) {
        spec = value
        return () => {}
      },
    },
  }
  apply(ctx, options)
  const server = createServer((req, res) => {
    if (!spec) {
      res.writeHead(500).end()
      return
    }
    spec.handler(req, res)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    base,
    async post(body = {}) {
      const response = await fetch(`${base}/project-hub/api`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      return { status: response.status, json: await response.json() }
    },
    async close() {
      await new Promise((done) => server.close(done))
    },
  }
}

function makeProject(name, mutate) {
  const dir = mkdtempSync(join(tmpdir(), `project-hub-${name}-`))
  seedDemoHub(dir)
  if (mutate) mutate(join(dir, '.project-hub'))
  return dir
}

describe('host half', () => {
  let project = ''
  let corrupt = ''
  let nested = ''

  before(() => {
    project = makeProject('ok')
    corrupt = makeProject('corrupt', (hub) => {
      writeFileSync(join(hub, 'state.db'), 'this is not a sqlite file')
    })
    nested = makeProject('nested')
    mkdirSync(join(nested, 'notes', 'deep'), { recursive: true })
  })

  after(() => {
    for (const dir of [project, corrupt, nested]) rmSync(dir, { recursive: true, force: true })
  })

  it('serves project, threads, counts, memory, dashboards and activity', async () => {
    const api = await mount({ projectRoot: project })
    try {
      const { status, json } = await api.post()
      assert.equal(status, 200)
      assert.equal(json.ok, true)
      assert.equal(json.project.name.startsWith('U 型管两相流论文'), true)
      assert.equal(json.threads.length, 4)
      assert.equal(json.threads[0].title.startsWith('盘点文献'), true, 'pinned thread sorts first')
      assert.equal(json.counts.total, 4)
      assert.equal(json.counts.waiting, 1)
      assert.equal(json.counts.unread, 1)
      assert.equal(json.memory.present, true)
      assert.equal(json.memory.sections.some((section) => section.title.includes('硬事实')), true)
      assert.equal(json.memory.topics.length, 1)
      assert.equal(json.dashboards.length, 1)
      assert.equal(json.dashboards[0].kind, 'md')
      assert.equal(json.dashboards[0].total, 4)
      assert.equal(json.dashboards[0].done, 1)
      assert.equal(json.dashboards[0].open, 3)
      assert.equal(json.activity.length, 13)
      assert.equal(json.routines.length, 1)
      assert.equal(json.refreshMs, 4000)
    } finally {
      await api.close()
    }
  })

  it('reads the structured (JSON) dashboard format used by real hubs', async () => {
    const board = {
      title: '总控看板',
      subtitle: '两相流论文',
      pinned: true,
      updatedAt: '2026-12-08T13:18:08.225Z',
      milestones: [
        { id: 'ms1', status: 'done', title: '阶段 1' },
        { id: 'ms2', status: 'active', title: '阶段 2' },
      ],
      sections: [
        {
          title: '一、叙事',
          cards: [
            { title: '主线一', status: 'active', checklist: [{ done: true }, { done: false }] },
            { title: '专项图件', status: 'waiting_on_you', checklist: [{ done: true }, { done: true }, { done: false }] },
          ],
        },
      ],
    }
    const project = makeProject('board', (hub) => {
      writeFileSync(join(hub, 'dashboards', 'overview.json'), JSON.stringify(board))
    })
    const api = await mount({ projectRoot: project })
    try {
      const { json } = await api.post()
      const parsed = json.dashboards.find((item) => item.name === 'overview.json')
      assert.equal(parsed.kind, 'json')
      assert.equal(parsed.title, '总控看板')
      assert.equal(parsed.pinned, true)
      assert.equal(parsed.done, 3)
      assert.equal(parsed.total, 5)
      assert.equal(parsed.milestones.length, 2)
      assert.equal(parsed.milestones[1].status, 'active')
      assert.equal(parsed.cards.length, 2)
      assert.equal(parsed.cards[1].status, 'waiting_on_you')
      assert.equal(parsed.cards[1].section, '一、叙事')
    } finally {
      await api.close()
    }
  })

  it('reports its version so a stale host half can be detected', async () => {
    const api = await mount({ projectRoot: project })
    try {
      const { json } = await api.post()
      assert.match(json.version, /^\d+\.\d+\.\d+/)
    } finally {
      await api.close()
    }
  })

  it('climbs to the nearest .project-hub from a nested session cwd', async () => {
    const deep = join(nested, 'notes', 'deep')
    const api = await mount({}, deep)
    try {
      const { json } = await api.post({ sessionId: 'session-test' })
      assert.equal(json.ok, true)
      assert.equal(json.scope, resolve(nested))
    } finally {
      await api.close()
    }
  })

  it('honours a root typed into the panel, even from a nested path', async () => {
    const deep = join(nested, 'notes', 'deep')
    const api = await mount({}, tmpdir())
    try {
      const { json } = await api.post({ root: deep })
      assert.equal(json.ok, true)
      assert.equal(json.project.name, 'U 型管两相流论文（Ocean Engineering）')
      assert.equal(json.scope, resolve(nested))
      assert.equal(json.threads.length, 4)
    } finally {
      await api.close()
    }
  })

  it('reports the attempted path when a typed root has no hub', async () => {
    const bare = mkdtempSync(join(tmpdir(), 'project-hub-typed-'))
    const api = await mount({}, tmpdir())
    try {
      const { json } = await api.post({ root: join(bare, 'no-such-dir') })
      assert.equal(json.project, null)
      assert.equal(json.reason, 'bad-root')
      assert.equal(json.scope, resolve(join(bare, 'no-such-dir')))
    } finally {
      await api.close()
      rmSync(bare, { recursive: true, force: true })
    }
  })

  it('treats a configured root without .project-hub as no-project', async () => {
    const deep = join(nested, 'notes', 'deep')
    const api = await mount({ projectRoot: deep })
    try {
      const { json } = await api.post()
      assert.equal(json.project, null)
      assert.equal(json.reason, 'no-project-hub')
    } finally {
      await api.close()
    }
  })

  it('reports a missing hub instead of failing', async () => {
    const bare = mkdtempSync(join(tmpdir(), 'project-hub-none-'))
    const api = await mount({ projectRoot: bare })
    try {
      const { json } = await api.post()
      assert.equal(json.ok, true)
      assert.equal(json.project, null)
      assert.equal(json.reason, 'no-project-hub')
    } finally {
      await api.close()
      rmSync(bare, { recursive: true, force: true })
    }
  })

  it('degrades to dbError on a corrupt state.db', async () => {
    const api = await mount({ projectRoot: corrupt })
    try {
      const { json } = await api.post()
      assert.equal(json.ok, true)
      assert.equal(json.threads.length, 0)
      assert.match(json.dbError, /not a database/i)
    } finally {
      await api.close()
    }
  })

  it('is read-only: rejects GET', async () => {
    const api = await mount({ projectRoot: project })
    try {
      const response = await fetch(`${api.base}/project-hub/api`)
      assert.equal(response.status, 405)
    } finally {
      await api.close()
    }
  })

  it('rejects a non-JSON body', async () => {
    const api = await mount({ projectRoot: project })
    try {
      const response = await fetch(`${api.base}/project-hub/api`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{oops',
      })
      assert.equal(response.status, 400)
    } finally {
      await api.close()
    }
  })
})
