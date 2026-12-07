const express = require('express')
const cors = require('cors')
const rateLimit = require('express-rate-limit')
const chatRoutes = require('./routes/chatRoutes')
const authRoutes = require('./routes/authRoutes')
const syncRoutes = require('./routes/syncRoutes')
const { authMiddleware, requireClientSecret, requireAuth } = require('./middleware/authMiddleware')
const morgan = require('morgan')
const { connectMongo } = require('./db')

// Connect to MongoDB
connectMongo()

const app = express()

// Rate limiting (protects all API endpoints against resource/cost abuse)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 150, // Limit each IP to 150 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again later.' }
})

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. main process, node fetch, or curl)
      if (!origin) return callback(null, true)

      // The OAuth callback page submits tokens back to this backend origin.
      if (process.env.BACKEND_URL && origin === new URL(process.env.BACKEND_URL).origin) {
        return callback(null, true)
      }

      // Allow local development, file protocol, custom app protocols, or null origin
      if (
        origin.startsWith('http://localhost:') ||
        origin.startsWith('file://') ||
        origin.startsWith('app://') ||
        origin === 'null'
      ) {
        return callback(null, true)
      }

      // Reject all other external browser web origins
      return callback(new Error('Not allowed by CORS'))
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    exposedHeaders: ['X-Auth-Rejected', 'X-Request-ID'],
    credentials: true
  })
)
morgan.token('safe-path', (req) => req.path)
app.use(morgan(':method :safe-path :status :response-time ms'))
app.use('/api', apiLimiter)

// Increase payload size limit (fixes 413 error)
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

// Global Soft Auth parses JWT if available (sets req.user)
app.use(authMiddleware)

app.get('/health', (req, res) => res.json({ status: 'ok' }))
app.get('/ready', (req, res) => {
  const { checkReadiness } = require('./services/readiness')
  const readiness = checkReadiness({ mongoState: require('mongoose').connection.readyState })
  res.setHeader('Cache-Control', 'no-store')
  res.status(readiness.ready ? 200 : 503).json(readiness)
})

// Routes with explicit middleware chains
app.use(
  '/api/auth',
  (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    next()
  },
  authRoutes
) // Auth endpoints (contains HTML views and redirects)
app.use('/api/sync', requireClientSecret, requireAuth, syncRoutes) // Sync requires client verification + authed user
app.use('/api', requireClientSecret, requireAuth, chatRoutes) // Chat/AI features require client verification + authed user

// Global Error Handling Middleware
app.use((err, req, res, _next) => {
  console.error('[Express Global Error Handler]:', err.stack || err)
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Internal Server Error' })
})

module.exports = app
