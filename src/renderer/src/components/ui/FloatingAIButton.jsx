import React, { useEffect } from 'react'
import { Wand2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { useAIStore } from '../../store/aiStore'
import Tooltip from './Tooltip'

const FloatingAIButton = () => {
  const isAISidebarOpen = useStore((state) => state.isAISidebarOpen)
  const toggleAISidebar = useStore((state) => state.toggleAISidebar)
  const isGenerating = useAIStore((state) => state.isGenerating)
  const activeTabId = useStore((state) => state.activeTabId)

  const isFullChatActive = activeTabId === 'ai-chat'

  // Keyboard shortcut listener: Cmd/Ctrl + Shift + A
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault()
        toggleAISidebar()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggleAISidebar])

  // Hide button completely when sidebar OR full view is open
  if (isAISidebarOpen || isFullChatActive) {
    return null
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 flex items-center animate-in fade-in zoom-in-95 duration-200">
      <Tooltip title="Muse AI" description="Click or press Ctrl+Shift+A" position="top">
        <button
          onClick={toggleAISidebar}
          aria-label="Muse AI Assistant"
          className="
            group flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium cursor-pointer
            bg-white dark:bg-[#252525] text-neutral-800 dark:text-neutral-100
            border border-neutral-200 dark:border-neutral-700/80
            shadow-md hover:shadow-lg hover:border-purple-400/50 dark:hover:border-purple-500/50
            transition-all duration-200 active:scale-95
          "
        >
          {/* Companion Icon */}
          <div className="w-5 h-5 rounded-full bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400">
            <Wand2
              size={13}
              className={`transition-transform duration-300 ${
                isGenerating ? 'animate-spin' : 'group-hover:rotate-12'
              }`}
            />
          </div>

          {/* Dedicated Name */}
          <span className="font-semibold tracking-tight">
            {isGenerating ? 'Thinking…' : 'Muse AI'}
          </span>
        </button>
      </Tooltip>
    </div>
  )
}

export default React.memo(FloatingAIButton)
