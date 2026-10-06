import { aiRequest } from './aiRequest'
let configuration = null
let configurationAt = 0
const jobs = new Map()
const queries = new Map()
export async function searchConfiguration(token) {
  if (configuration && Date.now() - configurationAt < 300000) return configuration
  const response = await aiRequest('/memory/embedding-config', { token })
  if (!response.ok) return { enabled: false }
  configuration = await response.json()
  configurationAt = Date.now()
  return configuration
}
async function embed(texts, token, signal) {
  const response = await aiRequest('/memory/embeddings', {
    token,
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts })
  })
  const data = await response.json()
  if (!response.ok || !data.enabled) throw new Error(data.error || 'Semantic search unavailable')
  return data.vectors
}
export async function queryEmbeddings(config, texts, token, signal) {
  if (!config?.enabled) return []
  const unique = [...new Set(texts)]
  const missing = unique.filter((text) => !queries.has(`${config.model}:${text}`))
  if (missing.length) {
    const vectors = await embed(missing, token, signal)
    missing.forEach((text, index) => queries.set(`${config.model}:${text}`, vectors[index]))
    while (queries.size > 64) queries.delete(queries.keys().next().value)
  }
  return texts.map((text) => queries.get(`${config.model}:${text}`))
}
export function refreshSearchIndex(projectPath, config, token) {
  if (!config?.enabled || jobs.has(projectPath)) return jobs.get(projectPath)
  const job = (async () => {
    const missing = await window.api.memory.prepareIndex(projectPath, config.model)
    for (let offset = 0; offset < missing.length; offset += 16) {
      const batch = missing.slice(offset, offset + 16)
      const vectors = await embed(
        batch.map((record) => record.text.slice(0, 3000)),
        token
      )
      await window.api.memory.saveVectors(
        projectPath,
        config.model,
        batch.map((record, index) => ({ id: record.id, hash: record.hash, vector: vectors[index] }))
      )
    }
  })().finally(() => jobs.delete(projectPath))
  jobs.set(projectPath, job)
  return job
}
