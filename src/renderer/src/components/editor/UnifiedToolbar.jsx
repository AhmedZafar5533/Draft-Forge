import PropTypes from 'prop-types'
import { flushPendingSaves } from '../../utils/pendingSaves'
import { backupSavedWorkspace } from '../../utils/cloudBackup'
import { useState, useCallback, useRef, useEffect } from 'react'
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
  Wand2,
  FolderInput,
  Table,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Clock,
  TextQuote,
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  KeyRound,
  Download,
  Palette,
  X,
  MessageSquarePlus
} from 'lucide-react'
import LinkModal from '../ui/LinkModal'
import ImportProjectModal from '../modals/ImportProjectModal'
import SearchableDropdown from '../ui/SearchableDropdown'
import { useStore } from '../../store/store'
import Tooltip from '../ui/Tooltip'
import WritingStatsModal from '../modals/WritingStatsModal'
import { useProjectStore } from '../../store/projectStore'
import { useAIStore } from '../../store/aiStore'
import { primaryFontFamily } from '../../utils/pasteFormatting.js'
import { getSelectionLineHeight } from '../../extensions/LineHeight.js'

/* ─── Constants ────────────────────────────────────────────────── */
const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72].map((s) => ({
  value: s,
  label: `${s}`
}))
const LINE_SPACING_OPTIONS = [
  { value: '1', label: 'Single (1.0)' },
  { value: '1.15', label: '1.15' },
  { value: '1.5', label: '1.5' },
  { value: '2', label: 'Double (2.0)' },
  { value: '2.5', label: '2.5' },
  { value: '3', label: '3.0' }
]
const FONT_FAMILIES = [
  {
    value: 'Arial',
    label: 'Arial'
  },
  {
    value: 'Calibri',
    label: 'Calibri'
  },
  {
    value: 'Times New Roman',
    label: 'Times New Roman'
  },
  {
    value: 'Courier New',
    label: 'Courier New'
  },
  {
    value: 'Georgia',
    label: 'Georgia'
  },
  {
    value: 'EB Garamond',
    label: 'EB Garamond'
  },
  {
    value: 'Inter',
    label: 'Inter'
  },
  {
    value: 'Roboto',
    label: 'Roboto'
  },
  {
    value: 'Verdana',
    label: 'Verdana'
  }
]
const TABS = [
  {
    id: 'project',
    label: 'Project'
  },
  {
    id: 'tools',
    label: 'Tools'
  },
  {
    id: 'editor',
    label: 'Editor'
  }
]

/* ─── Micro Components ─────────────────────────────────────────── */

