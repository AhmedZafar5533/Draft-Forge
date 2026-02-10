import React from 'react'
import { X, FileText, Columns } from 'lucide-react'
import { useStore } from '../../store/store'

const TabBar = React.memo(({ pane = null }) => {
  const {
    items,
    openTabs,
    activeTabId,
    closeTab,
    setActiveTab,
    isSplitView,
    splitTabs,
    setSplitTab,
    activeSplitPane,
    setActiveSplitPane,
    toggleSplitView
  } = useStore()

  const displayedTabId = pane ? splitTabs[pane] : activeTabId
  const isActivePane = pane ? activeSplitPane === pane : true

  const handleTabClick = (id) => {
    if (pane) {
      setSplitTab(pane, id)
    } else {
      setActiveTab(id)
    }
  }

  const handleCloseTab = (e, id) => {
    e.stopPropagation()
    closeTab(id)
  }

  const handlePaneClick = () => {
    if (pane && !isActivePane) {
      setActiveSplitPane(pane)
    }
  }

  return (
    <div
      className={`
        flex items-center bg-gray-100 dark:bg-neutral-900 
        border-b border-gray-200 dark:border-neutral-700
        ${pane && !isActivePane ? 'opacity-70' : ''}
      `}
      onClick={handlePaneClick}
    >
      {/* Scrollable Tabs Region — takes all available space, scrolls internally */}
      <div
        className="
          flex items-center gap-0.5 
          flex-1 min-w-0 
          overflow-x-auto 
          scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-neutral-600
          px-2 py-1
        "
      >
        {openTabs
          .filter((tabId) => {
            if (!isSplitView) return true
            const otherPane = pane === 'left' ? 'right' : 'left'
            return tabId !== splitTabs[otherPane]
          })
          .map((tabId) => {
            const item = items[tabId]
            if (!item) return null

            const isActive = pane ? splitTabs[pane] === tabId : activeTabId === tabId

            return (
              <button
                key={tabId}
                onClick={() => handleTabClick(tabId)}
                className={`
                  group flex items-center gap-1.5 px-3 py-1.5 rounded-t-md text-sm font-medium transition-all
                  max-w-[160px] min-w-[80px] shrink-0
                  ${isActive
                    ? 'bg-white dark:bg-neutral-800 text-gray-900 dark:text-gray-100 border border-b-0 border-gray-200 dark:border-neutral-700 shadow-sm'
                    : 'text-gray-500 dark:text-neutral-400 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-neutral-800/50'
                  }
                `}
              >
                <FileText size={14} className="flex-shrink-0 opacity-60" />
                <span className="truncate">{item.name}</span>

                {openTabs.length > 1 && (
                  <span
                    onClick={(e) => handleCloseTab(e, tabId)}
                    className={`
                      ml-auto p-0.5 rounded hover:bg-gray-300 dark:hover:bg-neutral-600 transition-colors
                      ${isActive ? 'opacity-60 hover:opacity-100' : 'opacity-0 group-hover:opacity-60'}
                    `}
                  >
                    <X size={12} />
                  </span>
                )}
              </button>
            )
          })}
      </div>

      {/* Split View Toggle — pinned, never clipped */}
      {(!pane || pane === 'left') && (
        <div className="flex-shrink-0 px-2 py-1 border-l border-gray-200 dark:border-neutral-700">
          <button
            onClick={toggleSplitView}
            className={`
              p-1.5 rounded-md transition-colors
              ${isSplitView
                ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400'
                : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-200 dark:hover:bg-neutral-700'
              }
            `}
            title={isSplitView ? 'Exit Split View' : 'Split View'}
          >
            <Columns size={16} />
          </button>
        </div>
      )}
    </div>
  )
})

export default TabBar