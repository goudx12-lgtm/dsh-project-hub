/**
 * `node scripts/make-demo.mjs [--out dir]`
 *
 * Writes the demo project (`demo/.project-hub/`) so the preview harness and a
 * manual install check have something to read. The data itself lives in
 * `lib/demo-hub.mjs` because the tests reuse it.
 */
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { seedDemoHub } from '../lib/demo-hub.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const outIndex = process.argv.indexOf('--out')
const target = outIndex > -1 && process.argv[outIndex + 1]
  ? resolve(process.argv[outIndex + 1])
  : join(here, '..', 'demo')

mkdirSync(target, { recursive: true })
const hubDir = seedDemoHub(target)
console.log(`✔ 演示数据已生成：${hubDir}`)
