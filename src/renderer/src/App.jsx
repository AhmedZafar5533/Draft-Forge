import { getOrderedManuscriptFiles } from './utils/textUtils'
import { flushPendingSaves } from './utils/pendingSaves'
import { Suspense, lazy, useRef, useEffect, useState, useCallback } from 'react'
// Lazy load non-critical modals
const CreateItemModal = lazy(() => import('./components/ui/CreateItemModal'))
const CreateProjectModal = lazy(() => import('./components/ui/CreateProjectModal'))
const DeleteConfirmationModal = lazy(() => import('./components/ui/DeleteConfirmationModal'))
const ExportModal = lazy(() => import('./components/modals/ExportModal'))
const ThemeModal = lazy(() => import('./components/modals/ThemeModal'))
const WelcomeScreen = lazy(() => import('./components/WelcomeScreen'))
const AuthModal = lazy(() => import('./components/ui/AuthModal'))
import Binder from './components/layout/Binder'
const StoryBible = lazy(() => import('./components/layout/StoryBible'))
const VersionHistorySidebar = lazy(() => import('./components/layout/VersionHistorySidebar'))
const WritingAssistantSidebar = lazy(() => import('./components/layout/WritingAssistantSidebar'))
const CommentsSidebar = lazy(() => import('./components/layout/CommentsSidebar'))
const SearchSidebar = lazy(() => import('./components/layout/SearchSidebar'))
const OutlineSidebar = lazy(() => import('./components/layout/OutlineSidebar'))
const AISidebar = lazy(() => import('./components/layout/AISidebar'))
const FloatingAIButton = lazy(() => import('./components/ui/FloatingAIButton'))

