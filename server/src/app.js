const express = require('express');
const cors = require('cors');
const chatRoutes = require('./routes/chatRoutes');
const authRoutes = require('./routes/authRoutes');
const syncRoutes = require('./routes/syncRoutes');
const authMiddleware = require('./middleware/authMiddleware');
const morgan = require('morgan');

const app = express();

// Middleware
app.use(cors());
app.use(morgan('dev'));

// Increase payload size limit (fixes 413 error)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Routes
app.use(authMiddleware);
app.use('/api', chatRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/sync', syncRoutes);

// Global Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('[Express Global Error Handler]:', err.stack || err);
  res.status(500).json({ error: 'Internal Server Error: ' + err.message });
});

module.exports = app;