import React, { useState, useCallback, useRef, useEffect } from 'react'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
  Image as ImageIcon,
  Minus,
  Undo,
  Redo,
  Heading1,
  Heading2,
  Heading3,
  Type,
  FileText,
  FolderOpen,
  Save,
  Search,
  Settings,
  Upload,
  Keyboard,
  Eye,
  Crosshair,
  PenLine,
  FolderInput,
  FolderPlus,
  FilePlus,
  StickyNote,
  Table,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Clock,
  SpellCheck,
  BookOpen,
  Map,

  TextQuote, // For Block Quote
  Cloud,
  CloudOff,
  RefreshCw,


  LogOut,
  Download,
  Palette
} from 'lucide-react'
import LinkModal from '../ui/LinkModal'
import ImportProjectModal from '../modals/ImportProjectModal'
import SearchableDropdown from '../ui/SearchableDropdown'
import { useStore } from '../../store/store'
import Tooltip from '../ui/Tooltip'
import WritingStatsModal from '../modals/WritingStatsModal'

import { useProjectStore } from '../../store/projectStore'

// Font sizes (Word Standard)
const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72].map(s => ({ value: s, label: `${s}` }))

// Font families
const FONT_FAMILIES = [
  { value: 'Arial', label: 'Arial' },
  { value: 'Calibri', label: 'Calibri' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Courier New', label: 'Courier New' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'EB Garamond', label: 'EB Garamond' }, // Editor specific serif
  { value: 'Inter', label: 'Inter' }, // Editor specific sans
  { value: 'Roboto', label: 'Roboto' },
  { value: 'Verdana', label: 'Verdana' }
]

// Icon Button with Tooltip
const IconButton = ({ icon: Icon, onClick, isActive, isDisabled, title, desc, size = 18 }) => {
  const button = (
    <button
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      disabled={isDisabled}
      className={`p-2 rounded-lg transition-all duration-150 cursor-pointer
        ${isDisabled ? 'opacity-40 !cursor-not-allowed' : ''}
        `}
      style={{
        background: isActive ? 'var(--color-notion-text)' : undefined,
        color: isActive ? 'var(--color-notion-bg)' : 'var(--color-notion-text-dim)'
      }}
      onMouseEnter={(e) => { if (!isActive && !isDisabled) e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)' }}
      onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.backgroundColor = 'transparent' }}
    >
      <Icon size={size} strokeWidth={1.8} />
    </button>
  )

  return title ? (
    <Tooltip title={title} description={desc}>
      {button}
    </Tooltip>
  ) : (
    button
  )
}

// Icon + Text Button for Project tab
const LabeledButton = ({ icon: Icon, label, onClick, title, desc }) => {
  const button = (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors"
      style={{ color: 'var(--color-notion-text-dim)' }}
      onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'}
      onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
    >
      <Icon size={18} strokeWidth={1.8} />
      <span className="text-sm font-medium">{label}</span>
    </button>
  )
  return title ? (
    <Tooltip title={title} description={desc}>
      {button}
    </Tooltip>
  ) : (
    button
  )
}

