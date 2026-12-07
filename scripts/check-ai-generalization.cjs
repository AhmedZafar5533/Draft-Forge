'use strict'
// Read-only Electron check of the offline review packet. No provider calls.
const { app, BrowserWindow, session } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'writing-holdout-review-')))
const checks = []
const output = process.argv[2]
const timeout = setTimeout(() => finish(new Error('Review page check timed out')), 30000)
function finish(error) {
  clearTimeout(timeout)
  const report = {
    generatedAt: new Date().toISOString(),
    passed: !error,
    checks,
    error: error?.message || null,
    providerCalls: 0
  }
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report))
  app.exit(error ? 1 : 0)
}
app
  .whenReady()
  .then(async () => {
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (_details, callback) => callback({ cancel: true })
    )
    const win = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
    })
    await win.loadFile(path.join(root, 'docs/milestones/M3_GENERALIZATION_AUTHOR_REVIEW.html'))
    const result = await win.webContents.executeJavaScript(`(() => {
    const packet = JSON.parse(document.getElementById('packet').textContent)
    document.getElementById('save').click()
    const unnamed = document.getElementById('status').textContent
    document.getElementById('reviewer').value = 'GUI check only'
    document.getElementById('confirmed').checked = true
    document.getElementById('save').click()
    return { cases: document.querySelectorAll('#cases article').length, unnamed, unanswered: document.getElementById('status').textContent, voice: document.getElementById('voices').textContent, machineJudgementsExposed: packet.rows.some(row => row.judgement || row.scores || row.semanticScores), sourceCount: packet.rows.reduce((count,row) => count + row.sources.length, 0) }
  })()`)
    assert.equal(result.cases, 20)
    assert.equal(result.machineJudgementsExposed, false)
    assert.ok(result.sourceCount >= 20)
    checks.push('All 20 first-pass cases and their sources load with machine judgements hidden')
    assert.match(result.unnamed, /Name the reviewer/)
    assert.match(result.unanswered, /Please complete/)
    checks.push(
      'Export requires a named reviewer and explicit manual answers; nothing is auto-rated'
    )
    assert.match(result.voice, /pending/)
    checks.push('Author voice remains pending without representative author references')
    finish()
  })
  .catch(finish)
