import React, { useState, useEffect, useRef } from 'react'
import {
  FolderOpen,
  Plus,
  Clock,
  Trash2,
  ChevronRight,
  BookOpen,
  Sparkles,
  Cloud,
  Download,
  FileText,
  Loader2
} from 'lucide-react'
import { useProjectStore } from '../store/projectStore'
import { useStore } from '../store/store'
import Logo from '../assets/logo.svg'
import ImportProjectModal from './modals/ImportProjectModal'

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

  const { theme, isAuth, openImportModal } = useStore()

  const [newProjectName, setNewProjectName] = useState('')
  const [showNewProjectInput, setShowNewProjectInput] = useState(false)
  const [scrivImporting, setScrivImporting] = useState(false)
  const [scrivProgress, setScrivProgress] = useState(null)
  const progressHandlerRef = useRef(null)

  useEffect(() => {
    loadRecentProjects()
  }, [loadRecentProjects])

  // Apply theme class + data attribute (same as App.jsx)
  useEffect(() => {
    const root = document.documentElement
    const darkThemes = ['midnight', 'zenith']
    root.dataset.theme = theme
    root.classList.toggle('dark', darkThemes.includes(theme))
  }, [theme])

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return

    const result = await createProject(newProjectName.trim())
    if (result.success) {
      setNewProjectName('')
      setShowNewProjectInput(false)
    }
  }

  const handleOpenRecent = async (path) => {
    await openProject(path)
  }

  // Scrivener import handler
  const handleScrivenerImport = async () => {
    if (scrivImporting) return
    setScrivImporting(true)
    setScrivProgress(null)

    // Listen for progress
    const handler = window.api.import.onScrivenerProgress((data) => {
      setScrivProgress(data)
    })
    progressHandlerRef.current = handler

    try {
      const result = await window.api.import.scrivener()
      if (result.success) {
        // The project is already opened by the main process
        // Reload manifest to update UI
        loadRecentProjects()
      } else if (result.error) {
        console.error('Scrivener import error:', result.error)
      }
    } catch (err) {
      console.error('Scrivener import failed:', err)
    } finally {
      // Cleanup listener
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
      className="h-full flex items-center justify-center p-8 relative overflow-hidden transition-colors duration-300"
      style={{ background: 'var(--welcome-bg)', color: 'var(--color-notion-text)' }}
    >
      {/* Ambient background gradients - Adjusted for both themes */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-60 dark:opacity-100">
        <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] rounded-full bg-blue-100 dark:bg-blue-600/[0.07] blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] rounded-full bg-purple-100 dark:bg-purple-600/[0.07] blur-[120px]" />
        <div className="absolute top-[40%] right-[20%] w-[300px] h-[300px] rounded-full bg-emerald-100 dark:bg-emerald-600/[0.04] blur-[100px]" />
      </div>

      <div className="w-full max-w-2xl relative z-10">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="relative inline-block mb-5">
            <img
              src={Logo}
              alt="Zen Writer Logo"
              className="w-20 h-20 hover:scale-105 transition-transform duration-500 relative z-10 drop-shadow-xl dark:drop-shadow-none"
            />
            <div className="absolute inset-0 bg-blue-500/20 blur-xl rounded-full scale-150 hidden dark:block" />
          </div>
          <h1 className="text-3xl font-semibold text-gray-900 dark:text-white mb-2 tracking-tight"
            style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
          >
            Zen Writer
          </h1>
          <p className="text-gray-500 text-sm">
            Your distraction-free writing sanctuary
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-5 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 rounded-xl text-red-700 dark:text-red-300 text-sm flex items-center justify-between backdrop-blur-sm">
            <span>{error}</span>
            <button
              onClick={clearError}
              className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-200 text-lg leading-none ml-3"
            >
              ×
            </button>
          </div>
        )}

        {/* Actions */}
        <div className="grid grid-cols-4 gap-3 mb-6">
          {/* New Project */}
          <button
            onClick={() => setShowNewProjectInput(true)}
            className="group p-4 bg-white dark:bg-[#12162180] rounded-xl border border-gray-200 dark:border-[#1e2535] hover:border-blue-300 dark:hover:border-blue-500/40 hover:shadow-md dark:hover:bg-[#141a28] transition-all duration-200 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-10 h-10 bg-blue-50 dark:bg-blue-600/15 rounded-lg flex items-center justify-center group-hover:bg-blue-100 dark:group-hover:bg-blue-600/25 transition-colors">
                <Plus size={20} className="text-blue-500 dark:text-blue-400" />
              </div>
              <div>
                <div className="font-medium text-gray-900 dark:text-white text-sm">New Project</div>
                <div className="text-[11px] text-gray-500 mt-0.5">Start writing</div>
              </div>
            </div>
          </button>

          {/* Open Project */}
          <button
            onClick={openProjectWithDialog}
            disabled={isLoading}
            className="group p-4 bg-white dark:bg-[#12162180] rounded-xl border border-gray-200 dark:border-[#1e2535] hover:border-amber-300 dark:hover:border-amber-500/40 hover:shadow-md dark:hover:bg-[#141a28] transition-all duration-200 backdrop-blur-sm disabled:opacity-50"
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-10 h-10 bg-amber-50 dark:bg-amber-600/15 rounded-lg flex items-center justify-center group-hover:bg-amber-100 dark:group-hover:bg-amber-600/25 transition-colors">
                <FolderOpen size={20} className="text-amber-500 dark:text-amber-400" />
              </div>
              <div>
                <div className="font-medium text-gray-900 dark:text-white text-sm">Open Project</div>
                <div className="text-[11px] text-gray-500 mt-0.5">Browse folder</div>
              </div>
            </div>
          </button>

          {/* Import from Drive */}
          <button
            onClick={openImportModal}
            className="group p-4 bg-white dark:bg-[#12162180] rounded-xl border border-gray-200 dark:border-[#1e2535] hover:border-emerald-300 dark:hover:border-emerald-500/40 hover:shadow-md dark:hover:bg-[#141a28] transition-all duration-200 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-10 h-10 bg-emerald-50 dark:bg-emerald-600/15 rounded-lg flex items-center justify-center group-hover:bg-emerald-100 dark:group-hover:bg-emerald-600/25 transition-colors">
                <Download size={20} className="text-emerald-500 dark:text-emerald-400" />
              </div>
              <div>
                <div className="font-medium text-gray-900 dark:text-white text-sm">Import</div>
                <div className="text-[11px] text-gray-500 mt-0.5">From Google Drive</div>
              </div>
            </div>
          </button>

          {/* Import from Scrivener */}
          <button
            onClick={handleScrivenerImport}
            disabled={scrivImporting}
            className="group p-4 bg-white dark:bg-[#12162180] rounded-xl border border-gray-200 dark:border-[#1e2535] hover:border-purple-300 dark:hover:border-purple-500/40 hover:shadow-md dark:hover:bg-[#141a28] transition-all duration-200 backdrop-blur-sm disabled:opacity-70 relative overflow-hidden"
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-10 h-10 bg-purple-50 dark:bg-purple-600/15 rounded-lg flex items-center justify-center group-hover:bg-purple-100 dark:group-hover:bg-purple-600/25 transition-colors">
                {scrivImporting ? (
                  <Loader2 size={20} className="text-purple-500 dark:text-purple-400 animate-spin" />
                ) : (
                  <FileText size={20} className="text-purple-500 dark:text-purple-400" />
                )}
              </div>
              <div>
                <div className="font-medium text-gray-900 dark:text-white text-sm">
                  {scrivImporting ? 'Importing...' : 'Scrivener'}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {scrivImporting && scrivProgress
                    ? `${scrivProgress.current}/${scrivProgress.total}`
                    : 'Import .scriv'
                  }
                </div>
              </div>
            </div>
            {/* Progress bar */}
            {scrivImporting && scrivProgress && scrivProgress.total > 0 && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-purple-100 dark:bg-purple-900/30">
                <div
                  className="h-full bg-purple-500 transition-all duration-300 ease-out"
                  style={{ width: `${Math.round((scrivProgress.current / scrivProgress.total) * 100)}%` }}
                />
              </div>
            )}
          </button>
        </div>

        {/* New Project Input Modal */}
        {showNewProjectInput && (
          <div className="fixed inset-0 bg-black/20 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-[#0d1117] rounded-2xl p-6 w-full max-w-sm shadow-2xl border border-gray-200 dark:border-[#21262d]">
              <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
                Create New Project
              </h3>
              <input
                type="text"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name..."
                className="w-full px-4 py-2.5 bg-gray-50 dark:bg-[#161b22] border border-gray-300 dark:border-[#30363d] rounded-lg text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 mb-4 text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateProject()
                  if (e.key === 'Escape') setShowNewProjectInput(false)
                }}
              />
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => setShowNewProjectInput(false)}
                  className="px-4 py-2 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateProject}
                  disabled={!newProjectName.trim() || isLoading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  {isLoading ? 'Creating...' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Recent Projects */}
        <div className="bg-white dark:bg-[#12162180] rounded-xl border border-gray-200 dark:border-[#1e2535] overflow-hidden backdrop-blur-sm shadow-sm dark:shadow-none">
          <div className="px-5 py-3.5 border-b border-gray-100 dark:border-[#1e2535]">
            <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 text-sm">
              <Clock size={14} />
              <span className="font-medium text-gray-600 dark:text-gray-300">Recent Projects</span>
            </div>
          </div>

          {isLoading && recentProjects.length === 0 ? (
            <div className="p-6 text-center text-gray-500 text-sm">
              Loading...
            </div>
          ) : recentProjects.length === 0 ? (
            <div className="p-10 text-center">
              <Sparkles size={28} className="mx-auto text-gray-300 dark:text-gray-600 mb-3" />
              <p className="text-gray-500 dark:text-gray-400 text-sm">No recent projects</p>
              <p className="text-xs text-gray-400 dark:text-gray-600 mt-1">
                Create a new project or import from Drive
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-[#1e2535]">
              {recentProjects.map((project) => (
                <button
                  key={project.path}
                  onClick={() => handleOpenRecent(project.path)}
                  className="w-full px-5 py-3.5 flex items-center gap-4 hover:bg-gray-50 dark:hover:bg-[#161b22] transition-colors group"
                >
                  <div className="w-9 h-9 bg-blue-50 dark:bg-blue-600/10 rounded-lg flex items-center justify-center flex-shrink-0">
                    <BookOpen size={16} className="text-blue-500 dark:text-blue-400/70" />
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <div className="font-medium text-gray-900 dark:text-white text-sm truncate">
                      {project.name}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-600 truncate">
                      {project.path}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-xs text-gray-400 dark:text-gray-600 tabular-nums">
                      {formatDate(project.last_opened)}
                    </span>
                    <button
                      onClick={(e) => handleRemoveRecent(e, project.path)}
                      className="p-1.5 rounded-md text-gray-400 hover:text-red-500 dark:text-gray-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 opacity-0 group-hover:opacity-100 transition-all"
                      title="Remove from recent"
                    >
                      <Trash2 size={13} />
                    </button>
                    <ChevronRight size={14} className="text-gray-300 dark:text-gray-700 group-hover:text-gray-500 transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 text-center text-xs text-gray-400 dark:text-gray-600">
          Projects are stored locally on your computer
        </div>
      </div>

      {/* Import Modal (renders via portal) */}
      <ImportProjectModal />
    </div>
  )
}

export default WelcomeScreen
