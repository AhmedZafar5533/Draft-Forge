// Writing Statistics Store — persists daily word counts per project via electron-store
let store = null
let initialized = false

async function getStore() {
  if (!initialized) {
    try {
      const StoreModule = await import('electron-store')
      const StoreClass = StoreModule.default?.default || StoreModule.default || StoreModule
      store = new StoreClass({
        name: 'writing_stats',
        defaults: {}
      })
      initialized = true
    } catch (e) {
      console.error('[WritingStatsStore] Could not instantiate Store:', e)
    }
  }
  return store
}

function todayKey() {
  const d = new Date()
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getSafeProjectId(projectId) {
  return typeof projectId === 'string' ? projectId.replace(/[^a-zA-Z0-9]/g, '_') : 'unknown_project'
}

/**
 * Record word delta for today. Atomically increments today's entry.
 * @param {string} projectId
 * @param {number} wordsDelta - net words added (can be negative)
 * @param {number} minutesDelta - approximate minutes spent
 * @param {string} fileId - ID of the file being edited
 * @param {string} fileName - Name of the file being edited
 */
export async function recordDailyStats(
  projectId,
  wordsDelta,
  minutesDelta = 0,
  fileId = null,
  fileName = null
) {
  if (!projectId) return false
  try {
    const s = await getStore()
    if (!s) return false

    const safeId = getSafeProjectId(projectId)
    const day = todayKey()
    const key = `stats.${safeId}.daily.${day}`
    const existing = s.get(key) || { words: 0, deletedWords: 0, sessions: 0, minutes: 0, files: {} }

    existing.words = Math.max(0, existing.words + (wordsDelta || 0))
    if (!existing.deletedWords) existing.deletedWords = 0
    if (wordsDelta < 0) {
      existing.deletedWords += Math.abs(wordsDelta)
    }

    existing.minutes = Math.max(0, existing.minutes + (minutesDelta || 0))

    if (!existing.files) existing.files = {}

    // Track file-level additions/deletions
    if (fileId && wordsDelta !== 0) {
      if (!existing.files[fileId]) {
        existing.files[fileId] = { name: fileName || 'Unknown Document', words: 0, deletedWords: 0 }
      }
      existing.files[fileId].name = fileName || existing.files[fileId].name // update name in case it changed
      if (!existing.files[fileId].deletedWords) {
        existing.files[fileId].deletedWords = 0
      }

      if (wordsDelta > 0) {
        existing.files[fileId].words += wordsDelta
      } else {
        existing.files[fileId].words = Math.max(0, existing.files[fileId].words + wordsDelta)
        existing.files[fileId].deletedWords += Math.abs(wordsDelta)
      }
    }

    s.set(key, existing)
    return true
  } catch (error) {
    console.error('[WritingStatsStore] Error recording stats:', error)
    return false
  }
}

/**
 * Increment session count for today.
 */
export async function incrementSessionCount(projectId) {
  if (!projectId) return
  try {
    const s = await getStore()
    if (!s) return

    const safeId = getSafeProjectId(projectId)
    const day = todayKey()
    const key = `stats.${safeId}.daily.${day}`
    const existing = s.get(key) || { words: 0, deletedWords: 0, sessions: 0, minutes: 0, files: {} }
    existing.sessions = (existing.sessions || 0) + 1
    s.set(key, existing)
  } catch (error) {
    console.error('[WritingStatsStore] Error incrementing session:', error)
  }
}

/**
 * Get all stats for a project.
 * @returns {{ daily: Record<string, {words:number, sessions:number, minutes:number, files:Record<string, {name:string, words:number}>}> } | null}
 */
export async function getWritingStats(projectId) {
  if (!projectId) return null
  try {
    const s = await getStore()
    if (!s) return null

    const safeId = getSafeProjectId(projectId)
    return s.get(`stats.${safeId}`) || { daily: {} }
  } catch (error) {
    console.error('[WritingStatsStore] Error reading stats:', error)
    return null
  }
}

export async function clearWritingStats(projectId) {
  if (!projectId) return
  try {
    const s = await getStore()
    if (!s) return
    const safeId = getSafeProjectId(projectId)
    s.delete(`stats.${safeId}`)
  } catch (error) {
    console.error('[WritingStatsStore] Error clearing stats:', error)
  }
}
