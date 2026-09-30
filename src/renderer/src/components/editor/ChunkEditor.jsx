import PropTypes from 'prop-types'
import React, { useEffect, useRef, useMemo, useCallback } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { getEditorExtensions } from './editorConfig'
import { useStore } from '../../store/store'
const ChunkEditor = ({ fileId, chunkId, index, setContainerHeight }) => {
  const chunkData = useStore(
    useCallback((state) => state.items[fileId]?.chunks?.[chunkId], [fileId, chunkId])
  )
  const updateChunkContent = useStore((state) => state.updateChunkContent)
  const fontFamily = useStore((state) => state.fontFamily)
  const fontSize = useStore((state) => state.fontSize)
  const extensions = useMemo(() => getEditorExtensions(), [])
  const saveTimeout = useRef(null)
  const editor = useEditor(
    {
      extensions,
      content: chunkData?.content || {
        type: 'doc',
        content: [
          {
            type: 'paragraph'
          }
        ]
      },
      editorProps: {
        attributes: {
          class:
            'prose prose-lg prose-stone dark:prose-invert focus:outline-none max-w-none prose-img:rounded-xl prose-headings:font-serif',
          style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}pt; line-height: 1.8;`,
          spellcheck: 'false'
        },
        handleKeyDown: (view, event) => {
          if (event.key === 'ArrowUp') {
            const { selection } = view.state
            if (selection.empty && selection.from === 1) {
              window.dispatchEvent(
                new CustomEvent('focus-chunk', {
                  detail: {
                    fileId,
                    index: index - 1,
                    pos: 'end'
                  }
                })
              )
              return true
            }
          }
          if (event.key === 'ArrowDown') {
            const { selection, doc } = view.state
            if (selection.empty && selection.from === doc.content.size - 1) {
              window.dispatchEvent(
                new CustomEvent('focus-chunk', {
                  detail: {
                    fileId,
                    index: index + 1,
                    pos: 'start'
                  }
                })
              )
              return true
            }
          }
          if (event.key === 'Backspace') {
            const { selection } = view.state
            if (selection.empty && selection.from === 1 && index > 0) {
              window.dispatchEvent(
                new CustomEvent('merge-chunk', {
                  detail: {
                    fileId,
                    chunkId,
                    index
                  }
                })
              )
              return true
            }
          }
          return false
        }
      },
      onUpdate: ({ editor }) => {
        if (saveTimeout.current) clearTimeout(saveTimeout.current)
        saveTimeout.current = setTimeout(() => {
          updateChunkContent(fileId, chunkId, editor.getJSON())
        }, 1000)

        // Mark splittable if too large (soft-split)
        if (editor.state.doc.textContent.length > 10000) {
          // Approx 2000 words
          // Dispatch event or update store
        }
      }
    },
    [fontFamily, fontSize]
  )

  // Focus Listener
  useEffect(() => {
    const handleFocus = (e) => {
      if (e.detail.fileId === fileId && e.detail.index === index && editor) {
        if (e.detail.pos === 'start') {
          editor.commands.focus('start')
        } else if (e.detail.pos === 'end') {
          editor.commands.focus('end')
        }
      }
    }
    window.addEventListener('focus-chunk', handleFocus)
    return () => window.removeEventListener('focus-chunk', handleFocus)
  }, [editor, fileId, index])

  // Container height syncing on resize or mount
  const innerRef = useRef(null)
  useEffect(() => {
    if (!innerRef.current) return
    const observer = new ResizeObserver((entries) => {
      for (let entry of entries) {
        setContainerHeight(entry.contentRect.height)
      }
    })
    observer.observe(innerRef.current)
    return () => observer.disconnect()
  }, [setContainerHeight])
  if (!editor) return null
  return (
    <div ref={innerRef} className="chunk-editor-inner mb-6">
      <EditorContent editor={editor} />
    </div>
  )
}
ChunkEditor.propTypes = {
  chunkId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  fileId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  index: PropTypes.number,
  isActive: PropTypes.bool,
  setContainerHeight: PropTypes.func,
  totalChunks: PropTypes.number
}
export default React.memo(ChunkEditor)
