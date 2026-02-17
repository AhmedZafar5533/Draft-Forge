import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragOverlay
} from '@dnd-kit/core'
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    rectSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
    FileText,
    Download,
    ChevronDown,
    Check,
    X,
    Minus,
    Sparkles,
    Space,
    BookOpen,
    FileJson,
    LayoutGrid,
    Settings,
    GripVertical
} from 'lucide-react'
import { useStore } from '../../store/store'
import { createPortal } from 'react-dom'

// Chapter break style options
const CHAPTER_BREAK_STYLES = [
    { id: 'none', label: 'None', icon: null },
    { id: 'line', label: 'Simple Line', icon: Minus },
    { id: 'ornamental', label: 'Ornamental', icon: Sparkles },
    { id: 'spaced', label: 'Spaced', icon: Space }
]

// Export Formats
const EXPORT_FORMATS = [
    { id: 'docx', label: 'Word Document', icon: FileText, ext: 'docx' },
    { id: 'pdf', label: 'PDF Document', icon: FileJson, ext: 'pdf' },
    { id: 'epub', label: 'EPUB Ebook', icon: BookOpen, ext: 'epub' }
]

// Smart Dropdown Component with proper animations
const SmartDropdown = ({ isOpen, onClose, trigger, options, value, onChange, renderOption }) => {
    const triggerRef = useRef(null)
    const dropdownRef = useRef(null)
    const [position, setPosition] = useState({ top: 0, left: 0, width: 0, openUp: false })
    const [shouldRender, setShouldRender] = useState(false)
    const [animating, setAnimating] = useState(false)

    // Handle open/close with animation delay
    useEffect(() => {
        if (isOpen) {
            setShouldRender(true)
            if (triggerRef.current) {
                const rect = triggerRef.current.getBoundingClientRect()
                const spaceBelow = window.innerHeight - rect.bottom
                const dropdownHeight = options.length * 44 + 8
                const openUp = spaceBelow < dropdownHeight && rect.top > spaceBelow

                setPosition({
                    top: openUp ? rect.top : rect.bottom + 4,
                    left: rect.left,
                    width: rect.width,
                    openUp
                })
            }
            requestAnimationFrame(() => setAnimating(true))
        } else {
            setAnimating(false)
            const timer = setTimeout(() => setShouldRender(false), 150)
            return () => clearTimeout(timer)
        }
    }, [isOpen, options.length])

    // Click outside to close
    useEffect(() => {
        if (!isOpen) return
        const handleClickOutside = (e) => {
            if (
                dropdownRef.current && !dropdownRef.current.contains(e.target) &&
                triggerRef.current && !triggerRef.current.contains(e.target)
            ) {
                onClose()
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [isOpen, onClose])

    return (
        <>
            <div ref={triggerRef}>{trigger}</div>
            {shouldRender && createPortal(
                <div
                    ref={dropdownRef}
                    style={{
                        position: 'fixed',
                        top: position.openUp ? 'auto' : position.top,
                        bottom: position.openUp ? window.innerHeight - position.top + 4 : 'auto',
                        left: position.left,
                        width: position.width,
                        zIndex: 9999,
                        transformOrigin: position.openUp ? 'bottom' : 'top',
                        opacity: animating ? 1 : 0,
                        transform: animating ? 'translateY(0) scaleY(1)' : `translateY(${position.openUp ? '8px' : '-8px'}) scaleY(0.95)`,
                        transition: 'opacity 150ms ease-out, transform 150ms ease-out',
                        background: 'var(--modal-surface)',
                        borderColor: 'var(--modal-border)'
                    }}
                    className="rounded-lg shadow-2xl overflow-hidden border"
                >
                    {options.map(option => (
                        <button
                            key={option.id}
                            onClick={() => { onChange(option.id); onClose() }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors"
                            onMouseEnter={(e) => e.currentTarget.style.background = 'var(--modal-hover)'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                        >
                            {renderOption(option, value === option.id)}
                        </button>
                    ))}
                </div>,
                document.body
            )}
        </>
    )
}

// Chapter Card Component (for overlay)
const ChapterCard = ({ file, index, isSelected, wordCount, isDragging = false }) => (
    <div
        className={`
            relative flex flex-col p-3 rounded-lg min-h-[80px]
            ${isSelected ? 'bg-blue-600/20 border-2 border-blue-500' : 'border-2 border-transparent'}
            ${isDragging ? 'shadow-2xl scale-105 rotate-2 opacity-95' : ''}
        `}
    >
        <div className={`absolute top-2 left-2 w-5 h-5 rounded flex items-center justify-center ${isSelected ? 'bg-blue-500 text-white' : ''}`}
            style={!isSelected ? { background: 'var(--modal-hover)' } : {}}>
            {isSelected && <Check size={12} strokeWidth={3} />}
        </div>
        <div className="mt-7 mb-1">
            <div className="flex items-center gap-2">
                <FileText size={13} className="text-blue-400 flex-shrink-0" />
                <span className="text-sm font-medium truncate" style={{ color: 'var(--modal-text)' }}>{file.name}</span>
            </div>
        </div>
        <div className="flex justify-between items-center mt-auto">
            <span className="text-xs text-gray-500">{wordCount != null ? `${wordCount} words` : '0 words'}</span>
            <span className="text-xs font-mono text-blue-400 bg-blue-500/20 px-1.5 py-0.5 rounded">{index + 1}</span>
        </div>
    </div>
)

// Sortable Chapter Card
const SortableChapterCard = ({ file, index, isSelected, onToggleSelect, wordCount }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: file.id })
    const style = {
        transform: CSS.Transform.toString(transform),
        transition: transition || 'transform 150ms ease',
        opacity: isDragging ? 0.4 : 1
    }

    return (
        <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing">
            <div className={`relative flex flex-col p-3 rounded-lg min-h-[80px] transition-all duration-150 ${isSelected ? 'bg-blue-600/20 border-2 border-blue-500' : 'border-2 border-transparent'}`}
                style={!isSelected ? { background: 'var(--modal-surface)' } : {}}>
                <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onToggleSelect(file.id) }}
                    className={`absolute top-2 left-2 w-5 h-5 rounded flex items-center justify-center transition-colors z-10 ${isSelected ? 'bg-blue-500 text-white' : ''}`}
                    style={!isSelected ? { background: 'var(--modal-hover)' } : {}}
                >
                    {isSelected && <Check size={12} strokeWidth={3} />}
                </button>
                <div className="mt-7 mb-1">
                    <div className="flex items-center gap-2">
                        <FileText size={13} className="text-blue-400 flex-shrink-0" />
                        <span className="text-sm font-medium truncate" style={{ color: 'var(--modal-text)' }}>{file.name}</span>
                    </div>
                </div>
                <div className="flex justify-between items-center mt-auto">
                    <span className="text-xs text-gray-500">{wordCount != null ? `${wordCount} words` : '0 words'}</span>
                    <span className="text-xs font-mono text-blue-400 bg-blue-500/20 px-1.5 py-0.5 rounded">{index + 1}</span>
                </div>
            </div>
        </div>
    )
}

const ExportModal = () => {
    const isOpen = useStore((state) => state.isExportModalOpen)
    const closeExportModal = useStore((state) => state.closeExportModal)
    const items = useStore((state) => state.items)
    const addNotification = useStore((state) => state.addNotification)

    // Export options
    const [includeTitles, setIncludeTitles] = useState(true)
    const [startNewPage, setStartNewPage] = useState(true)
    const [chapterBreakStyle, setChapterBreakStyle] = useState('ornamental')
    const [exportFormat, setExportFormat] = useState('docx')
    const [isExporting, setIsExporting] = useState(false)

    // UI State
    const [isConfigExpanded, setIsConfigExpanded] = useState(true)
    const [showBreakDropdown, setShowBreakDropdown] = useState(false)
    const [showFormatDropdown, setShowFormatDropdown] = useState(false)
    const [activeId, setActiveId] = useState(null)

    // Data
    const [orderedFiles, setOrderedFiles] = useState([])
    const [selectedIds, setSelectedIds] = useState(new Set())
    const [wordCounts, setWordCounts] = useState({})

    // Close dropdowns callback
    const closeFormatDropdown = useCallback(() => setShowFormatDropdown(false), [])
    const closeBreakDropdown = useCallback(() => setShowBreakDropdown(false), [])

    // Initialize
    useEffect(() => {
        if (isOpen) {
            const files = Object.values(items)
                .filter(item => item.type === 'file')
                .map(file => ({ id: file.id, name: file.name || 'Untitled' }))

            setOrderedFiles(files)
            setSelectedIds(new Set(files.map(f => f.id)))
            setWordCounts({})

            if (window.api?.file?.getStats && files.length > 0) {
                window.api.file.getStats(files.map(f => f.id))
                    .then(result => {
                        const stats = Array.isArray(result) ? result : (result?.stats || [])
                        if (Array.isArray(stats)) {
                            const counts = {}
                            stats.forEach(s => { counts[s.id] = s.wordCount || 0 })
                            setWordCounts(counts)
                        }
                    })
                    .catch(err => console.error("Stats error:", err))
            }
        } else {
            setShowFormatDropdown(false)
            setShowBreakDropdown(false)
        }
    }, [isOpen, items])

    // DnD Sensors
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    )

    // Selection
    const toggleSelect = (id) => {
        const newSet = new Set(selectedIds)
        if (newSet.has(id)) newSet.delete(id)
        else newSet.add(id)
        setSelectedIds(newSet)
    }
    const selectAll = () => setSelectedIds(new Set(orderedFiles.map(f => f.id)))
    const selectNone = () => setSelectedIds(new Set())

    // Drag handlers
    const handleDragStart = (event) => setActiveId(event.active.id)
    const handleDragEnd = (event) => {
        const { active, over } = event
        setActiveId(null)
        if (over && active.id !== over.id) {
            setOrderedFiles((files) => {
                const oldIndex = files.findIndex(f => f.id === active.id)
                const newIndex = files.findIndex(f => f.id === over.id)
                return arrayMove(files, oldIndex, newIndex)
            })
        }
    }
    const handleDragCancel = () => setActiveId(null)

    const activeFile = activeId ? orderedFiles.find(f => f.id === activeId) : null
    const activeIndex = activeFile ? orderedFiles.indexOf(activeFile) : -1

    // Export
    const handleExport = async () => {
        const filesToExport = orderedFiles.filter(f => selectedIds.has(f.id))
        if (filesToExport.length === 0) {
            addNotification('error', 'No chapters selected')
            return
        }

        setIsExporting(true)
        try {
            const fileIds = filesToExport.map(f => f.id)
            const options = { includeTitles, startNewPage, chapterBreakStyle, format: exportFormat }

            let result
            if (exportFormat === 'docx') {
                result = await window.api.export.saveDocx(fileIds, options)
            } else if (exportFormat === 'pdf' && window.api.export.savePdf) {
                result = await window.api.export.savePdf(fileIds, options)
            } else {
                addNotification('warning', 'EPUB coming soon! Exporting as DOCX.')
                result = await window.api.export.saveDocx(fileIds, options)
            }

            if (result?.success) {
                addNotification('success', 'Export successful!')
                closeExportModal()
            } else if (result && !result.canceled) {
                addNotification('error', result.error || 'Export failed')
            }
        } catch (error) {
            console.error('Export error:', error)
            addNotification('error', 'Export failed')
        } finally {
            setIsExporting(false)
        }
    }

    // Stats
    const selectedStats = useMemo(() => {
        let totalWords = 0
        let count = 0
        orderedFiles.forEach(f => {
            if (selectedIds.has(f.id)) {
                count++
                totalWords += wordCounts[f.id] || 0
            }
        })
        return { count, totalWords }
    }, [orderedFiles, selectedIds, wordCounts])

    if (!isOpen) return null

    const currentFormat = EXPORT_FORMATS.find(f => f.id === exportFormat)
    const currentStyle = CHAPTER_BREAK_STYLES.find(s => s.id === chapterBreakStyle)

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={closeExportModal}>
            <div className="w-[1000px] max-w-[92vw] h-[85vh] max-h-[750px] rounded-2xl shadow-2xl flex flex-col" style={{ background: 'var(--modal-bg)', color: 'var(--modal-text)' }} onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0" style={{ borderColor: 'var(--modal-border)' }}>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
                            <Download size={20} className="text-white" />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold">Export Project</h2>
                            <p className="text-xs" style={{ color: 'var(--modal-text-dim)' }}>
                                {selectedStats.count} chapters • {selectedStats.totalWords.toLocaleString()} words
                            </p>
                        </div>
                    </div>
                    <button onClick={closeExportModal} className="p-2 rounded-lg transition-colors" style={{ color: 'var(--modal-text-dim)' }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--modal-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                        <X size={18} />
                    </button>
                </div>

                {/* Chapter Selection */}
                <div className="flex-1 overflow-hidden flex flex-col px-5 py-4 min-h-0">
                    <div className="flex justify-between items-center mb-3 flex-shrink-0">
                        <div className="flex items-center gap-3">
                            <h3 className="text-xs font-bold text-gray-300 uppercase tracking-wider flex items-center gap-2">
                                <LayoutGrid size={14} className="text-blue-400" />
                                Chapter Selection
                            </h3>
                            <span className="text-xs text-gray-500 flex items-center gap-1">
                                <GripVertical size={12} className="text-gray-600" />
                                Drag to reorder
                            </span>
                        </div>
                        <div className="flex gap-3 text-xs">
                            <button onClick={selectAll} className="text-blue-400 hover:text-blue-300 font-medium">Select All</button>
                            <span className="text-gray-600">|</span>
                            <button onClick={selectNone} className="text-gray-500 hover:text-gray-400">None</button>
                        </div>
                    </div>

                    {orderedFiles.length === 0 ? (
                        <div className="flex-1 flex items-center justify-center text-gray-500">
                            <div className="text-center">
                                <FileText size={36} className="mx-auto mb-2 opacity-30" />
                                <p className="text-sm">No chapters in this project.</p>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1">
                            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
                                <SortableContext items={orderedFiles.map(f => f.id)} strategy={rectSortingStrategy}>
                                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
                                        {orderedFiles.map((file, index) => (
                                            <SortableChapterCard key={file.id} file={file} index={index} isSelected={selectedIds.has(file.id)} onToggleSelect={toggleSelect} wordCount={wordCounts[file.id]} />
                                        ))}
                                    </div>
                                </SortableContext>
                                <DragOverlay dropAnimation={{ duration: 200, easing: 'ease' }}>
                                    {activeFile ? <div className="w-[140px]"><ChapterCard file={activeFile} index={activeIndex} isSelected={selectedIds.has(activeFile.id)} wordCount={wordCounts[activeFile.id]} isDragging /></div> : null}
                                </DragOverlay>
                            </DndContext>
                        </div>
                    )}
                </div>

                {/* Configuration Section */}
                <div className="border-t flex-shrink-0" style={{ borderColor: 'var(--modal-border)', background: 'var(--modal-surface)' }}>
                    <button
                        onClick={() => setIsConfigExpanded(!isConfigExpanded)}
                        className="w-full flex items-center justify-between px-5 py-2.5 transition-colors"
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--modal-hover)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        <h3 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2" style={{ color: 'var(--modal-text-dim)' }}>
                            <Settings size={12} />
                            Configuration
                        </h3>
                        <ChevronDown
                            size={14}
                            className={`text-gray-500 transition-transform duration-200 ease-out ${isConfigExpanded ? '' : '-rotate-90'}`}
                        />
                    </button>

                    <div
                        className="overflow-hidden transition-all duration-200 ease-out"
                        style={{
                            maxHeight: isConfigExpanded ? '200px' : '0px',
                            opacity: isConfigExpanded ? 1 : 0
                        }}
                    >
                        <div className="px-5 pb-3">
                            <div className="grid grid-cols-3 gap-4">
                                {/* Format Dropdown */}
                                <div>
                                    <label className="block text-xs text-gray-500 uppercase tracking-wider mb-1.5 font-medium">Format</label>
                                    <SmartDropdown
                                        isOpen={showFormatDropdown}
                                        onClose={closeFormatDropdown}
                                        options={EXPORT_FORMATS}
                                        value={exportFormat}
                                        onChange={setExportFormat}
                                        renderOption={(f, isActive) => (
                                            <>
                                                <f.icon size={14} className={isActive ? 'text-blue-400' : 'text-gray-500'} />
                                                <span className={isActive ? 'text-white font-medium' : 'text-gray-400'}>{f.label}</span>
                                                {isActive && <Check size={12} className="ml-auto text-blue-400" />}
                                            </>
                                        )}
                                        trigger={
                                            <button
                                                onClick={() => { setShowFormatDropdown(!showFormatDropdown); setShowBreakDropdown(false) }}
                                                className="w-full rounded-lg px-3 py-2 flex items-center justify-between transition-colors border"
                                                style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' }}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <currentFormat.icon size={14} className="text-blue-400" />
                                                    <span className="text-sm font-medium text-gray-100">{currentFormat.label}</span>
                                                </div>
                                                <ChevronDown size={12} className={`text-gray-500 transition-transform duration-150 ${showFormatDropdown ? 'rotate-180' : ''}`} />
                                            </button>
                                        }
                                    />
                                </div>

                                {/* Separator Dropdown */}
                                <div>
                                    <label className="block text-xs text-gray-500 uppercase tracking-wider mb-1.5 font-medium">Separator</label>
                                    <SmartDropdown
                                        isOpen={showBreakDropdown}
                                        onClose={closeBreakDropdown}
                                        options={CHAPTER_BREAK_STYLES}
                                        value={chapterBreakStyle}
                                        onChange={setChapterBreakStyle}
                                        renderOption={(s, isActive) => (
                                            <>
                                                {s.icon ? <s.icon size={14} className="text-gray-500" /> : <span className="w-3.5" />}
                                                <span className={isActive ? 'text-white font-medium' : 'text-gray-400'}>{s.label}</span>
                                            </>
                                        )}
                                        trigger={
                                            <button
                                                onClick={() => { setShowBreakDropdown(!showBreakDropdown); setShowFormatDropdown(false) }}
                                                className="w-full rounded-lg px-3 py-2 flex items-center justify-between transition-colors border"
                                                style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' }}
                                            >
                                                <div className="flex items-center gap-2">
                                                    {currentStyle.icon ? <currentStyle.icon size={14} className="text-purple-400" /> : <Minus size={14} className="opacity-0" />}
                                                    <span className="text-sm font-medium text-gray-100">{currentStyle.label}</span>
                                                </div>
                                                <ChevronDown size={12} className={`text-gray-500 transition-transform duration-150 ${showBreakDropdown ? 'rotate-180' : ''}`} />
                                            </button>
                                        }
                                    />
                                </div>

                                {/* Stats */}
                                <div className="rounded-lg px-3 py-2 border flex flex-col justify-center" style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' }}>
                                    <div className="flex justify-between text-xs mb-1">
                                        <span className="text-gray-500">Chapters</span>
                                        <span className="font-bold text-white">{selectedStats.count}</span>
                                    </div>
                                    <div className="flex justify-between text-xs">
                                        <span className="text-gray-500">Words</span>
                                        <span className="font-bold text-blue-400">{selectedStats.totalWords.toLocaleString()}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Checkboxes */}
                            <div className="flex items-center gap-6 mt-3">
                                <label className="flex items-center gap-2 cursor-pointer group">
                                    <div className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${includeTitles ? 'bg-blue-600' : 'border'}`}
                                        style={!includeTitles ? { background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' } : {}}>
                                        {includeTitles && <Check size={10} className="text-white" strokeWidth={3} />}
                                    </div>
                                    <span className="text-xs text-gray-300 group-hover:text-white">Include Titles</span>
                                    <input type="checkbox" className="hidden" checked={includeTitles} onChange={e => setIncludeTitles(e.target.checked)} />
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer group">
                                    <div className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${startNewPage ? 'bg-green-600' : 'border'}`}
                                        style={!startNewPage ? { background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' } : {}}>
                                        {startNewPage && <Check size={10} className="text-white" strokeWidth={3} />}
                                    </div>
                                    <span className="text-xs text-gray-300 group-hover:text-white">New Page per Chapter</span>
                                    <input type="checkbox" className="hidden" checked={startNewPage} onChange={e => setStartNewPage(e.target.checked)} />
                                </label>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t flex items-center justify-between flex-shrink-0" style={{ borderColor: 'var(--modal-border)', background: 'var(--modal-bg)' }}>
                    <div className="text-xs text-gray-500 flex items-center gap-2">
                        <BookOpen size={12} />
                        <span>Export {selectedStats.count} chapter{selectedStats.count !== 1 ? 's' : ''} as {exportFormat.toUpperCase()}</span>
                    </div>
                    <div className="flex gap-2">
                        <button onClick={closeExportModal} className="px-4 py-2 rounded-lg transition-colors text-sm font-medium" style={{ color: 'var(--modal-text-dim)' }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--modal-hover)'; e.currentTarget.style.color = 'var(--modal-text)' }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--modal-text-dim)' }}>Cancel</button>
                        <button onClick={handleExport} disabled={isExporting || selectedStats.count === 0} className={`px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-all ${isExporting ? 'opacity-70 cursor-wait' : ''} disabled:opacity-50 disabled:cursor-not-allowed`}>
                            {isExporting ? 'Exporting...' : 'Export'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default ExportModal