// Lazy Load Editor Components
const UnifiedToolbar = lazy(() => import('./components/editor/UnifiedToolbar'))
import TabBar from './components/editor/TabBar'
import EditorPane from './components/editor/EditorPane'
const SearchWidget = lazy(() => import('./components/editor/SearchWidget'))
import ToastContainer from './components/ui/ToastContainer'
import TitleBar from './components/TitleBar'
import LoadingSkeleton from './components/ui/LoadingSkeleton'
import { useStore } from './store/store'
import { useProjectStore } from './store/projectStore'
import { useAIStore } from './store/aiStore'
const FileSearchModal = lazy(() => import('./components/modals/FileSearchModal'))
const KeyboardShortcutsModal = lazy(() => import('./components/modals/KeyboardShortcutsModal'))
const DatabaseExplorerModal = lazy(() => import('./components/modals/DatabaseExplorerModal'))
const App = () => {
  useEffect(
    () =>
      window.electron?.ipcRenderer?.on('project:watchError', (...args) => {
        const update = args.at(-1)
        if (update?.projectPath === useProjectStore.getState().currentProject?.path)
          useStore
            .getState()
            .addNotification(
              'error',
              `External file monitoring stopped: ${update.error}. Reopen this project to retry.`
            )
      }),
    []
  )
  const isResizingApp = useRef(false) // Ref for resizing splitter
  const [isDbExplorerOpen, setIsDbExplorerOpen] = useState(false)

  // Store selectors (atomic to avoid top-level re-renders on word count or document updates)
  const theme = useStore((s) => s.theme)
  const isBinderOpen = useStore((s) => s.isBinderOpen)
  const isBibleOpen = useStore((s) => s.isBibleOpen)
  const windowWidth = useStore((s) => s.windowWidth)
  const setWindowWidth = useStore((s) => s.setWindowWidth)
  const closeAllSidebars = useStore((s) => s.closeAllSidebars)
  const activeTabId = useStore((s) => s.activeTabId)
  const isSplitView = useStore((s) => s.isSplitView)
  const splitTabs = useStore((s) => s.splitTabs)
  const openTabs = useStore((s) => s.openTabs)
  const activeSplitPane = useStore((s) => s.activeSplitPane)
  const setActiveSplitPane = useStore((s) => s.setActiveSplitPane)
  const splitPaneRatio = useStore((s) => s.splitPaneRatio)
  const setSplitPaneRatio = useStore((s) => s.setSplitPaneRatio)
  const loadItemsFromManifest = useStore((s) => s.loadItemsFromManifest)
  const isSnapshotSidebarOpen = useStore((s) => s.isSnapshotSidebarOpen)
  const isWritingAssistantOpen = useStore((s) => s.isWritingAssistantOpen)
  const isCommentsSidebarOpen = useStore((s) => s.isCommentsSidebarOpen)
  const isSearchSidebarOpen = useStore((s) => s.isSearchSidebarOpen)
  const isOutlineSidebarOpen = useStore((s) => s.isOutlineSidebarOpen)
  const isAISidebarOpen = useStore((s) => s.isAISidebarOpen)
  const toggleOutlineSidebar = useStore((s) => s.toggleOutlineSidebar)
  const toggleFileSearch = useStore((s) => s.toggleFileSearch)
  useStore((s) => s.closeFileSearch)
  const toggleSearchSidebar = useStore((s) => s.toggleSearchSidebar)
  const toggleFocusMode = useStore((s) => s.toggleFocusMode)
  const toggleTypewriterMode = useStore((s) => s.toggleTypewriterMode)
  const toggleBinder = useStore((s) => s.toggleBinder)
  const openCreateProjectModal = useStore((s) => s.openCreateProjectModal)
  const closeCreateProjectModal = useStore((s) => s.closeCreateProjectModal)
  const isCreateProjectModalOpen = useStore((s) => s.isCreateProjectModalOpen)
  const toggleChat = useAIStore((state) => state.toggleChat)
  const loadChatSessions = useAIStore((state) => state.loadChatSessions)
  const isChatActive = activeTabId === 'ai-chat'
  const {
    isProjectLoaded,
    currentProject,
    openProjectWithDialog,
    createProject,
    syncManifest,
    closeProject
  } = useProjectStore()

  // Project scheduling must stay active when the chat view is closed.
  useEffect(() => {
    const onSaved = (event) => {
      const project = useProjectStore.getState().currentProject
      if (
        project &&
        getOrderedManuscriptFiles(useStore.getState().items).some(
          (file) => file.id === event.detail?.id
        )
      )
        useAIStore.getState().scheduleStoryRefresh(project.path)
    }
    window.addEventListener('writing:saved', onSaved)
    return () => {
      window.removeEventListener('writing:saved', onSaved)
      useAIStore.getState().cancelStoryRefresh()
    }
  }, [currentProject?.path])

  // Load chat sessions and sync manifest on mount/project change
  useEffect(() => {
    if (!window.api?.sync?.onStatus) return
    let active = true
    const update = (status) => {
      if (active && status.projectPath === useProjectStore.getState().currentProject?.path)
        useStore.getState().setBackupStatus(status)
    }
    const unsubscribe = window.api.sync.onStatus(update)
    window.api.sync
      .status()
      .then(update)
      .catch((error) => {
        if (active) useStore.getState().setBackupStatus({ status: 'error', message: error.message })
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [currentProject?.path])

  // Load chat sessions and sync manifest on mount/project change
  useEffect(() => {
    loadChatSessions()
    if (isProjectLoaded) {
      syncManifest()
    }
  }, [loadChatSessions, isProjectLoaded, currentProject?.path, syncManifest])

  // Sync file system store with project manifest
  useEffect(() => {
    if (isProjectLoaded && currentProject?.manifest) {
      loadItemsFromManifest(currentProject.manifest)
    }
  }, [isProjectLoaded, currentProject?.manifest, loadItemsFromManifest])
  useEffect(() => {
    const flushAI = (event) => event.detail.waitUntil(useAIStore.getState().flushChatSessions())
    window.addEventListener('writing:flush', flushAI)
    const off = window.electron.ipcRenderer.on('app:beforeClose', async () => {
      try {
        await flushPendingSaves()
        window.electron.ipcRenderer.send('app:closeReady', true)
      } catch (error) {
        useStore.getState().addNotification('error', `Cannot close: ${error.message}`)
      }
    })
    return () => {
      off()
      window.removeEventListener('writing:flush', flushAI)
    }
  }, [])
  useEffect(() => {
    useAIStore.getState().resetProjectState()
  }, [currentProject?.path])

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

      // Project Search: Ctrl+Shift+F (KeyF)
      if (isCtrl && isShift && code === 'KeyF') {
        e.preventDefault()
        e.stopPropagation()
        toggleSearchSidebar()
      }

      // Toggle Outline: Ctrl+Shift+L (KeyL)
      if (isCtrl && isShift && code === 'KeyL') {
        e.preventDefault()
        e.stopPropagation()
        toggleOutlineSidebar()
      }

      // Toggle Chat: Ctrl+Alt+C
      if (isCtrl && e.altKey && code === 'KeyC') {
        e.preventDefault()
        toggleChat()
      }

      // Open Database Explorer: Ctrl+Alt+D (KeyD)
      if (isCtrl && e.altKey && code === 'KeyD') {
        e.preventDefault()
        setIsDbExplorerOpen((prev) => !prev)
      }

      // Close Project / Return to Welcome Screen: Ctrl+Shift+W (KeyW)
      if (isCtrl && isShift && code === 'KeyW') {
        e.preventDefault()
        closeProject().then((result) => {
          if (result && result.success) {
            useStore.getState().addNotification('success', 'Project closed')
          }
        })
      }
    }
    window.addEventListener('keydown', handleKeyDown, true) // Capture phase
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [
    toggleFileSearch,
    openCreateProjectModal,
    openProjectWithDialog,
    toggleFocusMode,
    toggleTypewriterMode,
    toggleBinder,
    toggleSearchSidebar,
    toggleOutlineSidebar,
    toggleChat,
    closeProject
  ])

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

  // Check Auth Status on Mount
  useEffect(() => {
    window.api.auth.status().then((status) => {
      if (status && status.isAuthenticated) {
        useStore.getState().setIsAuth(true)
        useStore.getState().setToken(status.token)
        useStore.getState().setUserProfile(status.profile)
      } else {
        useStore.getState().setIsAuth(false)
        useStore.getState().setToken(null)
        useStore.getState().setUserProfile(null)
      }
    })
    const removeSuccess = window.electron.ipcRenderer.on('auth:success', (event, profile) => {
      useAIStore.getState().resetProjectState()
      useStore.getState().setIsAuth(true)
      useStore.getState().setUserProfile(profile)
      window.api.auth.getToken().then((token) => {
        useStore.getState().setToken(token)
      })
      useStore.getState().addNotification('success', `Authenticated as ${profile.email || 'User'}`)
    })
    const removeLogout = window.electron.ipcRenderer.on('auth:logout', () => {
      useAIStore.getState().resetProjectState()
      useStore.getState().setIsAuth(false)
      useStore.getState().setToken(null)
      useStore.getState().setUserProfile(null)
      useStore.getState().setSyncStatus('idle')
      useStore.getState().addNotification('info', 'Logged out of account')
    })
    return () => {
      removeSuccess()
      removeLogout()
    }
  }, [])

  // Listen for custom database explorer toggle event
  useEffect(() => {
    const handleToggleDb = () => setIsDbExplorerOpen((prev) => !prev)
    window.addEventListener('toggle-db-explorer', handleToggleDb)
    return () => window.removeEventListener('toggle-db-explorer', handleToggleDb)
  }, [])

  // Apply theme class + data attribute
  useEffect(() => {
    const root = document.documentElement
    const darkThemes = ['midnight', 'zenith']
    root.dataset.theme = theme
    root.classList.toggle('dark', darkThemes.includes(theme))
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
  const handleLeftEditorReady = useCallback((editor) => setLeftEditor(editor), [])
  const handleRightEditorReady = useCallback((editor) => setRightEditor(editor), [])

  // If no project is loaded, show welcome screen
  if (!isProjectLoaded) {
    return (
      <div className="flex flex-col h-screen w-full overflow-hidden relative">
        <TitleBar />
        <div className="flex-1 min-h-0 relative">
          <Suspense fallback={<div className="h-full w-full bg-neutral-900" />}>
            <ToastContainer />
            <WelcomeScreen />
            <ThemeModal />
            <AuthModal />
          </Suspense>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col h-screen w-full bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] text-[var(--color-notion-text)] dark:text-[var(--color-notion-dark-text)] font-sans overflow-hidden relative">
      <TitleBar />
      <div className="flex-1 flex min-h-0 w-full relative">
        <ToastContainer />
        <Suspense fallback={null}>
          <CreateItemModal />
          <ExportModal />
          <CreateProjectModal
            isOpen={isCreateProjectModalOpen}
            onClose={closeCreateProjectModal}
            onSubmit={async (name) => {
              try {
                if (name) {
                  const res = await createProject(name)
                  if (res && res.success) {
                    closeCreateProjectModal()
                  }
                }
              } catch (err) {
                console.error('Project creation failed:', err)
              }
            }}
          />
          <DeleteConfirmationModal />
          <ThemeModal />
          <AuthModal />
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
        <main
          className={`flex-1 flex flex-col relative min-w-0 bg-[var(--color-notion-bg)] dark:bg-[var(--color-notion-dark-bg)] shadow-xl shadow-gray-200/50 dark:shadow-black/30 z-10 ${isBinderOpen || !isChatActive || isSplitView ? 'border-x' : ''} border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)] transition-all duration-300 ease-out`}
        >
          <Suspense fallback={<LoadingSkeleton />}>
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
                    ? {
                        right: `calc(${100 - splitPaneRatio}% + 1.5rem)`
                      }
                    : {
                        right: '1.5rem'
                      }
                }
              />

              {/* Left/Main Pane */}
              <div
                className={`flex flex-col min-w-0 ${isSplitView ? 'border-r border-gray-200 dark:border-neutral-700' : 'flex-1'}`}
                style={
                  isSplitView
                    ? {
                        width: `${splitPaneRatio}%`
                      }
                    : {}
                }
                onClick={() => isSplitView && setActiveSplitPane('left')}
              >
                {openTabs.length > 0 && <TabBar pane={isSplitView ? 'left' : null} />}

                {openTabs.length === 0 && (
                  <EditorPane fileId={null} isActive={true} onEditorReady={handleLeftEditorReady} />
                )}

                {openTabs.map((tabId) => {
                  const isActiveTab = tabId === (isSplitView ? splitTabs.left : activeTabId)
                  return (
                    <div
                      key={tabId}
                      className={`flex-1 flex flex-col min-h-0 w-full ${isActiveTab ? 'flex' : 'hidden'}`}
                    >
                      <EditorPane
                        fileId={tabId}
                        isActive={(!isSplitView || activeSplitPane === 'left') && isActiveTab}
                        onEditorReady={isActiveTab ? handleLeftEditorReady : undefined}
                      />
                    </div>
                  )
                })}
              </div>

              {/* Resizer Handle (Split View Only) */}
              {isSplitView && (
                <div
                  className="w-1 bg-transparent hover:bg-blue-400/50 active:bg-blue-500 cursor-col-resize absolute top-0 bottom-0 z-20 transition-colors"
                  style={{
                    left: `${splitPaneRatio}%`,
                    transform: 'translateX(-50%)'
                  }}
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
                  style={{
                    width: `${100 - splitPaneRatio}%`
                  }}
                  onClick={() => setActiveSplitPane('right')}
                >
                  {openTabs.length > 0 && <TabBar pane="right" />}

                  {openTabs.length === 0 && (
                    <EditorPane
                      fileId={null}
                      isActive={true}
                      onEditorReady={handleRightEditorReady}
                    />
                  )}

                  {openTabs.map((tabId) => {
                    const isActiveTab = tabId === splitTabs.right
                    return (
                      <div
                        key={tabId}
                        className={`flex-1 flex flex-col min-h-0 w-full ${isActiveTab ? 'flex' : 'hidden'}`}
                      >
                        <EditorPane
                          fileId={tabId}
                          isActive={activeSplitPane === 'right' && isActiveTab}
                          onEditorReady={isActiveTab ? handleRightEditorReady : undefined}
                        />
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </Suspense>
        </main>

        <Suspense fallback={null}>
          {isChatActive ? null : isAISidebarOpen ? (
            <AISidebar />
          ) : isCommentsSidebarOpen ? (
            <CommentsSidebar />
          ) : isWritingAssistantOpen ? (
            <WritingAssistantSidebar />
          ) : isSearchSidebarOpen ? (
            <SearchSidebar />
          ) : isSnapshotSidebarOpen ? (
            <VersionHistorySidebar />
          ) : isOutlineSidebarOpen ? (
            <OutlineSidebar editor={activeEditor} />
          ) : isBibleOpen ? (
            <StoryBible />
          ) : null}
        </Suspense>
        <Suspense fallback={null}>
          <FloatingAIButton />
          <FileSearchModal />
          <KeyboardShortcutsModal />
          <DatabaseExplorerModal
            isOpen={isDbExplorerOpen}
            onClose={() => setIsDbExplorerOpen(false)}
          />
        </Suspense>
      </div>
    </div>
  )
}
export default App
