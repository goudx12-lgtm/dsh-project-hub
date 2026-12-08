/**
 * Demo data for `.project-hub/`, used by `scripts/make-demo.mjs` and by the
 * test suite (so the repo needs no committed database).
 *
 * The DDL mirrors Antigravity Project Hub v1.6.2 (src/core/db.mjs); the rows
 * are invented but shaped like a real paper pipeline.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DDL = `
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  conversation_id TEXT UNIQUE,
  title TEXT NOT NULL,
  brief TEXT DEFAULT '',
  model TEXT DEFAULT 'inherit',
  work_dir TEXT DEFAULT '',
  worktree_branch TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'working',
  status_summary TEXT DEFAULT '',
  waiting_reason TEXT DEFAULT '',
  unread INTEGER NOT NULL DEFAULT 0,
  artifacts_json TEXT NOT NULL DEFAULT '[]',
  token_usage_json TEXT NOT NULL DEFAULT '{}',
  scope_paths_json TEXT NOT NULL DEFAULT '[]',
  modes_json TEXT NOT NULL DEFAULT '[]',
  mode_meta_json TEXT NOT NULL DEFAULT '{}',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_threads_status ON threads(status);
CREATE INDEX IF NOT EXISTS idx_threads_updated ON threads(updated_at DESC);
CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cron TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT 'coordinator',
  model TEXT NOT NULL DEFAULT 'inherit',
  prompt TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  last_slot TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  thread_id TEXT,
  conversation_id TEXT,
  summary TEXT DEFAULT '',
  payload_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);
`

const THREADS = [
  {
    id: 'th_demo_1',
    title: '盘点文献：U 型管两相流空泡率数据集',
    brief: '把 2015–2025 年的 U 型管/蛇形管实验数据集整理成一张可对比的表：几何、D、u_sl 范围、测量方法、不确定度。',
    status: 'resolved',
    statusSummary: '27 篇里 11 篇带完整实验表，合并出 34 个算例；DSCT 与快关阀法结果系统偏差 6–9%，已在表里单独标注。',
    minutes: 3 * 60,
    scopePaths: ['notes/文献库', '图表规划_figure_plan.csv'],
    artifacts: [{ label: '数据集汇总表', path: 'notes/数据集汇总.csv' }],
    pinned: true,
  },
  {
    id: 'th_demo_2',
    title: '证据链 E01–E03：图表口径核对',
    brief: '核对证据链台账里 E01/E02/E03 三条 claim 的口径与单位，补不确定度列。',
    status: 'waiting_on_you',
    statusSummary: 'E02「分层流与段塞流两个区间」的判据缺一个阈值来源，需要你拍板用哪篇的 Flow regime map。',
    waitingReason: '分层流/段塞流判据：用 Taitel–Dukler 还是 Barnea？两者在低 u_sg 区间差 18%。',
    unread: true,
    minutes: 42,
    scopePaths: ['证据链_evidence_map.csv'],
  },
  {
    id: 'th_demo_3',
    title: '改写 3.2 节：模型适用域',
    brief: '把 3.2 节的适用域写清楚：D=50mm、u_sl 0.1–1.2 m/s、竖直上升段，并说明为什么不能外推到水平段。',
    status: 'working',
    statusSummary: '正在改第二轮：补齐 5 篇文献的 D 与 u_sl 区间，删掉两处没有出处的外推句。',
    minutes: 8,
    scopePaths: ['sections/3.2_适用域.md'],
  },
  {
    id: 'th_demo_4',
    title: 'Fig.3 重绘：加误差棒 + 灰度可读',
    brief: 'Fig.3 的预测–实验对比图补 ±10% 带与误差棒，灰度打印时曲线仍可区分。',
    status: 'ready_for_review',
    statusSummary: '出图两版（彩色/灰度），灰度版用虚线+空心标记区分 3 组数据，等你选。',
    minutes: 26,
    scopePaths: ['figures/fig3'],
    artifacts: [
      { label: 'fig3_color.png', path: 'figures/fig3/fig3_color.png' },
      { label: 'fig3_gray.png', path: 'figures/fig3/fig3_gray.png' },
    ],
  },
]

const ACTIVITY = [
  ['thread.create', 'th_demo_1', '创建讨论串：盘点文献：U 型管两相流空泡率数据集', 260],
  ['thread.note', 'th_demo_1', '11 篇带完整实验表，合并 34 个算例', 200],
  ['thread.artifact', 'th_demo_1', '产物已生成：notes/数据集汇总.csv', 195],
  ['thread.close', 'th_demo_1', '已归档：数据集表可直接用于 Fig.2 对比', 180],
  ['thread.create', 'th_demo_2', '创建讨论串：证据链 E01–E03：图表口径核对', 120],
  ['memory.update', null, '记下口径：e1 = mean((exp-calc)/exp)x100，正值=模型偏低', 100],
  ['thread.followup', 'th_demo_2', '追问：分层流/段塞流判据用哪篇的 regime map', 46],
  ['thread.note', 'th_demo_2', '状态改为「等你」：缺判据阈值来源', 42],
  ['thread.create', 'th_demo_3', '创建讨论串：改写 3.2 节：模型适用域', 35],
  ['routine.tick', null, '每日巡检：2 条待办，0 条超时', 20],
  ['thread.note', 'th_demo_3', '第二轮：补齐 5 篇文献区间', 8],
  ['thread.artifact', 'th_demo_4', '产物已生成：figures/fig3/fig3_gray.png', 26],
  ['thread.nudge', 'th_demo_4', '已就绪待验收：Fig.3 灰度版', 25],
]

const MEMORY = `# U 型管两相流论文

## 硬事实（口径 / 边界）
- 实验段：竖直 U 型管上升段，D = 50 mm，u_sl 0.1–1.2 m/s，u_sg 0.05–1.5 m/s
- 持液率 H_L 用 QCV 体积法（控制体取 8D），与快关阀法偏差 6–9%
- e1 定义：e1 = mean((exp − calc) / exp) × 100，正值表示模型偏低
- Ocean Engineering 投稿，目标截止 2026-Q3

## 决策记录
- 2026-12-01 放弃把水平段数据并进主线，另写一篇
- 2026-12-05 图表统一灰度可读，Fig.3 加 ±10% 带

## 未决问题
- 分层流/段塞流判据用 Taitel–Dukler 还是 Barnea？
- 三套网格的结果差异是否要进附录？
- party 实验数据是否属于工作区外数据？
`

const DASHBOARD = `# 本周

- [ ] 3.2 节第二轮改完
- [ ] Fig.3 定版（彩色/灰度二选一）
- [x] 数据集汇总表
- [ ] E02 判据拍板
`

/**
 * Create `<projectDir>/.project-hub/` with the demo project, threads, activity,
 * one routine, memory files and one dashboard.
 *
 * @param {string} projectDir absolute path of the project root
 * @returns {string} the created `.project-hub` directory
 */
