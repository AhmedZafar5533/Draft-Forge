import React, { useState, useRef, useCallback } from 'react'
import { Wand2, Maximize2, Plus, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from '../ui/Tooltip'
import AIChatTab from '../ui/AIChatTab'

const AISidebar = () => {
  const isAISidebarOpen = useStore((state) => state.isAISidebarOpen)
  const closeAISidebar = useStore((state) => state.closeAISidebar)
  const openTab = useStore((state) => state.openTab)
  const rightSidebarWidth = useStore((state) => state.rightSidebarWidth)
  const setRightSidebarWidth = useStore((state) => state.setRightSidebarWidth)
  const windowWidth = useStore((state) => state.windowWidth)

  const createNewChat = useAIStore((state) => state.createNewChat)
  const isGenerating = useAIStore((state) => state.isGenerating)

  const isOverlayMode = windowWidth < 900
  const sidebarRef = useRef(null)
  const [isResizing, setIsResizing] = useState(false)

  /* ── Resize handle ── */
  const startResizing = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])

  const stopResizing = useCallback(() => setIsResizing(false), [])

  const resize = useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        const newWidth = window.innerWidth - e.clientX
        if (newWidth >= 320 && newWidth <= 600) {
          setRightSidebarWidth(newWidth)
        }
      }
    },
    [isResizing, setRightSidebarWidth]
  )

  React.useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize)
      window.addEventListener('mouseup', stopResizing)
    } else {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
    return () => {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
  }, [isResizing, resize, stopResizing])

  // Action: Expand into full tab smoothly
  const handleExpandToFullTab = () => {
    closeAISidebar()
    openTab('ai-chat')
  }

  if (!isAISidebarOpen) return null

  return (
    <aside
      ref={sidebarRef}
      style={{
        width: isOverlayMode ? 360 : rightSidebarWidth || 380,
        transition: isResizing
          ? 'none'
          : 'width 0.35s cubic-bezier(0.16, 1, 0.3, 1), transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease'
      }}
      className={`
        flex flex-col h-full bg-white dark:bg-[#191919] border-l border-neutral-200/80 dark:border-neutral-800/80 shadow-xl shrink-0 z-30 relative overflow-hidden select-none animate-in fade-in slide-in-from-right-6 duration-300
        ${isOverlayMode ? 'fixed right-0 top-8 bottom-0 z-50' : 'relative'}
      `}
    >
      {/* Resizer Handle */}
      {!isOverlayMode && (
        <div
          onMouseDown={startResizing}
          className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-purple-500/30 active:bg-purple-600 transition-colors z-50 group"
        >
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 rounded-full bg-neutral-300 dark:bg-neutral-700 group-hover:bg-purple-500 transition-colors" />
        </div>
      )}

      {/* ── Muse AI Minimalist Header ── */}
      <div className="px-4 py-3 border-b border-neutral-200/80 dark:border-neutral-800/80 flex items-center justify-between bg-white dark:bg-[#191919] shrink-0 z-10">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center">
            <Wand2 size={13} className={isGenerating ? 'animate-spin' : ''} />
          </div>
          <span className="font-semibold text-xs text-neutral-800 dark:text-neutral-200 tracking-tight flex items-center gap-1.5">
            Muse AI
            {isGenerating && (
              <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-ping" />
            )}
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-0.5">
          {/* New Chat */}
          <Tooltip title="New Chat" description="Alt+N" position="bottom">
            <button
              onClick={() => createNewChat()}
              className="p-1.5 rounded-md text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Plus size={14} />
            </button>
          </Tooltip>

          {/* Expand to Full Tab View */}
          <Tooltip title="Expand to Full View" position="bottom">
            <button
              onClick={handleExpandToFullTab}
              className="p-1.5 rounded-md text-neutral-500 dark:text-neutral-400 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/50 transition-colors cursor-pointer"
            >
              <Maximize2 size={14} />
            </button>
          </Tooltip>

          {/* Close Sidebar */}
          <Tooltip title="Close Sidebar" position="bottom">
            <button
              onClick={closeAISidebar}
              className="p-1.5 rounded-md text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <X size={14} />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* ── Sidebar Body: AIChatTab ── */}
      <div className="flex-1 min-h-0 w-full relative bg-white dark:bg-[#191919]">
        <AIChatTab isSidebarMode={true} onExpandToFullTab={handleExpandToFullTab} />
      </div>
    </aside>
  )
}

export default React.memo(AISidebar)
