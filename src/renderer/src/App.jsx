import { Suspense, lazy, useRef, useEffect, useState, useCallback } from 'react'
// Lazy load non-critical modals
const CreateItemModal = lazy(() => import('./components/ui/CreateItemModal'))
const CreateProjectModal = lazy(() => import('./components/ui/CreateProjectModal'))
const DeleteConfirmationModal = lazy(() => import('./components/ui/DeleteConfirmationModal'))
const WelcomeScreen = lazy(() => import('./components/WelcomeScreen'))

import Binder from './components/layout/Binder'
import StoryBible from './components/layout/StoryBible'
const SpellCheckSidebar = lazy(() => import('./components/layout/SpellCheckSidebar'))
const VersionHistorySidebar = lazy(() => import('./components/layout/VersionHistorySidebar'))
import StatusBar from './components/layout/StatusBar'
import UnifiedToolbar from './components/editor/UnifiedToolbar'
import TabBar from './components/editor/TabBar'
import EditorPane from './components/editor/EditorPane'
import SearchWidget from './components/editor/SearchWidget'
import ToastContainer from './components/ui/ToastContainer'
import { useStore } from './store/store'
import { useProjectStore } from './store/projectStore'
import FileSearchModal from './components/modals/FileSearchModal'
import KeyboardShortcutsModal from './components/modals/KeyboardShortcutsModal'
import ExportModal from './components/modals/ExportModal'

