import React, { useEffect } from 'react'
import { X, Command, Keyboard } from 'lucide-react'
import { useStore } from '../../store/store'

const SHORTCUTS = {
    'General': [
        { keys: ['Ctrl', 'P'], description: 'Quick Open File' },
        { keys: ['Ctrl', 'Shift', 'N'], description: 'New Project' },
        { keys: ['Ctrl', 'Shift', 'O'], description: 'Open Project' },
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
                className="w-[600px] max-w-[90vw] max-h-[80vh] flex flex-col bg-white dark:bg-[#1E1E1E] rounded-xl shadow-2xl overflow-hidden border border-gray-200 dark:border-[#333] transform transition-all duration-200 scale-100 opacity-100"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-[#2A2A2A]">
                    <div className="flex items-center gap-2 text-gray-800 dark:text-gray-100">
                        <Keyboard size={20} className="text-blue-500" />
                        <h2 className="text-lg font-semibold">Keyboard Shortcuts</h2>
                    </div>
                    <button
                        onClick={toggleShortcutsModal}
                        className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md transition-colors"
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
                                        className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-gray-50 dark:hover:bg-[#252526] transition-colors"
                                    >
                                        <span className="text-sm text-gray-700 dark:text-gray-300 font-medium">
                                            {item.description}
                                        </span>
                                        <div className="flex gap-1.5">
                                            {item.keys.map((key, kIndex) => (
                                                <kbd
                                                    key={kIndex}
                                                    className="px-2 py-1 min-w-[24px] text-center text-xs font-semibold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-[#2A2A2A] border border-gray-200 dark:border-[#333] rounded-md shadow-sm"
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
                <div className="px-6 py-3 bg-gray-50 dark:bg-[#252526] border-t border-gray-100 dark:border-[#2A2A2A] text-xs text-center text-gray-400">
                    Press <kbd className="font-sans px-1 bg-white dark:bg-[#333] border border-gray-200 dark:border-black rounded">Esc</kbd> to close
                </div>
            </div>
        </div>
    )
}

export default KeyboardShortcutsModal
