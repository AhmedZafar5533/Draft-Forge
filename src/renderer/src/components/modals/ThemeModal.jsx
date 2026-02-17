import React from 'react'
import { Palette, Check, X } from 'lucide-react'
import { useStore } from '../../store/store'

const DARK_THEMES = ['midnight', 'zenith']

const THEMES = [
    {
        id: 'paper',
        name: 'Paper',
        description: 'Warm cream',
        colors: {
            bg: '#F9F5EB',
            surface: '#F2EEE2',
            accent: '#D4A373',
            text: '#4A4A4A'
        }
    },
    {
        id: 'midnight',
        name: 'Midnight',
        description: 'Deep void',
        colors: {
            bg: '#121212',
            surface: '#1E1E1E',
            accent: '#BB86FC',
            text: '#E0E0E0'
        }
    },
    {
        id: 'sage',
        name: 'Sage',
        description: 'Mist/Nature',
        colors: {
            bg: '#F1F5F2',
            surface: '#E6EBE7',
            accent: '#7A9E88',
            text: '#2C3E33'
        }
    },
    {
        id: 'nordic',
        name: 'Nordic',
        description: 'Ice blue',
        colors: {
            bg: '#F0F4F8',
            surface: '#E1E8F0',
            accent: '#62B0E8',
            text: '#334E68'
        }
    },
    {
        id: 'sakura',
        name: 'Sakura',
        description: 'Blush pink',
        colors: {
            bg: '#FFF5F5',
            surface: '#FAEEEE',
            accent: '#E5989B',
            text: '#5E4B56'
        }
    },
    {
        id: 'carbon',
        name: 'Carbon',
        description: 'Mono gray',
        colors: {
            bg: '#F5F5F5',
            surface: '#EEEEEE',
            accent: '#9E9E9E',
            text: '#1A1A1A'
        }
    },
    {
        id: 'zenith',
        name: 'Zenith',
        description: 'Warm charcoal',
        colors: {
            bg: '#1a1a1a',
            surface: '#242424',
            accent: '#f59e0b',
            text: '#e8e6e3'
        }
    }
]

const ThemeModal = () => {
    const isOpen = useStore((s) => s.isThemeModalOpen)
    const closeModal = useStore((s) => s.closeThemeModal)
    const theme = useStore((s) => s.theme)
    const setTheme = useStore((s) => s.setTheme)

    if (!isOpen) return null

    const handleSelect = (themeId) => {
        setTheme(themeId)
    }

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
            onClick={closeModal}
        >
            <div
                className="w-[520px] max-w-[92vw] rounded-2xl shadow-2xl flex flex-col overflow-hidden border transition-colors"
                style={{
                    background: 'var(--modal-bg)',
                    borderColor: 'var(--modal-border)',
                    color: 'var(--modal-text)'
                }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div
                    className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0 bg-transparent"
                    style={{ borderColor: 'var(--modal-border)' }}
                >
                    <div className="flex items-center gap-3">
                        <Palette size={20} style={{ color: 'var(--modal-text)' }} />
                        <div>
                            <h2 className="text-lg font-bold" style={{ color: 'var(--modal-text)' }}>Appearance</h2>
                            <p className="text-xs opacity-70" style={{ color: 'var(--modal-text)' }}>Choose your writing aesthetic</p>
                        </div>
                    </div>
                    <button
                        onClick={closeModal}
                        className="p-2 rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                        style={{ color: 'var(--modal-text-dim)' }}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Theme Grid */}
                <div className="px-5 py-5">
                    {/* Dark Themes */}
                    <div className="mb-4">
                        <div className="text-[11px] font-semibold uppercase tracking-wider mb-2.5" style={{ color: 'var(--modal-text-dim)' }}>
                            Dark
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            {THEMES.filter((t) => DARK_THEMES.includes(t.id)).map((t) => (
                                <ThemeCard key={t.id} theme={t} isActive={theme === t.id} onSelect={handleSelect} />
                            ))}
                        </div>
                    </div>

                    {/* Light Themes */}
                    <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider mb-2.5" style={{ color: 'var(--modal-text-dim)' }}>
                            Light
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                            {THEMES.filter((t) => !DARK_THEMES.includes(t.id)).map((t) => (
                                <ThemeCard key={t.id} theme={t} isActive={theme === t.id} onSelect={handleSelect} />
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

const ThemeCard = ({ theme: t, isActive, onSelect }) => {
    return (
        <button
            onClick={() => onSelect(t.id)}
            className={`group relative p-0.5 rounded-xl transition-all duration-200 ${isActive
                ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-[#0d1117]'
                : 'hover:scale-[1.03]'
                }`}
            style={isActive ? { ringOffsetColor: 'var(--modal-bg)' } : {}}
        >
            {/* Mini preview */}
            <div
                className="rounded-[10px] overflow-hidden border"
                style={{ borderColor: isActive ? 'transparent' : 'var(--modal-border)' }}
            >
                {/* Preview window */}
                <div className="h-[72px] relative" style={{ background: t.colors.bg }}>
                    {/* Titlebar */}
                    <div
                        className="h-4 flex items-center px-2 gap-1"
                        style={{ background: DARK_THEMES.includes(t.id) ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.06)' }}
                    >
                        <div className="w-1.5 h-1.5 rounded-full bg-red-400/80" />
                        <div className="w-1.5 h-1.5 rounded-full bg-yellow-400/80" />
                        <div className="w-1.5 h-1.5 rounded-full bg-green-400/80" />
                    </div>
                    {/* Content area */}
                    <div className="flex h-[56px]">
                        {/* Sidebar */}
                        <div className="w-[30%] p-1.5" style={{ background: t.colors.surface }}>
                            <div className="h-1.5 rounded-full w-3/4 mb-1" style={{ background: t.colors.accent, opacity: 0.6 }} />
                            <div className="h-1 rounded-full w-full mb-0.5" style={{ background: t.colors.text, opacity: 0.1 }} />
                            <div className="h-1 rounded-full w-4/5 mb-0.5" style={{ background: t.colors.text, opacity: 0.08 }} />
                            <div className="h-1 rounded-full w-3/5" style={{ background: t.colors.text, opacity: 0.06 }} />
                        </div>
                        {/* Editor */}
                        <div className="flex-1 p-2" style={{ background: t.colors.bg }}>
                            <div className="h-1 rounded-full w-3/4 mb-1" style={{ background: t.colors.text, opacity: 0.15 }} />
                            <div className="h-1 rounded-full w-full mb-1" style={{ background: t.colors.text, opacity: 0.1 }} />
                            <div className="h-1 rounded-full w-2/3 mb-1" style={{ background: t.colors.text, opacity: 0.1 }} />
                            <div className="h-1 rounded-full w-5/6" style={{ background: t.colors.text, opacity: 0.08 }} />
                        </div>
                    </div>
                </div>

                {/* Label */}
                <div
                    className="px-2.5 py-2 flex items-center justify-between"
                    style={{ background: t.colors.surface }}
                >
                    <div>
                        <div className="text-xs font-semibold" style={{ color: t.colors.text }}>{t.name}</div>
                        <div className="text-[10px]" style={{ color: DARK_THEMES.includes(t.id) ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }}>
                            {t.description}
                        </div>
                    </div>
                    {isActive && (
                        <div className="w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0">
                            <Check size={12} className="text-white" strokeWidth={3} />
                        </div>
                    )}
                </div>
            </div>
        </button>
    )
}

export default ThemeModal
