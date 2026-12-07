import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const result = spawnSync(
  require('electron'),
  [
    ...(process.platform === 'linux' && !env.DISPLAY ? ['--ozone-platform=headless'] : []),
    fileURLToPath(new URL('./smoke-electron.cjs', import.meta.url))
  ],
  { env, stdio: 'inherit', timeout: 45000 }
)
if (result.error) console.error(result.error.message)
if (result.status !== 0)
  console.error(JSON.stringify({ electronExit: result.status, signal: result.signal }))
process.exitCode = result.status === 0 ? 0 : 1
