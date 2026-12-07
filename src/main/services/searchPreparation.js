import fs from 'node:fs'
import { resolveWithin } from './projectPaths.js'

const projects = new Map()
export function searchPreparation(project) {
  if (!projects.has(project)) {
    if (projects.size >= 3) projects.delete(projects.keys().next().value)
    projects.set(project, new Map())
  }
  const entries = projects.get(project),
    active = new Set()
  return {
    async chunks(file, read, build) {
      active.add(file.id)
      let stamp
      try {
        stamp = JSON.stringify([
          file.name,
          file.filePath,
          ...[file.filePath, file.filePath?.replace(/\.docx$/, '.json')].map((relative) => {
            if (!relative) return null
            const target = resolveWithin(project, relative)
            if (!fs.existsSync(target)) return null
            const stat = fs.statSync(target, { bigint: true })
            return [stat.size, stat.mtimeNs, stat.ctimeNs, stat.ino].map(String)
          })
        ])
      } catch {
        stamp = null
      }
      if (stamp && entries.get(file.id)?.stamp === stamp) return entries.get(file.id).chunks
      const result = await read(file)
      if (!result.success) {
        entries.delete(file.id)
        return []
      }
      const chunks = build(result.content)
      if (stamp) entries.set(file.id, { stamp, chunks })
      return chunks
    },
    prune() {
      for (const id of entries.keys()) if (!active.has(id)) entries.delete(id)
    }
  }
}