const IconButton = ({
  icon: Icon,
  onClick,
  isActive,
  isDisabled,
  title,
  desc,
  size = 16,
  danger
}) => {
  const button = (
    <button
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      disabled={isDisabled}
      className={`
        p-1.5 rounded-md
        transition-all duration-150 ease-out
        cursor-pointer outline-none
        ${isDisabled ? 'opacity-30 !cursor-not-allowed' : ''}
        ${danger && !isActive ? 'hover:!text-red-500 dark:hover:!text-red-400 hover:!bg-red-50 dark:hover:!bg-red-900/20' : ''}
      `}
      style={{
        background: isActive ? 'var(--color-notion-text)' : 'transparent',
        color: isActive
          ? 'var(--color-notion-bg)'
          : 'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
      }}
      onMouseEnter={(e) => {
        if (!isActive && !isDisabled && !danger) {
          e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'
          e.currentTarget.style.color = 'var(--color-notion-text)'
        }
      }}
      onMouseLeave={(e) => {
        if (!isActive) {
          e.currentTarget.style.backgroundColor = 'transparent'
          e.currentTarget.style.color =
            'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
        }
      }}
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
IconButton.propTypes = {
  danger: PropTypes.bool,
  desc: PropTypes.string,
  icon: PropTypes.elementType,
  isActive: PropTypes.bool,
  isDisabled: PropTypes.bool,
  onClick: PropTypes.func,
  size: PropTypes.number,
  title: PropTypes.string
}
const LabeledButton = ({ icon: Icon, label, onClick, title, desc, badge, spinning }) => {
  const button = (
    <button
      onClick={onClick}
      className="
        flex items-center gap-1.5
        px-2.5 py-1.5 rounded-md
        cursor-pointer
        transition-all duration-150
        text-[12px] font-medium
      "
      style={{
        color: 'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'
        e.currentTarget.style.color = 'var(--color-notion-text)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'transparent'
        e.currentTarget.style.color =
          'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
      }}
    >
      <Icon size={15} strokeWidth={1.8} className={spinning ? 'animate-spin' : ''} />
      <span>{label}</span>
      {badge && (
        <span
          className="
          text-[9px] font-bold px-1 py-[1px] rounded
          bg-stone-100 dark:bg-stone-800
          text-stone-400 dark:text-stone-500
        "
        >
          {badge}
        </span>
      )}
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
LabeledButton.propTypes = {
  badge: PropTypes.node,
  desc: PropTypes.string,
  icon: PropTypes.elementType,
  label: PropTypes.node,
  onClick: PropTypes.func,
  spinning: PropTypes.bool,
  title: PropTypes.string
}
const ModeButton = ({ icon: Icon, label, onClick, isActive, title, desc }) => {
  const button = (
    <button
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      className={`
        flex items-center gap-1.5
        px-2.5 py-1.5 rounded-md
        text-[12px] font-medium
        transition-all duration-200 ease-out
        cursor-pointer outline-none
      `}
      style={{
        background: isActive ? 'var(--color-notion-text)' : 'transparent',
        color: isActive
          ? 'var(--color-notion-bg)'
          : 'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
      }}
      onMouseEnter={(e) => {
        if (!isActive) {
          e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'
          e.currentTarget.style.color = 'var(--color-notion-text)'
        }
      }}
      onMouseLeave={(e) => {
        if (!isActive) {
          e.currentTarget.style.backgroundColor = 'transparent'
          e.currentTarget.style.color =
            'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
        }
      }}
    >
      <Icon size={14} strokeWidth={1.8} />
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
ModeButton.propTypes = {
  desc: PropTypes.string,
  icon: PropTypes.elementType,
  isActive: PropTypes.bool,
  label: PropTypes.node,
  onClick: PropTypes.func,
  title: PropTypes.string
}

/* ── Layout helpers ── */

const InlineDivider = () => (
  <div
    className="w-px h-4 mx-[3px] flex-shrink-0 self-center"
    style={{
      background: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
    }}
  />
)
const GroupDivider = () => (
  <div
    className="w-px h-6 mx-1 flex-shrink-0 self-center"
    style={{
      background: 'color-mix(in srgb, var(--color-notion-border) 35%, transparent)'
    }}
  />
)
const ToolGroup = ({ children }) => (
  <div
    className="
      flex items-center gap-[1px]
      p-[3px] rounded-lg
      border
    "
    style={{
      background: 'color-mix(in srgb, var(--color-notion-sidebar) 85%, transparent)',
      borderColor: 'color-mix(in srgb, var(--color-notion-border) 70%, transparent)'
    }}
  >
    {children}
  </div>
)
ToolGroup.propTypes = {
  children: PropTypes.node
}
const RibbonSection = ({ label, children }) => (
  <div className="flex flex-col items-center gap-0">
    <div
      className="
        flex items-center gap-[1px]
        px-[3px] pt-[3px] pb-[1px]
        rounded-t-lg
        border border-b-0
      "
      style={{
        background: 'color-mix(in srgb, var(--color-notion-sidebar) 85%, transparent)',
        borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
      }}
    >
      {children}
    </div>
    <div
      className="
        w-full text-center
        text-[9px] font-semibold uppercase tracking-[0.06em]
        py-[2px] px-2
        rounded-b-lg
        border border-t-0
        select-none
      "
      style={{
        color: 'var(--color-notion-text)',
        opacity: 0.7,
        background: 'color-mix(in srgb, var(--color-notion-sidebar) 70%, transparent)',
        borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
      }}
    >
      {label}
    </div>
  </div>
)
RibbonSection.propTypes = {
  children: PropTypes.node,
  label: PropTypes.node
}

/* ─── Main Toolbar ─────────────────────────────────────────────── */
const UnifiedToolbar = ({ editor }) => {
  const [activeTab, setActiveTab] = useState('editor')
  const [showLinkModal, setShowLinkModal] = useState(false)
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false)
  const isFocusMode = useStore((s) => s.isFocusMode)
  const toggleFocusMode = useStore((s) => s.toggleFocusMode)
  const isTypewriterMode = useStore((s) => s.isTypewriterMode)
  const toggleTypewriterMode = useStore((s) => s.toggleTypewriterMode)
  useStore((s) => s.setCreationState)
  useStore((s) => s.addItem)
  const globalFontSize = useStore((s) => s.fontSize)
  const globalFontFamily = useStore((s) => s.fontFamily)
  useStore((s) => s.selectedItemId)
  useStore((s) => s.items)
  const toggleSnapshotSidebar = useStore((s) => s.toggleSnapshotSidebar)
  const isSnapshotSidebarOpen = useStore((s) => s.isSnapshotSidebarOpen)
  const activeSnapshot = useStore((s) => s.activeSnapshot)
  const closeSnapshotView = useStore((s) => s.closeSnapshotView)
  useStore((s) => s.toggleSpellCheckSidebar)
  useStore((s) => s.toggleGrammarSidebar)
  const isWritingAssistantOpen = useStore((s) => s.isWritingAssistantOpen)
  useStore((s) => s.writingAssistantTab)
  const toggleWritingAssistant = useStore((s) => s.toggleWritingAssistant)
  const toggleSearchSidebar = useStore((s) => s.toggleSearchSidebar)
  const isSearchSidebarOpen = useStore((s) => s.isSearchSidebarOpen)
  const openFileSearch = useStore((s) => s.openFileSearch)
  const toggleShortcutsModal = useStore((s) => s.toggleShortcutsModal)
  const openThemeModal = useStore((s) => s.openThemeModal)
  const openImportModal = useStore((s) => s.openImportModal)
  const openExportModal = useStore((s) => s.openExportModal)
  const activeTabId = useStore((s) => s.activeTabId)
  const { toggleChat } = useAIStore()
  const { openProjectWithDialog, isProjectLoaded, closeProject } = useProjectStore()

  /* Throttled editor state sync */
  const [, forceUpdate] = useState({})
  const lastUpdateRef = useRef(0)
  const animationFrameRef = useRef(null)
  useEffect(() => {
    if (!editor) return
    const handleUpdate = () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = requestAnimationFrame(() => {
        const now = Date.now()
        if (now - lastUpdateRef.current > 150) {
          forceUpdate({})
          lastUpdateRef.current = now
        }
      })
    }
    editor.on('transaction', handleUpdate)
    editor.on('selectionUpdate', handleUpdate)
    return () => {
      editor.off('transaction', handleUpdate)
      editor.off('selectionUpdate', handleUpdate)
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current)
    }
  }, [editor])

  /* Font helpers */
  const getEditorValue = (markName, attr, fallback) => {
    if (!editor) return fallback
    const { from, to, empty } = editor.state.selection
    const activeVal = editor.getAttributes(markName)?.[attr]
    if (activeVal) return activeVal
    if (empty) return fallback
    let hasMark = false
    const markType = editor.schema.marks[markName]
    if (!markType) return fallback
    try {
      editor.state.doc.nodesBetween(from, to, (node) => {
        if (hasMark) return false
        if (node.marks && node.marks.some((m) => m.type === markType && (!attr || m.attrs[attr]))) {
          hasMark = true
        }
      })
    } catch {
      return fallback
    }
    return hasMark ? '' : fallback
  }
  const sourceFontFamily = primaryFontFamily(
    getEditorValue('textStyle', 'fontFamily', globalFontFamily || 'Inter')
  )
  const fontFamily =
    FONT_FAMILIES.find((option) => option.value.toLowerCase() === sourceFontFamily.toLowerCase())
      ?.value || sourceFontFamily
  const fontFamilyOptions =
    fontFamily && !FONT_FAMILIES.some((option) => option.value === fontFamily)
      ? [...FONT_FAMILIES, { value: fontFamily, label: fontFamily }]
      : FONT_FAMILIES
  const rawSize = getEditorValue('textStyle', 'fontSize', String(globalFontSize))
  const fontSize = rawSize ? parseFloat(rawSize) : ''
  const fontSizeOptions =
    fontSize && !FONT_SIZES.some((option) => option.value === fontSize)
      ? [...FONT_SIZES, { value: fontSize, label: String(fontSize) }]
      : FONT_SIZES
  const lineHeight = getSelectionLineHeight(editor)
  const lineSpacingOptions =
    lineHeight && !LINE_SPACING_OPTIONS.some((option) => option.value === lineHeight)
      ? [...LINE_SPACING_OPTIONS, { value: lineHeight, label: lineHeight }]
      : LINE_SPACING_OPTIONS
  const applyFontFamily = useCallback(
    (family) => {
      if (editor) editor.chain().focus().setFontFamily(family).run()
    },
    [editor]
  )
  const applyFontSize = useCallback(
    (size) => {
      if (editor) editor.chain().focus().setFontSize(size).run()
    },
    [editor]
  )

  /* Image upload */
  const fileInputRef = useRef(null)
  const handleImageUpload = (e) => {
    const file = e.target.files[0]
    if (file && editor) {
      const reader = new FileReader()
      reader.onload = (event) => {
        editor
          .chain()
          .focus()
          .setImage({
            src: event.target.result
          })
          .run()
      }
      reader.readAsDataURL(file)
    }
    e.target.value = ''
  }

  /* Link */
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
      if (url && editor)
        editor
          .chain()
          .focus()
          .setLink({
            href: url
          })
          .run()
      setShowLinkModal(false)
    },
    [editor]
  )

  /* Cloud Sync */
  const syncStatus = useStore((s) => s.syncStatus)
  const isAuth = useStore((s) => s.isAuth)
  const setSyncStatus = useStore((s) => s.setSyncStatus)
  const setIsAuth = useStore((s) => s.setIsAuth)
  const addNotification = useStore((s) => s.addNotification)
  const setToken = useStore((s) => s.setToken)
  const setUserProfile = useStore((s) => s.setUserProfile)
  const userProfile = useStore((s) => s.userProfile)
  const openAuthModal = useStore((s) => s.openAuthModal)
  const handleCloudSync = async () => {
    if (!navigator.onLine) {
      addNotification('error', 'No internet connection')
      return
    }
    if (!isAuth) {
      openAuthModal()
    } else {
      setSyncStatus('syncing')
      try {
        const result = await backupSavedWorkspace({
          flush: flushPendingSaves,
          sync: () => window.api.sync.now()
        })
        if (result.status === 'success') {
          setSyncStatus(result.pending ? 'pending' : 'success')
          addNotification(
            'success',
            result.pending
              ? 'Backup saved. Newer changes are waiting for backup.'
              : 'Synced to cloud backup'
          )
        } else {
          throw new Error(result.message || 'Cloud backup did not finish')
        }
      } catch (error) {
        useStore.getState().setBackupStatus({
          ...useStore.getState().syncDetails,
          status: 'error',
          pending: true,
          message: error.message
        })
        addNotification('error', `Backup failed: ${error.message}`)
      }
    }
  }
  const handleLogout = async () => {
    await window.api.auth.logout()
    setIsAuth(false)
    setToken(null)
    setUserProfile(null)
    setSyncStatus('idle')
    addNotification('info', 'Logged out of account')
  }

  /* ─── Tab: Project ───────────────────────────────────────────── */
  const renderProjectTab = () => (
    <div className="flex items-center gap-2 flex-wrap">
      <ToolGroup>
        <IconButton
          icon={FolderInput}
          onClick={useStore.getState().openCreateProjectModal}
          title="New Project"
          desc="Ctrl+Shift+N"
        />
        <IconButton icon={FolderOpen} onClick={openProjectWithDialog} title="Open Project" />
        <IconButton
          icon={Save}
          onClick={async () => {
            if (isProjectLoaded) {
              const result = await window.api.project.save()
              if (result && !result.success) {
                useStore.getState().addNotification('error', `Save failed: ${result.error}`)
              } else {
                useStore.getState().addNotification('success', 'Saved')
              }
            }
          }}
          title="Save"
        />
        {isProjectLoaded && (
          <IconButton
            icon={LogOut}
            onClick={async () => {
              const result = await closeProject()
              if (result && !result.success) {
                useStore.getState().addNotification('error', `Close failed: ${result.error}`)
              } else {
                useStore.getState().addNotification('success', 'Project closed')
              }
            }}
            title="Close Project"
            desc="Ctrl+Shift+W"
            danger
          />
        )}
      </ToolGroup>

      <ToolGroup>
        <IconButton
          icon={Search}
          onClick={toggleSearchSidebar}
          isActive={isSearchSidebarOpen}
          title="Project Search"
          desc="Ctrl+Shift+F"
        />
        <IconButton icon={FileText} onClick={openFileSearch} title="Quick Open" desc="Ctrl+P" />
        <InlineDivider />
        <IconButton icon={Palette} onClick={openThemeModal} title="Theme" />
        <IconButton icon={Settings} onClick={() => {}} title="Settings" />
      </ToolGroup>

      <GroupDivider />

      <ToolGroup>
        <LabeledButton icon={Download} label="Import" onClick={openImportModal} title="Import" />
        <InlineDivider />
        <LabeledButton
          icon={Upload}
          label="Export"
          onClick={openExportModal}
          title="Export"
          desc="PDF, Word"
        />
      </ToolGroup>

      <ToolGroup>
        <LabeledButton
          icon={isAuth ? (syncStatus === 'syncing' ? RefreshCw : Cloud) : CloudOff}
          label={isAuth ? (syncStatus === 'syncing' ? 'Syncing…' : 'Sync') : 'Connect'}
          onClick={handleCloudSync}
          spinning={syncStatus === 'syncing'}
          title={isAuth ? `Sync (Logged in as ${userProfile?.email || 'User'})` : 'Connect Account'}
        />
        {isAuth && (
          <>
            <InlineDivider />
            <div className="px-1 flex items-center">
              <span
                className={`
                w-[6px] h-[6px] rounded-full flex-shrink-0
                ${syncStatus === 'success' ? 'bg-emerald-400 dark:bg-emerald-500' : syncStatus === 'error' ? 'bg-red-400 dark:bg-red-500' : syncStatus === 'syncing' ? 'bg-blue-400 dark:bg-blue-500 animate-pulse' : 'bg-stone-300 dark:bg-stone-600'}
              `}
              />
            </div>
            <IconButton
              icon={KeyRound}
              onClick={async () => {
                try {
                  await window.api.sync.exportRecoveryKey()
                } catch (error) {
                  useStore.getState().addNotification('error', error.message)
                }
              }}
              title="Export backup recovery key"
            />
            <IconButton
              icon={Download}
              onClick={async () => {
                try {
                  const result = await window.api.sync.importRecoveryKey()
                  if (result.success)
                    useStore.getState().addNotification('success', 'Recovery key imported')
                } catch (error) {
                  useStore.getState().addNotification('error', error.message)
                }
              }}
              title="Import backup recovery key"
            />
            <IconButton icon={LogOut} onClick={handleLogout} title="Disconnect" />
          </>
        )}
      </ToolGroup>
    </div>
  )

  /* ─── Tab: Tools ─────────────────────────────────────────────── */
  const renderToolsTab = () => (
    <div className="flex items-center gap-2 flex-wrap">
      {/* Writing Modes */}
      <ToolGroup>
        <ModeButton
          icon={Crosshair}
          label="Focus"
          onClick={toggleFocusMode}
          isActive={isFocusMode}
          title="Focus Mode"
          desc="Dim surrounding text"
        />
        <InlineDivider />
        <ModeButton
          icon={PenLine}
          label="Typewriter"
          onClick={toggleTypewriterMode}
          isActive={isTypewriterMode}
          title="Typewriter Mode"
          desc="Keeps cursor centered"
        />
      </ToolGroup>

      <GroupDivider />

      {/* Proofing */}
      <ToolGroup>
        <ModeButton
          icon={Wand2}
          label="Writing Assistant"
          onClick={() => toggleWritingAssistant()}
          isActive={isWritingAssistantOpen}
          title="Writing Assistant"
          desc="Grammar, Style & Spelling"
        />
      </ToolGroup>

      <GroupDivider />

      {/* Info & Help */}
      <ToolGroup>
        <LabeledButton
          icon={Eye}
          label="Statistics"
          onClick={() => setIsStatsModalOpen(true)}
          title="Writing Statistics"
          desc="Word count & trends"
        />
        <InlineDivider />
        <LabeledButton
          icon={Keyboard}
          label="Shortcuts"
          onClick={toggleShortcutsModal}
          title="Keyboard Shortcuts"
        />
      </ToolGroup>

      <GroupDivider />

      {/* AI & Chat */}
      <ToolGroup>
        <ModeButton
          icon={MessageSquarePlus}
          label="AI Chat"
          onClick={toggleChat}
          isActive={activeTabId === 'ai-chat'}
          title="AI Chatbot"
          desc="Chat with your writing assistant"
        />
      </ToolGroup>
    </div>
  )

  /* ─── Tab: Editor (ribbon layout) ────────────────────────────── */
  const renderEditorTab = () => (
    <div className="flex items-start gap-2 flex-wrap">
      {/* ── History ── */}
      <RibbonSection label="History">
        <IconButton
          icon={Undo}
          onClick={() => editor?.chain().focus().undo().run()}
          isDisabled={!editor?.can().undo()}
          title="Undo"
          desc="Ctrl+Z"
        />
        <IconButton
          icon={Redo}
          onClick={() => editor?.chain().focus().redo().run()}
          isDisabled={!editor?.can().redo()}
          title="Redo"
          desc="Ctrl+Y"
        />
        <InlineDivider />
        <IconButton
          icon={Clock}
          onClick={() => {
            if (activeSnapshot) closeSnapshotView()
            toggleSnapshotSidebar()
          }}
          isActive={isSnapshotSidebarOpen || !!activeSnapshot}
          title="Versions"
        />
        <IconButton
          icon={Search}
          onClick={() =>
            window.dispatchEvent(
              new KeyboardEvent('keydown', {
                key: 'f',
                altKey: true
              })
            )
          }
          title="Find"
          desc="Alt+F"
        />
      </RibbonSection>

      {/* ── Font ── */}
      <RibbonSection label="Font">
        <div className="px-0.5 flex items-center">
          <SearchableDropdown
            value={fontFamily}
            options={fontFamilyOptions}
            onChange={applyFontFamily}
            width="w-[124px]"
            placeholder="Font…"
            renderOption={(opt) => (
              <span
                style={{
                  fontFamily: opt.value
                }}
                className="text-[12px]"
              >
                {opt.label}
              </span>
            )}
            renderValue={(opt) => (
              <span
                style={{
                  fontFamily: opt?.value
                }}
                className="text-[12px] truncate"
              >
                {opt?.label}
              </span>
            )}
            usePortal
          />
        </div>
        <div className="px-0.5 flex items-center">
          <SearchableDropdown
            value={fontSize}
            options={fontSizeOptions}
            onChange={applyFontSize}
            width="w-[54px]"
            placeholder="—"
            allowCustom
            usePortal
          />
        </div>
        <InlineDivider />
        <IconButton
          icon={Heading1}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .toggleHeading({
                level: 1
              })
              .run()
          }
          isActive={editor?.isActive('heading', {
            level: 1
          })}
          title="Heading 1"
        />
        <IconButton
          icon={Heading2}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .toggleHeading({
                level: 2
              })
              .run()
          }
          isActive={editor?.isActive('heading', {
            level: 2
          })}
          title="Heading 2"
        />
        <IconButton
          icon={Heading3}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .toggleHeading({
                level: 3
              })
              .run()
          }
          isActive={editor?.isActive('heading', {
            level: 3
          })}
          title="Heading 3"
        />
      </RibbonSection>

      {/* ── Format ── */}
      <RibbonSection label="Format">
        <IconButton
          icon={Bold}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          isActive={editor?.isActive('bold')}
          title="Bold"
          desc="Ctrl+B"
        />
        <IconButton
          icon={Italic}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          isActive={editor?.isActive('italic')}
          title="Italic"
          desc="Ctrl+I"
        />
        <IconButton
          icon={Underline}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          isActive={editor?.isActive('underline')}
          title="Underline"
          desc="Ctrl+U"
        />
        <IconButton
          icon={Strikethrough}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
          isActive={editor?.isActive('strike')}
          title="Strikethrough"
        />
      </RibbonSection>

      {/* ── Paragraph ── */}
      <RibbonSection label="Paragraph">
        <div className="px-0.5 flex items-center gap-1">
          <span className="text-[11px] text-notion-text-dim">Line spacing</span>
          <SearchableDropdown
            value={lineHeight}
            options={lineSpacingOptions}
            onChange={(value) => editor?.chain().focus().setLineHeight(value).run()}
            width="w-[100px]"
            placeholder="Mixed"
            allowCustom
            usePortal
          />
        </div>
        <InlineDivider />
        <IconButton
          icon={AlignLeft}
          onClick={() => editor?.chain().focus().setTextAlign('left').run()}
          isActive={editor?.isActive({
            textAlign: 'left'
          })}
          title="Align Left"
        />
        <IconButton
          icon={AlignCenter}
          onClick={() => editor?.chain().focus().setTextAlign('center').run()}
          isActive={editor?.isActive({
            textAlign: 'center'
          })}
          title="Center"
        />
        <IconButton
          icon={AlignRight}
          onClick={() => editor?.chain().focus().setTextAlign('right').run()}
          isActive={editor?.isActive({
            textAlign: 'right'
          })}
          title="Align Right"
        />
        <InlineDivider />
        <IconButton
          icon={List}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          isActive={editor?.isActive('bulletList')}
          title="Bullet List"
        />
        <IconButton
          icon={ListOrdered}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          isActive={editor?.isActive('orderedList')}
          title="Numbered List"
        />
        <InlineDivider />
        <IconButton
          icon={TextQuote}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          isActive={editor?.isActive('blockquote')}
          title="Block Quote"
        />
        <IconButton
          icon={Quote}
          onClick={() => {
            const { from, to } = editor.state.selection
            const text = editor.state.doc.textBetween(from, to)
            editor.chain().focus().insertContent(`\u201C${text}\u201D`).run()
          }}
          title="Smart Quotes"
        />
      </RibbonSection>

      {/* ── Insert ── */}
      <RibbonSection label="Insert">
        <IconButton
          icon={MessageSquarePlus}
          onClick={() => {
            if (editor && !editor.state.selection.empty) {
              const id = crypto.randomUUID()
              editor
                .chain()
                .focus()
                .setComment({
                  id,
                  text: '',
                  timestamp: Date.now()
                })
                .run()
              useStore.getState().openCommentsSidebar()
            }
          }}
          isDisabled={!editor || editor.state.selection.empty}
          isActive={editor?.isActive('comment')}
          title="Add Comment"
        />
        <InlineDivider />
        <IconButton
          icon={LinkIcon}
          onClick={handleLinkClick}
          isActive={editor?.isActive('link')}
          title="Link"
          desc="Ctrl+K"
        />
        <IconButton icon={ImageIcon} onClick={() => fileInputRef.current?.click()} title="Image" />
        <IconButton
          icon={Table}
          onClick={() =>
            editor
              ?.chain()
              .focus()
              .insertTable({
                rows: 3,
                cols: 3,
                withHeaderRow: true
              })
              .run()
          }
          title="Table"
        />
        <IconButton
          icon={Minus}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          title="Divider"
        />
      </RibbonSection>

      {/* ── Contextual: Table editing ── */}
      {editor && editor.isActive('table') && (
        <div
          className="flex flex-col items-center gap-0"
          style={{
            animation: 'tableToolsIn 150ms ease-out'
          }}
        >
          <div
            className="
              flex items-center gap-[1px]
              px-[3px] pt-[3px] pb-[1px]
              rounded-t-lg border border-b-0
            "
            style={{
              background: 'color-mix(in srgb, var(--color-notion-sidebar) 85%, transparent)',
              borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
            }}
          >
            <IconButton
              icon={ArrowUp}
              onClick={() => editor.chain().focus().addRowBefore().run()}
              title="Row Above"
            />
            <IconButton
              icon={ArrowDown}
              onClick={() => editor.chain().focus().addRowAfter().run()}
              title="Row Below"
            />
            <IconButton
              icon={Trash2}
              onClick={() => editor.chain().focus().deleteRow().run()}
              title="Delete Row"
              danger
            />
            <InlineDivider />
            <IconButton
              icon={ArrowLeft}
              onClick={() => editor.chain().focus().addColumnBefore().run()}
              title="Col Left"
            />
            <IconButton
              icon={ArrowRight}
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              title="Col Right"
            />
            <IconButton
              icon={Trash2}
              onClick={() => editor.chain().focus().deleteColumn().run()}
              title="Delete Col"
              danger
            />
            <InlineDivider />
            <IconButton
              icon={X}
              onClick={() => editor.chain().focus().deleteTable().run()}
              title="Remove Table"
              danger
            />
          </div>
          <div
            className="
              w-full text-center text-[9px] font-semibold uppercase tracking-[0.06em]
              py-[2px] px-2 rounded-b-lg border border-t-0 select-none
            "
            style={{
              color: 'var(--color-notion-text)',
              opacity: 0.7,
              background: 'color-mix(in srgb, var(--color-notion-sidebar) 70%, transparent)',
              borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
            }}
          >
            Table
          </div>
        </div>
      )}
    </div>
  )

  const isChatActive = activeTabId === 'ai-chat'
  const [isExpanded, setIsExpanded] = useState(false)
  const [previousTabId, setPreviousTabId] = useState(activeTabId)
  if (previousTabId !== activeTabId) {
    setPreviousTabId(activeTabId)
    setIsExpanded(!isChatActive)
    if (isChatActive) setActiveTab('tools')
  }
  const handleTabClick = (tabId) => {
    if (activeTab === tabId && isChatActive) {
      setIsExpanded(!isExpanded)
    } else {
      setActiveTab(tabId)
      if (isChatActive) setIsExpanded(true)
    }
  }
  return (
    <>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImageUpload}
        className="hidden"
        accept="image/*"
      />

      <div
        className={`
          flex flex-col shrink-0
          bg-[var(--color-notion-bg)]
          transition-all duration-300 ease-in-out
          ${isChatActive && !isExpanded ? 'h-[36px]' : 'h-auto'}
          overflow-hidden
        `}
        style={{
          borderBottom: '1px solid var(--color-notion-border)'
        }}
      >
        {/* Tab bar */}
        <div
          className="px-4 h-[35px] flex items-center shrink-0"
          style={{
            borderBottom:
              isExpanded || !isChatActive ? '1px solid var(--color-notion-border)' : 'none'
          }}
        >
          <div
            className="
            inline-flex items-center gap-[2px]
            p-[3px] rounded-lg
            bg-stone-50 dark:bg-stone-800/40
            border border-stone-100/80 dark:border-stone-800/60
          "
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabClick(tab.id)}
                  className={`
                    px-3 py-1 rounded-md
                    text-[11px] font-semibold
                    cursor-pointer
                    transition-all duration-200 ease-out
                    outline-none
                    ${isActive ? 'shadow-sm' : ''}
                  `}
                  style={{
                    background: isActive ? 'var(--color-notion-bg)' : 'transparent',
                    color: isActive
                      ? 'var(--color-notion-text)'
                      : 'color-mix(in srgb, var(--color-notion-text) 82%, transparent)',
                    ...(isActive
                      ? {
                          boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
                        }
                      : {})
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) e.currentTarget.style.color = 'var(--color-notion-text)'
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive)
                      e.currentTarget.style.color =
                        'color-mix(in srgb, var(--color-notion-text) 82%, transparent)'
                  }}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Tab content */}
        <div
          className={`
          px-3 py-1.5 overflow-visible flex items-start
          transition-all duration-300
          ${isChatActive && !isExpanded ? 'opacity-0 -translate-y-2 pointer-events-none' : 'opacity-100 translate-y-0'}
        `}
        >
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

      <style>{`
        @keyframes tableToolsIn {
          from { opacity: 0; transform: translateY(-2px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </>
  )
}
UnifiedToolbar.propTypes = {
  editor: PropTypes.object
}
export default UnifiedToolbar
