/**
 * `node scripts/publish.mjs [--repo dsh-project-hub] [--dry-run]`
 *
 * One-shot publish: checks `gh` login, commits what is staged with the GitHub
 * identity, creates the public repo (or reuses it) and pushes `main`.
 *
 * It never touches remotes it did not create, never force-pushes, and stops at
 * the first failed step with the exact command to run by hand.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const repoIndex = args.indexOf('--repo')
const repoName = repoIndex > -1 && args[repoIndex + 1] ? args[repoIndex + 1] : 'dsh-project-hub'
const description = 'Project Hub for DeepSeek Harness — read Antigravity .project-hub databases in the DSH right sidebar.'

function run(command, argv, options = {}) {
  const result = spawnSync(command, argv, { cwd: repoRoot, encoding: 'utf8', ...options })
  const output = `${result.stdout || ''}${result.stderr || ''}`.trim()
  return { code: result.status === null ? 1 : result.status, output }
}

function step(label) {
  console.log(`\n▸ ${label}`)
}

/**
 * Resolve the GitHub CLI. `winget install` puts gh.exe under Program Files and
 * does not refresh PATH for shells that are already open, so a plain `gh` spawn
 * fails on a machine where gh is installed and logged in.
 */
const GH = resolveGh()
function resolveGh() {
  if (process.env.GH_BIN) return process.env.GH_BIN
  if (spawnSync('gh', ['--version'], { encoding: 'utf8' }).status === 0) return 'gh'
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\GitHub CLI\\gh.exe',
        'C:\\Program Files (x86)\\GitHub CLI\\gh.exe',
        `${process.env.LOCALAPPDATA || ''}\\GitHubCLI\\bin\\gh.exe`,
      ]
    : ['/usr/bin/gh', '/usr/local/bin/gh', '/opt/homebrew/bin/gh']
  return candidates.find((candidate) => candidate && existsSync(candidate)) || 'gh'
}
const gh = (argv, options) => run(GH, argv, options)

function fail(message, hint) {
  console.error(`✖ ${message}`)
  if (hint) console.error(`  手动执行：${hint}`)
  process.exit(1)
}

step('检查 git 仓库')
if (!existsSync(resolve(repoRoot, '.git'))) fail('这里还不是 git 仓库。', 'git init -b main')

step('检查 gh 登录')
const auth = gh(['auth', 'status'])
if (auth.code !== 0) {
  fail(
    'gh 还没登录。',
    `${GH} auth login --hostname github.com --git-protocol https --web`,
  )
}

const who = gh(['api', 'user', '--jq', '[.login, .name, .email] | @tsv'])
if (who.code !== 0) fail(`读不到 GitHub 账号信息：${who.output}`)
const [login, displayName, email] = who.output.split('\t')
if (!login) fail('GitHub 账号名为空，先完成 gh 登录。')
console.log(`  账号：${login}`)

step('设置提交身份（仅本仓库）')
const nameValue = displayName || login
const emailValue = email || `${login}@users.noreply.github.com`
for (const [key, value] of [['user.name', nameValue], ['user.email', emailValue]]) {
  const current = run('git', ['config', '--local', '--get', key])
  if (current.output !== value) {
    if (dryRun) console.log(`  [dry-run] git config ${key} ${value}`)
    else run('git', ['config', '--local', key, value])
    console.log(`  ${key} = ${value}${current.output ? `（原：${current.output}）` : ''}`)
  }
}

step('提交')
const staged = run('git', ['diff', '--cached', '--name-only'])
if (staged.code !== 0) fail('读不到暂存区。')
if (staged.output === '') {
  console.log('  暂存区是空的，跳过提交。')
} else {
  const count = staged.output.split('\n').filter(Boolean).length
  const message = 'feat: dsh-project-hub 0.1.0 — read-only Project Hub tab'
  if (dryRun) console.log(`  [dry-run] git commit -m "${message}"（${count} 个文件）`)
  else {
    const commit = run('git', ['commit', '-m', message])
    if (commit.code !== 0) fail(`提交失败：${commit.output}`)
    console.log(`  已提交 ${count} 个文件`)
  }
}

step('确认分支为 main')
const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'])
if (branch.output !== 'main') {
  const rename = run('git', ['branch', '-M', 'main'])
  if (rename.code !== 0) fail(`改分支名失败：${rename.output}`)
  console.log('  已切到 main')
}

step('创建 / 复用 GitHub 仓库')
const existing = gh(['repo', 'view', `${login}/${repoName}`, '--json', 'name,url'])
if (existing.code === 0) {
  console.log(`  仓库已存在：${existing.output}`)
  const remotes = run('git', ['remote'])
  if (!remotes.output.split('\n').includes('origin')) {
    if (dryRun) console.log(`  [dry-run] git remote add origin https://github.com/${login}/${repoName}.git`)
    else run('git', ['remote', 'add', 'origin', `https://github.com/${login}/${repoName}.git`])
  }
} else {
  if (dryRun) {
    console.log(`  [dry-run] gh repo create ${login}/${repoName} --public --description "…" --source . --remote origin`)
  } else {
    const created = gh([
      'repo', 'create', `${login}/${repoName}`,
      '--public', '--description', description,
      '--source', '.', '--remote', 'origin',
    ])
    if (created.code !== 0) fail(`建仓库失败：${created.output}`)
    console.log(`  ${created.output}`)
  }
}

step('推送 main')
if (dryRun) {
  console.log('  [dry-run] git push -u origin main')
} else {
  const push = run('git', ['push', '-u', 'origin', 'main'])
  if (push.code !== 0) fail(`推送失败：${push.output}`, 'git push -u origin main')
  console.log(`  ${push.output.split('\n').slice(-2).join('\n  ')}`)
}

console.log(`\n✔ 完成：https://github.com/${login}/${repoName}`)
if (dryRun) console.log('（这是 --dry-run，没有改动任何东西）')
