import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'

// Execute the real production bundle using the restricted require available
// in an Electron sandbox. An external npm import would prevent app startup.
const exposed = {}
const electron = {
  contextBridge: {
    exposeInMainWorld(name, value) {
      exposed[name] = value
    }
  },
  ipcRenderer: {},
  webFrame: {}
}
runInNewContext(
  readFileSync(new URL('../out/preload/index.js', import.meta.url), 'utf8'),
  {
    require(name) {
      assert.equal(name, 'electron', 'The sandboxed preload must bundle non-Electron dependencies')
      return electron
    },
    process: {
      contextIsolated: true,
      versions: {
        electron: JSON.parse(
          readFileSync(new URL('../node_modules/electron/package.json', import.meta.url), 'utf8')
        ).version
      },
      platform: 'linux'
    },
    console,
    setTimeout: () => 0
  },
  { timeout: 1000 }
)
assert.equal(typeof exposed.api?.project?.open, 'function')
assert.equal(typeof exposed.api?.project?.updateAISettings, 'function')
assert.equal(typeof exposed.api?.auth?.status, 'function')
assert.equal(typeof exposed.api?.sync?.status, 'function')
assert.equal(typeof exposed.api?.sync?.onStatus, 'function')
assert.equal(typeof exposed.api?.sync?.changed, 'function')
assert.equal(typeof exposed.api?.file?.write, 'function')
assert.equal(typeof exposed.api?.file?.replace, 'function')
assert.equal(typeof exposed.api?.file?.importWord, 'function')
assert.equal(typeof exposed.api?.file?.keepWord, 'function')
assert.equal(typeof exposed.api?.rules?.cancel, 'function')
assert.equal(typeof exposed.api?.project?.aiTasks, 'function')
assert.equal(typeof exposed.api?.consistency?.readEvidence, 'function')
console.log('Built preload exposes desktop APIs with sandboxed dependency loading')
