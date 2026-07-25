import { useState, useEffect } from 'react'

/**
 * Hook to extract and maintain a list of all inline comments from the TipTap editor state.
 * Works by iterating over the document's nodes and finding marks of type `comment`.
 */
export const useComments = (editor) => {
  const [comments, setComments] = useState([])

  useEffect(() => {
    if (!editor) {
      setComments([])
      return
    }

    const extractComments = () => {
      const newCommentsMap = new Map()

      editor.state.doc.descendants((node, pos) => {
        if (!node.isText) return true

        const commentMarks = node.marks.filter((mark) => mark.type.name === 'comment')

        commentMarks.forEach((mark) => {
          const { id, text, timestamp } = mark.attrs

          if (!newCommentsMap.has(id)) {
            newCommentsMap.set(id, {
              id,
              text: text || '',
              timestamp: timestamp || Date.now(),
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

      setComments(commentsArray)
    }

    extractComments()

    let timer = null
    const handleUpdate = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        if (!editor.isDestroyed) {
          extractComments()
        }
      }, 300)
    }

    editor.on('update', handleUpdate)

    return () => {
      if (timer) clearTimeout(timer)
      editor.off('update', handleUpdate)
    }
  }, [editor])

  return comments
}
