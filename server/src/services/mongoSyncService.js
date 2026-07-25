const User = require('../models/User')

/**
 * Synchronizes/Upserts a Supabase user into MongoDB.
 * @param {Object} supabaseUser - Supabase user object containing id, email, user_metadata, etc.
 * @returns {Promise<Object>} The synced MongoDB User document
 */
async function syncUserToMongo(supabaseUser) {
  if (!supabaseUser || !supabaseUser.id) {
    throw new Error('[MongoSync] Cannot sync user: missing supabaseUser or id')
  }

  const supabaseId = supabaseUser.id
  const email = supabaseUser.email || ''
  
  // Extract name from user metadata or construct it
  const metadata = supabaseUser.user_metadata || {}
  const name = metadata.full_name || metadata.name || email.split('@')[0] || 'User'

  try {
    const syncedUser = await User.findOneAndUpdate(
      { supabaseId },
      {
        $set: {
          email,
          name,
          lastActiveAt: new Date(),
          metadata
        }
      },
      {
        new: true,
        upsert: true,
        runValidators: true
      }
    )
    console.log('[MongoSync] Successfully synced user to MongoDB:', syncedUser.email)
    return syncedUser
  } catch (err) {
    console.error('[MongoSync] Error syncing user to MongoDB:', err.message)
    throw err
  }
}

module.exports = { syncUserToMongo }
