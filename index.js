/**
 * dsh-project-hub — host half.
 *
 * Serves one small JSON endpoint for the browser tab:
 *
 *   POST /project-hub/api   { sessionId? } ->
 *     { ok, scope, project, threads, counts, activity, routines, memory, dashboards }
 *
 * The data comes straight out of `<project>/.project-hub/` — the directory
 * Antigravity Project Hub already writes (state.db through node:sqlite,
 * memory/, dashboards/, project.json). Nothing here writes anything, so the
 * same project can stay open in Antigravity and in DSH at the same time.
 *
 * Project resolution order: explicit config.projectRoot, then the session's
 * cwd (ctx.sessions.get(id).header.cwd) and its ancestors, then process.cwd()
 * and its ancestors. A directory qualifies when it contains `.project-hub`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

export const name = 'dsh-project-hub'

/** Both services exist in the Web deployment; without them the plugin stays inert. */
export const inject = ['webServer', 'sessions']

const API_PATH = '/project-hub/api'
const HUB_DIR = '.project-hub'
const MAX_BODY = 64 * 1024
const MAX_MEMORY_BYTES = 96 * 1024

/** @param {import('@deepseek-ai/cordis').Context} ctx */
export function apply(ctx, config = {}) {
  const forcedRoot = typeof config.projectRoot === 'string' && config.projectRoot.trim() !== ''
    ? resolve(config.projectRoot.trim())
    : ''
  const refreshMs = Number.isFinite(config.refreshMs) && config.refreshMs >= 1000 ? config.refreshMs : 4000
  const version = readVersion()

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PATH,
    handler: (req, res) => handle(ctx, req, res, { forcedRoot, refreshMs, version }),
  }), 'project-hub: api route')
}

/** The half loaded in a running DSH is older than the files on disk until a restart. */
function readVersion() {
  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
    return typeof pkg.version === 'string' ? pkg.version : ''
  } catch {
    return ''
  }
}

async function handle(ctx, req, res, options) {
  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'method not allowed' })
    return
  }
  let body
  try {
    body = await readJson(req)
  } catch (error) {
    send(res, 400, { ok: false, error: messageOf(error) })
    return
  }
  const root = resolveRoot(ctx, body, options.forcedRoot)
  const version = options.version || ''
  if (root === '') {
    const attempted = typeof body.root === 'string' && body.root.trim() !== ''
      ? safeResolve(body.root.trim())
      : ''
    send(res, 200, {
      ok: true,
      version,
      scope: attempted,
      project: null,
      reason: attempted === '' ? 'no-project-hub' : 'bad-root',
      refreshMs: options.refreshMs,
    })
    return
  }
  try {
    send(res, 200, { ok: true, version, scope: root, refreshMs: options.refreshMs, ...readHub(root) })
  } catch (error) {
    send(res, 200, { ok: false, version, scope: root, project: null, error: messageOf(error) })
  }
}

/* ── project resolution ─────────────────────────────────────────────── */

function resolveRoot(ctx, body, forcedRoot) {
  if (forcedRoot !== '') {
    // A configured root only counts when it really carries a hub; otherwise the
    // panel should say "no .project-hub" rather than show an empty project.
    return existsSync(join(forcedRoot, HUB_DIR)) ? forcedRoot : ''
  }
  // A root typed into the panel wins: it works no matter which session (or
  // deployment) rendered the tab, and it is what the empty state offers.
  if (typeof body.root === 'string' && body.root.trim() !== '') {
    const manual = findHubRoot(body.root.trim())
    if (manual !== '') return manual
  }
  const candidates = []
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
  if (sessionId !== '') {
    try {
      const session = ctx.sessions.get(sessionId)
      const cwd = session && session.header && session.header.cwd
      if (typeof cwd === 'string' && cwd !== '') candidates.push(cwd)
    } catch {
      // A session that just closed (or a stale id) simply yields no candidate.
    }
  }
  candidates.push(process.cwd())
  for (const start of candidates) {
    const hit = findHubRoot(start)
    if (hit !== '') return hit
  }
  return ''
}

function findHubRoot(start) {
  let dir
  try {
    if (typeof start !== 'string' || start.trim() === '') return ''
    dir = resolve(start)
  } catch {
    return ''
  }
  for (let depth = 0; depth < 6; depth++) {
    if (existsSync(join(dir, HUB_DIR))) return dir
    const cut = dir.lastIndexOf(sep)
    if (cut <= 0) break
    dir = dir.slice(0, cut)
  }
  return ''
}

/* ── reading .project-hub ───────────────────────────────────────────── */

function readHub(root) {
  const hubDir = join(root, HUB_DIR)
  const db = readDb(join(hubDir, 'state.db'))
  return {
    project: readProjectJson(hubDir) || { name: baseName(root) },
    threads: db.list,
    counts: countByStatus(db.list),
    activity: db.activity,
    routines: db.routines,
    memory: readMemory(hubDir),
    dashboards: listDashboards(hubDir),
    dbError: db.error,
  }
}