export function seedDemoHub(projectDir, { now = Date.now() } = {}) {
  const hubDir = join(projectDir, '.project-hub')
  // Re-seeding must be idempotent: drop the old database (and its WAL sidecars)
  // instead of failing on the primary keys.
  for (const name of ['state.db', 'state.db-wal', 'state.db-shm']) {
    rmSync(join(hubDir, name), { force: true })
  }
  mkdirSync(join(hubDir, 'memory', 'topics'), { recursive: true })
  mkdirSync(join(hubDir, 'dashboards'), { recursive: true })
  mkdirSync(join(hubDir, 'library', 'artifacts'), { recursive: true })

  const iso = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString()

  writeFileSync(join(hubDir, 'project.json'), JSON.stringify({
    name: 'U 型管两相流论文（Ocean Engineering）',
    createdAt: iso(60 * 24 * 9),
  }, null, 2))

  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const db = new DatabaseSync(join(hubDir, 'state.db'))
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 8000;')
  db.exec(DDL)

  const insertThread = db.prepare(`
    INSERT INTO threads (id, conversation_id, title, brief, model, work_dir, worktree_branch,
      status, status_summary, waiting_reason, unread, artifacts_json, token_usage_json,
      scope_paths_json, modes_json, mode_meta_json, pinned, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const t of THREADS) {
    insertThread.run(
      t.id,
      `conv_${t.id}`,
      t.title,
      t.brief || '',
      'inherit',
      projectDir,
      '',
      t.status,
      t.statusSummary || '',
      t.waitingReason || '',
      t.unread ? 1 : 0,
      JSON.stringify(t.artifacts || []),
      '{}',
      JSON.stringify(t.scopePaths || []),
      '[]',
      '{}',
      t.pinned ? 1 : 0,
      iso(t.minutes + 40),
      iso(t.minutes),
    )
  }

  const insertActivity = db.prepare(`
    INSERT INTO activity_log (event_type, thread_id, conversation_id, summary, payload_json, created_at)
    VALUES (?, ?, ?, ?, '{}', ?)
  `)
  for (const [eventType, threadId, summary, minutes] of ACTIVITY) {
    insertActivity.run(eventType, threadId, threadId ? `conv_${threadId}` : null, summary, iso(minutes))
  }

  db.prepare(`
    INSERT INTO routines (id, name, cron, target, model, prompt, enabled, last_run_at, last_slot, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'rt_demo_1',
    '每日 9:00 巡检待办',
    '0 9 * * *',
    'coordinator',
    'inherit',
    '检查所有 working 串是否有超过 24h 未更新的，列出来并提示我。',
    1,
    iso(60 * 9),
    '2026-12-08',
    iso(60 * 24 * 6),
  )
  db.close()

  writeFileSync(join(hubDir, 'memory', 'MEMORY.md'), MEMORY)
  writeFileSync(join(hubDir, 'memory', 'topics', '数据集口径.md'), '# 数据集口径\n\nDSCT 与快关阀法系统偏差的成因整理。\n')
  writeFileSync(join(hubDir, 'instructions.md'), '# 本项目的额外规矩\n\n- 图表先给灰度版\n- 所有数值必须带单位与不确定度\n')
  writeFileSync(join(hubDir, 'dashboards', '本周.md'), DASHBOARD)

  return hubDir
}
