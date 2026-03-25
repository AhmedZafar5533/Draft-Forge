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

        const commentMarks = node.marks.filter(
          (mark) => mark.type.name === 'comment'
        )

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

      const commentsArray = Array.from(newCommentsMap.values()).sort(
        (a, b) => a.from - b.from
      )
      
      setComments(commentsArray)
    }

    extractComments()

    // Re-extract comments whenever the document changes.
    // ProseMirror transaction event handles both text and mark changes.
    const handleUpdate = () => {
      extractComments()
    }

    editor.on('transaction', handleUpdate)

    return () => {
      editor.off('transaction', handleUpdate)
    }
  }, [editor])

  return comments
}
