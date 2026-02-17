import React, { useState, useEffect, useRef } from 'react'
import {
    X,
    Cloud,
    CloudOff,
    Download,
    FolderOpen,
    Loader2,
    CheckCircle2,
    AlertCircle,
    FileText
} from 'lucide-react'
import { useStore } from '../../store/store'

const ImportProjectModal = () => {
    const isOpen = useStore((state) => state.isImportModalOpen)
    const closeModal = useStore((state) => state.closeImportModal)
    const isAuth = useStore((state) => state.isAuth)
    const setIsAuth = useStore((state) => state.setIsAuth)
    const addNotification = useStore((state) => state.addNotification)
    const importProgress = useStore((state) => state.importProgress)
    const setImportProgress = useStore((state) => state.setImportProgress)
    const clearImportProgress = useStore((state) => state.clearImportProgress)

    const [projects, setProjects] = useState([])
    const [isLoading, setIsLoading] = useState(false)
    const [selectedProject, setSelectedProject] = useState(null)
    const [destPath, setDestPath] = useState('')
    const [importError, setImportError] = useState(null)
    const progressHandlerRef = useRef(null)

    // Subscribe to import progress events (persistent — even when modal is closed)
    useEffect(() => {
        if (!window.api?.sync?.onImportProgress) return

        const handler = window.api.sync.onImportProgress((data) => {
            setImportProgress(data)
        })
        progressHandlerRef.current = handler

        return () => {
            if (progressHandlerRef.current) {
                window.api.sync.offImportProgress(progressHandlerRef.current)
                progressHandlerRef.current = null
            }
        }
    }, [setImportProgress])

    // Fetch projects when modal opens and user is authenticated
    useEffect(() => {
        if (isOpen && isAuth) {
            fetchProjects()
        }
        if (!isOpen) {
            // Only reset selection state, NOT import progress
            setSelectedProject(null)
            setDestPath('')
            setImportError(null)
        }
    }, [isOpen, isAuth])

    const fetchProjects = async () => {
        if (!navigator.onLine) {
            addNotification('error', 'No internet connection')
            return
        }

        setIsLoading(true)
        try {
            const result = await window.api.sync.listProjects()
            if (result.success) {
                setProjects(result.projects || [])
            } else {
                addNotification('error', `Failed to list projects: ${result.error}`)
            }
        } catch (err) {
            addNotification('error', `Failed to list projects: ${err.message}`)
        } finally {
            setIsLoading(false)
        }
    }

    const handleConnect = async () => {
        if (!navigator.onLine) {
            addNotification('error', 'No internet connection')
            return
        }
        const result = await window.api.auth.google()
        if (result.success) {
            setIsAuth(true)
        }
    }

    const handleChooseFolder = async () => {
        const folderPath = await window.api.dialog.showOpenFolder()
        if (folderPath) {
            setDestPath(folderPath)
        }
    }

    const handleImport = async () => {
        if (!navigator.onLine) {
            addNotification('error', 'No internet connection')
            return
        }

        if (!selectedProject || !destPath) return

        setImportError(null)
        // Init progress immediately
        setImportProgress({
            phase: 'starting',
            projectName: selectedProject.name,
            currentFile: '',
            processed: 0,
            total: 0,
            percent: 0
        })

        try {
            const result = await window.api.sync.importProject(
                selectedProject.id,
                selectedProject.name,
                destPath
            )
            if (result.success) {
                addNotification('success', `Project "${selectedProject.name}" imported successfully!`)
            } else {
                setImportError(result.error || 'Import failed')
                setImportProgress(null)
                addNotification('error', `Import failed: ${result.error}`)
            }
        } catch (err) {
            setImportError(err.message)
            setImportProgress(null)
            addNotification('error', `Import failed: ${err.message}`)
        }
    }

    const formatDate = (dateStr) => {
        if (!dateStr) return ''
        const d = new Date(dateStr)
        return d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        })
    }

    const isImporting = importProgress && importProgress.phase !== 'done'
    const isDone = importProgress?.phase === 'done'

    const getPhaseLabel = () => {
        if (!importProgress) return ''
        switch (importProgress.phase) {
            case 'starting': return 'Starting import...'
            case 'discovering': return 'Discovering files on Drive...'
            case 'downloading': return 'Downloading files from Drive...'
            case 'processing': return 'Decrypting & writing files...'
            case 'done': return 'Import complete!'
            default: return 'Importing...'
        }
    }

    if (!isOpen) return null

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm"
            onClick={closeModal}
        >
            <div
                className="w-[600px] max-w-[92vw] rounded-2xl shadow-2xl flex flex-col overflow-hidden border"
                style={{ background: 'var(--modal-bg)', color: 'var(--modal-text)', borderColor: 'var(--modal-border)' }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0" style={{ borderColor: 'var(--modal-border)' }}>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center">
                            <Download size={20} className="text-white" />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold">Import from Drive</h2>
                            <p className="text-xs" style={{ color: 'var(--modal-text-dim)' }}>
                                Download and decrypt a project from Google Drive
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={closeModal}
                        className="p-2 rounded-lg transition-colors"
                        style={{ color: 'var(--modal-text-dim)' }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--modal-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 px-5 py-4 min-h-[300px] max-h-[60vh] overflow-y-auto">
                    {/* Active import progress — shown regardless of other state */}
                    {(isImporting || isDone) && (
                        <div className="mb-4">
                            <div className={`p-4 rounded-xl border ${isDone
                                ? 'bg-emerald-900/20 border-emerald-700/50'
                                : 'border'
                                }`}
                                style={!isDone ? { background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' } : {}}>
                                {/* Header row */}
                                <div className="flex items-center gap-3 mb-3">
                                    {isDone ? (
                                        <CheckCircle2 size={20} className="text-emerald-400 flex-shrink-0" />
                                    ) : (
                                        <Loader2 size={20} className="text-blue-400 animate-spin flex-shrink-0" />
                                    )}
                                    <div className="flex-1 min-w-0">
                                        <div className="text-sm font-medium truncate" style={{ color: 'var(--modal-text)' }}>
                                            {importProgress.projectName}
                                        </div>
                                        <div className="text-xs mt-0.5" style={{ color: 'var(--modal-text-dim)' }}>
                                            {getPhaseLabel()}
                                        </div>
                                    </div>
                                    <span className={`text-sm font-bold tabular-nums ${isDone ? 'text-emerald-400' : 'text-blue-400'}`}>
                                        {importProgress.percent}%
                                    </span>
                                </div>

                                {/* Progress bar */}
                                <div className="w-full h-2 rounded-full overflow-hidden mb-2" style={{ background: 'var(--modal-border)' }}>
                                    <div
                                        className={`h-full rounded-full transition-all duration-300 ease-out ${isDone ? 'bg-emerald-500' : 'bg-blue-500'
                                            }`}
                                        style={{ width: `${importProgress.percent}%` }}
                                    />
                                </div>

                                {/* File info */}
                                <div className="flex items-center justify-between text-xs text-gray-500">
                                    {importProgress.currentFile ? (
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                            <FileText size={11} className="flex-shrink-0 text-gray-600" />
                                            <span className="truncate">{importProgress.currentFile}</span>
                                        </div>
                                    ) : (
                                        <span>{isDone ? 'All files processed' : 'Preparing...'}</span>
                                    )}
                                    <span className="flex-shrink-0 ml-3 tabular-nums">
                                        {importProgress.processed}/{importProgress.total} files
                                    </span>
                                </div>
                            </div>

                            {isDone && (
                                <button
                                    onClick={clearImportProgress}
                                    className="mt-2 text-xs text-gray-500 hover:text-gray-300 transition-colors"
                                >
                                    Dismiss
                                </button>
                            )}
                        </div>
                    )}

                    {/* Error state */}
                    {importError && (
                        <div className="mb-4 flex items-start gap-3 p-3 rounded-lg border bg-red-900/20 border-red-700 text-red-300">
                            <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                            <p className="text-xs">{importError}</p>
                        </div>
                    )}

                    {!isAuth ? (
                        /* Not Connected State */
                        <div className="flex flex-col items-center justify-center h-full gap-4 py-12">
                            <CloudOff size={48} className="text-gray-600" />
                            <p className="text-gray-400 text-sm">
                                Connect to Google Drive to import projects
                            </p>
                            <button
                                onClick={handleConnect}
                                className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors flex items-center gap-2"
                            >
                                <Cloud size={16} />
                                Connect Google Drive
                            </button>
                        </div>
                    ) : isLoading ? (
                        /* Loading State */
                        <div className="flex flex-col items-center justify-center h-full gap-3 py-12">
                            <Loader2 size={36} className="text-blue-400 animate-spin" />
                            <p className="text-gray-400 text-sm">Loading projects from Drive...</p>
                        </div>
                    ) : projects.length === 0 && !isImporting && !isDone ? (
                        /* No Projects State */
                        <div className="flex flex-col items-center justify-center h-full gap-3 py-12">
                            <Cloud size={48} className="text-gray-600" />
                            <p className="text-gray-400 text-sm">No projects found on Google Drive</p>
                            <p className="text-gray-500 text-xs">
                                Sync a project first using the Cloud Sync button
                            </p>
                        </div>
                    ) : !isImporting && (
                        /* Project List — only show when NOT actively importing */
                        <div className="space-y-4">
                            {/* Step 1: Select Project */}
                            <div>
                                <h3 className="text-xs font-bold text-gray-300 uppercase tracking-wider mb-2 flex items-center gap-2">
                                    <span className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center text-[10px] font-bold">
                                        1
                                    </span>
                                    Select a Project
                                </h3>
                                <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
                                    {projects.map((project) => (
                                        <button
                                            key={project.id}
                                            onClick={() => setSelectedProject(project)}
                                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-150 ${selectedProject?.id === project.id
                                                ? 'bg-blue-600/20 border border-blue-500'
                                                : ''
                                                }`}
                                            style={selectedProject?.id !== project.id ? { background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' } : {}}
                                        >
                                            <FolderOpen
                                                size={18}
                                                className={
                                                    selectedProject?.id === project.id
                                                        ? 'text-blue-400'
                                                        : 'text-gray-500'
                                                }
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-medium truncate" style={{ color: 'var(--modal-text)' }}>
                                                    {project.name}
                                                </div>
                                                <div className="text-xs text-gray-500">
                                                    Last modified: {formatDate(project.modifiedTime)}
                                                </div>
                                            </div>
                                            {selectedProject?.id === project.id && (
                                                <CheckCircle2 size={16} className="text-blue-400 flex-shrink-0" />
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Step 2: Choose Destination */}
                            {selectedProject && (
                                <div>
                                    <h3 className="text-xs font-bold text-gray-300 uppercase tracking-wider mb-2 flex items-center gap-2">
                                        <span className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center text-[10px] font-bold">
                                            2
                                        </span>
                                        Choose Destination Folder
                                    </h3>
                                    <button
                                        onClick={handleChooseFolder}
                                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors text-left"
                                        style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' }}
                                    >
                                        <FolderOpen size={18} className="text-amber-400" />
                                        <span className="text-sm text-gray-300 truncate flex-1">
                                            {destPath || 'Click to select a folder...'}
                                        </span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t flex items-center justify-between flex-shrink-0" style={{ borderColor: 'var(--modal-border)', background: 'var(--modal-bg)' }}>
                    <div className="text-xs text-gray-500 flex items-center gap-2">
                        <Download size={12} />
                        <span>
                            {isImporting
                                ? `Importing "${importProgress?.projectName}"...`
                                : isDone
                                    ? `Import complete!`
                                    : selectedProject
                                        ? `Import "${selectedProject.name}"`
                                        : 'Select a project to import'}
                        </span>
                    </div>
                    <div className="flex gap-2">
                        <button
                            onClick={closeModal}
                            className="px-4 py-2 rounded-lg transition-colors text-sm font-medium"
                            style={{ color: 'var(--modal-text-dim)' }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--modal-hover)'; e.currentTarget.style.color = 'var(--modal-text)' }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--modal-text-dim)' }}
                        >
                            {isDone ? 'Done' : isImporting ? 'Minimize' : 'Cancel'}
                        </button>
                        {isAuth && !isImporting && !isDone && (
                            <button
                                onClick={handleImport}
                                disabled={!selectedProject || !destPath}
                                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Import Project
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

export default ImportProjectModal
