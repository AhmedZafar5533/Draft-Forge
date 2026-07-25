const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const chatRoutes = require('./routes/chatRoutes');
const authRoutes = require('./routes/authRoutes');
const syncRoutes = require('./routes/syncRoutes');
const { authMiddleware, requireClientSecret, requireAuth } = require('./middleware/authMiddleware');
const morgan = require('morgan');
const { connectMongo } = require('./db');

// Connect to MongoDB
connectMongo();

const app = express();

// Rate limiting (protects all API endpoints against resource/cost abuse)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 150, // Limit each IP to 150 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again later.' }
});

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. main process, node fetch, or curl)
    if (!origin) return callback(null, true)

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
  credentials: true
}));
app.use(morgan('dev'));
app.use('/api', apiLimiter);

// Increase payload size limit (fixes 413 error)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Global Soft Auth parses JWT if available (sets req.user)
app.use(authMiddleware);

// Routes with explicit middleware chains
app.use('/api/auth', authRoutes); // Auth endpoints (contains HTML views and redirects)
app.use('/api/sync', requireClientSecret, requireAuth, syncRoutes); // Sync requires client verification + authed user
app.use('/api', requireClientSecret, requireAuth, chatRoutes); // Chat/AI features require client verification + authed user

// Global Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('[Express Global Error Handler]:', err.stack || err);
  res.status(500).json({ error: 'Internal Server Error: ' + err.message });
});

module.exports = app;