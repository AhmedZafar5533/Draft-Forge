'use strict'
const { app, BrowserWindow, session } = require('electron')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict')
const directory = path.resolve(process.argv[2])
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'writing-manuscript-review-')))
const timer = setTimeout(() => finish(Error('Review-page check timed out')), 30000)
const checks = []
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
    path.join(directory, 'HUMAN_REVIEW_DESKTOP_CHECK.json'),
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
      webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true }
    })
    await win.loadFile(path.join(directory, 'HUMAN_REVIEW.html'))
    const result = await win.webContents.executeJavaScript(
      `(()=>{const packet=JSON.parse(document.getElementById('packet').textContent);document.getElementById('save').click();const blank=document.getElementById('status').textContent;document.getElementById('reviewer').value='GUI check only';document.getElementById('confirmed').checked=true;document.getElementById('save').click();return{count:document.querySelectorAll('article').length,expected:packet.cases.length,blank,unanswered:document.getElementById('status').textContent,machineScores:packet.cases.some(row=>row.judgement||row.scores||row.variant),text:document.body.textContent}})()`
    )
    assert.equal(result.count, result.expected)
    assert.ok(result.count >= 27)
    assert.equal(result.machineScores, false)
    assert.match(result.blank, /Name the reviewer/)
    assert.match(result.unanswered, /Please complete case/)
    assert.match(result.text, /Author voice remains unmeasured/)
    checks.push(
      'Every actual controller/review case loads with model ratings and variant labels hidden'
    )
    checks.push(
      'Export requires explicit human answers, a named reviewer and manual confirmation; author voice stays unmeasured'
    )
    finish()
  })
  .catch(finish)
