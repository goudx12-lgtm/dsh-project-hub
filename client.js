window.__ModuleLoader__.load({
  id: 'dsh-project-hub',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef } = React

    const API = '/project-hub/api'
    const STYLE_ID = 'dsh-project-hub-style'

    const STATUS = {
      working: { label: '进行中', tone: 'busy' },
      waiting_on_you: { label: '等你', tone: 'warn' },
      ready_for_review: { label: '待验收', tone: 'ok' },
      idle: { label: '空闲', tone: 'dim' },
      resolved: { label: '已完成', tone: 'ok' },
      error: { label: '出错', tone: 'bad' },
    }

    const EVENT = {
      'thread.create': '讨论串', 'thread.update': '讨论串', 'thread.note': '笔记',
      'thread.followup': '追问', 'thread.nudge': '提醒', 'thread.artifact': '产物',
      'thread.close': '归档', 'memory.update': '记忆', 'routine.tick': '定时',
      'dashboard.update': '看板', 'hook.event': '钩子', 'sidecar.toast': '通知',
      // Names observed in a real hub (v1.6.x writes snake_case for some events).
      memory_updated: '记忆', project_upgraded_sync: '升级', project_upgraded: '升级',
      thread_created: '讨论串', thread_updated: '讨论串', thread_note: '笔记',
      thread_closed: '归档', thread_artifact: '产物', routine_tick: '定时',
      dashboard_updated: '看板', project_created: '项目',
    }

    const EVENT_PREFIX = {
      thread: '讨论串', memory: '记忆', project: '项目', routine: '定时',
      dashboard: '看板', hook: '钩子', sidecar: '通知', library: '素材',
    }

    function eventLabel(type) {
      if (!type) return ''
      if (EVENT[type]) return EVENT[type]
      const head = String(type).split(/[._]/)[0]
      return EVENT_PREFIX[head] || String(type)
    }

    const CSS = `
      .ph{display:flex;flex-direction:column;height:100%;min-height:0;font-size:13px;color:var(--dsw-alias-label-primary);background:transparent}
      .ph-scroll{flex:1;min-height:0;overflow-y:auto;padding:12px 14px 28px}
      .ph-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:2px}
      .ph-title{font-size:15px;font-weight:600;letter-spacing:.01em}
      .ph-path{font-size:11px;color:var(--dsw-alias-label-tertiary);word-break:break-all}
      .ph-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 2px}
      .ph-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:6px;font-size:12px;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent)}
      .ph-chip b{font-weight:600;color:var(--dsw-alias-label-primary)}
      .ph-sec{margin-top:16px}
      .ph-sec-h{display:flex;align-items:center;gap:8px;margin-bottom:6px}
      .ph-sec-h span{font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-secondary)}
      .ph-sec-h i{flex:1;height:1px;background:color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent)}
      .ph-row{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;padding:7px 9px;border-radius:7px;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);background:color-mix(in srgb, var(--dsw-alias-label-primary) 2%, transparent);margin-bottom:6px}
      .ph-row-t{display:flex;align-items:center;gap:6px;min-width:0}
      .ph-id{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
      .ph-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
      .ph-sum{font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
      .ph-badge{font-size:11px;padding:1px 6px;border-radius:5px;flex:none;border:1px solid transparent}
      .ph-badge.busy{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent)}
      .ph-badge.warn{color:var(--dsw-alias-state-warning-primary);border-color:color-mix(in srgb, var(--dsw-alias-state-warning-primary) 35%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-warning-primary) 10%, transparent)}
      .ph-badge.bad{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent)}
      .ph-badge.ok{color:var(--dsw-alias-label-secondary);border-color:color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent)}
      .ph-badge.dim{color:var(--dsw-alias-label-tertiary);border-color:color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent)}
      .ph-meta{display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
      .ph-mem{margin-bottom:7px}
      .ph-mem-t{display:flex;gap:6px;align-items:baseline}
      .ph-mem-t b{font-weight:600;font-size:12px;color:var(--dsw-alias-label-primary)}
      .ph-mem-t em{font-style:normal;font-size:11px;color:var(--dsw-alias-label-tertiary)}
      .ph-mem-f{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5;margin-top:1px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
      .ph-acts{display:flex;flex-direction:column;gap:3px}
      .ph-act{display:grid;grid-template-columns:46px 40px minmax(0,1fr);gap:8px;font-size:12px;padding:3px 4px;border-radius:5px}
      .ph-act:hover{background:color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent)}
      .ph-t{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:11px}
      .ph-k{color:var(--dsw-alias-label-tertiary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ph-s{color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ph-empty{padding:18px 4px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.7}
      .ph-man{display:flex;gap:6px;margin:6px 0 2px}
      .ph-man input{flex:1;min-width:0;font:inherit;font-size:12px;padding:4px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);outline:none}
      .ph-man input:focus{outline:1px solid var(--dsw-alias-brand-primary)}
      .ph-man button{font:inherit;font-size:12px;padding:4px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}
      .ph-man button:hover{border-color:var(--dsw-alias-brand-primary)}
      .ph-empty code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;padding:1px 4px;border-radius:4px;background:var(--dsw-alias-markdown-code-block)}
      .ph-err{color:var(--dsw-alias-state-error-primary)}
      .ph-bar{display:flex;align-items:center;gap:8px;padding:6px 14px;border-top:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);font-size:11px;color:var(--dsw-alias-label-tertiary)}
      .ph-bar button{font:inherit;font-size:11px;color:var(--dsw-alias-label-secondary);background:transparent;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);border-radius:5px;padding:2px 7px;cursor:pointer}
      .ph-bar button:hover{color:var(--dsw-alias-label-primary);border-color:color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent)}
      .ph-prog{height:4px;border-radius:999px;background:color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent);overflow:hidden;margin:7px 0 2px}
      .ph-prog i{display:block;height:100%;background:var(--dsw-alias-state-success-primary)}
      .ph-mss{margin-top:7px;display:flex;flex-direction:column;gap:3px}
      .ph-ms{display:flex;gap:6px;align-items:center;font-size:11.5px;color:var(--dsw-alias-label-secondary);min-width:0}
      .ph-dot{width:6px;height:6px;border-radius:50%;flex:none;background:color-mix(in srgb, var(--dsw-alias-label-primary) 30%, transparent)}
      .ph-dot.ok{background:var(--dsw-alias-state-success-primary)}
      .ph-dot.busy{background:var(--dsw-alias-state-success-primary);opacity:.55}
      .ph-ms-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ph-cd{display:flex;gap:6px;align-items:center;font-size:11.5px;margin-top:3px;color:var(--dsw-alias-label-secondary);min-width:0}
      .ph-cd-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
    `

    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }

    function clock(value) {
      if (!value) return '--:--'
      const d = new Date(value)
      if (Number.isNaN(d.getTime())) {
        const m = /T(\d{2}):(\d{2})/.exec(String(value))
        return m ? `${m[1]}:${m[2]}` : '--:--'
      }
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    }

    function parseList(value) {
      if (!value) return []
      try {
        const parsed = JSON.parse(value)
        return Array.isArray(parsed) ? parsed : []
      } catch {
        return []
      }
    }

    function Badge({ status }) {
      const meta = STATUS[status] || { label: status || '未知', tone: 'dim' }
      return h('span', { className: `ph-badge ${meta.tone}` }, meta.label)
    }

    function ThreadRow({ row }) {
      const artifacts = parseList(row.artifacts_json)
      const scope = parseList(row.scope_paths_json)
      const modes = parseList(row.modes_json)
      return h('div', { className: 'ph-row' },
        h('div', { className: 'ph-row-t' },
          h('span', { className: 'ph-id' }, row.id || ''),
          h('span', { className: 'ph-name', title: row.title || '' }, row.title || '(未命名)'),
          row.unread ? h('span', { className: 'ph-badge warn' }, '新') : null,
          row.pinned ? h('span', { className: 'ph-badge ok' }, '钉') : null,
          h('span', { style: { flex: 1 } }),
          h(Badge, { status: row.status }),
        ),
        row.brief ? h('div', { className: 'ph-sum' }, row.brief) : null,
        row.status_summary ? h('div', { className: 'ph-sum' }, row.status_summary) : null,
        row.waiting_reason ? h('div', { className: 'ph-sum ph-err' }, `等你：${row.waiting_reason}`) : null,
        h('div', { className: 'ph-meta' },
          h('span', null, clock(row.updated_at)),
          artifacts.length > 0 ? h('span', null, `${artifacts.length} 产物`) : null,
          scope.length > 0 ? h('span', { title: scope.join('\n') }, `${scope.length} 路径`) : null,
          modes.length > 0 ? h('span', null, modes.join(' · ')) : null,
        ),
      )
    }

    function Section({ title, extra, children }) {
      return h('div', { className: 'ph-sec' },
        h('div', { className: 'ph-sec-h' }, h('span', null, title), h('i'), extra || null),
        children,
      )
    }

    function Empty({ children }) {
      return h('div', { className: 'ph-empty' }, children)
    }

    function DashboardCard({ board }) {
      const total = board.total || 0
      const done = board.done || 0
      const pct = total > 0 ? Math.round((done / total) * 100) : 0
      const cards = (board.cards || []).slice(0, 5)
      return h('div', { className: 'ph-row' },
        h('div', { className: 'ph-row-t' },
          h('span', { className: 'ph-name', title: board.title || board.name }, board.title || board.name),
          board.pinned ? h('span', { className: 'ph-badge ok' }, '钉') : null,
          h('span', { style: { flex: 1 } }),
          h('span', { className: 'ph-t', title: board.updatedAt || '' },
            total > 0 ? `${done}/${total}` : (board.open > 0 ? `${board.open} 项未完成` : '—')),
        ),
        board.subtitle ? h('div', { className: 'ph-sum' }, board.subtitle) : null,
        total > 0 ? h('div', { className: 'ph-prog' }, h('i', { style: { width: `${pct}%` } })) : null,
        (board.milestones || []).length > 0
          ? h('div', { className: 'ph-mss' }, board.milestones.map((stone, index) => h('div', { key: index, className: 'ph-ms' },
            h('span', { className: `ph-dot ${stone.status === 'done' ? 'ok' : stone.status === 'active' ? 'busy' : ''}` }),
            h('span', { className: 'ph-ms-t', title: stone.title }, stone.title || '(未命名阶段)'),
          )))
          : null,
        cards.map((card, index) => h('div', { key: `card${index}`, className: 'ph-cd' },
          h('span', { className: 'ph-cd-t', title: card.title }, card.title || '(未命名)'),
          card.status === 'waiting_on_you' ? h('span', { className: 'ph-badge warn' }, '等你') : null,
          card.total > 0 ? h('span', { className: 'ph-t' }, `${card.done}/${card.total}`) : null,
        )),
      )
    }

    function shortPath(value) {
      const text = String(value || '')
      if (text.length <= 46) return text
      return `${text.slice(0, 22)}…${text.slice(-20)}`
    }

    function NoProject({ scope, manualRoot, onManualRoot, staleHost }) {
      return h('div', { className: 'ph' },
        h('div', { className: 'ph-scroll' },
          h(Empty, null,
            h('b', null, '这一栏还没读到数据。'),
            h('br'), h('br'),
            staleHost
              ? h('span', null,
                '这个标签页是旧版前端在跑，点「读这个目录」不会生效。',
                h('br'),
                '重启一次 DSH 就能用输入框了；不想重启就先把 DSH 的项目切到含 .project-hub 的目录。',)
              : null,
            staleHost ? h('br') : null,
            staleHost ? h('br') : null,
            scope ? '会话目录往上找了 6 层：' : '没拿到会话目录（刷新页面或重开标签页再试）。',
            h('br'),
            scope ? h('code', null, shortPath(scope)) : null,
            scope ? h('br') : null,
            scope ? h('br') : null,
            '最稳的办法：把项目根目录告诉它一次（会记住）：',
            h('br'), h('br'),
            h(ManualRoot, { value: manualRoot, onSubmit: onManualRoot }),
            h('br'),
            '另外两条路：在项目根跑一次原版 Antigravity Project Hub 建库；',
            h('br'),
            '或在插件目录跑 `npm run demo`，再把项目切到那个演示目录。',
          ),
        ),
      )
    }

    function ManualRoot({ value, onSubmit }) {
      const [draft, setDraft] = useState(value || '')
      const submit = () => {
        const next = draft.trim()
        if (next !== '') onSubmit(next)
      }
      return h('div', { className: 'ph-man' },
        h('input', {
          value: draft,
          placeholder: '例如 D:\\program\\paper',
          spellCheck: false,
          onChange: (event) => setDraft(event.currentTarget.value),
          onKeyDown: (event) => { if (event.key === 'Enter') submit() },
        }),
        h('button', { type: 'button', onClick: submit }, '读这个目录'),
      )
    }

    function HubPanel({ scope, visible }) {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [at, setAt] = useState('')
      const [manualRoot, setManualRoot] = useState(() => {
        try { return globalThis.localStorage.getItem('dsh-project-hub.root') || '' } catch { return '' }
      })
      const timer = useRef(0)
      const mounted = useRef(true)
      const inFlight = useRef(false)
      const sessionId = (scope && scope.sessionId) || ''

      const load = useCallback(async () => {
        if (inFlight.current) return
        inFlight.current = true
        setBusy(true)
        try {
          const res = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, root: manualRoot }),
          })
          const payload = await res.json()
          if (!mounted.current) return
          setData(payload)
          setError(payload.ok === false ? String(payload.error || '读取失败') : '')
          setAt(new Date().toTimeString().slice(0, 8))
        } catch (err) {
          if (!mounted.current) return
          setError(String((err && err.message) || err))
        } finally {
          inFlight.current = false
          if (mounted.current) setBusy(false)
        }
      }, [sessionId, manualRoot])

      const rememberRoot = useCallback((next) => {
        const value = String(next || '').trim()
        setManualRoot(value)
        try {
          if (value === '') globalThis.localStorage.removeItem('dsh-project-hub.root')
          else globalThis.localStorage.setItem('dsh-project-hub.root', value)
        } catch {
          // Private mode or a sandboxed frame: the setting simply does not persist.
        }
      }, [])

      useEffect(() => {
        mounted.current = true
        ensureStyle()
        // A parked tab keeps its last snapshot: DSH passes visible=false for
        // tabs nobody is looking at, and polling a hidden page is wasted I/O.
        if (visible === false) {
          return () => {
            mounted.current = false
          }
        }
        load()
        const interval = (data && data.refreshMs) || 4000
        timer.current = setInterval(load, Math.max(2000, interval))
        return () => {
          mounted.current = false
          clearInterval(timer.current)
        }
      }, [load, visible])

      const project = data && data.project
      if (data && !project) {
        return h(NoProject, {
          scope: (data && data.scope) || '',
          manualRoot,
          onManualRoot: rememberRoot,
          // No version field means the host half in the running DSH predates
          // the manual-root feature, so the input box cannot work until restart.
          staleHost: manualRoot !== '' && !(data && data.version),
        })
      }

      const threads = (data && data.threads) || []
      const counts = (data && data.counts) || { total: 0, byStatus: {} }
      const memory = (data && data.memory) || { present: false, sections: [], topics: [] }
      const dashboards = (data && data.dashboards) || []
      const activity = (data && data.activity) || []
      const routines = (data && data.routines) || []
      const shown = threads.slice(0, 40)

      return h('div', { className: 'ph' },
        h('div', { className: 'ph-scroll' },
          h('div', { className: 'ph-head' },
            h('span', { className: 'ph-title' }, (project && project.name) || 'Project Hub'),
            h('span', { className: 'ph-path' }, (data && data.scope) || ''),
          ),
          error ? h('div', { className: 'ph-empty ph-err' }, error) : null,
          h('div', { className: 'ph-chips' },
            h('span', { className: 'ph-chip' }, '讨论串 ', h('b', null, String(counts.total || 0))),
            counts.byStatus && counts.byStatus.working ? h('span', { className: 'ph-chip' }, '进行中 ', h('b', null, String(counts.byStatus.working))) : null,
            counts.waiting ? h('span', { className: 'ph-chip' }, '等你 ', h('b', null, String(counts.waiting))) : null,
            counts.unread ? h('span', { className: 'ph-chip' }, '未读 ', h('b', null, String(counts.unread))) : null,
            h('span', { className: 'ph-chip' }, '记忆 ',
              h('b', null, `${(memory.bytes || 0) >= 1024 ? `${(memory.bytes / 1024).toFixed(1)} KB` : `${memory.bytes || 0} B`}`)),
            routines.length > 0 ? h('span', { className: 'ph-chip' }, '定时 ', h('b', null, String(routines.length))) : null,
          ),

          h(Section, { title: '讨论串' },
            shown.length === 0
              ? h(Empty, null, '还没有讨论串。', h('br'), '在 Antigravity 里建串后会出现在这里（本插件只读）。')
              : shown.map((row) => h(ThreadRow, { key: row.id, row })),
            threads.length > shown.length
              ? h('div', { className: 'ph-empty' }, `另有 ${threads.length - shown.length} 条，去 .project-hub 里看`)
              : null,
          ),

          memory.present ? h(Section, {
            title: '记忆大纲',
            extra: h('span', { className: 'ph-t' }, `${memory.topics ? memory.topics.length : 0} 个专题`),
          },
            (memory.sections || []).filter((sec) => sec.level > 1).length === 0
              ? h(Empty, null, 'MEMORY.md 还没有分节内容。')
              : (memory.sections || []).filter((sec) => sec.level > 1).map((sec, index) => h('div', { key: index, className: 'ph-mem' },
                h('div', { className: 'ph-mem-t' },
                  h('b', null, sec.title),
                  h('em', null, `${sec.items} 条`),
                ),
                sec.first ? h('div', { className: 'ph-mem-f' }, sec.first) : null,
              )),
          ) : null,

          dashboards.length > 0 ? h(Section, { title: '看板' },
            dashboards.map((board) => h(DashboardCard, { key: board.name, board })),
          ) : null,

          h(Section, { title: '最近活动' },
            activity.length === 0
              ? h(Empty, null, '没有记录。')
              : h('div', { className: 'ph-acts' },
                activity.map((item, index) => h('div', { key: index, className: 'ph-act' },
                  h('span', { className: 'ph-t' }, clock(item.created_at)),
                  h('span', { className: 'ph-k', title: item.event_type || '' }, eventLabel(item.event_type)),
                  h('span', { className: 'ph-s', title: item.summary || '' }, item.summary || ''),
                )),
              ),
          ),
        ),
        h('div', { className: 'ph-bar' },
          h('button', { onClick: load, disabled: busy }, busy ? '刷新中…' : '刷新'),
          h('span', null, at ? `更新于 ${at}` : '尚未读取'),
          h('span', { style: { flex: 1 } }),
          h('span', { title: data && data.dbError ? data.dbError : '' }, data && data.dbError ? 'state.db 读取失败' : '只读'),
        ),
      )
    }

    /** The sidebar hands tabs a scope object; keep a local fallback so the tab
     *  still renders if the host changes the prop name. */
    function ProjectHubTab(props) {
      const scope = (props && props.scope) || (props && props.context) || {}
      return h(HubPanel, { scope, visible: props && props.visible })
    }

    /** Inline glyph: three nodes joined by edges — the hub mark from icon.svg. */
    function HubIcon(size) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
        h('circle', { cx: 12, cy: 5.5, r: 2.6 }),
        h('circle', { cx: 5.5, cy: 17, r: 2.6 }),
        h('circle', { cx: 18.5, cy: 17, r: 2.6 }),
        h('path', { d: 'M10.2 7.7 7.2 14.6' }),
        h('path', { d: 'M13.8 7.7 16.8 14.6' }),
        h('path', { d: 'M8.1 17h7.8' }),
      )
    }

    ensureStyle()

    return {
      inject: ['betterSidebar'],
      apply(ctx) {
        ctx.effect(() => ctx.betterSidebar.registerTab({
          id: 'project-hub:board',
          title: 'Project Hub',
          description: '讨论串、记忆、看板与活动（只读 .project-hub）',
          order: 120,
          single: true,
          icon: HubIcon,
          component: ProjectHubTab,
        }), 'project-hub: sidebar tab')
      },
    }
  },
})
