import { useEditorProjection } from './useEditorProjection'

/**
 * Hook to extract and maintain a list of all inline comments from the TipTap editor state.
 * Works by iterating over the document's nodes and finding marks of type `comment`.
 */
function extractComments(document) {
  const newCommentsMap = new Map()

  document.descendants((node, pos) => {
    if (!node.isText) return true

    const commentMarks = node.marks.filter((mark) => mark.type.name === 'comment')

    commentMarks.forEach((mark) => {
      const { id, text, timestamp } = mark.attrs

      if (!newCommentsMap.has(id)) {
        newCommentsMap.set(id, {
          id,
          text: text || '',
          timestamp: timestamp || null,
          from: pos,
          to: pos + node.nodeSize,
          quote: node.text
        })
      } else {
        // Mark spans multiple nodes. Extend the end position & quote.
        const existing = newCommentsMap.get(id)
        existing.to = pos + node.nodeSize
        existing.quote += node.text
      }
    })
    return true
  })

  const commentsArray = Array.from(newCommentsMap.values()).sort((a, b) => a.from - b.from)

  return commentsArray
}

export const useComments = (editor) => useEditorProjection(editor, extractComments, 300)
