# dsh-project-hub

把 [Antigravity Project Hub](https://github.com/TheMGVA/antigravity-project-hub) 的数据面板搬进 DSH 的右侧栏。

同一个项目目录，Antigravity 和 DSH 可以同时开着：数据仍在 `<项目>/.project-hub/`，这个插件**只读**它。

![右侧栏里的 Project Hub](docs/preview.png)

```
右侧栏 → Project Hub 标签页
├─ 项目名 / 路径 / 讨论串计数（进行中 · 等你 · 未读）
├─ 讨论串：状态、简介、等你拍板的原因、产物数、作用域路径
├─ 记忆大纲：MEMORY.md 各节条目数 + 首条
├─ 看板：哪些 dashboard 还有未完成项
└─ 最近活动：谁在什么时候动了哪条串
```

## 为什么

Antigravity 版的 UI 是 MCP App（iframe + 手写 DOM），DSH 里没有对等容器，主题变量也进不去。
所以这里不搬 UI，只搬**数据约定**：读同一份 `state.db` 和 Markdown，用 React + DSH 的
CSS 变量重画一遍。原版继续负责写（建串、勾看板、定时巡检），这里负责**在写代码的地方看一眼**。

| 能力 | Antigravity 版 | 本插件 |
|---|---|---|
| 讨论串列表 / 状态 / 等你 | ✅ 可写 | ✅ 只读 |
| 记忆大纲 | ✅ | ✅ 只读 |
| 看板 | ✅ 勾选 | ✅ 进度与阶段（读 `dashboards/*.json` 与 `*.md`） |
| 活动流水 | ✅ | ✅ 最近 40 条 |
| 定时巡检（routines） | ✅ | 显示列表，不触发 |
| 与 Antigravity 同时使用 | — | ✅ 只读打开，WAL 下不打架 |

## 安装

前置：DSH ≥ `0.2.2-rc.3`，并且侧栏装了 [dsh-better-sidebar](https://www.npmjs.com/package/dsh-better-sidebar)
（这个插件通过它提供的 `registerTab` 注册标签页）。

```bash
# 方式一：设置 → 插件 → 添加本地目录，选中本仓库根目录
# 方式二：让 DSH 里的 agent 装
#   plugin_manager { action: "install_bundle", target: "<本仓库绝对路径>" }
```

装好后刷新页面，右侧栏出现 **Project Hub** 标签。标签页按这个顺序找 `.project-hub`：

1. 面板里手动填的目录（会记住，最稳）
2. 插件配置里的 `projectRoot`（若有）
3. 当前会话的工作目录，向上最多 6 层
4. DSH 进程的工作目录，同上

都没找到时，面板直接给你一个输入框：把项目根目录粘进去，点「读这个目录」。

![找不到项目时的空状态](docs/empty-state.png)

## 配置

在插件设置里（或 profile 的插件配置中）可选项：

| 键 | 默认 | 说明 |
|---|---|---|
| `projectRoot` | 空（自动探测） | 固定读某个项目，多项目切换时有用 |
| `refreshMs` | `4000` | 前端轮询间隔，最小 2000 |

改代码后：改 `client.js` 刷新页面即可；改 `index.js`（宿主半）要重启 DSH，因为它在启动时加载。
标签页会带上自身版本号——如果面板提示「旧版前端」或输入框点了没反应，就是宿主半还是旧的。

## 先看效果（不用装原版）

```bash
npm run demo      # 生成 demo/.project-hub，含 4 条讨论串、记忆、看板、活动
npm run preview   # 浏览器单独渲染面板（打印本地地址），截图见 docs/preview.png
node scripts/dev-harness.mjs   # 不起 DSH，直接打印接口返回的 JSON
```

## 数据兼容

- `state.db` 用 Node 22+ 内置的 `node:sqlite` 以**只读**方式打开（`PRAGMA busy_timeout`，
  WAL 模式下不会阻塞原版写入），不引入任何原生依赖。
- 表结构与 Antigravity Project Hub v1.6.2 一致：
  `threads` / `routines` / `activity_log`，状态枚举
  `working · waiting_on_you · ready_for_review · idle · resolved · error`。
- 只读打开 `.project-hub/memory/MEMORY.md`、`memory/topics/*.md`、`project.json`；
  `dashboards/` 下两种格式都认：结构化的 `*.json`（milestones + sections → cards → checklist，
  给出 `已完成/总数` 与「等你」标记）和勾选式 `*.md`。
- 不碰 `library/`、`instructions.md`。
- 原版升级若改表结构，这里会退化成「state.db 读取失败」，不会崩、不会写坏数据。

## 已知边界

- **只读**：建串、改状态、勾看板、跑定时巡检仍然在 Antigravity 或它的 CLI 里做。
  写入要处理锁、事件流和一致性，那是另一个量级的事，暂时不做。
- 面板每 `refreshMs` 轮询一次接口，不订阅数据库变更。
- 讨论串最多列 300 条（v0.1 没做搜索/筛选）。

## 开发

```bash
node --check index.js && node --check client.js   # 两个半都不需要构建
node --test                                       # 11 个用例：读库、JSON 看板、向上找 hub、面板指定目录、坏库降级、只读、坏请求、版本号
node scripts/dev-harness.mjs                      # 宿主半：假 ctx + 真 HTTP
```

演示数据由 `lib/demo-hub.mjs` 生成，测试直接复用它，所以仓库里不需要提交数据库；
CI（`.github/workflows/ci.yml`）在 Ubuntu 与 Windows 的 Node 24 上各跑一遍。

结构：`index.js` 宿主半（注册 `POST /project-hub/api`，读库、读 Markdown）；
`client.js` 浏览器半（`window.__ModuleLoader__` + React，注册右侧栏标签）。
`cordis.patch.yml` 把两者挂进 profile。

更多细节见 [docs/DETAIL.md](docs/DETAIL.md)，验收步骤见 [docs/ACCEPT.md](docs/ACCEPT.md)。

## 发布

```bash
node scripts/publish.mjs --dry-run   # 只看它会做什么
node scripts/publish.mjs             # 提交 + 建公开仓库 + push（需要先 gh auth login）
```

## License

MIT。原版 Antigravity Project Hub 也是 MIT，数据目录与表结构来自它，致谢。
