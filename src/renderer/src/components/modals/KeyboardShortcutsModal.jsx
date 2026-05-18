import React, { useEffect } from 'react'
import { X, Command, Keyboard } from 'lucide-react'
import { useStore } from '../../store/store'

const SHORTCUTS = {
    'General': [
        { keys: ['Ctrl', 'P'], description: 'Quick Open File' },
        { keys: ['Ctrl', 'Shift', 'N'], description: 'New Project' },
        { keys: ['Ctrl', 'Shift', 'O'], description: 'Open Project' },
        { keys: ['Ctrl', 'Shift', 'W'], description: 'Close Project / Welcome Screen' },
        { keys: ['Ctrl', 'S'], description: 'Save' },
    ],
    'Editor': [
        { keys: ['Ctrl', 'F'], description: 'Find in Document' },
        { keys: ['Ctrl', 'Shift', 'F'], description: 'Project Search' },
        { keys: ['Alt', 'F'], description: 'Toggle Find Widget' },
        { keys: ['Enter'], description: 'Find Next (when searching)' },
        { keys: ['Shift', 'Enter'], description: 'Find Previous (when searching)' },
        { keys: ['Esc'], description: 'Close Search / Focus Editor' },
    ],
    'Formatting': [
        { keys: ['Ctrl', 'B'], description: 'Bold' },
        { keys: ['Ctrl', 'I'], description: 'Italic' },
        { keys: ['Ctrl', 'U'], description: 'Underline' },
        { keys: ['Ctrl', 'Shift', 'X'], description: 'Strikethrough' },
        { keys: ['Ctrl', 'Shift', '7'], description: 'Numbered List' },
        { keys: ['Ctrl', 'Shift', '8'], description: 'Bullet List' },
    ],
    'Navigation': [
        { keys: ['Ctrl', '1'], description: 'Toggle Focus Mode' },
        { keys: ['Ctrl', '2'], description: 'Toggle Typewriter Mode' },
        { keys: ['Ctrl', '\\'], description: 'Toggle Sidebar' },
    ]
}

const KeyboardShortcutsModal = () => {
    const isOpen = useStore((state) => state.isShortcutsModalOpen)
    const toggleShortcutsModal = useStore((state) => state.toggleShortcutsModal)

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (isOpen && e.key === 'Escape') {
                toggleShortcutsModal()
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [isOpen, toggleShortcutsModal])

    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={toggleShortcutsModal}>
            <div
                className="w-[600px] max-w-[90vw] max-h-[80vh] flex flex-col rounded-xl shadow-2xl overflow-hidden border transform transition-all duration-200 scale-100 opacity-100"
                style={{
                    background: 'var(--modal-bg)',
                    borderColor: 'var(--modal-border)',
                    color: 'var(--modal-text)'
                }}
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--modal-border)' }}>
                    <div className="flex items-center gap-2" style={{ color: 'var(--modal-text)' }}>
                        <Keyboard size={20} className="text-blue-500" />
                        <h2 className="text-lg font-semibold">Keyboard Shortcuts</h2>
                    </div>
                    <button
                        onClick={toggleShortcutsModal}
                        className="p-1 rounded-md transition-colors"
                        style={{ color: 'var(--modal-text-dim)' }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--modal-text)'; e.currentTarget.style.backgroundColor = 'var(--modal-hover)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--modal-text-dim)'; e.currentTarget.style.backgroundColor = 'transparent'; }}
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-8">
                    {Object.entries(SHORTCUTS).map(([category, items]) => (
                        <div key={category}>
                            <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3 px-2">
                                {category}
                            </h3>
                            <div className="grid gap-2">
                                {items.map((item, index) => (
                                    <div
                                        key={index}
                                        className="flex items-center justify-between py-2 px-3 rounded-lg transition-colors"
                                        style={{ color: 'var(--modal-text)' }}
                                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--modal-hover)'}
                                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                    >
                                        <span className="text-sm text-gray-700 dark:text-gray-300 font-medium">
                                            {item.description}
                                        </span>
                                        <div className="flex gap-1.5">
                                            {item.keys.map((key, kIndex) => (
                                                <kbd
                                                    key={kIndex}
                                                    className="px-2 py-1 min-w-[24px] text-center text-xs font-semibold border rounded-md shadow-sm"
                                                    style={{
                                                        background: 'var(--modal-surface)',
                                                        borderColor: 'var(--modal-border)',
                                                        color: 'var(--modal-text)'
                                                    }}
                                                >
                                                    {key}
                                                </kbd>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Footer */}
                <div className="px-6 py-3 border-t text-xs text-center" style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)', color: 'var(--modal-text-dim)' }}>
                    Press <kbd className="font-sans px-1 border rounded" style={{ background: 'var(--modal-bg)', borderColor: 'var(--modal-border)', color: 'var(--modal-text)' }}>Esc</kbd> to close
                </div>
            </div>
        </div>
    )
}

export default KeyboardShortcutsModal