function readProjectJson(hubDir) {
  try {
    const parsed = JSON.parse(readFileSync(join(hubDir, 'project.json'), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function readDb(dbPath) {
  const empty = { list: [], activity: [], routines: [], error: null }
  if (!existsSync(dbPath)) return { ...empty, error: `${HUB_DIR}/state.db 不存在` }
  let db
  try {
    // node:sqlite is a Node 22+ built-in, so the plugin carries no dependency.
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
    db = new DatabaseSync(dbPath, { readOnly: true })
    db.exec('PRAGMA busy_timeout = 4000;')
    return {
      list: db.prepare(`
        SELECT id, title, brief, status, status_summary, waiting_reason, unread,
               artifacts_json, scope_paths_json, modes_json, pinned, created_at, updated_at
        FROM threads ORDER BY pinned DESC, updated_at DESC LIMIT 300
      `).all(),
      activity: db.prepare(`
        SELECT event_type, thread_id, summary, created_at
        FROM activity_log ORDER BY created_at DESC, id DESC LIMIT 40
      `).all(),
      routines: db.prepare(`
        SELECT id, name, cron, enabled, last_run_at FROM routines ORDER BY created_at DESC
      `).all(),
      error: null,
    }
  } catch (error) {
    return { ...empty, error: messageOf(error) }
  } finally {
    try { if (db) db.close() } catch { /* already closed */ }
  }
}

function countByStatus(threads) {
  const counts = { total: 0, byStatus: {}, unread: 0, waiting: 0, pinned: 0 }
  for (const row of threads) {
    counts.total++
    const status = row.status || 'unknown'
    counts.byStatus[status] = (counts.byStatus[status] || 0) + 1
    if (row.unread) counts.unread++
    if (status === 'waiting_on_you') counts.waiting++
    if (row.pinned) counts.pinned++
  }
  return counts
}

function readMemory(hubDir) {
  const file = join(hubDir, 'memory', 'MEMORY.md')
  let text
  try {
    text = readFileSync(file, 'utf8').slice(0, MAX_MEMORY_BYTES)
  } catch {
    return { present: false, bytes: 0, sections: [], topics: [] }
  }
  const sections = []
  let current = null
  for (const line of text.split(/\r?\n/)) {
    const heading = /^(#{1,3})\s+(.+?)\s*$/.exec(line)
    if (heading) {
      current = { level: heading[1].length, title: heading[2], items: 0, first: '' }
      sections.push(current)
      continue
    }
    if (current && /^\s*[-*]\s+/.test(line)) {
      current.items++
      if (current.first === '') current.first = plainText(line.replace(/^\s*[-*]\s+/, ''), 120)
    }
  }
  return {
    present: true,
    bytes: Buffer.byteLength(text, 'utf8'),
    sections,
    topics: listTopics(join(hubDir, 'memory', 'topics')),
  }
}

function listTopics(dir) {
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith('.md'))
      .map((name) => ({ name, bytes: statSync(join(dir, name)).size }))
  } catch {
    return []
  }
}

/**
 * Two dashboard formats exist in the wild (both under `.project-hub/dashboards/`):
 *
 *   - `<name>.json` — the structured board (title, milestones, sections[].cards[].checklist[]);
 *   - `<name>.md`   — a plain Markdown checklist.
 *
 * Both are reduced to counts here so the panel does not have to know the schema;
 * the JSON board additionally keeps its milestones and cards, capped so a huge
 * board cannot bloat the response.
 */
function listDashboards(hubDir) {
  const dir = join(hubDir, 'dashboards')
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  const out = []
  for (const name of names) {
    const text = safeRead(join(dir, name))
    if (name.endsWith('.json')) {
      const board = parseDashboardJson(name, text)
      if (board) out.push(board)
      continue
    }
    if (!name.endsWith('.md')) continue
    const items = [...text.matchAll(/^\s*[-*]\s*\[([ xX])\]\s*(.*)$/gm)]
    const done = items.filter((match) => match[1] !== ' ').length
    out.push({
      name,
      kind: 'md',
      title: name.replace(/\.md$/, ''),
      done,
      total: items.length,
      open: items.length - done,
      milestones: [],
      cards: [],
    })
  }
  return out
}

function parseDashboardJson(name, text) {
  let board
  try {
    board = JSON.parse(text)
  } catch {
    return { name, kind: 'json', broken: true, title: name, done: 0, total: 0, open: 0, milestones: [], cards: [] }
  }
  if (!board || typeof board !== 'object') return null
  const cards = []
  let done = 0
  let total = 0
  for (const section of asArray(board.sections)) {
    for (const card of asArray(section && section.cards)) {
      let cardDone = 0
      let cardTotal = 0
      for (const item of asArray(card && card.checklist)) {
        cardTotal++
        if (item && item.done === true) cardDone++
      }
      done += cardDone
      total += cardTotal
      if (cards.length < 24) {
        cards.push({
          section: clip(section && section.title, 40),
          title: clip(card && card.title, 80),
          status: typeof (card && card.status) === 'string' ? card.status : '',
          done: cardDone,
          total: cardTotal,
        })
      }
    }
  }
  return {
    name,
    kind: 'json',
    title: clip(board.title, 80) || name,
    subtitle: clip(board.subtitle, 120),
    pinned: board.pinned === true,
    updatedAt: typeof board.updatedAt === 'string' ? board.updatedAt : '',
    done,
    total,
    open: total - done,
    milestones: asArray(board.milestones).slice(0, 12).map((stone) => ({
      title: clip(stone && stone.title, 90),
      status: typeof (stone && stone.status) === 'string' ? stone.status : '',
    })),
    cards,
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

/**
 * Strip the inline Markdown that real MEMORY.md files use for emphasis, so the
 * preview reads as text: `**bold**`, `*em*`, `` `code` ``, `[label](url)`, `$x$`.
 */
function plainText(value, limit = 120) {
  const text = String(value)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[：:，,；;、]+$/, '')
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}

function clip(value, limit) {
  if (typeof value !== 'string') return ''
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value
}

function safeRead(file) {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

/* ── plumbing ───────────────────────────────────────────────────────── */

function safeResolve(value) {
  try {
    return resolve(value)
  } catch {
    return ''
  }
}

function baseName(path) {
  const parts = path.split(sep).filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : path
}

function messageOf(error) {
  return String(error && error.message ? error.message : error)
}

function readJson(req) {
  return new Promise((resolvePromise, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolvePromise({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        resolvePromise(parsed && typeof parsed === 'object' ? parsed : {})
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function send(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}
