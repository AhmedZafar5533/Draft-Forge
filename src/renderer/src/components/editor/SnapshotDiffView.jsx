import React, { useMemo, useState, useEffect } from 'react'
import * as Diff from 'diff'
import { ArrowLeft, RotateCcw, Eye, FileDiff } from 'lucide-react'
import { useEditor, EditorContent } from '@tiptap/react'
import { generateHTML } from '@tiptap/html'
import { getEditorExtensions } from './editorConfig'
import { useStore } from '../../store/store'

const SnapshotDiffView = ({ snapshotContent, currentContent, onClose, onRestore }) => {
  const [showDiff, setShowDiff] = useState(true)
  const { fontFamily, fontSize } = useStore()

  // 1. Read-only Editor for "Clean" Visual View
  const snapshotEditor = useEditor({
    editable: false,
    extensions: getEditorExtensions(),
    content: snapshotContent,
    editorProps: {
      attributes: {
        class:
          'focus:outline-none max-w-none min-h-[50vh] prose-img:rounded-xl prose-headings:font-medium prose-p:leading-relaxed prose-a:no-underline hover:prose-a:underline',
        style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}px; line-height: 1.8;`
      }
    }
  })

  // Sync content
  useEffect(() => {
    if (snapshotEditor && snapshotContent) {
      snapshotEditor.commands.setContent(snapshotContent)
    }
  }, [snapshotContent, snapshotEditor])

  // Sync styles
  useEffect(() => {
    if (snapshotEditor) {
      snapshotEditor.setOptions({
        editorProps: {
          attributes: {
            class:
              'focus:outline-none max-w-none min-h-[50vh] prose-img:rounded-xl prose-headings:font-medium prose-p:leading-relaxed prose-a:no-underline hover:prose-a:underline',
            style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}px; line-height: 1.8;`
          }
        }
      })
    }
  }, [snapshotEditor, fontFamily, fontSize])

  // 2. Block-Level Diff Logic (HTML Generation)
  const diffElements = useMemo(() => {
    const snapshotBlocks = snapshotContent?.content || []
    const currentBlocks = currentContent?.content || []

    // Compare blocks by stringifying JSON (deep equality equivalent)
    const snapshotJson = snapshotBlocks.map((b) => JSON.stringify(b))
    const currentJson = currentBlocks.map((b) => JSON.stringify(b))

    // Diff Arrays: (Current, Snapshot) -> removed=New(Green), added=Old(Red)
    const d = Diff.diffArrays(currentJson, snapshotJson)
    const extensions = getEditorExtensions()

    return d.map((part, i) => {
      // Parse JSON back to blocks
      const blocks = part.value.map((jsonStr) => JSON.parse(jsonStr))

      // Generate HTML for these blocks
      // We wrap them in a 'doc' so Tiptap generates correct block HTML
      let html = ''
      try {
        html = generateHTML({ type: 'doc', content: blocks }, extensions)
      } catch (e) {
        // console.error('Diff HTML Gen Error', e)
        useStore.getState().addNotification('error', 'Error rendering diff')
        html = '<p class="text-red-500">[Error rendering diff block]</p>'
      }

      // Determine Style
      let wrapperClass = 'mb-1'
      let badge = null

      if (part.added) {
        // Exists in Snapshot, removed in Current (Old) -> Red
        // pt-8 prevents overlapping badge
        wrapperClass =
          'bg-red-50 dark:bg-red-900/20 border-l-4 border-red-500 pl-4 py-2 pt-8 relative group'
        badge = (
          <span className="absolute right-2 top-2 text-[10px] font-bold text-red-500 uppercase tracking-wider opacity-60 select-none bg-white/50 dark:bg-black/20 px-1 rounded z-10">
            Removed
          </span>
        )
      } else if (part.removed) {
        // Exists in Current, not in Snapshot (New) -> Green
        wrapperClass =
          'bg-green-50 dark:bg-green-900/20 border-l-4 border-green-500 pl-4 py-2 pt-8 relative group'
        badge = (
          <span className="absolute right-2 top-2 text-[10px] font-bold text-green-600 uppercase tracking-wider opacity-60 select-none bg-white/50 dark:bg-black/20 px-1 rounded z-10">
            Added
          </span>
        )
      } else {
        // Unchanged
        wrapperClass =
          'opacity-50 hover:opacity-100 transition-opacity pl-4 border-l-4 border-transparent'
      }

      return (
        <div key={i} className={wrapperClass}>
          {badge}
          {/* Render HTML. Since we trust local Tiptap gen, it's relatively safe. */}
          <div
            dangerouslySetInnerHTML={{ __html: html }}
            className="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0 relative z-0"
          />
        </div>
      )
    })
  }, [snapshotContent, currentContent])

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-100 dark:bg-black/90 font-sans z-30 absolute inset-0 overflow-hidden animate-in fade-in slide-in-from-right-4 duration-300">
      {/* Header */}
      <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-6 py-4 flex items-center justify-between shadow-sm z-50 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onClose}
            className="p-2 -ml-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
          >
            <ArrowLeft size={20} className="text-gray-600 dark:text-gray-300" />
          </button>
          <div>
            <h3 className="font-bold text-gray-800 dark:text-gray-100">
              {showDiff ? 'Snapshot Diff' : 'Snapshot Preview'}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {showDiff ? (
                <>
                  <span className="text-green-600 font-bold">Green: New</span> |{' '}
                  <span className="text-red-500 font-bold">Red: Old</span>
                </>
              ) : (
                'Viewing historical version'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg mr-4">
            <button
              onClick={() => setShowDiff(false)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5
                    ${!showDiff ? 'bg-white dark:bg-neutral-700 shadow-sm text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}
                 `}
            >
              <Eye size={14} />
              Clean
            </button>
            <button
              onClick={() => setShowDiff(true)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5
                    ${showDiff ? 'bg-white dark:bg-neutral-700 shadow-sm text-orange-600 dark:text-orange-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}
                 `}
            >
              <FileDiff size={14} />
              Diff
            </button>
          </div>

          <button
            onClick={onRestore}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-2"
          >
            <RotateCcw size={16} />
            Restore Version
          </button>
        </div>
      </div>

      {/* Content Paper */}
      <div className="flex-1 overflow-y-auto w-full relative">
        <div className="min-h-full flex justify-center items-start p-8 lg:p-12">
          <div className="w-full max-w-3xl bg-white dark:bg-neutral-900 shadow-xl min-h-[50vh] h-fit p-12 rounded-xl ring-1 ring-gray-900/5 dark:ring-white/10 mb-8 transition-all">
            <div
              className="prose dark:prose-invert max-w-none font-serif text-lg leading-relaxed whitespace-pre-wrap break-words"
              style={{ fontFamily: `"${fontFamily}", serif`, fontSize: `${fontSize}px` }}
            >
              {showDiff ? diffElements : <EditorContent editor={snapshotEditor} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default SnapshotDiffView