// Mode Button with icon
const ModeButton = ({ icon: Icon, label, onClick, isActive, title, desc }) => {
  const button = (
    <button
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer
        ${isActive ? 'text-white' : ''}`}
      style={{
        background: isActive ? '#2563eb' : undefined,
        color: isActive ? 'white' : 'var(--color-notion-text-dim)'
      }}
      onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)' }}
      onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.backgroundColor = 'transparent' }}
    >
      <Icon size={16} strokeWidth={1.8} />
      <span>{label}</span>
    </button>
  )
  return title ? (
    <Tooltip title={title} description={desc}>
      {button}
    </Tooltip>
  ) : (
    button
  )
}

const Divider = () => <div className="w-px h-6 mx-1 self-center" style={{ background: 'var(--color-notion-border)' }} />

// Tabs: Project → Tools → Editor (as per user request)
const TABS = [
  { id: 'project', label: 'Project' },
  { id: 'tools', label: 'Tools' },
  { id: 'editor', label: 'Editor' }
]

const UnifiedToolbar = ({ editor }) => {
  const [activeTab, setActiveTab] = useState('editor')
  const [showLinkModal, setShowLinkModal] = useState(false)
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false)
  const {
    isFocusMode,
    toggleFocusMode,
    isTypewriterMode,
    toggleTypewriterMode,
    setCreationState,
    addItem,
    fontSize: globalFontSize,
    fontFamily: globalFontFamily,
    selectedItemId,
    items,
    toggleSnapshotSidebar,
    isSnapshotSidebarOpen,
    activeSnapshot,
    closeSnapshotView,
    toggleSpellCheckSidebar,
    isSpellCheckSidebarOpen,
    toggleGrammarSidebar,
    isGrammarSidebarOpen,
    toggleSearchSidebar,
    isSearchSidebarOpen,

    openFileSearch,
    toggleShortcutsModal,
    openExportModal,

    openImportModal,
    openThemeModal,
    toggleWorldMap
  } = useStore()

  // Project store for project management
  const {
    createProject: createNewProject,
    openProjectWithDialog,
    isProjectLoaded,
    currentProject
  } = useProjectStore()

  // Throttled update to prevent excessive re-renders during rapid typing
  const [, forceUpdate] = useState({})
  const lastUpdateRef = useRef(0)
  const animationFrameRef = useRef(null)

  React.useEffect(() => {
    if (!editor) return

    const handleUpdate = () => {
      // Cancel any pending frame
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }

      // Schedule update
      animationFrameRef.current = requestAnimationFrame(() => {
        const now = Date.now()
        // Limit to ~6-7fps (150ms) - human reaction time is enough for toolbar state
        // This drastically reduces main thread load during rapid typing
        if (now - lastUpdateRef.current > 150) {
          forceUpdate({})
          lastUpdateRef.current = now
        }
      })
    }

    // 'transaction' fires on typing, cursor move, etc.
    editor.on('transaction', handleUpdate)
    editor.on('selectionUpdate', handleUpdate)

    return () => {
      editor.off('transaction', handleUpdate)
      editor.off('selectionUpdate', handleUpdate)
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [editor])

  // Helper to determine accurate font/size value
  const getEditorValue = (markName, attr, fallback) => {
    if (!editor) return fallback
    const { from, to, empty } = editor.state.selection

    // 1. Get Tiptap's reported attribute (handles cursor or consistent selection)
    const activeVal = editor.getAttributes(markName)?.[attr]
    if (activeVal) return activeVal

    // 2. If no active value, it's either Unstyled (Default) or Mixed (Empty)

    // If empty selection (cursor) and no active value -> Unstyled -> Return Default
    if (empty) return fallback

    // If range selection: Check if ANY part of range has the mark
    let hasMark = false
    const markType = editor.schema.marks[markName]
    if (!markType) return fallback // Should not happen if extension installed

    try {
      editor.state.doc.nodesBetween(from, to, (node) => {
        if (hasMark) return false // Stop if found
        if (node.marks && node.marks.some((m) => m.type === markType && (!attr || m.attrs[attr]))) {
          hasMark = true
        }
      })
    } catch (e) {
      // console.warn('Error checking marks', e)
      return fallback
    }

    // If has mark but getAttributes returned null -> Mixed -> Return Empty
    // If no mark -> Unstyled -> Return Default
    return hasMark ? '' : fallback
  }

  const fontFamily = getEditorValue('textStyle', 'fontFamily', globalFontFamily || 'Inter')
  const rawSize = getEditorValue('textStyle', 'fontSize', String(globalFontSize))
  const fontSize = rawSize ? parseInt(String(rawSize).replace('pt', ''), 10) : ''

  // Apply font family to selection ONLY (not global store)
  const applyFontFamily = useCallback(
    (family) => {
      if (editor) {
        editor.chain().focus().setFontFamily(family).run()
      }
    },
    [editor]
  )

  // Apply font size to selection ONLY
  const applyFontSize = useCallback(
    (size) => {
      if (editor) {
        editor.chain().focus().setFontSize(size).run()
      }
    },
    [editor]
  )

  // Image Insertion - File Picker
  const fileInputRef = useRef(null)

  const handleImageUpload = (e) => {
    const file = e.target.files[0]
    if (file && editor) {
      const reader = new FileReader()
      reader.onload = (event) => {
        const base64 = event.target.result
        editor.chain().focus().setImage({ src: base64 }).run()
      }
      reader.readAsDataURL(file)
    }
    // Reset input so same file can be selected again if needed
    e.target.value = ''
  }

  const insertImage = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleLinkClick = useCallback(() => {
    if (!editor) return
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run()
    } else {
      setShowLinkModal(true)
    }
  }, [editor])

  const submitLink = useCallback(
    (url) => {
      if (url && editor) editor.chain().focus().setLink({ href: url }).run()
      setShowLinkModal(false)
    },
    [editor]
  )


  // Cloud Sync Logic
  const { syncStatus, isAuth, setSyncStatus, setIsAuth, addNotification } = useStore()

  // Initial Auth Check & Listener
  useEffect(() => {
    // Check status
    window.api.auth.status().then(setIsAuth)

    // Listen for auth success from main process
    // NOTE: Do NOT auto-sync here — initializeKeys() hasn't finished yet
    // in the main process when this event fires. The sync is handled
    // by handleCloudSync after the auth:google IPC call resolves.
    const removeListener = window.electron.ipcRenderer.on('auth:success', (event, profile) => {
      setIsAuth(true)
      addNotification('success', `Successfully authenticated as ${profile.email || 'User'}`)
    })

    return () => {
      removeListener()
    }
  }, [])

  const handleCloudSync = async () => {
    if (!navigator.onLine) {
      addNotification('error', 'No internet connection')
      return
    }

    if (!isAuth) {
      const result = await window.api.auth.google()
      if (result.success) {
        setIsAuth(true)
        // Auth succeeded and initializeKeys() completed in main process.
        // Directly sync here instead of recursively calling handleCloudSync,
        // which would see stale isAuth=false and re-trigger authentication.
        setSyncStatus('syncing')
        const syncResult = await window.api.sync.now()
        if (syncResult.status === 'success') {
          setSyncStatus('success')
          addNotification('success', 'Project synced to Google Drive')
        } else {
          setSyncStatus('error')
          addNotification('error', `Sync failed: ${syncResult.message}`)
        }
        setTimeout(() => setSyncStatus('idle'), 3000)
      }
    } else {

      // Sync Now
      setSyncStatus('syncing')
      const result = await window.api.sync.now()
      if (result.status === 'success') {
        setSyncStatus('success')
        addNotification('success', 'Project synced to Google Drive')
      } else {
        setSyncStatus('error')
        addNotification('error', `Sync failed: ${result.message}`)
      }
      setTimeout(() => setSyncStatus('idle'), 3000)
    }
  }

  const handleLogout = async () => {
    await window.api.auth.logout()
    setIsAuth(false)
    setSyncStatus('idle')
    addNotification('info', 'Disconnected from Google Drive')
  }

  // PROJECT TAB - Project management + file creation
  const renderProjectTab = () => (
    <div className="flex items-center gap-2 flex-wrap w-full px-1">
      {/* Project Group */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <IconButton
          icon={FolderInput}
          onClick={useStore.getState().openCreateProjectModal}
          title="New Project"
          desc="Create a new project (Ctrl+Shift+N)"
          size={16}
        />
        <IconButton
          icon={FolderOpen}
          onClick={openProjectWithDialog}
          title="Open Project"
          desc="Load existing work"
          size={16}
        />
        <IconButton
          icon={Save}
          onClick={async () => {
            if (isProjectLoaded) {
              const result = await window.api.project.save()
              if (result && !result.success) {
                useStore.getState().addNotification('error', `Save failed: ${result.error}. Please check if files are open externally.`)
              } else {
                useStore.getState().addNotification('success', 'Project saved successfully')
              }
            }
          }}
          title="Save Project"
          desc="Save current progress"
          size={16}
        />
      </div>

      {/* Utilities Group */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <IconButton
          icon={Search}
          onClick={toggleSearchSidebar}
          title="Project Search"
          desc="Find in all files (Ctrl+Shift+F)"
          size={16}
        />
        <IconButton
          icon={FileText}
          onClick={openFileSearch}
          title="Quick Open"
          desc="Search all files (Ctrl+P)"
          size={16}
        />
        <div className="w-px h-4 mx-1" style={{ background: 'var(--color-notion-border)' }} />
        <IconButton
          icon={Palette}
          onClick={openThemeModal}
          title="Change Theme"
          desc="Switch light/dark mode"
          size={16}
        />
        <IconButton
          icon={Settings}
          onClick={() => { }}
          title="Settings"
          desc="App configuration"
          size={16}
        />
      </div>

      <Divider />

      {/* Import / Export Group */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <LabeledButton
          icon={Download}
          label="Import"
          onClick={openImportModal}
          title="Import"
          desc="Import from Drive"
        />
        <LabeledButton
          icon={Upload}
          label="Export"
          onClick={openExportModal}
          title="Export"
          desc="Convert to PDF/Word"
        />
      </div>

      {/* Cloud Sync Group */}
      <div className="flex items-center gap-1 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <LabeledButton
          icon={isAuth ? (syncStatus === 'syncing' ? RefreshCw : Cloud) : CloudOff}
          label={isAuth ? (syncStatus === 'syncing' ? "Syncing..." : "Cloud Sync") : "Connect Drive"}
          onClick={handleCloudSync}
          className={syncStatus === 'syncing' ? "animate-spin-slow" : ""}
          title={isAuth ? "Sync Now" : "Connect Google Drive"}
          desc={isAuth ? "Push changes to Drive" : "Enable Cloud Sync"}
        />

        {isAuth && (
          <>
            <div className="w-px h-4 mx-1" style={{ background: 'var(--color-notion-border)' }} />
            <IconButton
              icon={LogOut}
              onClick={handleLogout}
              title="Disconnect Drive"
              desc="Log out of Google Drive"
              size={16}
            />
          </>
        )}
      </div>
    </div>
  )



  // TOOLS TAB - Typewriter mode and other tools
  const renderToolsTab = () => (
    <div className="flex items-center gap-2 flex-wrap">
      <ModeButton
        icon={PenLine}
        label="Typewriter"
        onClick={toggleTypewriterMode}
        isActive={isTypewriterMode}
        title="Typewriter Mode"
        desc="Keeps cursor centered"
      />
      <ModeButton
        icon={SpellCheck}
        label="Spelling"
        onClick={toggleSpellCheckSidebar}
        isActive={isSpellCheckSidebarOpen}
        title="Spell Check"
        desc="Check for spelling errors"
      />
      <ModeButton
        icon={BookOpen}
        label="Grammar"
        onClick={toggleGrammarSidebar}
        isActive={isGrammarSidebarOpen}
        title="Grammar & Style"
        desc="Check grammar and style"
      />
      <Divider />
      <LabeledButton
        icon={Eye}
        label="Statistics"
        onClick={() => setIsStatsModalOpen(true)}
        title="Statistics"
        desc="Word count & more"
      />
      <LabeledButton
        icon={Keyboard}
        label="Shortcuts"
        onClick={toggleShortcutsModal}
        title="Shortcuts"
        desc="Keyboard cheatsheet"
      />
      <Divider />
      {/* <LabeledButton
        icon={Map}
        label="World Map"
        onClick={toggleWorldMap}
        title="World Map Generator"
        desc="Build your fantasy world"
      /> */}

    </div>
  )

  // EDITOR TAB - Formatting with organized layout
  const renderEditorTab = () => (
    <div className="flex items-center gap-2 flex-wrap w-full px-1">
      {/* History */}
      {/* History */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <IconButton
          icon={Undo}
          onClick={() => editor?.chain().focus().undo().run()}
          isDisabled={!editor?.can().undo()}
          title="Undo"
          size={16}
        />
        <IconButton
          icon={Redo}
          onClick={() => editor?.chain().focus().redo().run()}
          isDisabled={!editor?.can().redo()}
          title="Redo"
          size={16}
        />
        <div className="w-px h-4 mx-1" style={{ background: 'var(--color-notion-border)' }} />
        <IconButton
          icon={Clock}
          onClick={() => {
            if (activeSnapshot) closeSnapshotView()
            toggleSnapshotSidebar()
          }}
          isActive={isSnapshotSidebarOpen || !!activeSnapshot}
          title="Version History"
          size={16}
        />
        <IconButton
          icon={Search}
          onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', altKey: true }))}
          title="Find in Document (Alt+F)"
          size={16}
        />
      </div>

      {/* Typography Group */}
      <div className="flex items-center gap-1 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <SearchableDropdown
          value={fontFamily}
          options={FONT_FAMILIES}
          onChange={applyFontFamily}
          width="w-32"
          placeholder="Font..."
          renderOption={(opt) => <span style={{ fontFamily: opt.value }}>{opt.label}</span>}
          renderValue={(opt) => <span style={{ fontFamily: opt?.value }}>{opt?.label}</span>}
        />
        <SearchableDropdown
          value={fontSize}
          options={FONT_SIZES}
          onChange={applyFontSize}
          width="w-16"
          placeholder="Size"
          allowCustom
        />
        <div className="w-px h-4 mx-1" style={{ background: 'var(--color-notion-border)' }} />
        <IconButton
          icon={Heading1}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
          isActive={editor?.isActive('heading', { level: 1 })}
          title="H1"
          size={16}
        />
        <IconButton
          icon={Heading2}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          isActive={editor?.isActive('heading', { level: 2 })}
          title="H2"
          size={16}
        />
        <IconButton
          icon={Heading3}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          isActive={editor?.isActive('heading', { level: 3 })}
          title="H3"
          size={16}
        />
      </div>

      {/* Formatting Group */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <IconButton
          icon={Bold}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          isActive={editor?.isActive('bold')}
          title="Bold"
          size={16}
        />
        <IconButton
          icon={Italic}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          isActive={editor?.isActive('italic')}
          title="Italic"
          size={16}
        />
        <IconButton
          icon={Underline}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          isActive={editor?.isActive('underline')}
          title="Underline"
          size={16}
        />
        <IconButton
          icon={Strikethrough}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
          isActive={editor?.isActive('strike')}
          title="Strike"
          size={16}
        />
      </div>

      {/* Paragraph Group */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <IconButton
          icon={AlignLeft}
          onClick={() => editor?.chain().focus().setTextAlign('left').run()}
          isActive={editor?.isActive({ textAlign: 'left' })}
          title="Left"
          size={16}
        />
        <IconButton
          icon={AlignCenter}
          onClick={() => editor?.chain().focus().setTextAlign('center').run()}
          isActive={editor?.isActive({ textAlign: 'center' })}
          title="Center"
          size={16}
        />
        <IconButton
          icon={AlignRight}
          onClick={() => editor?.chain().focus().setTextAlign('right').run()}
          isActive={editor?.isActive({ textAlign: 'right' })}
          title="Right"
          size={16}
        />
        <div className="w-px h-4 mx-1" style={{ background: 'var(--color-notion-border)' }} />
        <IconButton
          icon={List}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          isActive={editor?.isActive('bulletList')}
          title="Bullet List"
          size={16}
        />
        <IconButton
          icon={ListOrdered}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          isActive={editor?.isActive('orderedList')}
          title="Ordered List"
          size={16}
        />
        <IconButton
          icon={TextQuote}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          isActive={editor?.isActive('blockquote')}
          title="Block Quote" // Now using TextQuote icon
          size={16}
        />
        <IconButton
          icon={Quote}
          onClick={() => {
            const { from, to } = editor.state.selection
            const text = editor.state.doc.textBetween(from, to)
            editor.chain().focus().insertContent(`“${text}”`).run()
          }}
          title="Simple Quote" // Now using Quote icon
          size={16}
        />
      </div>

      {/* Inserts Group */}
      <div className="flex items-center gap-0.5 p-1 rounded-lg border shadow-sm" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
        <IconButton
          icon={LinkIcon}
          onClick={() => setShowLinkModal(true)}
          isActive={editor?.isActive('link')}
          title="Link"
          size={16}
        />
        <IconButton
          icon={ImageIcon}
          onClick={() => fileInputRef.current?.click()}
          title="Image"
          size={16}
        />
        <IconButton
          icon={Table}
          onClick={() =>
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          title="Table"
          size={16}
        />
        <IconButton
          icon={Minus}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          title="Divider"
          size={16}
        />
      </div>

      {/* Focus Mode */}
      <ModeButton
        icon={Crosshair}
        label="Focus"
        onClick={toggleFocusMode}
        isActive={isFocusMode}
        title="Focus Mode"
      />

      {/* Conditional: Advanced Table Tools (Appears when table selected) */}
      {editor && editor.isActive('table') && (
        <div className="flex items-center gap-1 p-1 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800 animate-in fade-in slide-in-from-top-2 ml-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 px-1">
            Table
          </span>
          <IconButton
            icon={ArrowUp}
            onClick={() => editor.chain().focus().addRowBefore().run()}
            title="Add Row Above"
            size={14}
          />
          <IconButton
            icon={ArrowDown}
            onClick={() => editor.chain().focus().addRowAfter().run()}
            title="Add Row Below"
            size={14}
          />
          <IconButton
            icon={Trash2}
            onClick={() => editor.chain().focus().deleteRow().run()}
            title="Delete Row"
            size={14}
            className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/50"
          />
          <div className="w-px h-4 bg-blue-200 dark:bg-blue-700 mx-0.5" />
          <IconButton
            icon={ArrowLeft}
            onClick={() => editor.chain().focus().addColumnBefore().run()}
            title="Add Col Left"
            size={14}
          />
          <IconButton
            icon={ArrowRight}
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            title="Add Col Right"
            size={14}
          />
          <IconButton
            icon={Trash2}
            onClick={() => editor.chain().focus().deleteColumn().run()}
            title="Delete Col"
            size={14}
            className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/50"
          />
          <div className="w-px h-4 bg-blue-200 dark:bg-blue-700 mx-0.5" />
          <IconButton
            icon={Trash2}
            onClick={() => editor.chain().focus().deleteTable().run()}
            title="Delete Table"
            size={14}
            className="text-red-600 hover:bg-red-100 dark:hover:bg-red-900/50"
          />
        </div>
      )}
    </div>
  )

  return (
    <>
      {/* Hidden File Input for Images */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageUpload}
        className="hidden"
        accept="image/*"
      />

      <div className="sticky top-0 z-50 border-b"
        style={{
          background: 'var(--color-notion-bg)',
          borderColor: 'var(--color-notion-border)'
        }}
      >
        {/* Tab Bar */}
        <div className="flex items-center px-4 py-2 border-b gap-1" style={{ borderColor: 'var(--color-notion-border)' }}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer`}
              style={{
                background: activeTab === tab.id ? 'var(--color-notion-hover)' : 'transparent',
                color: activeTab === tab.id ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)'
              }}
              onMouseEnter={(e) => { if (activeTab !== tab.id) { e.currentTarget.style.color = 'var(--color-notion-text)'; e.currentTarget.style.background = 'var(--color-notion-hover)'; } }}
              onMouseLeave={(e) => { if (activeTab !== tab.id) { e.currentTarget.style.color = 'var(--color-notion-text-dim)'; e.currentTarget.style.background = 'transparent'; } }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Active Tab Content - overflow-visible to allow dropdowns to show */}
        <div className="px-4 py-2 overflow-visible">
          {activeTab === 'project' && renderProjectTab()}
          {activeTab === 'tools' && renderToolsTab()}
          {activeTab === 'editor' && renderEditorTab()}
        </div>
      </div>

      <LinkModal
        isOpen={showLinkModal}
        onClose={() => setShowLinkModal(false)}
        onSubmit={submitLink}
      />
      <ImportProjectModal />
      <WritingStatsModal isOpen={isStatsModalOpen} onClose={() => setIsStatsModalOpen(false)} />
    </>
  )
}

export default UnifiedToolbar
