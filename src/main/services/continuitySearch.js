import { terms } from '../../shared/aiContext.js'
import { extractPlainText } from '../../renderer/src/utils/textUtils.js'

// Search cues locate original prose; they never establish facts or contradictions.
const properties = {
  age: /\b(?:years?[- ]old|had stood|age[ds]?|built|founded)\b/i,
  anatomy:
    /\b(?:thumb|finger|hand|arm|leg|foot|feet|eye|ear|injur\w*|amputat\w*|missing|prosthe\w*)\b/i,
  life: /\b(?:alive|dead|died|death|infirmary|reviv\w*)\b/i,
  custody:
    /\b(?:held|holds|carried|entrusted|handed|owned|borrowed|returned|possession|custody)\b/i,
  location: /\b(?:arrived|departed|crossing|journey|aboard|travel\w*)\b/i
}
function focusedWindow(text, offset, allowance, property) {
  const preview = text.slice(offset, Math.min(allowance, offset + 1000))
  const cue =
    property === 'anatomy'
      ? /\b(?:missing|lost|empty|no)\b[^.!?\n]{0,80}\b(?:thumb|finger|hand|arm|leg|foot|eye|ear)\b/i
      : property === 'age'
        ? /\b(?:years?[- ]old|had stood|aged)\b/i
        : null
  const match = cue?.exec(preview)
  const start = match
    ? Math.max(0, Math.min(Math.max(0, allowance - 1000), offset + match.index - 450))
    : offset
  return { start, text: text.slice(start, Math.min(allowance, start + 1000)) }
}
export async function searchContinuityPassages({ draft, files, readFile, masterFile }) {
  if (!draft) return { passages: [], scannedCharacters: 0, omittedCharacters: 0, omittedFiles: 0 }
  const query = new Set(terms(draft))
  const activeProperties = Object.entries(properties).filter(([, pattern]) => pattern.test(draft))
  const anatomyTerms = new Set(
    terms(draft).filter((word) => /^(thumb|finger|hand|arm|leg|foot|feet|eye|ear)$/.test(word))
  )
  const availableLabels = [
    ...new Set(
      ['characters', 'locations', 'key_items'].flatMap((kind) =>
        Object.entries(masterFile?.[kind] || {}).flatMap(([name, item]) => [
          name,
          ...(Array.isArray(item?.aliases) ? item.aliases : [])
        ])
      )
    )
  ]
    .filter((label) => typeof label === 'string' && label.length <= 200)
    .map((label) => ({ label, words: terms(label) }))
    .filter(({ words }) => words.length && words.every((word) => query.has(word)))
  const labels = availableLabels.slice(0, 128)
  const selectedFiles =
    files.length <= 64
      ? files
      : Array.from({ length: 64 }, (_, i) => files[Math.floor((i * (files.length - 1)) / 63)])
  const candidates = []
  let scannedCharacters = 0,
    omittedCharacters = 0
  const unreadable = []
  for (const file of selectedFiles) {
    let response
    try {
      response = await readFile(file)
    } catch {
      unreadable.push(file.id)
      continue
    }
    if (!response?.success) {
      unreadable.push(file.id)
      continue
    }
    const text = extractPlainText(response.content).trim()
    const allowance = Math.max(0, Math.min(text.length, Math.floor(500000 / selectedFiles.length)))
    scannedCharacters += allowance
    omittedCharacters += text.length - allowance
    for (let offset = 0; offset < allowance; offset += 720) {
      const end = Math.min(allowance, offset + 1000)
      const passage = text.slice(offset, end)
      const tokens = new Set(terms(passage))
      const matchingLabels = labels.filter(({ words }) => words.every((word) => tokens.has(word)))
      const matchingProperties = activeProperties.filter(([, pattern]) => pattern.test(passage))
      // Require both a recurring entity and a relevant property, rather than generic shared words.
      if (!matchingLabels.length || !matchingProperties.length) continue
      const overlap = [...tokens].filter((word) => query.has(word)).length
      const { label, words } = matchingLabels.reduce((best, item) =>
        item.words.length > best.words.length ? item : best
      )
      for (const [property] of matchingProperties) {
        const specificProperty =
          property === 'anatomy'
            ? [...anatomyTerms].filter((word) => tokens.has(word)).length * 4 +
              (/\b(?:missing|lost|empty|amputat\w*|prosthe\w*|no (?:left|right))\b/i.test(passage)
                ? 6
                : 0)
            : property === 'age' && /\b(?:years?[- ]old|had stood|aged)\b/i.test(passage)
              ? 8
              : 0
        candidates.push({
          file,
          ...focusedWindow(text, offset, allowance, property),
          property,
          label,
          score: overlap / Math.sqrt(Math.max(1, tokens.size)) + words.length + specificProperty
        })
      }
    }
  }
  candidates.sort(
    (a, b) =>
      b.score - a.score || files.indexOf(a.file) - files.indexOf(b.file) || a.start - b.start
  )
  const groups = new Map()
  // Reserve a turn per property, so names from one busy scene cannot consume every slot.
  for (const [property] of activeProperties)
    for (const candidate of candidates.filter((item) => item.property === property)) {
      const key = property
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(candidate)
    }
  const passages = [],
    seen = new Set()
  while (passages.length < 6 && [...groups.values()].some((group) => group.length)) {
    for (const group of groups.values()) {
      let candidate
      while (group.length) {
        const next = group.shift()
        if (
          seen.has(`${next.file.id}:${next.start}`) ||
          passages.some(
            (chosen) => chosen.file.id === next.file.id && Math.abs(chosen.start - next.start) < 600
          )
        )
          continue
        candidate = next
        break
      }
      if (!candidate) continue
      const key = `${candidate.file.id}:${candidate.start}`
      seen.add(key)
      passages.push(candidate)
      if (passages.length === 6) break
    }
  }
  return {
    passages,
    scannedCharacters,
    omittedCharacters,
    omittedFiles: files.length - selectedFiles.length,
    omittedLabels: availableLabels.length - labels.length,
    unreadable
  }
}
