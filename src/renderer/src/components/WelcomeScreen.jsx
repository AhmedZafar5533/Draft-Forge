import React, { useState, useEffect } from 'react'
import {
  FolderOpen,
  Plus,
  Clock,
  Trash2,
  ChevronRight,
  PenLine,
  BookOpen,
  Sparkles
} from 'lucide-react'
import { useProjectStore } from '../store/projectStore'
import { useStore } from '../store/store'
import Logo from '../assets/logo.svg'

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

  const { theme } = useStore()

  const [newProjectName, setNewProjectName] = useState('')
  const [showNewProjectInput, setShowNewProjectInput] = useState(false)

  useEffect(() => {
    loadRecentProjects()
  }, [loadRecentProjects])

  // Apply theme class (same as App.jsx)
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
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-neutral-900 flex items-center justify-center p-8">
      <div className="w-full max-w-2xl">
        {/* Header */}
        <div className="text-center mb-10">
          <img
            src={Logo}
            alt="Zen Writer Logo"
            className="w-24 h-24 mb-5 mx-auto hover:scale-105 transition-transform duration-500 drop-shadow-2xl"
          />
          <h1 className="text-3xl font-semibold text-gray-800 dark:text-white mb-2 font-serif">
            Zen Writer
          </h1>
          <p className="text-gray-500 dark:text-neutral-400 text-sm">
            Your distraction-free writing sanctuary
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-5 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-sm flex items-center justify-between">
            <span>{error}</span>
            <button
              onClick={clearError}
              className="text-red-500 hover:text-red-700 text-lg leading-none"
            >
              ×
            </button>
          </div>
        )}

        {/* Actions */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          {/* New Project */}
          <button
            onClick={() => setShowNewProjectInput(true)}
            className="group p-5 bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 hover:border-gray-400 dark:hover:border-neutral-500 hover:shadow-md transition-all duration-200"
          >
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 bg-gray-100 dark:bg-neutral-700 rounded-lg flex items-center justify-center group-hover:bg-gray-200 dark:group-hover:bg-neutral-600 transition-colors">
                <Plus size={22} className="text-gray-600 dark:text-neutral-300" />
              </div>
              <div className="text-left">
                <div className="font-medium text-gray-800 dark:text-white">New Project</div>
                <div className="text-xs text-gray-500 dark:text-neutral-400">Start writing</div>
              </div>
            </div>
          </button>

          {/* Open Project */}
          <button
            onClick={openProjectWithDialog}
            disabled={isLoading}
            className="group p-5 bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 hover:border-gray-400 dark:hover:border-neutral-500 hover:shadow-md transition-all duration-200 disabled:opacity-50"
          >
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 bg-gray-100 dark:bg-neutral-700 rounded-lg flex items-center justify-center group-hover:bg-gray-200 dark:group-hover:bg-neutral-600 transition-colors">
                <FolderOpen size={22} className="text-gray-600 dark:text-neutral-300" />
              </div>
              <div className="text-left">
                <div className="font-medium text-gray-800 dark:text-white">Open Project</div>
                <div className="text-xs text-gray-500 dark:text-neutral-400">Browse folder</div>
              </div>
            </div>
          </button>
        </div>

        {/* New Project Input Modal */}
        {showNewProjectInput && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-neutral-800 rounded-xl p-6 w-full max-w-sm shadow-2xl border border-gray-200 dark:border-neutral-700">
              <h3 className="text-lg font-medium text-gray-800 dark:text-white mb-4">
                Create New Project
              </h3>
              <input
                type="text"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name..."
                className="w-full px-4 py-2.5 bg-gray-50 dark:bg-neutral-700 border border-gray-200 dark:border-neutral-600 rounded-lg text-gray-800 dark:text-white placeholder-gray-400 dark:placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-gray-400 dark:focus:ring-neutral-500 mb-4 text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateProject()
                  if (e.key === 'Escape') setShowNewProjectInput(false)
                }}
              />
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => setShowNewProjectInput(false)}
                  className="px-4 py-2 text-gray-600 dark:text-neutral-400 hover:text-gray-800 dark:hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateProject}
                  disabled={!newProjectName.trim() || isLoading}
                  className="px-5 py-2 bg-gray-800 dark:bg-neutral-600 hover:bg-gray-900 dark:hover:bg-neutral-500 text-white rounded-lg font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isLoading ? 'Creating...' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Recent Projects */}
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-100 dark:border-neutral-700">
            <div className="flex items-center gap-2 text-gray-600 dark:text-neutral-400 text-sm">
              <Clock size={16} />
              <span className="font-medium">Recent Projects</span>
            </div>
          </div>

          {isLoading && recentProjects.length === 0 ? (
            <div className="p-6 text-center text-gray-400 dark:text-neutral-500 text-sm">
              Loading...
            </div>
          ) : recentProjects.length === 0 ? (
            <div className="p-8 text-center">
              <Sparkles size={32} className="mx-auto text-gray-300 dark:text-neutral-600 mb-3" />
              <p className="text-gray-500 dark:text-neutral-400 text-sm">No recent projects</p>
              <p className="text-xs text-gray-400 dark:text-neutral-500 mt-1">
                Create a new project to get started
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-neutral-700">
              {recentProjects.map((project) => (
                <button
                  key={project.path}
                  onClick={() => handleOpenRecent(project.path)}
                  className="w-full px-5 py-3.5 flex items-center gap-4 hover:bg-gray-50 dark:hover:bg-neutral-700/50 transition-colors group"
                >
                  <div className="w-9 h-9 bg-gray-100 dark:bg-neutral-700 rounded-lg flex items-center justify-center">
                    <BookOpen size={18} className="text-gray-500 dark:text-neutral-400" />
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <div className="font-medium text-gray-800 dark:text-white text-sm truncate">
                      {project.name}
                    </div>
                    <div className="text-xs text-gray-400 dark:text-neutral-500 truncate">
                      {project.path}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-400 dark:text-neutral-500">
                      {formatDate(project.last_opened)}
                    </span>
                    <button
                      onClick={(e) => handleRemoveRecent(e, project.path)}
                      className="p-1.5 rounded-md text-gray-300 dark:text-neutral-600 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 opacity-0 group-hover:opacity-100 transition-all"
                      title="Remove from recent"
                    >
                      <Trash2 size={13} />
                    </button>
                    <ChevronRight size={14} className="text-gray-300 dark:text-neutral-600" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 text-center text-xs text-gray-400 dark:text-neutral-500">
          Projects are stored locally on your computer
        </div>
      </div>
    </div>
  )
}

export default WelcomeScreen
