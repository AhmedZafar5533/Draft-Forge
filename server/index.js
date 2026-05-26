const dotenv = require('dotenv')
dotenv.config()

const app = require('./src/app')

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
