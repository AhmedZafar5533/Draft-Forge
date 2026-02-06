import React, { useState, useEffect, useMemo } from 'react'
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors
} from '@dnd-kit/core'
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
    GripVertical,
    FileText,
    X,
    Download,
    ChevronDown,
    Heading1,
    SplitSquareVertical,
    Minus,
    Sparkles,
    Space
} from 'lucide-react'
import { useStore } from '../../store/store'

// Chapter break style options
const CHAPTER_BREAK_STYLES = [
    { id: 'none', label: 'None', icon: null },
    { id: 'line', label: 'Simple Line', icon: Minus },
    { id: 'ornamental', label: 'Ornamental', icon: Sparkles },
    { id: 'spaced', label: 'Spaced', icon: Space }
]

// Sortable file item component
const SortableFileItem = ({ file, index }) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging
    } = useSortable({ id: file.id })

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : 1
    }

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`
        flex items-center gap-3 px-4 py-3 bg-white dark:bg-neutral-800
        border border-gray-200 dark:border-neutral-700 rounded-lg
        transition-shadow
        ${isDragging ? 'shadow-lg ring-2 ring-blue-500/20' : 'hover:shadow-md'}
      `}
        >
            {/* Drag Handle */}
            <button
                {...attributes}
                {...listeners}
                className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-gray-100 dark:hover:bg-neutral-700 text-gray-400"
            >
                <GripVertical size={18} />
            </button>

            {/* Order Number */}
            <span className="w-6 h-6 flex items-center justify-center text-xs font-medium bg-gray-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded">
                {index + 1}
            </span>

            {/* File Icon */}
            <FileText size={18} className="text-blue-500 dark:text-blue-400 flex-shrink-0" />

            {/* File Name */}
            <span className="flex-1 text-sm font-medium text-gray-800 dark:text-gray-200 truncate">
                {file.name}
            </span>
        </div>
    )
}

