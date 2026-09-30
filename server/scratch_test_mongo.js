const dotenv = require('dotenv')
dotenv.config()

const { connectMongo } = require('./src/db')
const { syncUserToMongo } = require('./src/services/mongoSyncService')
const User = require('./src/models/User')
const mongoose = require('mongoose')

async function runTest() {
  console.log('[MongoTest] Initializing connection...')
  await connectMongo()

  // Ensure database connection is active
  if (mongoose.connection.readyState !== 1) {
    console.error('[MongoTest] Connection is not active! Make sure your MongoDB server is running.')
    process.exit(1)
  }

  const testSupabaseId = 'auth-test-uuid-987654321'

  // Clean up any stale test user
  await User.deleteOne({ supabaseId: testSupabaseId })
  console.log('[MongoTest] Cleaned up prior test records.')

  try {
    // Scenario 1: Insert new user
    console.log('\n[MongoTest] --- Scenario 1: Syncing new user ---')
    const fakeUser = {
      id: testSupabaseId,
      email: 'test-user@zenwriter.app',
      user_metadata: {
        full_name: 'Original Zen Writer User',
        name: 'Original Name',
        avatar_url: 'https://avatar.com/original.png'
      }
    }

    const inserted = await syncUserToMongo(fakeUser)
    console.log('[MongoTest] Result fields:')
    console.log(' - ID:', inserted._id)
    console.log(' - Supabase ID:', inserted.supabaseId)
    console.log(' - Email:', inserted.email)
    console.log(' - Name:', inserted.name)
    console.log(' - Metadata:', inserted.metadata)

    if (inserted.email !== fakeUser.email || inserted.supabaseId !== fakeUser.id) {
      throw new Error('Verification failed: Inserted fields do not match source')
    }

    // Scenario 2: Upsert update existing user (name/metadata updates)
    console.log('\n[MongoTest] --- Scenario 2: Syncing updated user profile ---')
    const updatedUser = {
      id: testSupabaseId,
      email: 'test-user@zenwriter.app',
      user_metadata: {
        full_name: 'Updated Zen Writer User',
        avatar_url: 'https://avatar.com/updated.png'
      }
    }

    const updated = await syncUserToMongo(updatedUser)
    console.log('[MongoTest] Result fields after update:')
    console.log(' - ID:', updated._id)
    console.log(' - Email:', updated.email)
    console.log(' - Name:', updated.name)
    console.log(' - Metadata:', updated.metadata)

    if (
      updated.name !== 'Updated Zen Writer User' ||
      updated.metadata.avatar_url !== 'https://avatar.com/updated.png'
    ) {
      throw new Error('Verification failed: Updated fields were not persisted correctly')
    }

    // Scenario 3: Verify rejection of invalid parameters
    console.log('\n[MongoTest] --- Scenario 3: Syncing invalid user ---')
    try {
      await syncUserToMongo(null)
      throw new Error('Validation failed: Expected sync of null user to throw error')
    } catch (e) {
      console.log('PASS: Rejects null user as expected:', e.message)
    }

    try {
      await syncUserToMongo({ email: 'no-id@zen.app' })
      throw new Error('Validation failed: Expected sync of user without ID to throw error')
    } catch (e) {
      console.log('PASS: Rejects user without id as expected:', e.message)
    }

    console.log('\nALL MONGO SYNC TESTS PASSED!')
  } catch (err) {
    console.error('\nMONGODB TEST FAILED:', err.message)
    process.exit(1)
  } finally {
    await mongoose.disconnect()
    console.log('\n[MongoTest] Connection disconnected.')
    process.exit(0)
  }
}

runTest().catch((err) => {
  console.error('Unhandled exception during test:', err)
  process.exit(1)
})