const App = () => {
  const isResizingApp = useRef(false) // Ref for resizing splitter
  const editorsRef = useRef({}) // Track editor instances for persistence



  // Store selectors
  const {
    theme,
    isBinderOpen,
    isBibleOpen,
    windowWidth,
    setWindowWidth,
    closeAllSidebars,
    openTabs,
    activeTabId,
    isSplitView,
    splitTabs,
    activeSplitPane,
    setActiveSplitPane,
    splitPaneRatio,
    setSplitPaneRatio,
    loadItemsFromManifest,
    isSnapshotSidebarOpen,
    isSpellCheckSidebarOpen,
    toggleSpellCheckSidebar,
    toggleFileSearch,
    closeFileSearch,
    toggleFocusMode,
    toggleTypewriterMode,
    toggleBinder,
    openCreateProjectModal,
    closeCreateProjectModal,
    isCreateProjectModalOpen
  } = useStore()

  const { isProjectLoaded, currentProject, openProjectWithDialog, createProject } = useProjectStore()

  // Sync file system store with project manifest
  useEffect(() => {
    if (isProjectLoaded && currentProject?.manifest) {
      loadItemsFromManifest(currentProject.manifest)
    }
  }, [isProjectLoaded, currentProject?.manifest, loadItemsFromManifest])

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = async (e) => {
      // Utils
      const isCtrl = e.ctrlKey || e.metaKey
      const isShift = e.shiftKey
      const code = e.code // Use code for layout independence

      // File Search: Ctrl+P (KeyP)
      if (isCtrl && !isShift && code === 'KeyP') {
        e.preventDefault()
        toggleFileSearch()
      }

      // New Project: Ctrl+Shift+N (KeyN)
      if (isCtrl && isShift && code === 'KeyN') {
        e.preventDefault()
        openCreateProjectModal()
      }

      // Open Project: Ctrl+Shift+O (KeyO)
      if (isCtrl && isShift && code === 'KeyO') {
        e.preventDefault()
        openProjectWithDialog()
      }

      // Toggle Focus Mode: Ctrl+1 (Digit1)
      if (isCtrl && code === 'Digit1') {
        e.preventDefault()
        toggleFocusMode()
      }

      // Toggle Typewriter Mode: Ctrl+2 (Digit2)
      if (isCtrl && code === 'Digit2') {
        e.preventDefault()
        toggleTypewriterMode()
      }

      // Toggle Sidebar: Ctrl+\ (Backslash)
      if (isCtrl && code === 'Backslash') {
        e.preventDefault()
        toggleBinder()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggleFileSearch, openCreateProjectModal, openProjectWithDialog, toggleFocusMode, toggleTypewriterMode, toggleBinder])

  // Editor references for toolbar
  const [leftEditor, setLeftEditor] = useState(null)
  const [rightEditor, setRightEditor] = useState(null)

  // Compact view threshold (900px) or split view - sidebars become overlays
  const isCompactView = windowWidth < 900 || isSplitView

  // Handle continuous responsiveness
  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth)
    }
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [setWindowWidth])

  // Apply theme class
  useEffect(() => {
    const root = document.documentElement
    const applyTheme = (isDark) => root.classList.toggle('dark', isDark)

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      applyTheme(mediaQuery.matches)
      const handler = (e) => applyTheme(e.matches)
      mediaQuery.addEventListener('change', handler)
      return () => mediaQuery.removeEventListener('change', handler)
    } else {
      applyTheme(theme === 'dark')
    }
  }, [theme])

  // Determine which editor is active for the toolbar
  const activeEditor = isSplitView
    ? activeSplitPane === 'left'
      ? leftEditor
      : rightEditor
    : leftEditor

  // Show overlay when sidebar is open in compact view
  const showOverlay = isCompactView && (isBinderOpen || isBibleOpen)

  // Callbacks for editor ready
  // Callbacks for editor ready (Right pane standard behavior)
  const handleRightEditorReady = useCallback((editor) => setRightEditor(editor), [])

  // Sync active editor when tab changes
  useEffect(() => {
    const activeId = isSplitView ? splitTabs.left : activeTabId
    const editor = editorsRef.current[activeId]
    if (editor && (!isSplitView || activeSplitPane === 'left')) {
      setLeftEditor(editor)
    }
  }, [activeTabId, isSplitView, splitTabs.left, activeSplitPane])

  // If no project is loaded, show welcome screen
  if (!isProjectLoaded) {
    return (
      <Suspense fallback={<div className="h-screen w-full bg-neutral-900" />}>
        <WelcomeScreen />
      </Suspense>
    )
  }

  return (
    <div className="flex h-screen w-full bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] text-[var(--color-notion-text)] dark:text-[var(--color-notion-dark-text)] font-sans overflow-hidden relative">
      <ToastContainer />
      <Suspense fallback={null}>
        <CreateItemModal />
        <CreateProjectModal
          isOpen={isCreateProjectModalOpen}
          onClose={closeCreateProjectModal}
          onSubmit={async (name) => {
            try {
              if (name) await createProject(name)
              closeCreateProjectModal()
            } catch (err) {
              console.error('Project creation failed:', err)
              // Assume generic toast handles this if implemented, or just log
            }
          }}
        />
        <DeleteConfirmationModal />
      </Suspense>

      {/* Overlay for sidebars in compact/split view */}
      {showOverlay && (
        <div
          className="fixed inset-0 bg-black/30 backdrop-blur-sm z-30"
          onClick={closeAllSidebars}
        />
      )}

      <Binder />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col relative min-w-0 bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] shadow-xl shadow-gray-200/50 dark:shadow-black/30 z-10 border-x border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)] transition-all duration-300 ease-out">
        <UnifiedToolbar editor={activeEditor} />
        <div
          className="flex-1 flex min-h-0 relative"
          onMouseMove={(e) => {
            if (isResizingApp.current && isSplitView) {
              e.preventDefault()
              const container = e.currentTarget.getBoundingClientRect()
              const newRatio = ((e.clientX - container.left) / container.width) * 100
              // Limit ratio between 20% and 80%
              if (newRatio >= 20 && newRatio <= 80) setSplitPaneRatio(newRatio)
            }
          }}
          onMouseUp={() => {
            isResizingApp.current = false
          }}
          onMouseLeave={() => {
            isResizingApp.current = false
          }}
        >
          {/* Centralized Search Widget */}
          <SearchWidget
            editor={activeEditor}
            style={
              isSplitView && activeSplitPane === 'left'
                ? { right: `calc(${100 - splitPaneRatio}% + 1.5rem)` }
                : { right: '1.5rem' }
            }
          />

          {/* Left/Main Pane */}
          <div
            className={`flex flex-col min-w-0 ${isSplitView ? 'border-r border-gray-200 dark:border-neutral-700' : 'flex-1'}`}
            style={isSplitView ? { width: `${splitPaneRatio}%` } : {}}
            onClick={() => isSplitView && setActiveSplitPane('left')}
          >
            <TabBar pane={isSplitView ? 'left' : null} />
            <div className="flex-1 relative flex flex-col min-h-0">
              {openTabs.map((tabId) => {
                // Determine visibility
                const activeId = isSplitView ? splitTabs.left : activeTabId
                const isVisible = activeId === tabId

                return (
                  <div
                    key={tabId}
                    className={`absolute inset-0 flex flex-col bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] ${isVisible ? 'z-10' : 'z-0 invisible'}`}
                  >
                    <EditorPane
                      fileId={tabId}
                      isActive={isVisible && (!isSplitView || activeSplitPane === 'left')}
                      onEditorReady={(editor) => {
                        editorsRef.current[tabId] = editor
                        if (isVisible) setLeftEditor(editor)
                      }}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          {/* Resizer Handle (Split View Only) */}
          {isSplitView && (
            <div
              className="w-1 bg-transparent hover:bg-blue-400/50 active:bg-blue-500 cursor-col-resize absolute top-0 bottom-0 z-20 transition-colors"
              style={{ left: `${splitPaneRatio}%`, transform: 'translateX(-50%)' }}
              onMouseDown={(e) => {
                e.preventDefault()
                isResizingApp.current = true
              }}
            />
          )}

          {/* Right Pane (Split View Only) */}
          {isSplitView && (
            <div
              className="flex flex-col min-w-0"
              style={{ width: `${100 - splitPaneRatio}%` }}
              onClick={() => setActiveSplitPane('right')}
            >
              <TabBar pane="right" />
              <EditorPane
                key={splitTabs.right}
                fileId={splitTabs.right}
                isActive={activeSplitPane === 'right'}
                onEditorReady={handleRightEditorReady}
              />
            </div>
          )}
        </div>

        <StatusBar />
      </main>

      <Suspense fallback={<div className="w-80 h-full bg-[var(--color-notion-sidebar)] dark:bg-[var(--color-notion-dark-sidebar)] border-l border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)]" />}>
        {isSnapshotSidebarOpen ? (
          <VersionHistorySidebar />
        ) : isSpellCheckSidebarOpen ? (
          <SpellCheckSidebar editor={activeEditor} onClose={toggleSpellCheckSidebar} />
        ) : (
          <StoryBible />
        )}
      </Suspense>
      <FileSearchModal />
      <KeyboardShortcutsModal />
      <ExportModal />
    </div>
  )
}

export default App