const ExportModal = () => {
    const isOpen = useStore((state) => state.isExportModalOpen)
    const closeExportModal = useStore((state) => state.closeExportModal)
    const items = useStore((state) => state.items)
    const addNotification = useStore((state) => state.addNotification)

    // Export options state
    const [includeTitles, setIncludeTitles] = useState(true)
    const [startNewPage, setStartNewPage] = useState(true)
    const [chapterBreakStyle, setChapterBreakStyle] = useState('line')
    const [showBreakDropdown, setShowBreakDropdown] = useState(false)
    const [isExporting, setIsExporting] = useState(false)

    // Get all document files from items (files only, not notes or folders)
    const documentFiles = useMemo(() => {
        return Object.values(items)
            .filter(item => item.type === 'file')
            .map(file => ({
                id: file.id,
                name: file.name || 'Untitled'
            }))
    }, [items])

    // Local state for file order (user can reorder via drag-drop)
    const [orderedFiles, setOrderedFiles] = useState([])

    // Initialize ordered files when modal opens or document files change
    useEffect(() => {
        if (isOpen) {
            setOrderedFiles(documentFiles)
        }
    }, [isOpen, documentFiles])

    // Drag and drop sensors
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8
            }
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates
        })
    )

    // Handle drag end
    const handleDragEnd = (event) => {
        const { active, over } = event

        if (over && active.id !== over.id) {
            setOrderedFiles((files) => {
                const oldIndex = files.findIndex(f => f.id === active.id)
                const newIndex = files.findIndex(f => f.id === over.id)
                return arrayMove(files, oldIndex, newIndex)
            })
        }
    }

    // Handle export
    const handleExport = async () => {
        if (orderedFiles.length === 0) {
            addNotification('error', 'No documents to export')
            return
        }

        setIsExporting(true)

        try {
            // Get file IDs in order
            const fileIds = orderedFiles.map(f => f.id)

            // Call IPC to export
            const result = await window.api.export.saveDocx(fileIds, {
                includeTitles,
                startNewPage,
                chapterBreakStyle
            })

            if (result.success) {
                addNotification('success', 'Document exported successfully!')
                closeExportModal()
            } else if (result.cancelled) {
                // User cancelled save dialog, do nothing
            } else {
                addNotification('error', result.error || 'Export failed')
            }
        } catch (error) {
            console.error('Export failed:', error)
            addNotification('error', `Export failed: ${error.message}`)
        } finally {
            setIsExporting(false)
        }
    }

    if (!isOpen) return null

    const selectedBreakStyle = CHAPTER_BREAK_STYLES.find(s => s.id === chapterBreakStyle)

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 backdrop-blur-sm"
            onClick={closeExportModal}
        >
            <div
                className="w-[600px] max-w-[90vw] max-h-[80vh] bg-white dark:bg-[#1E1E1E] rounded-xl shadow-2xl overflow-hidden border border-gray-200 dark:border-[#333] flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-neutral-700">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                            <Download size={20} className="text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Export Document</h2>
                            <p className="text-sm text-gray-500 dark:text-gray-400">Combine files into a single Word document</p>
                        </div>
                    </div>
                    <button
                        onClick={closeExportModal}
                        className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-700 text-gray-400 transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                    {/* File List Section */}
                    <div>
                        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
                            Document Order
                            <span className="ml-2 text-gray-400 font-normal">({orderedFiles.length} files)</span>
                        </h3>

                        {orderedFiles.length === 0 ? (
                            <div className="text-center py-8 text-gray-400">
                                <FileText size={32} className="mx-auto mb-2 opacity-50" />
                                <p>No document files in this project</p>
                            </div>
                        ) : (
                            <DndContext
                                sensors={sensors}
                                collisionDetection={closestCenter}
                                onDragEnd={handleDragEnd}
                            >
                                <SortableContext
                                    items={orderedFiles.map(f => f.id)}
                                    strategy={verticalListSortingStrategy}
                                >
                                    <div className="space-y-2">
                                        {orderedFiles.map((file, index) => (
                                            <SortableFileItem key={file.id} file={file} index={index} />
                                        ))}
                                    </div>
                                </SortableContext>
                            </DndContext>
                        )}
                    </div>

                    {/* Options Section */}
                    <div className="pt-4 border-t border-gray-200 dark:border-neutral-700">
                        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-4">Export Options</h3>

                        <div className="space-y-3">
                            {/* Include Titles Toggle */}
                            <label className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-750">
                                <div className="flex items-center gap-3">
                                    <Heading1 size={18} className="text-gray-500 dark:text-gray-400" />
                                    <div>
                                        <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Include chapter titles</span>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">Add file names as H1 headings</p>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={includeTitles}
                                    onChange={(e) => setIncludeTitles(e.target.checked)}
                                    className="w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                            </label>

                            {/* Start New Page Toggle */}
                            <label className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-750">
                                <div className="flex items-center gap-3">
                                    <SplitSquareVertical size={18} className="text-gray-500 dark:text-gray-400" />
                                    <div>
                                        <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Start chapters on new page</span>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">Insert page break before each chapter</p>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={startNewPage}
                                    onChange={(e) => setStartNewPage(e.target.checked)}
                                    className="w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                            </label>

                            {/* Chapter Break Style Dropdown */}
                            <div className="relative">
                                <button
                                    onClick={() => setShowBreakDropdown(!showBreakDropdown)}
                                    className="w-full flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800 rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-750 transition-colors"
                                >
                                    <div className="flex items-center gap-3">
                                        {selectedBreakStyle?.icon && <selectedBreakStyle.icon size={18} className="text-gray-500 dark:text-gray-400" />}
                                        {!selectedBreakStyle?.icon && <Minus size={18} className="text-gray-500 dark:text-gray-400 opacity-30" />}
                                        <div className="text-left">
                                            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Chapter break style</span>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">{selectedBreakStyle?.label}</p>
                                        </div>
                                    </div>
                                    <ChevronDown size={18} className={`text-gray-400 transition-transform ${showBreakDropdown ? 'rotate-180' : ''}`} />
                                </button>

                                {showBreakDropdown && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-lg shadow-lg z-10 overflow-hidden">
                                        {CHAPTER_BREAK_STYLES.map((style) => (
                                            <button
                                                key={style.id}
                                                onClick={() => {
                                                    setChapterBreakStyle(style.id)
                                                    setShowBreakDropdown(false)
                                                }}
                                                className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-neutral-700 transition-colors
                          ${chapterBreakStyle === style.id ? 'bg-blue-50 dark:bg-blue-900/20' : ''}`}
                                            >
                                                {style.icon && <style.icon size={16} className="text-gray-500 dark:text-gray-400" />}
                                                {!style.icon && <span className="w-4" />}
                                                <span className="text-sm text-gray-700 dark:text-gray-200">{style.label}</span>
                                                {chapterBreakStyle === style.id && (
                                                    <span className="ml-auto text-blue-600 dark:text-blue-400 text-xs">✓</span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-gray-200 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-800/50">
                    <button
                        onClick={closeExportModal}
                        className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleExport}
                        disabled={orderedFiles.length === 0 || isExporting}
                        className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                    >
                        {isExporting ? (
                            <>
                                <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                </svg>
                                Exporting...
                            </>
                        ) : (
                            <>
                                <Download size={16} />
                                Export to Word
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    )
}

export default ExportModal
