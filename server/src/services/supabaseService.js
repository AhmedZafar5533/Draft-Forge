const { createClient } = require('@supabase/supabase-js')

const supabaseUrl = process.env.SUPABASE_URL
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('[SupabaseService] WARNING: Missing SUPABASE_URL or SUPABASE_ANON_KEY in env variables!')
}

const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseAnonKey || 'placeholder')

/**
 * Verify a Supabase JWT access token.
 * @param {string} token
 * @returns {Promise<Object>}
 */
async function verifyToken(token) {
  if (!token) throw new Error('No token provided')
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) {
    throw new Error(error ? error.message : 'User token verification failed')
  }
  return data.user
}

module.exports = {
  supabase,
  verifyToken
}
