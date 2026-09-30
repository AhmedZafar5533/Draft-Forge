// Old clients saved injected resume records as real conversation turns.
// Only remove the known paired system record, preserving actual user text.
export function normalizeConversationHistory(history = []) {
  const result = []
  for (let i = 0; i < history.length; i++) {
    const current = history[i]
    const next = history[i + 1]
    if (
      current?.role === 'user' &&
      current.content?.startsWith('## STORY BIBLE (canon)') &&
      next?.role === 'assistant' &&
      /^Understood\. I have (?:full context|reviewed the full session history)/.test(
        next.content || ''
      )
    ) {
      i++
      continue
    }
    result.push(current)
  }
  return result
}
