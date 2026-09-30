const { createClient } = require('@supabase/supabase-js')

const rawUrl = (process.env.SUPABASE_URL || '').trim()
const rawKey = (process.env.SUPABASE_ANON_KEY || '').trim().replace(/^e(?=ey)/, '')

if (!rawUrl || !rawKey) {
  console.warn(
    '[SupabaseService] WARNING: Missing SUPABASE_URL or SUPABASE_ANON_KEY in env variables!'
  )
}

const supabaseUrl = rawUrl || 'https://placeholder.supabase.co'
const supabaseAnonKey = rawKey || 'placeholder'
const supabase = createClient(supabaseUrl, supabaseAnonKey)

const { createTokenVerifier } = require('./tokenVerifier')
const verifyToken = createTokenVerifier(supabase)

module.exports = { supabase, verifyToken }
