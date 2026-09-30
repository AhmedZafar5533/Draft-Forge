import PropTypes from 'prop-types'
import { X, FileText, Columns, Sparkles, Book } from 'lucide-react'
import { useStore } from '../../store/store'
import React from 'react'
const TabBar = React.memo(({ pane = null }) => {
  const items = useStore((s) => s.items)
  const openTabs = useStore((s) => s.openTabs)
  const activeTabId = useStore((s) => s.activeTabId)
  const closeTab = useStore((s) => s.closeTab)
  const setActiveTab = useStore((s) => s.setActiveTab)
  const isSplitView = useStore((s) => s.isSplitView)
  const splitTabs = useStore((s) => s.splitTabs)
  const setSplitTab = useStore((s) => s.setSplitTab)
  const activeSplitPane = useStore((s) => s.activeSplitPane)
  const setActiveSplitPane = useStore((s) => s.setActiveSplitPane)
  const toggleSplitView = useStore((s) => s.toggleSplitView)
  pane ? splitTabs[pane] : activeTabId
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
  const [contextMenu, setContextMenu] = React.useState({
    isOpen: false,
    x: 0,
    y: 0,
    tabId: null
  })
  const handleTabContextMenu = (e, id) => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({
      isOpen: true,
      x: e.clientX,
      y: e.clientY,
      tabId: id
    })
  }
  const closeOthers = () => {
    if (!contextMenu.tabId) return
    pane && isSplitView ? splitTabs[pane === 'left' ? 'right' : 'left'] : null // We need to access the full list of open tabs from store or filter them
    // If split view, we only close tabs in CURRENT pane usually?
    // Or close ALL open tabs except this one? Standard behavior is "Close Others in this group/pane".
    // Since we have a single `openTabs` list for the main view but `splitTabs` are just pointers...
    // Actually, `openTabs` is the list of ALL open files.
    // If we close others, we remove everything from `openTabs` except `contextMenu.tabId`.
    // But wait, if we are in split view, and we close all others, the OTHER pane might lose its file if it's different.
    // Simplification: "Close Others" = Close all tabs in `openTabs` except this one.
    // If the other split pane is looking at a different file, it might get closed.
    // Let's implement robust "Close Others" that keeps the other split pane open if it exists.
    const otherSplitTabId = isSplitView ? splitTabs[pane === 'left' ? 'right' : 'left'] : null
    const keepIds = [contextMenu.tabId]
    if (otherSplitTabId && otherSplitTabId !== contextMenu.tabId) {
      keepIds.push(otherSplitTabId)
    }

    // We don't have a "setOpenTabs" action exposed directly in the destructuring, check store.
    // We have `closeTab`. We can iterate.
    openTabs.forEach((id) => {
      if (!keepIds.includes(id)) closeTab(id)
    })
    setContextMenu({
      ...contextMenu,
      isOpen: false
    })
  }
  const closeToRight = () => {
    if (!contextMenu.tabId) return
    const index = openTabs.indexOf(contextMenu.tabId)
    if (index === -1) return
    const toClose = openTabs.slice(index + 1)
    const otherSplitTabId = isSplitView ? splitTabs[pane === 'left' ? 'right' : 'left'] : null
    toClose.forEach((id) => {
      if (id !== otherSplitTabId) closeTab(id)
    })
    setContextMenu({
      ...contextMenu,
      isOpen: false
    })
  }
  const closeToLeft = () => {
    if (!contextMenu.tabId) return
    const index = openTabs.indexOf(contextMenu.tabId)
    if (index === -1) return
    const toClose = openTabs.slice(0, index)
    const otherSplitTabId = isSplitView ? splitTabs[pane === 'left' ? 'right' : 'left'] : null
    toClose.forEach((id) => {
      if (id !== otherSplitTabId) closeTab(id)
    })
    setContextMenu({
      ...contextMenu,
      isOpen: false
    })
  }
  const splitTo = (direction) => {
    if (!contextMenu.tabId) return
    // If not split, enable split and set proper pane
    if (!isSplitView) {
      toggleSplitView() // Enables split, defaults to current -> left, same -> right
      // If we want this tab to be in the NEW pane (e.g. Split Right means put THIS tab on right?)
      // Usually "Split Right" means duplicate this tab to the right pane.
      if (direction === 'right') {
        setSplitTab('right', contextMenu.tabId) // content to right
        setActiveSplitPane('right')
      } else {
        setSplitTab('left', contextMenu.tabId)
        setActiveSplitPane('left')
      }
    } else {
      // Already split. Just set the file.
      setSplitTab(direction, contextMenu.tabId)
      setActiveSplitPane(direction)
    }
    setContextMenu({
      ...contextMenu,
      isOpen: false
    })
  }

  // Close menu on click outside
  React.useEffect(() => {
    const handleClick = () =>
      setContextMenu({
        ...contextMenu,
        isOpen: false
      })
    window.addEventListener('click', handleClick)
    return () => window.removeEventListener('click', handleClick)
  }, [contextMenu])
  return (
    <div
      className={`
        flex items-center border-b
        ${pane && !isActivePane ? 'opacity-70' : ''}
        relative
      `}
      style={{
        background: 'var(--color-notion-sidebar)',
        borderColor: 'var(--color-notion-border)'
      }}
      onClick={handlePaneClick}
      onContextMenu={(e) => {
        e.preventDefault() /* Prevent native menu on bar */
      }}
    >
      {/* Scrollable Tabs Region — takes all available space, scrolls internally */}
      <div
        className="
          flex items-center gap-0.5 
          flex-1 min-w-0 
          overflow-x-auto 
          px-2 py-1
        "
        style={{
          scrollbarColor: 'var(--color-notion-border) transparent'
        }}
      >
        {openTabs
          .filter((tabId) => {
            if (!isSplitView) return true
            const otherPane = pane === 'left' ? 'right' : 'left'
            return tabId !== splitTabs[otherPane]
          })
          .map((tabId) => {
            if (tabId === 'ai-chat') {
              const isActive = pane ? splitTabs[pane] === tabId : activeTabId === tabId
              return (
                <button
                  key={tabId}
                  onClick={() => handleTabClick(tabId)}
                  onContextMenu={(e) => handleTabContextMenu(e, tabId)}
                  className={`
                    group flex items-center gap-1.5 px-3 py-1.5 rounded-t-md text-sm font-medium transition-all
                    max-w-[160px] min-w-[80px] shrink-0 select-none border border-b-0
                  `}
                  style={{
                    background: isActive ? 'var(--color-notion-bg)' : 'transparent',
                    color: isActive ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)',
                    borderColor: isActive ? 'var(--color-notion-border)' : 'transparent',
                    marginBottom: '-1px',
                    zIndex: isActive ? 10 : 0
                  }}
                >
                  <Sparkles size={14} className="flex-shrink-0 text-indigo-500" />
                  <span className="truncate">AI Chat</span>
                  <span
                    onClick={(e) => handleCloseTab(e, tabId)}
                    className={`
                      ml-auto p-0.5 rounded transition-colors
                      ${isActive ? 'opacity-60 hover:opacity-100' : 'opacity-0 group-hover:opacity-60'}
                    `}
                    style={{
                      color: 'var(--color-notion-text)'
                    }}
                  >
                    <X size={12} />
                  </span>
                </button>
              )
            }
            if (tabId === 'ai-story-bible') {
              const isActive = pane ? splitTabs[pane] === tabId : activeTabId === tabId
              return (
                <button
                  key={tabId}
                  onClick={() => handleTabClick(tabId)}
                  onContextMenu={(e) => handleTabContextMenu(e, tabId)}
                  className={`
                    group flex items-center gap-1.5 px-3 py-1.5 rounded-t-md text-sm font-medium transition-all
                    max-w-[160px] min-w-[80px] shrink-0 select-none border border-b-0
                  `}
                  style={{
                    background: isActive ? 'var(--color-notion-bg)' : 'transparent',
                    color: isActive ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)',
                    borderColor: isActive ? 'var(--color-notion-border)' : 'transparent',
                    marginBottom: '-1px',
                    zIndex: isActive ? 10 : 0
                  }}
                >
                  <Book size={14} className="flex-shrink-0 text-indigo-500" />
                  <span className="truncate">Story Bible</span>
                  <span
                    onClick={(e) => handleCloseTab(e, tabId)}
                    className={`
                      ml-auto p-0.5 rounded transition-colors
                      ${isActive ? 'opacity-60 hover:opacity-100' : 'opacity-0 group-hover:opacity-60'}
                    `}
                    style={{
                      color: 'var(--color-notion-text)'
                    }}
                  >
                    <X size={12} />
                  </span>
                </button>
              )
            }
            const item = items[tabId]
            if (!item) return null
            const isActive = pane ? splitTabs[pane] === tabId : activeTabId === tabId
            return (
              <button
                key={tabId}
                onClick={() => handleTabClick(tabId)}
                onContextMenu={(e) => handleTabContextMenu(e, tabId)}
                className={`
                    group flex items-center gap-1.5 px-3 py-1.5 rounded-t-md text-sm font-medium transition-all
                    max-w-[160px] min-w-[80px] shrink-0 select-none border border-b-0
                  `}
                style={{
                  background: isActive ? 'var(--color-notion-bg)' : 'transparent',
                  color: isActive ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)',
                  borderColor: isActive ? 'var(--color-notion-border)' : 'transparent',
                  marginBottom: '-1px',
                  zIndex: isActive ? 10 : 0
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.color = 'var(--color-notion-text)'
                    e.currentTarget.style.background = 'var(--color-notion-hover)'
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.color = 'var(--color-notion-text-dim)'
                    e.currentTarget.style.background = 'transparent'
                  }
                }}
              >
                <FileText size={14} className="flex-shrink-0 opacity-60" />
                <span className="truncate">{item.name}</span>

                <span
                  onClick={(e) => handleCloseTab(e, tabId)}
                  className={`
                    ml-auto p-0.5 rounded transition-colors
                    ${isActive ? 'opacity-60 hover:opacity-100' : 'opacity-0 group-hover:opacity-60'}
                  `}
                  style={{
                    color: 'var(--color-notion-text)'
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)')
                  }
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <X size={12} />
                </span>
              </button>
            )
          })}
      </div>

      {/* Split View Toggle — pinned, never clipped */}
      {(!pane || pane === 'left') && (
        <div
          className="flex-shrink-0 px-2 py-1 border-l"
          style={{
            borderColor: 'var(--color-notion-border)'
          }}
        >
          <button
            onClick={toggleSplitView}
            className={`
              p-1.5 rounded-md transition-colors
            `}
            style={{
              background: isSplitView ? 'var(--color-notion-hover)' : 'transparent',
              color: isSplitView ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)'
            }}
            onMouseEnter={(e) => {
              if (!isSplitView) {
                e.currentTarget.style.color = 'var(--color-notion-text)'
                e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'
              }
            }}
            onMouseLeave={(e) => {
              if (!isSplitView) {
                e.currentTarget.style.color = 'var(--color-notion-text-dim)'
                e.currentTarget.style.backgroundColor = 'transparent'
              }
            }}
            title={isSplitView ? 'Exit Split View' : 'Split View'}
          >
            <Columns size={16} />
          </button>
        </div>
      )}

      {/* Search Widget should be in App.jsx but could be here if needed? No, App.jsx handles it. */}

      {/* Context Menu Portal/Overlay */}
      {contextMenu.isOpen && (
        <div
          className="fixed z-[100] w-56 border rounded-lg shadow-xl py-1.5 flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100 origin-top-left"
          style={{
            top: contextMenu.y,
            left: contextMenu.x,
            background: 'var(--modal-bg)',
            borderColor: 'var(--modal-border)',
            color: 'var(--modal-text)'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={closeToRight}
            className="w-full text-left px-3 py-1.5 text-sm transition-colors"
            style={{
              color: 'var(--modal-text)'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--modal-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            Close to the Right
          </button>
          <button
            onClick={closeToLeft}
            className="w-full text-left px-3 py-1.5 text-sm transition-colors"
            style={{
              color: 'var(--modal-text)'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--modal-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            Close to the Left
          </button>
          <button
            onClick={closeOthers}
            className="w-full text-left px-3 py-1.5 text-sm transition-colors border-b mb-0.5"
            style={{
              color: 'var(--modal-text)',
              borderColor: 'var(--modal-border)'
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--modal-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            Close Others
          </button>

          {openTabs.length > 1 && (
            <>
              <button
                onClick={() => splitTo('left')}
                className="w-full text-left px-3 py-1.5 text-sm transition-colors"
                style={{
                  color: 'var(--modal-text)'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--modal-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                Split Left
              </button>
              <button
                onClick={() => splitTo('right')}
                className="w-full text-left px-3 py-1.5 text-sm transition-colors"
                style={{
                  color: 'var(--modal-text)'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--modal-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                Split Right
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
})
TabBar.displayName = 'TabBar'

TabBar.propTypes = {
  pane: PropTypes.string
}
export default TabBar
