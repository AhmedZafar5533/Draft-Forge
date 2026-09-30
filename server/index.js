const dotenv = require('dotenv')
dotenv.config()

const app = require('./src/app')
const path = require('node:path')
const { pruneAIData } = require('./src/services/dataRetention')
const cleanData = () => {
  try {
    const deleted = pruneAIData(path.join(__dirname, 'data'), {
      metricsDays: Number(process.env.AI_METRICS_RETENTION_DAYS || 30),
      usageDays: Number(process.env.AI_USAGE_RETENTION_DAYS || 7),
      dryRun: false
    })
    if (deleted.length)
      console.log('[Retention] Removed expired operational records:', deleted.length)
  } catch (error) {
    console.error('[Retention]', error.message)
  }
}
cleanData()
setInterval(cleanData, 86400000).unref()

const port = process.env.PORT || 3001

// Process-level Error Handlers to prevent backend crashes
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] Unhandled Rejection at:', promise, 'reason:', reason)
})

process.on('uncaughtException', (error) => {
  console.error('[Process] Uncaught Exception thrown:', error)
})

app.listen(port, () => {
  console.log(`AI Server running on http://localhost:${port}`)
})
