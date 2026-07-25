const mongoose = require('mongoose')

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/zenwriter'

async function connectMongo() {
  try {
    await mongoose.connect(MONGODB_URI)
    console.log('[MongoDB] Connected successfully to database.')
  } catch (err) {
    console.error('[MongoDB] Connection failed:', err.message)
  }
}

module.exports = { connectMongo }
