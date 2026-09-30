/**
 * textUtils.js - Shared utilities for text processing and manuscript traversal
 */

/**
 * Recursively extract clean plain text from ProseMirror JSON nodes, stringified JSON, or raw text.
 * @param {any} content
 * @returns {string}
 */
export const extractPlainText = (content) => {
  if (!content) return ''

  if (typeof content === 'object') {
    const extract = (node) => {
      if (!node) return ''
      if (node.text) return node.text
      if (node.type === 'hardBreak') return '\n'
      if (node.content && Array.isArray(node.content)) {
        const textblocks = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])
        const children = node.content.map(extract).filter(Boolean)
        return textblocks.has(node.type) ? children.join('') : children.join('\n')
      }
      return ''
    }
    return extract(content).trim()
  }

  if (typeof content === 'string') {
    const trimmed = content.trim()

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        return extractPlainText(parsed)
      } catch {
        // Fall through
      }
    }
    if (/<[a-z][\s\S]*>/i.test(trimmed)) {
      const formattedHtml = trimmed
        .replace(/<\/p>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n')
        .replace(/<\/li>/gi, '\n')

      if (typeof DOMParser !== 'undefined') {
        try {
          const doc = new DOMParser().parseFromString(formattedHtml, 'text/html')
          return (doc.body.textContent || doc.body.innerText || '').trim()
        } catch {
          // Fallback
        }
      }
      return trimmed.replace(/<[^>]+>/g, '').trim()
    }
    return trimmed
  }

  return String(content)
}

/**
 * Traverse the project manifest tree in depth-first order starting from root.
 * Follows the visual reading order seen in the Binder (via `children` arrays).
 * Excludes notes, folders, and non-manuscript files (like 'ai-chat').
 *
 * @param {Record<string, any>} items
 * @returns {Array<any>}
 */
export const getOrderedManuscriptFiles = (items) => {
  if (!items || typeof items !== 'object') return []

  const orderedFiles = []
  const visited = new Set()

  function walk(id) {
    if (!id || visited.has(id)) return
    visited.add(id)

    const item = items[id]
    if (!item) return

    // If item is a manuscript document, include it
    if (item.type === 'file' && item.id !== 'ai-chat') {
      orderedFiles.push(item)
    }

    // Traverse children in strict sequential order
    if (Array.isArray(item.children)) {
      for (const childId of item.children) {
        walk(childId)
      }
    }
  }

  if (items.root) {
    walk('root')
  }

  // Graceful fallback for any files not reachable from root (orphans)
  Object.values(items).forEach((item) => {
    if (item && item.type === 'file' && item.id !== 'ai-chat' && !visited.has(item.id)) {
      orderedFiles.push(item)
    }
  })

  return orderedFiles
}
