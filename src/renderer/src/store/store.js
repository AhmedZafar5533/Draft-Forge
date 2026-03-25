import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createFileSystemSlice } from './slices/createFileSystemSlice'
import { createSnapshotSlice } from './slices/createSnapshotSlice'

// Helper to calculate expanded folders for an active file
const calculateExpandedFolders = (items, activeId, currentExpanded) => {
  if (!activeId || !items[activeId]) return currentExpanded

  let newExpanded = { ...currentExpanded }
  let hasChanges = false
  let currentId = activeId
  let depth = 0

  while (currentId && depth < 100) {
    // Find parent
    const parentId = Object.keys(items).find((key) =>
      items[key].children && items[key].children.includes(currentId)
    )

    if (parentId) {
      if (!newExpanded[parentId]) {
        newExpanded[parentId] = true
        hasChanges = true
      }
      currentId = parentId
    } else {
      break
    }
    depth++
  }

  return hasChanges ? newExpanded : currentExpanded
}

export const useStore = create(
  persist(
    (set, get) => ({
      // Combine Slices
      ...createFileSystemSlice(set, get),
      ...createSnapshotSlice(set, get),

      // UI States
      isBibleOpen: true,
      isBinderOpen: true,
      isSnapshotSidebarOpen: false, // Explicitly false default
      isSpellCheckSidebarOpen: false, // Spell check sidebar (kept for compat — delegates to writing assistant)
      isGrammarSidebarOpen: false, // Grammar & style sidebar (kept for compat — delegates to writing assistant)
      isOutlineSidebarOpen: false, // Document outline sidebar

      // ── Unified Writing Assistant sidebar ──────────────────────
      isWritingAssistantOpen: false,
      writingAssistantTab: 'grammar', // 'grammar' | 'spelling'

      // ── Comments Sidebar ──────────────────────────────────────
      isCommentsSidebarOpen: false,

      lastSidebarState: { isBinderOpen: true, isBibleOpen: true }, // For restoring state
      isPrivacyActive: true,
      windowWidth: typeof window !== 'undefined' ? window.innerWidth : 1200,

      // Tab System
      openTabs: ['file-ch1'], // Array of open file IDs
      activeTabId: 'file-ch1', // Currently focused tab
      tabScrollPositions: {}, // Map of fileId -> scrollTop

      // Split View
      isSplitView: false,
      splitTabs: { left: 'file-ch1', right: null },
      activeSplitPane: 'left', // 'left' or 'right'
      splitPaneRatio: 50, // Percentage width of left pane

      // Notes in Story Bible
      openNotes: [], // Array of note IDs currently displayed in Story Bible

      // Focus & Typewriter Mode
      isFocusMode: false,
      isTypewriterMode: false,

      // Modal State (Keep UI Modals here for now, or move to uiSlice later)
      isCreateModalOpen: false,
      createModalParentId: 'root',

      // Sidebar widths
      binderWidth: 256,
      rightSidebarWidth: 320,

      // Cloud Sync State
      syncStatus: 'idle', // idle, syncing, success, error, offline
      isAuth: false,
      setSyncStatus: (status) => set({ syncStatus: status }),
      setIsAuth: (isAuth) => set({ isAuth }),

      // Editor States
      wordCount: 0,
      sessionWordCount: 0,
      activeFormats: {},



      // Font Settings
      fontSize: 14,
      fontFamily: 'Georgia',

      // Theme State
      theme: 'midnight',

      // Notifications (App-wide Error/Status Feedback)
      notifications: [],
      // { id, type: 'error'|'success'|'info', message }

      addNotification: (type, message) => set(state => ({
        notifications: [
          ...state.notifications,
          { id: Date.now(), type, message }
        ]
      })),

      removeNotification: (id) => set(state => ({
        notifications: state.notifications.filter(n => n.id !== id)
      })),

      // Actions
      setWindowWidth: (width) => {
        const state = get()
        const updates = { windowWidth: width }

        // Below 900px: exclusive sidebar mode - close bible if binder is open
        if (width < 900 && state.isBibleOpen && state.isBinderOpen) {
          updates.isBibleOpen = false
        }
        // Below 768px: close all sidebars
        if (width < 768) {
          updates.isBibleOpen = false
          updates.isBinderOpen = false
        }

        set(updates)
      },

      // Open sidebar (below 900px, close the other one; always exit focus mode)
      openBinder: () =>
        set((state) => ({
          isBinderOpen: true,
          isBibleOpen: state.windowWidth < 900 ? false : state.isBibleOpen,
          isFocusMode: false
        })),
      openBible: () =>
        set((state) => ({
          isBibleOpen: true,
          isBinderOpen: state.windowWidth < 900 ? false : state.isBinderOpen,
          isFocusMode: false
        })),

      toggleBible: () =>
        set((state) => {
          const opening = !state.isBibleOpen
          return {
            isBibleOpen: opening,
            // Below 900px: close binder when opening bible
            isBinderOpen: opening && state.windowWidth < 900 ? false : state.isBinderOpen,
            isFocusMode: opening ? false : state.isFocusMode
          }
        }),
      toggleBinder: () =>
        set((state) => {
          const opening = !state.isBinderOpen
          return {
            isBinderOpen: opening,
            isBibleOpen: opening && state.windowWidth < 900 ? false : state.isBibleOpen,
            isFocusMode: opening ? false : state.isFocusMode
          }
        }),

      toggleSnapshotSidebar: () =>
        set((state) => ({
          isSnapshotSidebarOpen: !state.isSnapshotSidebarOpen,
          // Mutually exclusive with writing assistant and other sidebars
          isWritingAssistantOpen:  !state.isSnapshotSidebarOpen ? false : state.isWritingAssistantOpen,
          isSpellCheckSidebarOpen: false,
          isGrammarSidebarOpen:    false,
          isSearchSidebarOpen:     !state.isSnapshotSidebarOpen ? false : state.isSearchSidebarOpen,
          isOutlineSidebarOpen:    !state.isSnapshotSidebarOpen ? false : state.isOutlineSidebarOpen
        })),

      // Outline Sidebar Actions
      toggleOutlineSidebar: () =>
        set((state) => ({
          isOutlineSidebarOpen:    !state.isOutlineSidebarOpen,
          isWritingAssistantOpen:  !state.isOutlineSidebarOpen ? false : state.isWritingAssistantOpen,
          isSnapshotSidebarOpen:   !state.isOutlineSidebarOpen ? false : state.isSnapshotSidebarOpen,
          isSpellCheckSidebarOpen: false,
          isGrammarSidebarOpen:    false,
          isSearchSidebarOpen:     !state.isOutlineSidebarOpen ? false : state.isSearchSidebarOpen
        })),
      closeOutlineSidebar: () => set({ isOutlineSidebarOpen: false }),

      // ── Unified Writing Assistant Actions ──────────────────────────
      openWritingAssistant: (tab) =>
        set({
          isWritingAssistantOpen:  true,
          writingAssistantTab:     tab || 'grammar',
          isSpellCheckSidebarOpen: false,
          isGrammarSidebarOpen:    false,
          isSnapshotSidebarOpen:   false,
          isSearchSidebarOpen:     false,
          isOutlineSidebarOpen:    false
        }),
      closeWritingAssistant: () => set({ isWritingAssistantOpen: false, isSpellCheckSidebarOpen: false, isGrammarSidebarOpen: false }),
      setWritingAssistantTab: (tab) => set({ writingAssistantTab: tab }),

      // Comments Sidebar Actions
      openCommentsSidebar: () =>
        set({
          isCommentsSidebarOpen: true,
          isWritingAssistantOpen: false,
          isSnapshotSidebarOpen: false,
          isSearchSidebarOpen: false,
          isOutlineSidebarOpen: false,
        }),
      closeCommentsSidebar: () => set({ isCommentsSidebarOpen: false }),
      toggleCommentsSidebar: () =>
        set((state) => ({
          isCommentsSidebarOpen: !state.isCommentsSidebarOpen,
          isWritingAssistantOpen: state.isCommentsSidebarOpen ? state.isWritingAssistantOpen : false,
          isSnapshotSidebarOpen: state.isCommentsSidebarOpen ? state.isSnapshotSidebarOpen : false,
          isSearchSidebarOpen: state.isCommentsSidebarOpen ? state.isSearchSidebarOpen : false,
          isOutlineSidebarOpen: state.isCommentsSidebarOpen ? state.isOutlineSidebarOpen : false,
        })),

      toggleWritingAssistant: (tab) =>
        set((state) => {
          const opening = !state.isWritingAssistantOpen || (tab && state.writingAssistantTab !== tab)
          return {
            isWritingAssistantOpen:  opening,
            writingAssistantTab:     tab || state.writingAssistantTab,
            isSpellCheckSidebarOpen: false,
            isGrammarSidebarOpen:    false,
            isSnapshotSidebarOpen:   opening ? false : state.isSnapshotSidebarOpen,
            isSearchSidebarOpen:     opening ? false : state.isSearchSidebarOpen,
            isOutlineSidebarOpen:    opening ? false : state.isOutlineSidebarOpen
          }
        }),

      // Spell Check Sidebar Actions — alias to unified panel
      toggleSpellCheckSidebar: () =>
        set((state) => {
          const opening = !state.isWritingAssistantOpen || state.writingAssistantTab !== 'spelling'
          return {
            isWritingAssistantOpen:  opening,
            writingAssistantTab:     'spelling',
            isSpellCheckSidebarOpen: false,
            isGrammarSidebarOpen:    false,
            isSnapshotSidebarOpen:   opening ? false : state.isSnapshotSidebarOpen,
            isSearchSidebarOpen:     opening ? false : state.isSearchSidebarOpen,
            isOutlineSidebarOpen:    opening ? false : state.isOutlineSidebarOpen
          }
        }),
      openSpellCheckSidebar: () =>
        set({ isWritingAssistantOpen: true, writingAssistantTab: 'spelling', isSpellCheckSidebarOpen: false, isGrammarSidebarOpen: false, isSnapshotSidebarOpen: false, isSearchSidebarOpen: false, isOutlineSidebarOpen: false }),
      closeSpellCheckSidebar: () =>
        set({ isWritingAssistantOpen: false, isSpellCheckSidebarOpen: false }),

      // Grammar Sidebar Actions — alias to unified panel
      toggleGrammarSidebar: () =>
        set((state) => {
          const opening = !state.isWritingAssistantOpen || state.writingAssistantTab !== 'grammar'
          return {
            isWritingAssistantOpen:  opening,
            writingAssistantTab:     'grammar',
            isSpellCheckSidebarOpen: false,
            isGrammarSidebarOpen:    false,
            isSnapshotSidebarOpen:   opening ? false : state.isSnapshotSidebarOpen,
            isSearchSidebarOpen:     opening ? false : state.isSearchSidebarOpen,
            isOutlineSidebarOpen:    opening ? false : state.isOutlineSidebarOpen
          }
        }),
      closeGrammarSidebar: () =>
        set({ isWritingAssistantOpen: false, isGrammarSidebarOpen: false }),

      // Grammar Ignore State
      ignoredGrammarIssues: {}, // fileId -> string[] (context hashes) - Ignore Once
      ignoredGrammarIssuesAll: {}, // fileId -> string[] (ruleId|actual) - Ignore All
      
      ignoreGrammarIssueOnce: (fileId, issue) => set(state => {
        const hash = `${issue.ruleId}|${issue.actual}|${issue.context.before}|${issue.context.after}`
        const current = state.ignoredGrammarIssues[fileId] || []
        if (current.includes(hash)) return state
        return {
          ignoredGrammarIssues: {
            ...state.ignoredGrammarIssues,
            [fileId]: [...current, hash]
          }
        }
      }),

      ignoreGrammarIssueAll: (fileId, issue) => set(state => {
        const hash = `${issue.ruleId}|${issue.actual}`
        const current = state.ignoredGrammarIssuesAll[fileId] || []
        if (current.includes(hash)) return state
        return {
          ignoredGrammarIssuesAll: {
            ...state.ignoredGrammarIssuesAll,
            [fileId]: [...current, hash]
          }
        }
      }),

      // Spelling Ignore State
      ignoredSpellIssues: {}, // fileId -> string[] (words) - Ignore All
      ignoredSpellIssuesOnce: {}, // fileId -> string[] (word|before|after) - Ignore Once
      
      ignoreSpellIssueAll: (fileId, word) => set(state => {
        const cleanWord = word.trim()
        const current = state.ignoredSpellIssues[fileId] || []
        if (current.includes(cleanWord)) return state
        
        // Let the SpellCheckService know immediately so worker updates
        requestAnimationFrame(() => {
          import('../services/SpellCheckService').then(({ default: spellCheckService }) => {
            spellCheckService.ignoreWord(fileId, cleanWord)
          })
        })

        return {
          ignoredSpellIssues: {
            ...state.ignoredSpellIssues,
            [fileId]: [...current, cleanWord]
          }
        }
      }),

      ignoreSpellIssueOnce: (fileId, error) => set(state => {
        // error has word, context: { before, after }
        const cleanWord = error.word.trim()
        const hash = `${cleanWord}|${error.context.before}|${error.context.after}`
        const current = state.ignoredSpellIssuesOnce[fileId] || []
        if (current.includes(hash)) return state

        requestAnimationFrame(() => {
          import('../services/SpellCheckService').then(({ default: spellCheckService }) => {
            spellCheckService.ignoreWordOnce(fileId, cleanWord, hash)
          })
        })

        return {
          ignoredSpellIssuesOnce: {
            ...state.ignoredSpellIssuesOnce,
            [fileId]: [...current, hash]
          }
        }
      }),

      // Search Sidebar Actions & State
      isSearchSidebarOpen: false,
      isSearching: false,
      projectSearchResults: [],

      toggleSearchSidebar: () =>
        set((state) => ({
          isSearchSidebarOpen:     !state.isSearchSidebarOpen,
          // Mutually exclusive
          isWritingAssistantOpen:  !state.isSearchSidebarOpen ? false : state.isWritingAssistantOpen,
          isSpellCheckSidebarOpen: false,
          isGrammarSidebarOpen:    false,
          isSnapshotSidebarOpen:   !state.isSearchSidebarOpen ? false : state.isSnapshotSidebarOpen,
          isOutlineSidebarOpen:    !state.isSearchSidebarOpen ? false : state.isOutlineSidebarOpen
        })),

      closeSearchSidebar: () => set({ isSearchSidebarOpen: false }),
      setSearching: (isSearching) => set({ isSearching }),
      setProjectSearchResults: (results) => set({ projectSearchResults: results }),

      // Search Navigation
      searchTarget: null, // { fileId, query, index }
      setSearchTarget: (target) => set({ searchTarget: target }),

      togglePrivacy: () => set((state) => ({ isPrivacyActive: !state.isPrivacyActive })),

      toggleFocusMode: () =>
        set((state) => {
          const enabling = !state.isFocusMode
          if (enabling) {
            // Verify we aren't already in a suppressed state (like split view) that closed sidebars
            // If split view is active, presumably sidebars are already closed or controlled.
            // But to be safe, if we are enabled, we save current visible state.
            return {
              isFocusMode: true,
              // Only save state if we aren't already potentially suppressing them via another mode?
              // Simplest logic: Save current state. If they were closed, we save closed.
              lastSidebarState: {
                isBinderOpen: state.isBinderOpen,
                isBibleOpen: state.isBibleOpen
              },
              isBibleOpen: false,
              isBinderOpen: false
            }
          } else {
            // Restoring
            return {
              isFocusMode: false,
              isBinderOpen: state.lastSidebarState?.isBinderOpen ?? true,
              isBibleOpen: state.lastSidebarState?.isBibleOpen ?? true
            }
          }
        }),

      toggleTypewriterMode: () => set((state) => ({ isTypewriterMode: !state.isTypewriterMode })),

      setWordCount: (count) => set({ wordCount: count }),
      setSessionWordCount: (count) => set({ sessionWordCount: count }),
      setActiveFormats: (formats) => set({ activeFormats: formats }),
      setTheme: (newTheme) => set({ theme: newTheme }),
      setFontSize: (size) => set({ fontSize: size }),
      setFontFamily: (family) => set({ fontFamily: family }),
      setBinderWidth: (width) => set({ binderWidth: width }),
      setRightSidebarWidth: (width) => set({ rightSidebarWidth: width }),

      // Modal Actions
      openCreateModal: (parentId = 'root') =>
        set({ isCreateModalOpen: true, createModalParentId: parentId }),
      closeCreateModal: () => set({ isCreateModalOpen: false }),

      // Close all sidebars (for clicking overlay)
      closeAllSidebars: () => set({ isBibleOpen: false, isBinderOpen: false }),

      // Tab Actions
      openTab: (id) =>
        set((state) => {
          const item = state.items[id]
          if (!item) return state

          // Notes don't open as tabs - they show in Story Bible
          if (item.type === 'note') return state

          // Only files can be opened as tabs
          if (item.type !== 'file') return state

          const isAlreadyOpen = state.openTabs.includes(id)

          // Find child notes for this file
          const childNotes = (item.children || []).filter((childId) => {
            const child = state.items[childId]
            return child && child.type === 'note'
          })

          const expandedFolders = calculateExpandedFolders(state.items, id, state.expandedFolders)

          return {
            openTabs: isAlreadyOpen ? state.openTabs : [...state.openTabs, id],
            activeTabId: id,
            selectedItemId: id,
            openNotes: childNotes, // Auto-populate Story Bible with file's notes
            expandedFolders,
            // If in split view, update the active pane
            splitTabs: state.isSplitView
              ? {
                ...state.splitTabs,
                [state.activeSplitPane]: id
              }
              : state.splitTabs
          }
        }),

      closeTab: (id) =>
        set((state) => {
          const newTabs = state.openTabs.filter((tabId) => tabId !== id)

          // If closing active tab, switch to previous, next, or null
          let newActiveId = state.activeTabId
          let newExpandedFolders = state.expandedFolders

          if (state.activeTabId === id) {
            if (newTabs.length === 0) {
              newActiveId = null
            } else {
              const closedIndex = state.openTabs.indexOf(id)
              newActiveId = newTabs[Math.min(closedIndex, newTabs.length - 1)]
              // Expand for new active
              newExpandedFolders = calculateExpandedFolders(state.items, newActiveId, state.expandedFolders)
            }
          }

          // Update split tabs if needed
          let newSplitTabs = { ...state.splitTabs }
          let newIsSplitView = state.isSplitView

          if (state.isSplitView) {
            // STRICT AUTO-CLOSE: If eithier the left or right tab is closed, exit split view
            if (id === newSplitTabs.left || id === newSplitTabs.right) {
              newIsSplitView = false
              newSplitTabs = { left: null, right: null }

              // If we closed the left tab, switch active to right (if it exists)
              // If we closed the right tab, switch active to left (which should exist)
              if (id === state.splitTabs.left) {
                newActiveId = state.splitTabs.right
              } else {
                newActiveId = state.splitTabs.left
              }

              // If the remaining tab is also closed (e.g. was same file), fallback to calculated newActiveId
              if (!newTabs.includes(newActiveId)) {
                if (newTabs.length > 0) newActiveId = newTabs[newTabs.length - 1]
                else newActiveId = null
              }

              if (newActiveId) {
                newExpandedFolders = calculateExpandedFolders(state.items, newActiveId, state.expandedFolders)
              }
            }
          }

          return {
            openTabs: newTabs,
            activeTabId: newActiveId,
            selectedItemId: newActiveId,
            splitTabs: newSplitTabs,
            isSplitView: newIsSplitView,
            expandedFolders: newExpandedFolders
          }
        }),

      setActiveTab: (id) =>
        set((state) => {
          if (!state.openTabs.includes(id)) return state
          // Find child notes for this file to sync Story Bible
          const item = state.items[id]
          const childNotes = item
            ? (item.children || []).filter((childId) => {
              const child = state.items[childId]
              return child && child.type === 'note'
            })
            : []

          const expandedFolders = calculateExpandedFolders(state.items, id, state.expandedFolders)

          return {
            activeTabId: id,
            selectedItemId: id,
            openNotes: childNotes, // Sync notes
            expandedFolders,
            // If in split view, update the active pane
            splitTabs: state.isSplitView
              ? {
                ...state.splitTabs,
                [state.activeSplitPane]: id
              }
              : state.splitTabs
          }
        }),

      // Split View Actions
      toggleSplitView: () =>
        set((state) => {
          // Guard: Logic requires at least one active file to start split view
          if (!state.activeTabId) return state

          const enabling = !state.isSplitView
          if (enabling) {
            // When enabling, pick a second tab for the right pane
            const rightTab = state.openTabs.find((t) => t !== state.activeTabId) || null
            return {
              isSplitView: true,
              splitTabs: { left: state.activeTabId, right: rightTab },
              // Save state before closing
              lastSidebarState: {
                isBinderOpen: state.isBinderOpen,
                isBibleOpen: state.isBibleOpen
              },
              // Close sidebars in split view
              isBibleOpen: false,
              isBinderOpen: false
            }
          } else {
            return {
              isSplitView: false,
              // Restore state
              isBinderOpen: state.lastSidebarState?.isBinderOpen ?? true,
              isBibleOpen: state.lastSidebarState?.isBibleOpen ?? true
            }
          }
        }),

      setSplitTab: (side, id) =>
        set((state) => ({
          splitTabs: { ...state.splitTabs, [side]: id },
          activeTabId: id,
          activeSplitPane: side,
          expandedFolders: calculateExpandedFolders(state.items, id, state.expandedFolders),
          // Sync notes for the new active tab
          openNotes:
            state.items[id] && state.items[id].children
              ? state.items[id].children.filter((childId) => state.items[childId]?.type === 'note')
              : state.openNotes
        })),

      setActiveSplitPane: (side) =>
        set((state) => {
          const activeId = state.splitTabs[side] || state.activeTabId
          return {
            activeSplitPane: side,
            // When switching active pane, also switch active tab to match
            activeTabId: activeId,
            selectedItemId: state.splitTabs[side] || state.selectedItemId,
            expandedFolders: calculateExpandedFolders(state.items, activeId, state.expandedFolders),
            // Sync notes for the new active tab
            openNotes:
              state.splitTabs[side] && state.items[state.splitTabs[side]]
                ? (state.items[state.splitTabs[side]].children || []).filter(
                  (childId) => state.items[childId]?.type === 'note'
                )
                : state.openNotes
          }
        }),

      setSplitPaneRatio: (ratio) => set({ splitPaneRatio: ratio }),

      // Note Actions (Story Bible)
      // Notes in Story Bible
      openNotes: [], // Array of note IDs currently displayed in Story Bible

      // Focus & Typewriter Mode
      isFocusMode: false,
      isTypewriterMode: false,

      // Modal State (Keep UI Modals here for now, or move to uiSlice later)
      isCreateModalOpen: false,
      createModalParentId: 'root',

      // Export Modal State
      isExportModalOpen: false,
      openExportModal: () => set({ isExportModalOpen: true }),
      closeExportModal: () => set({ isExportModalOpen: false }),

      // Import Modal State
      isImportModalOpen: false,
      openImportModal: () => set({ isImportModalOpen: true }),
      closeImportModal: () => set({ isImportModalOpen: false }),

      // Import progress state (persists across modal close/reopen)
      importProgress: null, // { phase, projectName, currentFile, processed, total, percent }
      setImportProgress: (progress) => set({ importProgress: progress }),
      clearImportProgress: () => set({ importProgress: null }),

      // World Map Modal State
      isWorldMapOpen: false,
      toggleWorldMap: () => set((state) => ({ isWorldMapOpen: !state.isWorldMapOpen })),
      closeWorldMap: () => set({ isWorldMapOpen: false }),

      // Sidebar widths
      binderWidth: 256,
      rightSidebarWidth: 320,

      // Editor States
      wordCount: 0,
      activeFormats: {},

      // Font Settings
      fontSize: 14,
      fontFamily: 'Georgia',

      // Theme State
      theme: 'paper',

      // Notifications (App-wide Error/Status Feedback)
      notifications: [],
      // { id, type: 'error'|'success'|'info', message }

      addNotification: (type, message) => set(state => ({
        notifications: [
          ...state.notifications,
          { id: Date.now(), type, message }
        ]
      })),

      removeNotification: (id) => set(state => ({
        notifications: state.notifications.filter(n => n.id !== id)
      })),

      // Actions
      setWindowWidth: (width) => {
        const state = get()
        const updates = { windowWidth: width }

        // Below 900px: exclusive sidebar mode - close bible if binder is open
        if (width < 900 && state.isBibleOpen && state.isBinderOpen) {
          updates.isBibleOpen = false
        }
        // Below 768px: close all sidebars
        if (width < 768) {
          updates.isBibleOpen = false
          updates.isBinderOpen = false
        }

        set(updates)
      },

      // Open sidebar (below 900px, close the other one; always exit focus mode)
      openBinder: () =>
        set((state) => ({
          isBinderOpen: true,
          isBibleOpen: state.windowWidth < 900 ? false : state.isBibleOpen,
          isFocusMode: false
        })),
      openBible: () =>
        set((state) => ({
          isBibleOpen: true,
          isBinderOpen: state.windowWidth < 900 ? false : state.isBinderOpen,
          isFocusMode: false
        })),

      toggleBible: () =>
        set((state) => {
          const opening = !state.isBibleOpen
          return {
            isBibleOpen: opening,
            // Below 900px: close binder when opening bible
            isBinderOpen: opening && state.windowWidth < 900 ? false : state.isBinderOpen,
            isFocusMode: opening ? false : state.isFocusMode
          }
        }),
      toggleBinder: () =>
        set((state) => {
          const opening = !state.isBinderOpen
          return {
            isBinderOpen: opening,
            isBibleOpen: opening && state.windowWidth < 900 ? false : state.isBibleOpen,
            isFocusMode: opening ? false : state.isFocusMode
          }
        }),

      toggleSnapshotSidebar: () =>
        set((state) => ({
          isSnapshotSidebarOpen: !state.isSnapshotSidebarOpen,
          // Mutually exclusive with writing assistant and other right sidebars
          isWritingAssistantOpen:  !state.isSnapshotSidebarOpen ? false : state.isWritingAssistantOpen,
          isSpellCheckSidebarOpen: false,
          isGrammarSidebarOpen:    false
        })),



      togglePrivacy: () => set((state) => ({ isPrivacyActive: !state.isPrivacyActive })),

      toggleFocusMode: () =>
        set((state) => {
          const enabling = !state.isFocusMode
          if (enabling) {
            // Verify we aren't already in a suppressed state (like split view) that closed sidebars
            // If split view is active, presumably sidebars are already closed or controlled.
            // But to be safe, if we are enabled, we save current visible state.
            return {
              isFocusMode: true,
              // Only save state if we aren't already potentially suppressing them via another mode?
              // Simplest logic: Save current state. If they were closed, we save closed.
              lastSidebarState: {
                isBinderOpen: state.isBinderOpen,
                isBibleOpen: state.isBibleOpen
              },
              isBibleOpen: false,
              isBinderOpen: false
            }
          } else {
            // Restoring
            return {
              isFocusMode: false,
              isBinderOpen: state.lastSidebarState?.isBinderOpen ?? true,
              isBibleOpen: state.lastSidebarState?.isBibleOpen ?? true
            }
          }
        }),

      toggleTypewriterMode: () => set((state) => ({ isTypewriterMode: !state.isTypewriterMode })),

      setWordCount: (count) => set({ wordCount: count }),
      setSessionWordCount: (count) => set({ sessionWordCount: count }),
      setActiveFormats: (formats) => set({ activeFormats: formats }),
      setTheme: (newTheme) => set({ theme: newTheme }),
      setFontSize: (size) => set({ fontSize: size }),
      setFontFamily: (family) => set({ fontFamily: family }),
      setBinderWidth: (width) => set({ binderWidth: width }),
      setRightSidebarWidth: (width) => set({ rightSidebarWidth: width }),

      // Modal Actions
      openCreateModal: (parentId = 'root') =>
        set({ isCreateModalOpen: true, createModalParentId: parentId }),
      closeCreateModal: () => set({ isCreateModalOpen: false }),

      // Close all sidebars (for clicking overlay)
      closeAllSidebars: () => set({ isBibleOpen: false, isBinderOpen: false }),

      // Tab Actions
      openTab: (id) =>
        set((state) => {
          const item = state.items[id]
          if (!item) return state

          // Notes don't open as tabs - they show in Story Bible
          if (item.type === 'note') return state

          // Only files can be opened as tabs
          if (item.type !== 'file') return state

          const isAlreadyOpen = state.openTabs.includes(id)

          // Find child notes for this file
          const childNotes = (item.children || []).filter((childId) => {
            const child = state.items[childId]
            return child && child.type === 'note'
          })

          return {
            openTabs: isAlreadyOpen ? state.openTabs : [...state.openTabs, id],
            activeTabId: id,
            selectedItemId: id,
            openNotes: childNotes, // Auto-populate Story Bible with file's notes
            // If in split view, update the active pane
            splitTabs: state.isSplitView
              ? {
                ...state.splitTabs,
                [state.activeSplitPane]: id
              }
              : state.splitTabs
          }
        }),

      closeTab: (id) =>
        set((state) => {
          const newTabs = state.openTabs.filter((tabId) => tabId !== id)

          const newScrollPositions = { ...state.tabScrollPositions }
          if (newScrollPositions[id]) delete newScrollPositions[id]

          // If closing active tab, switch to previous, next, or null
          let newActiveId = state.activeTabId
          if (state.activeTabId === id) {
            if (newTabs.length === 0) {
              newActiveId = null
            } else {
              const closedIndex = state.openTabs.indexOf(id)
              newActiveId = newTabs[Math.min(closedIndex, newTabs.length - 1)]
            }
          }

          // Update split tabs if needed
          let newSplitTabs = { ...state.splitTabs }
          let newIsSplitView = state.isSplitView

          if (state.isSplitView) {
            // STRICT AUTO-CLOSE: If eithier the left or right tab is closed, exit split view
            if (id === newSplitTabs.left || id === newSplitTabs.right) {
              newIsSplitView = false
              newSplitTabs = { left: null, right: null }

              // If we closed the left tab, switch active to right (if it exists)
              // If we closed the right tab, switch active to left (which should exist)
              if (id === state.splitTabs.left) {
                newActiveId = state.splitTabs.right
              } else {
                newActiveId = state.splitTabs.left
              }

              // If the remaining tab is also closed (e.g. was same file), fallback to calculated newActiveId
              if (!newTabs.includes(newActiveId)) {
                if (newTabs.length > 0) newActiveId = newTabs[newTabs.length - 1]
                else newActiveId = null
              }
            }
          }

          return {
            openTabs: newTabs,
            activeTabId: newActiveId,
            selectedItemId: newActiveId,
            splitTabs: newSplitTabs,
            isSplitView: newIsSplitView,
            tabScrollPositions: newScrollPositions
          }
        }),

      setScrollPosition: (id, pos) =>
        set((state) => ({
          tabScrollPositions: {
            ...state.tabScrollPositions,
            [id]: pos
          }
        })),

      setActiveTab: (id) =>
        set((state) => {
          if (!state.openTabs.includes(id)) return state
          // Find child notes for this file to sync Story Bible
          const item = state.items[id]
          const childNotes = item
            ? (item.children || []).filter((childId) => {
              const child = state.items[childId]
              return child && child.type === 'note'
            })
            : []

          return {
            activeTabId: id,
            selectedItemId: id,
            openNotes: childNotes, // Sync notes
            // If in split view, update the active pane
            splitTabs: state.isSplitView
              ? {
                ...state.splitTabs,
                [state.activeSplitPane]: id
              }
              : state.splitTabs
          }
        }),

      // Split View Actions
      toggleSplitView: () =>
        set((state) => {
          // Guard: Logic requires at least one active file to start split view
          if (!state.activeTabId) return state

          const enabling = !state.isSplitView
          if (enabling) {
            // When enabling, pick a second tab for the right pane
            const rightTab = state.openTabs.find((t) => t !== state.activeTabId) || null
            return {
              isSplitView: true,
              splitTabs: { left: state.activeTabId, right: rightTab },
              // Save state before closing
              lastSidebarState: {
                isBinderOpen: state.isBinderOpen,
                isBibleOpen: state.isBibleOpen
              },
              // Close sidebars in split view
              isBibleOpen: false,
              isBinderOpen: false
            }
          } else {
            return {
              isSplitView: false,
              // Restore state
              isBinderOpen: state.lastSidebarState?.isBinderOpen ?? true,
              isBibleOpen: state.lastSidebarState?.isBibleOpen ?? true
            }
          }
        }),

      setSplitTab: (side, id) =>
        set((state) => ({
          splitTabs: { ...state.splitTabs, [side]: id },
          activeTabId: id,
          activeSplitPane: side,
          // Sync notes for the new active tab
          openNotes:
            state.items[id] && state.items[id].children
              ? state.items[id].children.filter((childId) => state.items[childId]?.type === 'note')
              : state.openNotes
        })),

      setActiveSplitPane: (side) =>
        set((state) => ({
          activeSplitPane: side,
          // When switching active pane, also switch active tab to match
          activeTabId: state.splitTabs[side] || state.activeTabId,
          selectedItemId: state.splitTabs[side] || state.selectedItemId,
          // Sync notes for the new active tab
          openNotes:
            state.splitTabs[side] && state.items[state.splitTabs[side]]
              ? (state.items[state.splitTabs[side]].children || []).filter(
                (childId) => state.items[childId]?.type === 'note'
              )
              : state.openNotes
        })),

      setSplitPaneRatio: (ratio) => set({ splitPaneRatio: ratio }),

      // Note Actions (Story Bible)
      closeNote: (noteId) =>
        set((state) => ({
          openNotes: state.openNotes.filter((id) => id !== noteId)
        })),

      addOpenNote: (noteId) =>
        set((state) => ({
          openNotes: state.openNotes.includes(noteId)
            ? state.openNotes
            : [...state.openNotes, noteId]
        })),

      // File Search (Quick Open) State
      isFileSearchOpen: false,
      toggleFileSearch: () => set((state) => ({ isFileSearchOpen: !state.isFileSearchOpen })),
      openFileSearch: () => set({ isFileSearchOpen: true }),
      closeFileSearch: () => set({ isFileSearchOpen: false }),

      // Keyboard Shortcuts Modal State
      isShortcutsModalOpen: false,
      toggleShortcutsModal: () => set((state) => ({ isShortcutsModalOpen: !state.isShortcutsModalOpen })),

      // Create Project Modal State (Global for Shortcut)
      isCreateProjectModalOpen: false,
      openCreateProjectModal: () => set({ isCreateProjectModalOpen: true }),
      closeCreateProjectModal: () => set({ isCreateProjectModalOpen: false }),

      // Theme Modal State
      isThemeModalOpen: false,
      openThemeModal: () => set({ isThemeModalOpen: true }),
      closeThemeModal: () => set({ isThemeModalOpen: false }),


    }),
    {
      name: 'writing-app-storage',
      partialize: (state) => ({
        theme: state.theme,
        fontSize: state.fontSize,
        fontFamily: state.fontFamily,
        binderWidth: state.binderWidth,
        bibleWidth: state.bibleWidth,

        versionHistorySidebarWidth: state.versionHistorySidebarWidth,
        lastSidebarState: state.lastSidebarState,
        items: state.items,
        selectedItemId: state.selectedItemId,
        openTabs: state.openTabs,
        activeTabId: state.activeTabId,
        tabScrollPositions: state.tabScrollPositions,
        ignoredGrammarIssues: state.ignoredGrammarIssues,
        ignoredGrammarIssuesAll: state.ignoredGrammarIssuesAll,
        ignoredSpellIssues: state.ignoredSpellIssues,
        ignoredSpellIssuesOnce: state.ignoredSpellIssuesOnce
      })
    }
  )
)

// Initialize Auth Check
if (typeof window !== 'undefined' && window.api?.auth?.status) {
  window.api.auth.status().then((status) => {
    useStore.getState().setIsAuth(status)
  })
}

export default useStore
