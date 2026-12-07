import PropTypes from 'prop-types'
import { useState, useEffect, useRef } from 'react'
import {
  FolderOpen,
  Plus,
  Clock,
  Trash2,
  ChevronRight,
  BookOpen,
  Sparkles,
  Download,
  FileText,
  Loader2,
  ArrowRight
} from 'lucide-react'
import { useProjectStore } from '../store/projectStore'
import { useStore } from '../store/store'
import Logo from '../assets/logo.svg'
import ImportProjectModal from './modals/ImportProjectModal'

/* ─── Action Card ──────────────────────────────────────────────── */
const ActionCard = ({ icon: Icon, title, subtitle, onClick, disabled, color, children }) => {
  const palettes = {
    blue: {
      iconBg: 'bg-blue-50 dark:bg-blue-500/10',
      iconColor: 'text-blue-500 dark:text-blue-400',
      hoverBorder: 'hover:border-blue-200 dark:hover:border-blue-500/25',
      hoverIconBg: 'group-hover:bg-blue-100/80 dark:group-hover:bg-blue-500/15'
    },
    amber: {
      iconBg: 'bg-amber-50 dark:bg-amber-500/10',
      iconColor: 'text-amber-500 dark:text-amber-400',
      hoverBorder: 'hover:border-amber-200 dark:hover:border-amber-500/25',
      hoverIconBg: 'group-hover:bg-amber-100/80 dark:group-hover:bg-amber-500/15'
    },
    emerald: {
      iconBg: 'bg-emerald-50 dark:bg-emerald-500/10',
      iconColor: 'text-emerald-500 dark:text-emerald-400',
      hoverBorder: 'hover:border-emerald-200 dark:hover:border-emerald-500/25',
      hoverIconBg: 'group-hover:bg-emerald-100/80 dark:group-hover:bg-emerald-500/15'
    },
    violet: {
      iconBg: 'bg-violet-50 dark:bg-violet-500/10',
      iconColor: 'text-violet-500 dark:text-violet-400',
      hoverBorder: 'hover:border-violet-200 dark:hover:border-violet-500/25',
      hoverIconBg: 'group-hover:bg-violet-100/80 dark:group-hover:bg-violet-500/15'
    }
  }
  const c = palettes[color] || palettes.blue
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        group relative p-4 rounded-xl
        border transition-all duration-200 ease-out
        text-left w-full
        ${c.hoverBorder}
        hover:shadow-sm
        disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-none
        overflow-hidden
      `}
      style={{
        background: 'var(--color-notion-bg)',
        borderColor: 'color-mix(in srgb, var(--color-notion-border) 70%, transparent)'
      }}
    >
      <div className="flex flex-col items-center gap-2.5 text-center">
        <div
          className={`
          w-10 h-10 rounded-lg
          flex items-center justify-center
          ${c.iconBg} ${c.hoverIconBg}
          transition-colors duration-200
        `}
        >
          <Icon size={19} strokeWidth={1.8} className={c.iconColor} />
        </div>
        <div>
          <div
            className="text-[13px] font-semibold leading-tight"
            style={{
              color: 'var(--color-notion-text)'
            }}
          >
            {title}
          </div>
          <div
            className="text-[10.5px] mt-0.5 leading-tight"
            style={{
              color: 'var(--color-notion-text-dim)'
            }}
          >
            {subtitle}
          </div>
        </div>
      </div>
      {children}
    </button>
  )
}
ActionCard.propTypes = {
  children: PropTypes.node,
  color: PropTypes.string,
  disabled: PropTypes.bool,
  icon: PropTypes.elementType,
  onClick: PropTypes.func,
  subtitle: PropTypes.string,
  title: PropTypes.string
}

/* ─── Recent Project Row ───────────────────────────────────────── */
const ProjectRow = ({ project, onClick, onRemove, formatDate }) => {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onClick(project.path)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick(project.path)
        }
      }}
      className="
        w-full flex items-center gap-3.5
        px-4 py-3
        transition-all duration-150 ease-out
        group/row cursor-pointer select-none
      "
      style={{
        color: 'var(--color-notion-text)'
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--color-notion-hover)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent'
      }}
    >
      {/* Icon */}
      <div
        className="
        w-8 h-8 rounded-lg
        flex items-center justify-center flex-shrink-0
        bg-blue-50/80 dark:bg-blue-500/8
        group-hover/row:bg-blue-100/80 dark:group-hover/row:bg-blue-500/12
        transition-colors duration-150
      "
      >
        <BookOpen size={14} strokeWidth={1.8} className="text-blue-500/70 dark:text-blue-400/60" />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0 text-left">
        <div
          className="text-[13px] font-medium truncate"
          style={{
            color: 'var(--color-notion-text)'
          }}
        >
          {project.name}
        </div>
        <div
          className="text-[11px] truncate mt-0.5"
          style={{
            color: 'var(--color-notion-text-dim)',
            opacity: 0.6
          }}
        >
          {project.path}
        </div>
      </div>

      {/* Meta */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <span
          className="text-[10.5px] tabular-nums"
          style={{
            color: 'var(--color-notion-text-dim)',
            opacity: 0.5
          }}
        >
          {formatDate(project.last_opened)}
        </span>

        <button
          onClick={(e) => {
            e.stopPropagation()
            onRemove(e, project.path)
          }}
          className="
            p-1 rounded-md
            opacity-0 group-hover/row:opacity-100
            text-stone-300 dark:text-stone-600
            hover:text-red-500 dark:hover:text-red-400
            hover:bg-red-50 dark:hover:bg-red-900/20
            transition-all duration-150
          "
          title="Remove from recent"
        >
          <Trash2 size={12} strokeWidth={2} />
        </button>

        <ChevronRight
          size={13}
          strokeWidth={2}
          className="
            text-stone-200 dark:text-stone-700
            group-hover/row:text-stone-400 dark:group-hover/row:text-stone-500
            transition-colors duration-150
          "
        />
      </div>
    </div>
  )
}
ProjectRow.propTypes = {
  formatDate: PropTypes.func,
  onClick: PropTypes.func,
  onRemove: PropTypes.func,
  project: PropTypes.object
}

/* ─── Welcome Screen ───────────────────────────────────────────── */
const WelcomeScreen = () => {
  const {
    recentProjects,
    isLoading,
    error,
    loadRecentProjects,
    createProject,
    openProject,
    openProjectWithDialog,
    removeFromRecentProjects,
    clearError
  } = useProjectStore()
  const { theme, openImportModal, addNotification } = useStore()
  const [newProjectName, setNewProjectName] = useState('')
  const [showNewProjectInput, setShowNewProjectInput] = useState(false)
  const [isClosingModal, setIsClosingModal] = useState(false)
  const [showImportOptions, setShowImportOptions] = useState(false)
  const [isClosingImportOptions, setIsClosingImportOptions] = useState(false)
  const [scrivImporting, setScrivImporting] = useState(false)
  const [scrivProgress, setScrivProgress] = useState(null)
  const [scrivError, setScrivError] = useState(null)
  const progressHandlerRef = useRef(null)
  const inputRef = useRef(null)
  useEffect(() => {
    loadRecentProjects()
  }, [loadRecentProjects])
  useEffect(() => {
    const root = document.documentElement
    const darkThemes = ['midnight', 'zenith']
    root.dataset.theme = theme
    root.classList.toggle('dark', darkThemes.includes(theme))
  }, [theme])
  useEffect(() => {
    if (showNewProjectInput && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [showNewProjectInput])
  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return
    const result = await createProject(newProjectName.trim())
    if (result.success) {
      setNewProjectName('')
      closeModal()
    }
  }
  const closeModal = () => {
    setIsClosingModal(true)
    setTimeout(() => {
      setShowNewProjectInput(false)
      setIsClosingModal(false)
    }, 150)
  }
  const closeImportOptions = () => {
    setIsClosingImportOptions(true)
    setTimeout(() => {
      setShowImportOptions(false)
      setIsClosingImportOptions(false)
    }, 150)
  }
  const handleOpenRecent = async (path) => {
    await openProject(path)
  }
  const handleScrivenerImport = async () => {
    if (scrivImporting) return
    setScrivImporting(true)
    setScrivProgress(null)
    setScrivError(null)
    const handler = window.api.import.onScrivenerProgress((data) => {
      setScrivProgress(data)
    })
    progressHandlerRef.current = handler
    try {
      const result = await window.api.import.scrivener()
      if (result.success) {
        const opened = await openProject(result.path)
        if (!opened.success) {
          setScrivError(
            `Project imported to ${result.path}, but could not be opened: ${opened.error}`
          )
        } else if (result.stats?.warnings?.length) {
          addNotification(
            'warning',
            `Imported with ${result.stats.warnings.length} compatibility notes. Original files and details are saved in the project's .scrivener folder.`
          )
        } else {
          addNotification('success', 'Scrivener project imported successfully.')
        }
      } else if (result.error) {
        setScrivError(result.error)
      }
    } catch (err) {
      setScrivError(err.message)
    } finally {
      if (progressHandlerRef.current) {
        window.api.import.offScrivenerProgress(progressHandlerRef.current)
        progressHandlerRef.current = null
      }
      setScrivImporting(false)
      setScrivProgress(null)
    }
  }
  const handleRemoveRecent = async (e, path) => {
    e.stopPropagation()
    await removeFromRecentProjects(path)
  }
  const formatDate = (dateString) => {
    const date = new Date(dateString)
    const now = new Date()
    const diff = now - date
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)
    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes}m ago`
    if (hours < 24) return `${hours}h ago`
    if (days < 7) return `${days}d ago`
    return date.toLocaleDateString()
  }
  return (
    <div
      className="h-full flex items-center justify-center p-8 relative overflow-hidden"
      style={{
        background: 'var(--welcome-bg)',
        color: 'var(--color-notion-text)'
      }}
    >
      {/* Ambient gradients */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-40">
        <div
          className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] rounded-full blur-[140px]"
          style={{
            background: 'color-mix(in srgb, var(--color-notion-accent) 15%, transparent)'
          }}
        />
        <div
          className="absolute bottom-[-20%] right-[-10%] w-[400px] h-[400px] rounded-full blur-[140px]"
          style={{
            background: 'color-mix(in srgb, var(--color-notion-accent) 10%, transparent)'
          }}
        />
        <div
          className="absolute top-[50%] right-[15%] w-[250px] h-[250px] rounded-full blur-[120px]"
          style={{
            background: 'color-mix(in srgb, var(--color-notion-accent) 6%, transparent)'
          }}
        />
      </div>

      <div className="w-full max-w-[580px] relative z-10">
        {/* ── Header ── */}
        <div className="text-center mb-10">
          <div className="relative inline-block mb-4">
            <img
              src={Logo}
              alt="Zen Writer"
              className="w-16 h-16 relative z-10 drop-shadow-lg"
              style={{
                filter:
                  'drop-shadow(0 4px 12px color-mix(in srgb, var(--color-notion-accent) 20%, transparent))'
              }}
            />
            <div
              className="absolute inset-0 rounded-full scale-[2] blur-xl"
              style={{
                background: 'color-mix(in srgb, var(--color-notion-accent) 10%, transparent)'
              }}
            />
          </div>

          <h1
            className="text-[22px] font-semibold tracking-tight leading-tight mb-1.5"
            style={{
              color: 'var(--color-notion-text)'
            }}
          >
            Zen Writer
          </h1>
          <p
            className="text-[13px]"
            style={{
              color: 'var(--color-notion-text-dim)'
            }}
          >
            Your distraction-free writing sanctuary
          </p>
        </div>

        {/* ── Error ── */}
        {(scrivError || error) && (
          <div
            role="alert"
            className="
              mb-5 px-4 py-3 rounded-lg
              flex items-center justify-between gap-3
              text-[13px]
              border
              bg-red-50/80 dark:bg-red-900/10
              border-red-200/60 dark:border-red-800/30
              text-red-600 dark:text-red-400
              animate-slide-up
            "
          >
            <span>{scrivError || error}</span>
            <button
              onClick={() => {
                setScrivError(null)
                clearError()
              }}
              className="
                p-1 rounded-md flex-shrink-0
                text-red-400 hover:text-red-600
                dark:text-red-500 dark:hover:text-red-300
                hover:bg-red-100 dark:hover:bg-red-900/20
                transition-colors duration-150
              "
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}

        {/* ── Actions Grid ── */}
        <div className="grid grid-cols-3 gap-2.5 mb-5">
          <ActionCard
            icon={Plus}
            title="New Project"
            subtitle="Start fresh"
            onClick={() => setShowNewProjectInput(true)}
            color="blue"
          />
          <ActionCard
            icon={FolderOpen}
            title="Open"
            subtitle="Browse folder"
            onClick={openProjectWithDialog}
            disabled={isLoading}
            color="amber"
          />
          <ActionCard
            icon={Download}
            title="Import"
            subtitle="Drive or Scrivener"
            onClick={() => setShowImportOptions(true)}
            color="emerald"
          >
            {/* Progress bar overlay for Scrivener if active */}
            {scrivImporting && (
              <div className="absolute inset-0 bg-emerald-500/5 dark:bg-emerald-400/5 backdrop-blur-[1px] flex items-end">
                <div
                  className="w-full h-[3px] bg-emerald-500 dark:bg-emerald-400 transition-all duration-300"
                  style={{
                    width: scrivProgress
                      ? `${Math.round((scrivProgress.current / scrivProgress.total) * 100)}%`
                      : '100%'
                  }}
                />
              </div>
            )}
          </ActionCard>
        </div>

        {/* ── New Project Modal ── */}
        {showNewProjectInput && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
              className={`
                absolute inset-0
                bg-black/20 dark:bg-black/50
                backdrop-blur-[3px]
                transition-opacity duration-200
                ${isClosingModal ? 'opacity-0' : 'opacity-100'}
              `}
              onClick={closeModal}
              style={{
                animation: !isClosingModal ? 'fadeIn 150ms ease-out' : undefined
              }}
            />

            {/* Modal */}
            <div
              className={`
                relative w-full max-w-[380px]
                rounded-xl border
                shadow-2xl shadow-black/8 dark:shadow-black/30
                overflow-hidden
                transition-all duration-200
                ${isClosingModal ? 'opacity-0 scale-[0.97] translate-y-1' : 'opacity-100 scale-100 translate-y-0'}
              `}
              style={{
                background: 'var(--color-notion-bg)',
                borderColor: 'var(--color-notion-border)',
                animation: !isClosingModal
                  ? 'modalIn 200ms cubic-bezier(0.16, 1, 0.3, 1)'
                  : undefined
              }}
            >
              {/* Header */}
              <div
                className="px-5 py-4"
                style={{
                  borderBottom: '1px solid var(--color-notion-border)'
                }}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className="
                    w-7 h-7 rounded-lg flex items-center justify-center
                    bg-blue-50 dark:bg-blue-900/20
                  "
                  >
                    <Plus size={14} strokeWidth={2} className="text-blue-500 dark:text-blue-400" />
                  </div>
                  <div>
                    <h3
                      className="text-[14px] font-semibold leading-tight"
                      style={{
                        color: 'var(--color-notion-text)'
                      }}
                    >
                      New Project
                    </h3>
                    <p
                      className="text-[10.5px] mt-0.5"
                      style={{
                        color: 'var(--color-notion-text-dim)'
                      }}
                    >
                      Give your project a name to get started
                    </p>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="px-5 py-4">
                <input
                  ref={inputRef}
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="My Novel…"
                  className="
                    w-full px-3.5 py-2.5
                    rounded-lg border
                    text-[13px]
                    outline-none
                    transition-all duration-200
                    focus:ring-[1.5px] focus:ring-blue-500/20 dark:focus:ring-blue-400/15
                    focus:border-blue-300/50 dark:focus:border-blue-600/30
                    placeholder:text-stone-300 dark:placeholder:text-stone-600
                  "
                  style={{
                    background: 'var(--color-notion-surface)',
                    borderColor: 'var(--color-notion-border)',
                    color: 'var(--color-notion-text)'
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateProject()
                    if (e.key === 'Escape') closeModal()
                  }}
                />
              </div>

              {/* Footer */}
              <div
                className="px-5 py-3 flex items-center justify-end gap-2"
                style={{
                  borderTop: '1px solid var(--color-notion-border)'
                }}
              >
                <button
                  onClick={closeModal}
                  className="
                    px-3.5 py-1.5 rounded-md
                    text-[12px] font-medium
                    transition-colors duration-150
                  "
                  style={{
                    color: 'var(--color-notion-text-dim)'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--color-notion-hover)'
                    e.currentTarget.style.color = 'var(--color-notion-text)'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent'
                    e.currentTarget.style.color = 'var(--color-notion-text-dim)'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateProject}
                  disabled={!newProjectName.trim() || isLoading}
                  className="
                    px-4 py-1.5 rounded-md
                    text-[12px] font-semibold
                    text-white
                    bg-blue-600 hover:bg-blue-500
                    disabled:opacity-40 disabled:cursor-not-allowed
                    transition-colors duration-150
                    shadow-sm
                  "
                >
                  {isLoading ? (
                    <span className="flex items-center gap-1.5">
                      <Loader2 size={12} className="animate-spin" />
                      Creating…
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      Create
                      <ArrowRight size={12} />
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Import Options Modal ── */}
        {showImportOptions && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className={`
                absolute inset-0
                bg-black/20 dark:bg-black/50
                backdrop-blur-[3px]
                transition-opacity duration-200
                ${isClosingImportOptions ? 'opacity-0' : 'opacity-100'}
              `}
              onClick={closeImportOptions}
              style={{
                animation: !isClosingImportOptions ? 'fadeIn 150ms ease-out' : undefined
              }}
            />

            <div
              className={`
                relative w-full max-w-[420px]
                rounded-xl border
                shadow-2xl shadow-black/8 dark:shadow-black/30
                overflow-hidden
                transition-all duration-200
                ${isClosingImportOptions ? 'opacity-0 scale-[0.97] translate-y-1' : 'opacity-100 scale-100 translate-y-0'}
              `}
              style={{
                background: 'var(--color-notion-bg)',
                borderColor: 'var(--color-notion-border)',
                animation: !isClosingImportOptions
                  ? 'modalIn 200ms cubic-bezier(0.16, 1, 0.3, 1)'
                  : undefined
              }}
            >
              {/* Header */}
              <div
                className="px-5 py-4"
                style={{
                  borderBottom: '1px solid var(--color-notion-border)'
                }}
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-emerald-50 dark:bg-emerald-900/20">
                    <Download
                      size={14}
                      strokeWidth={2}
                      className="text-emerald-500 dark:text-emerald-400"
                    />
                  </div>
                  <div>
                    <h3
                      className="text-[14px] font-semibold leading-tight"
                      style={{
                        color: 'var(--color-notion-text)'
                      }}
                    >
                      Import Project
                    </h3>
                    <p
                      className="text-[10.5px] mt-0.5"
                      style={{
                        color: 'var(--color-notion-text-dim)'
                      }}
                    >
                      Select your import source
                    </p>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="px-3 py-3 grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    closeImportOptions()
                    openImportModal()
                  }}
                  className="
                    group flex flex-col items-center gap-3 p-4 rounded-lg
                    border border-transparent
                    hover:bg-stone-50 dark:hover:bg-stone-800/40
                    hover:border-stone-200 dark:hover:border-stone-700/50
                    transition-all duration-200
                  "
                >
                  <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Download size={20} className="text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="text-center">
                    <div
                      className="text-[13px] font-semibold"
                      style={{
                        color: 'var(--color-notion-text)'
                      }}
                    >
                      Google Drive
                    </div>
                    <div
                      className="text-[10px]"
                      style={{
                        color: 'var(--color-notion-text-dim)'
                      }}
                    >
                      Download from cloud
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    closeImportOptions()
                    handleScrivenerImport()
                  }}
                  disabled={scrivImporting}
                  className="
                    group flex flex-col items-center gap-3 p-4 rounded-lg
                    border border-transparent
                    hover:bg-stone-50 dark:hover:bg-stone-800/40
                    hover:border-stone-200 dark:hover:border-stone-700/50
                    transition-all duration-200
                    disabled:opacity-50
                  "
                >
                  <div className="w-10 h-10 rounded-full bg-violet-50 dark:bg-violet-500/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                    {scrivImporting ? (
                      <Loader2
                        size={20}
                        className="text-violet-600 dark:text-violet-400 animate-spin"
                      />
                    ) : (
                      <FileText size={20} className="text-violet-600 dark:text-violet-400" />
                    )}
                  </div>
                  <div className="text-center">
                    <div
                      className="text-[13px] font-semibold"
                      style={{
                        color: 'var(--color-notion-text)'
                      }}
                    >
                      Scrivener
                    </div>
                    <div
                      className="text-[10px]"
                      style={{
                        color: 'var(--color-notion-text-dim)'
                      }}
                    >
                      Import .scriv file
                    </div>
                  </div>
                </button>
              </div>

              {/* Footer */}
              <div
                className="px-5 py-3 flex justify-end"
                style={{
                  borderTop: '1px solid var(--color-notion-border)'
                }}
              >
                <button
                  onClick={closeImportOptions}
                  className="px-3.5 py-1.5 rounded-md text-[12px] font-medium hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                  style={{
                    color: 'var(--color-notion-text-dim)'
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Recent Projects ── */}
        <div
          className="rounded-xl border overflow-hidden"
          style={{
            background: 'var(--color-notion-bg)',
            borderColor: 'color-mix(in srgb, var(--color-notion-border) 70%, transparent)'
          }}
        >
          {/* Section header */}
          <div
            className="px-4 py-2.5 flex items-center justify-between"
            style={{
              borderBottom: '1px solid var(--color-notion-border)'
            }}
          >
            <div className="flex items-center gap-2">
              <Clock size={12} strokeWidth={2} className="text-stone-300 dark:text-stone-600" />
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                style={{
                  color: 'var(--color-notion-text-dim)',
                  opacity: 0.55
                }}
              >
                Recent Projects
              </span>
            </div>
            {recentProjects.length > 0 && (
              <span
                className="
                text-[10px] font-bold tabular-nums
                px-1.5 py-[1px] rounded-md
                bg-stone-100 dark:bg-stone-800
                text-stone-400 dark:text-stone-500
              "
              >
                {recentProjects.length}
              </span>
            )}
          </div>

          {/* Content */}
          {isLoading && recentProjects.length === 0 ? (
            <div className="px-4 py-8 space-y-2">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-12 rounded-lg animate-pulse"
                  style={{
                    background: 'var(--color-notion-hover)',
                    animationDelay: `${i * 100}ms`
                  }}
                />
              ))}
            </div>
          ) : recentProjects.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center">
              <div
                className="
                w-12 h-12 rounded-xl mb-3
                flex items-center justify-center
                border
              "
                style={{
                  background: 'var(--color-notion-surface)',
                  borderColor: 'color-mix(in srgb, var(--color-notion-border) 50%, transparent)'
                }}
              >
                <Sparkles
                  size={18}
                  strokeWidth={1.5}
                  className="text-stone-300 dark:text-stone-600"
                />
              </div>
              <p
                className="text-[13px] font-medium mb-0.5"
                style={{
                  color: 'var(--color-notion-text-dim)'
                }}
              >
                No recent projects
              </p>
              <p
                className="text-[11px] text-center max-w-[200px] leading-relaxed"
                style={{
                  color: 'var(--color-notion-text-dim)',
                  opacity: 0.5
                }}
              >
                Create a new project or import from Google Drive to get started
              </p>
            </div>
          ) : (
            <div>
              {recentProjects.map((project, idx) => (
                <div
                  key={project.path}
                  style={
                    idx < recentProjects.length - 1
                      ? {
                          borderBottom:
                            '1px solid color-mix(in srgb, var(--color-notion-border) 40%, transparent)'
                        }
                      : {}
                  }
                >
                  <ProjectRow
                    project={project}
                    onClick={handleOpenRecent}
                    onRemove={handleRemoveRecent}
                    formatDate={formatDate}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="mt-5 text-center">
          <span
            className="text-[10.5px]"
            style={{
              color: 'var(--color-notion-text-dim)',
              opacity: 0.35
            }}
          >
            Projects are stored locally on your computer
          </span>
        </div>
      </div>

      {/* Import Modal */}
      <ImportProjectModal />

      {/* Keyframes */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes modalIn {
          from {
            opacity: 0;
            transform: scale(0.97) translateY(6px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
      `}</style>
    </div>
  )
}
export default WelcomeScreen
