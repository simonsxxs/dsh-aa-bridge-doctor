import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-doctor-package-'))
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

try {
  const output = execFileSync(npm, ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch], { cwd: root, encoding: 'utf8' })
  const [pack] = JSON.parse(output)
  execFileSync(npm, ['install', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund', path.join(scratch, pack.filename)], {
    cwd: scratch,
    stdio: 'inherit',
  })
  const requirePackage = createRequire(path.join(scratch, 'package.json'))
  const installed = requirePackage('dsh-aa-bridge-doctor/package.json')
  const entry = await import(pathToFileURL(requirePackage.resolve('dsh-aa-bridge-doctor')).href)
  assert.equal(installed.version, pack.version)
  assert.equal(entry.name, installed.name)
  assert.equal(typeof entry.apply, 'function')
  assert.equal(entry.Config({}).enabled, true)
  console.log(`已在独立目录安装并加载 ${installed.name}@${installed.version}`)
} finally {
  fs.rmSync(scratch, { recursive: true, force: true })
}
