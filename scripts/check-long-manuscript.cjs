'use strict'
const { app, BrowserWindow, session } = require('electron')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict')
const directory = path.resolve('docs/milestones/M3_LONG_MANUSCRIPT')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'writing-long-review-')))
const checks = []
const timer = setTimeout(() => finish(Error('Review-page check timed out')), 30000)
function finish(error) {
  clearTimeout(timer)
  const result = {
    generatedAt: new Date().toISOString(),
    passed: !error,
    checks,
    error: error?.message || null,
    providerCalls: 0,
    humanReview: 'pending'
  }
  fs.writeFileSync(
    path.join(directory, 'DESKTOP_REVIEW_CHECK.json'),
    JSON.stringify(result, null, 2) + '\n'
  )
  console.log(JSON.stringify(result))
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
    await win.loadFile(path.join(directory, 'AUTHOR_REVIEW.html'))
    const first = await win.webContents.executeJavaScript(
      `(()=>{const packet=JSON.parse(document.getElementById('packet').textContent);document.getElementById('save').click();return{cases:document.querySelectorAll('#cases article').length,error:document.getElementById('status').textContent,judgeShown:packet.rows.some(row=>row.judgement||row.semanticScores),voice:document.getElementById('voices').textContent}})()`
    )
    assert.equal(first.cases, 19)
    assert.equal(first.judgeShown, false)
    assert.match(first.error, /Name the reviewer/)
    assert.match(first.voice, /pending/)
    checks.push(
      'All 14 structured-answer cases, including failures, and five reference-assisted review cases load; model ratings hidden and export requires manual reviewer confirmation'
    )
    await win.loadFile(path.join(directory, 'PROSE_REVIEW.html'))
    const second = await win.webContents.executeJavaScript(
      `({cases:document.querySelectorAll('article').length,details:document.querySelectorAll('details').length,scripts:document.scripts.length,text:document.body.textContent})`
    )
    assert.equal(second.cases, 14)
    assert.equal(second.details, 28)
    assert.equal(second.scripts, 0)
    assert.match(second.text, /no human judgement/)
    checks.push(
      'All 14 actual prose responses load with separate delivered evidence and full reference chapters; no scripts or fabricated human ratings'
    )
    finish()
  })
  .catch(finish)
