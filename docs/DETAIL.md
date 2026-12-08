# 实现细节

## 两半结构

DSH 插件分宿主半和浏览器半，`package.json` 的 `dsh` 字段把两半都声明出来：

```json
"dsh": {
  "manifestVersion": 1,
  "bundle": { "patch": "./cordis.patch.yml" },
  "client": {
    "platform": "web",
    "inject": ["@deepseek-ai/dsh-client-ui-slots", "dsh-better-sidebar"]
  }
}
```

- **宿主半** `index.js`：`inject: ['webServer', 'sessions']`，用 `ctx.webServer.register`
  注册一个 `kind: 'prefix'` 的 `/project-hub/api` 路由；`ctx.sessions.get(id).header.cwd`
  解析项目根；用 `process.getBuiltinModule('node:sqlite')` 只读查库。
- **浏览器半** `client.js`：`window.__ModuleLoader__.load({ id, factory })`，从模块表
  `require('react')`，在 `apply` 里 `ctx.betterSidebar.registerTab(...)` 注册标签页。
  样式全用 `--dsw-alias-*` 变量，跟随主题与深浅色，不写死颜色。

`cordis.patch.yml` 把包插进 profile 的插件列表：

```yaml
- insert:
    - id: project-hub
      name: dsh-project-hub
```

## 接口

`POST /project-hub/api`，请求体 `{ sessionId?: string }`，返回：

```jsonc
{
  "ok": true,
  "scope": "C:\\path\\to\\project",
  "refreshMs": 4000,
  "project": { "name": "…" },
  "threads": [ { "id", "title", "brief", "status", "status_summary",
                 "waiting_reason", "unread", "artifacts_json", "scope_paths_json",
                 "modes_json", "pinned", "created_at", "updated_at" } ],
  "counts": { "total": 4, "byStatus": { "working": 1 }, "unread": 1, "waiting": 1, "pinned": 1 },
  "activity": [ { "event_type", "thread_id", "summary", "created_at" } ],
  "routines": [ { "id", "name", "cron", "enabled", "last_run_at" } ],
  "memory": { "present": true, "bytes": 2880,
              "sections": [ { "level": 2, "title": "硬事实（口径 / 边界）", "items": 9, "first": "…" } ],
              "topics": [ { "name": "数据集口径.md", "bytes": 120 } ] },
  "dashboards": [ { "name": "本周.md", "bytes": 120, "open": true, "done": true } ],
  "dbError": null
}
```

- 找不到 `.project-hub` 时返回 `project: null` + `reason: "no-project-hub"`，前端显示引导。
- 库打不开（不存在 / 结构变了 / 被锁）时返回 `dbError`，其它字段照常，前端顶部标红一行，
  `threads` 为空而不是整页报错。

## 只读打开

```js
const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
const db = new DatabaseSync(dbPath, { readOnly: true })
db.exec('PRAGMA busy_timeout = 4000;')
```

- `readOnly: true` 让 SQLite 走只读连接，不抢写锁；
- `busy_timeout` 负责原版正在写的那几毫秒；
- 句柄在 `finally` 里 `close()`，不常驻。

`node:sqlite` 是 Node 22+ 内置模块，因此仓库零依赖、无 `node-gyp`。Node < 22 会在这里
抛错，接口返回 `dbError`，插件其余部分不崩。

## 记忆大纲的解析规则

`memory/MEMORY.md` 按 `##` / `###` 切节，统计每节 `- ` 开头的条目数，并取首条前 120 字做摘要。
读满 96 KB 截断。`memory/topics/*.md` 只列文件名与大小，不展开。

## 为什么不做写入

写入要处理：串状态机与事件流一致、原版 sidecar 的锁、`artifacts_json` 等 JSON 列的部分更新、
以及「DSH 写的串在 Antigravity 面板里也要对」。v0.1 先把「看」做对，写回留给后续版本或原版 CLI。

## 前端细节

- 标签页通过 `props.scope.sessionId` 拿当前会话 id，交给宿主半解析项目；
  没有 `scope` 时退回 `{}`，宿主半改用 `process.cwd()`。
- 轮询 interval 取接口返回的 `refreshMs`，卸载时清掉；`busy` 标记避免请求叠罗汉。
- 窄侧栏（< 430px）下讨论串行自动单列，标题省略号，摘要两行截断。

## 可选的 CI

`docs/ci.yml.example` 是一份能用的 GitHub Actions 工作流（跑 `npm run check`）。仓库里没有直接放
`.github/workflows/`，因为用 `gh` 设备码登录拿到的 token 默认没有 `workflow` 权限，推送会报
`refusing to allow an OAuth App to create or update workflow ... without workflow scope`。
要启用 CI：在网页上新建 `.github/workflows/ci.yml` 粘贴过去，或重新 `gh auth login --scopes repo,workflow` 后再推。

