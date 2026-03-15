import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import {
    X,
    TrendingUp,
    Calendar,
    Flame,
    Trophy,
    BarChart3,
    Clock,
    FileText,
    ArrowUpRight,
    Minus,
    Trash
} from 'lucide-react'
import { useStore } from '../../store/store'
import ConfirmationModal from '../ui/ConfirmationModal'

/* ─── Constants ────────────────────────────────────────────────── */
const PERIODS = [
    { id: 'week', label: '7 Days', short: '7D' },
    { id: 'month', label: '30 Days', short: '30D' },
    { id: 'quarter', label: '90 Days', short: '90D' },
    { id: 'all', label: 'All Time', short: 'All' }
]

/* ─── Utilities ────────────────────────────────────────────────── */
function getLocalDayKey(date) {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

function getDateRange(period) {
    const today = new Date()
    today.setHours(23, 59, 59, 999)
    const start = new Date(today)
    switch (period) {
        case 'week': start.setDate(start.getDate() - 6); break
        case 'month': start.setDate(start.getDate() - 29); break
        case 'quarter': start.setDate(start.getDate() - 89); break
        case 'all': start.setFullYear(2020); break
    }
    start.setHours(0, 0, 0, 0)
    return { start, end: today }
}

function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00')
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatDateShort(dateStr) {
    const d = new Date(dateStr + 'T00:00:00')
    const day = d.getDate()
    const month = d.toLocaleDateString('en-US', { month: 'short' })
    return `${month} ${day}`
}

function formatNumber(n) {
    if (n >= 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
    return n.toLocaleString()
}

/* ─── Summary Card ─────────────────────────────────────────────── */
function SummaryCard({ icon: Icon, label, value, sublabel, color = 'blue' }) {
    const palettes = {
        blue: {
            dot: 'bg-blue-400 dark:bg-blue-500',
            iconBg: 'bg-blue-50 dark:bg-blue-900/20',
            iconColor: 'text-blue-500 dark:text-blue-400',
            valueColor: 'text-blue-600 dark:text-blue-400'
        },
        violet: {
            dot: 'bg-violet-400 dark:bg-violet-500',
            iconBg: 'bg-violet-50 dark:bg-violet-900/20',
            iconColor: 'text-violet-500 dark:text-violet-400',
            valueColor: 'text-violet-600 dark:text-violet-400'
        },
        amber: {
            dot: 'bg-amber-400 dark:bg-amber-500',
            iconBg: 'bg-amber-50 dark:bg-amber-900/20',
            iconColor: 'text-amber-500 dark:text-amber-400',
            valueColor: 'text-amber-600 dark:text-amber-400'
        },
        emerald: {
            dot: 'bg-emerald-400 dark:bg-emerald-500',
            iconBg: 'bg-emerald-50 dark:bg-emerald-900/20',
            iconColor: 'text-emerald-500 dark:text-emerald-400',
            valueColor: 'text-emerald-600 dark:text-emerald-400'
        }
    }
    const c = palettes[color] || palettes.blue

    return (
        <div
            className="
        relative rounded-lg p-3 border
        transition-all duration-200
        hover:shadow-sm
        group/card
        min-w-0
      "
            style={{
                background: 'var(--color-notion-surface)',
                borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
            }}
        >
            {/* Top accent */}
            <div className={`absolute top-0 left-0 right-0 h-[2px] rounded-t-lg ${c.dot} opacity-40 group-hover/card:opacity-70 transition-opacity duration-200`} />

            <div className="flex items-center gap-1.5 mb-2">
                <div className={`w-[18px] h-[18px] rounded-md flex items-center justify-center flex-shrink-0 ${c.iconBg}`}>
                    <Icon size={10} strokeWidth={2.5} className={c.iconColor} />
                </div>
                <span
                    className="text-[10px] font-semibold uppercase tracking-[0.06em] truncate"
                    style={{ color: 'var(--color-notion-text-dim)', opacity: 0.55 }}
                >
                    {label}
                </span>
            </div>

            <div className={`text-lg font-bold tabular-nums leading-none truncate ${c.valueColor}`}>
                {value}
            </div>

            {sublabel && (
                <div
                    className="text-[10px] mt-1 leading-tight truncate"
                    style={{ color: 'var(--color-notion-text-dim)', opacity: 0.45 }}
                >
                    {sublabel}
                </div>
            )}
        </div>
    )
}

/* ─── Tooltip (portal-based to prevent clipping) ───────────────── */
function BarTooltip({ barRef, day, isToday, visible }) {
    const [pos, setPos] = useState(null)

    useEffect(() => {
        if (!visible || !barRef.current) {
            setPos(null)
            return
        }
        const rect = barRef.current.getBoundingClientRect()
        setPos({
            x: rect.left + rect.width / 2,
            y: rect.top - 8
        })
    }, [visible, barRef])

    if (!visible || !pos) return null

    return ReactDOM.createPortal(
        <div
            className="
        fixed z-[200]
        px-2.5 py-1.5 rounded-lg
        text-[11px]
        whitespace-nowrap
        pointer-events-none
        shadow-lg shadow-black/10 dark:shadow-black/30
        border
      "
            style={{
                left: pos.x,
                top: pos.y,
                transform: 'translate(-50%, -100%)',
                background: 'var(--color-notion-bg)',
                borderColor: 'var(--color-notion-border)',
                color: 'var(--color-notion-text)',
                animation: 'tooltipIn 100ms ease-out'
            }}
        >
            <div className="font-semibold tabular-nums">
                {day.words.toLocaleString()} words
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--color-notion-text-dim)' }}>
                {formatDate(day.date)}
                {isToday && (
                    <span className="ml-1 text-blue-500 dark:text-blue-400 font-semibold">· Today</span>
                )}
            </div>
        </div>,
        document.body
    )
}

/* ─── Single Bar ───────────────────────────────────────────────── */
function ChartBar({ day, maxWords, isToday }) {
    const [hovered, setHovered] = useState(false)
    const barRef = useRef(null)

    const pct = maxWords > 0 ? (day.words / maxWords) * 100 : 0
    const hasData = day.words > 0

    return (
        <div
            ref={barRef}
            className="flex-1 flex flex-col items-center justify-end h-full relative"
            style={{ minWidth: 0 }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            {/* Inline tooltip (non-portal fallback — stays inside padded chart area) */}
            {hovered && (
                <div
                    className="
            absolute bottom-full mb-1.5
            px-2 py-1.5 rounded-lg
            text-[11px] z-30
            whitespace-nowrap
            pointer-events-none
            shadow-lg shadow-black/8 dark:shadow-black/25
            border
          "
                    style={{
                        background: 'var(--color-notion-bg)',
                        borderColor: 'var(--color-notion-border)',
                        color: 'var(--color-notion-text)',
                        animation: 'tooltipIn 80ms ease-out',
                        left: '50%',
                        transform: 'translateX(-50%)'
                    }}
                >
                    <div className="font-semibold tabular-nums">
                        {day.words.toLocaleString()} words
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--color-notion-text-dim)' }}>
                        {formatDate(day.date)}
                        {isToday && (
                            <span className="ml-1 text-blue-500 dark:text-blue-400 font-semibold">· Today</span>
                        )}
                    </div>
                </div>
            )}

            {/* Bar */}
            <div
                className={`
          w-full rounded-t-[3px] cursor-pointer
          transition-all duration-200 ease-out
          ${isToday
                        ? 'bg-blue-500 dark:bg-blue-400'
                        : hasData
                            ? hovered
                                ? 'bg-blue-500/80 dark:bg-blue-400/70'
                                : 'bg-blue-400/40 dark:bg-blue-500/30'
                            : hovered
                                ? 'bg-stone-200/80 dark:bg-stone-700/50'
                                : 'bg-stone-100/80 dark:bg-stone-800/30'
                    }
        `}
                style={{
                    height: `${Math.max(pct, hasData ? 3 : 0.8)}%`,
                    minHeight: hasData ? 4 : 2
                }}
            />
        </div>
    )
}

/* ─── Bar Chart ────────────────────────────────────────────────── */
function BarChart({ chartData, maxWords, labelInterval }) {
    const todayKey = getLocalDayKey(new Date())

    return (
        <div
            className="rounded-lg border"
            style={{
                background: 'var(--color-notion-surface)',
                borderColor: 'color-mix(in srgb, var(--color-notion-border) 60%, transparent)'
            }}
        >
            {/* Extra top padding so tooltips don't clip against the border */}
            <div className="px-4 pt-12 pb-3">
                {/* Chart area */}
                <div className="flex items-end gap-0" style={{ height: 140 }}>
                    {/* Y-axis */}
                    <div
                        className="flex flex-col justify-between h-full pr-2.5 flex-shrink-0"
                        style={{ width: 36 }}
                    >
                        {[maxWords, Math.round(maxWords / 2), 0].map((v, i) => (
                            <span
                                key={i}
                                className="text-[9px] font-mono text-right tabular-nums leading-none"
                                style={{ color: 'var(--color-notion-text-dim)', opacity: 0.35 }}
                            >
                                {formatNumber(v)}
                            </span>
                        ))}
                    </div>

                    {/* Bars area — overflow visible so tooltips aren't clipped */}
                    <div className="flex-1 flex items-end gap-[1.5px] h-full relative overflow-visible">
                        {/* Grid lines */}
                        <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                            {[0, 1, 2].map(i => (
                                <div
                                    key={i}
                                    className={i < 2 ? 'border-b border-dashed' : ''}
                                    style={{ borderColor: 'color-mix(in srgb, var(--color-notion-text-dim) 8%, transparent)' }}
                                />
                            ))}
                        </div>

                        {chartData.map((day) => (
                            <ChartBar
                                key={day.date}
                                day={day}
                                maxWords={maxWords}
                                isToday={day.date === todayKey}
                            />
                        ))}
                    </div>
                </div>

                {/* X-axis */}
                <div className="flex gap-[1.5px] mt-2" style={{ marginLeft: 38 }}>
                    {chartData.map((day, i) => {
                        const showLabel =
                            i === 0 ||
                            i === chartData.length - 1 ||
                            (i % labelInterval === 0 && i < chartData.length - 2)

                        return (
                            <div
                                key={day.date}
                                className="flex-1 text-center text-[8px] font-mono truncate tabular-nums"
                                style={{
                                    color: 'var(--color-notion-text-dim)',
                                    opacity: showLabel ? 0.4 : 0,
                                    minWidth: 0
                                }}
                            >
                                {formatDateShort(day.date).split(' ')[1]}
                            </div>
                        )
                    })}
                </div>
            </div>
        </div>
    )
}

/* ─── File Activity Pill ───────────────────────────────────────── */
function FilePill({ name, words, isDeleted }) {
    return (
        <div
            className={`
        inline-flex items-center gap-1.5
        pl-2 pr-2.5 py-[5px]
        rounded-md border
        transition-colors duration-150
        min-w-0
        ${isDeleted ? 'bg-red-50/50 dark:bg-red-900/10 border-red-200/60 dark:border-red-900/50' : ''}
      `}
            style={{
                background: isDeleted ? undefined : 'var(--color-notion-surface)',
                borderColor: isDeleted ? undefined : 'color-mix(in srgb, var(--color-notion-border) 50%, transparent)'
            }}
            onMouseEnter={(e) => {
                if (!isDeleted) e.currentTarget.style.background = 'var(--color-notion-hover)'
            }}
            onMouseLeave={(e) => {
                if (!isDeleted) e.currentTarget.style.background = 'var(--color-notion-surface)'
            }}
        >
            <FileText
                size={11}
                strokeWidth={2}
                className={`${isDeleted ? 'text-red-400/70 dark:text-red-500/50' : 'text-stone-300 dark:text-stone-600'} flex-shrink-0`}
            />
            <span
                className="text-[11px] font-medium truncate"
                style={{
                    color: isDeleted ? 'var(--color-notion-red)' : 'var(--color-notion-text)',
                    maxWidth: '120px',
                    opacity: isDeleted ? 0.8 : 1
                }}
            >
                {name}
            </span>
            <span className={`
        text-[10px] font-bold tabular-nums flex-shrink-0
        ${isDeleted ? 'text-red-500/60 dark:text-red-400/50' : 'text-blue-500/70 dark:text-blue-400/70'}
      `}>
                +{words.toLocaleString()}
            </span>
        </div>
    )
}

/* ─── Main Modal ───────────────────────────────────────────────── */
export default function WritingStatsModal({ isOpen, onClose }) {
    const [stats, setStats] = useState(null)
    const [period, setPeriod] = useState('week')
    const [isLoading, setIsLoading] = useState(true)
    const [isClosing, setIsClosing] = useState(false)
    const sessionWordCount = useStore(s => s.sessionWordCount)
    const wordCount = useStore(s => s.wordCount)
    const [confirmClear, setConfirmClear] = useState(false)

    const fetchStats = useCallback(() => {
        setIsLoading(true)
        window.api.stats.get().then(data => {
            setStats(data)
            setIsLoading(false)
        }).catch(() => setIsLoading(false))
    }, [])

    useEffect(() => {
        if (!isOpen) return
        setIsLoading(true)
        setIsClosing(false)
        fetchStats()
    }, [isOpen, fetchStats])

    const handleClearStats = async () => {
        try {
            await window.api.stats.clear()
            setConfirmClear(false)
            fetchStats()
        } catch (e) {
            console.error('Failed to clear stats:', e)
        }
    }

    const handleClose = useCallback(() => {
        setIsClosing(true)
        setTimeout(() => {
            onClose()
            setIsClosing(false)
        }, 150)
    }, [onClose])

    const chartData = useMemo(() => {
        if (!stats?.daily) return []
        const { start, end } = getDateRange(period)
        const days = []
        const current = new Date(start)
        while (current <= end) {
            const key = getLocalDayKey(current)
            const entry = stats.daily[key]
            days.push({
                date: key,
                words: entry?.words || 0,
                sessions: entry?.sessions || 0,
                minutes: entry?.minutes || 0,
                files: entry?.files || {}
            })
            current.setDate(current.getDate() + 1)
        }
        if (period === 'all') {
            const withData = days.filter(d => d.words > 0)
            if (withData.length === 0) return days.slice(-7)
            const firstDataIdx = days.findIndex(d => d.words > 0)
            return days.slice(firstDataIdx)
        }
        return days
    }, [stats, period])

    const items = useStore(s => s.items)

    const activeFiles = useMemo(() => {
        const fileMap = {}
        chartData.forEach(day => {
            if (day.files) {
                Object.entries(day.files).forEach(([id, f]) => {
                    if (!fileMap[id]) {
                        fileMap[id] = { name: f.name, words: 0 }
                    }
                    fileMap[id].words += f.words
                })
            }
        })
        return Object.entries(fileMap)
            .map(([id, data]) => ({
                id,
                name: data.name,
                words: data.words,
                isDeleted: !items[id]
            }))
            .sort((a, b) => b.words - a.words)
    }, [chartData, items])

    const summary = useMemo(() => {
        if (!chartData.length) return { total: 0, avg: 0, streak: 0, best: 0, bestDate: '' }
        const total = chartData.reduce((sum, d) => sum + d.words, 0)
        const daysWithData = chartData.filter(d => d.words > 0).length
        const avg = daysWithData > 0 ? Math.round(total / daysWithData) : 0
        let best = 0
        let bestDate = ''
        chartData.forEach(d => {
            if (d.words > best) {
                best = d.words
                bestDate = d.date
            }
        })
        let streak = 0
        for (let i = chartData.length - 1; i >= 0; i--) {
            if (chartData[i].words > 0) streak++
            else break
        }
        return { total, avg, streak, best, bestDate }
    }, [chartData])

    const maxWords = useMemo(
        () => Math.max(...chartData.map(d => d.words), 1),
        [chartData]
    )

    const labelInterval = useMemo(() => {
        if (chartData.length <= 10) return 1
        if (chartData.length <= 30) return 5
        if (chartData.length <= 90) return 14
        return 30
    }, [chartData])

    useEffect(() => {
        if (!isOpen) return
        const handler = (e) => {
            if (e.key === 'Escape') handleClose()
        }
        document.addEventListener('keydown', handler)
        return () => document.removeEventListener('keydown', handler)
    }, [isOpen, handleClose])

    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
                className={`
          absolute inset-0
          bg-black/25 dark:bg-black/50
          backdrop-blur-[3px]
          transition-opacity duration-200
          ${isClosing ? 'opacity-0' : 'opacity-100'}
        `}
                onClick={handleClose}
                style={{ animation: !isClosing ? 'statsBackdropIn 200ms ease-out' : undefined }}
            />

            {/* Modal */}
            <div
                className={`
          relative w-full max-w-[620px]
          rounded-xl
          shadow-2xl shadow-black/10 dark:shadow-black/30
          border
          flex flex-col
          transition-all duration-200
          ${isClosing
                        ? 'opacity-0 scale-[0.97] translate-y-1'
                        : 'opacity-100 scale-100 translate-y-0'
                    }
        `}
                style={{
                    background: 'var(--color-notion-bg)',
                    borderColor: 'var(--color-notion-border)',
                    animation: !isClosing ? 'statsModalIn 200ms cubic-bezier(0.16, 1, 0.3, 1)' : undefined,
                    maxHeight: 'calc(100vh - 2rem)'
                }}
            >
                {/* ── Header (fixed) ── */}
                <div
                    className="flex items-center justify-between px-5 py-3.5 flex-shrink-0"
                    style={{ borderBottom: '1px solid var(--color-notion-border)' }}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="
              w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0
              bg-blue-50 dark:bg-blue-900/20
            ">
                            <BarChart3 size={14} strokeWidth={2} className="text-blue-500 dark:text-blue-400" />
                        </div>
                        <div className="min-w-0">
                            <h2
                                className="text-[14px] font-semibold leading-tight truncate"
                                style={{ color: 'var(--color-notion-text)' }}
                            >
                                Writing Statistics
                            </h2>
                            <p
                                className="text-[10.5px] mt-0.5 leading-tight truncate"
                                style={{ color: 'var(--color-notion-text-dim)' }}
                            >
                                Your progress at a glance
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                        {/* Session badge */}
                        {sessionWordCount > 0 && (
                            <div className="
                flex items-center gap-1.5
                px-2 py-1 rounded-md
                bg-emerald-50/80 dark:bg-emerald-900/15
                border border-emerald-100/60 dark:border-emerald-800/20
              ">
                                <span className="relative flex h-1.5 w-1.5 flex-shrink-0">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                                </span>
                                <span className="text-[10px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                    +{sessionWordCount.toLocaleString()}
                                </span>
                            </div>
                        )}

                        <button
                            onClick={handleClose}
                            className="
                p-1.5 rounded-md cursor-pointer
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* ── Period Selector (fixed) ── */}
                <div
                    className="px-5 py-2.5 flex items-center gap-3 flex-shrink-0 flex-wrap"
                    style={{ borderBottom: '1px solid var(--color-notion-border)' }}
                >
                    <div className="
            inline-flex items-center gap-0.5
            p-0.5 rounded-lg
            bg-stone-50 dark:bg-stone-800/40
            border border-stone-100/80 dark:border-stone-800/60
            flex-shrink-0
          ">
                        {PERIODS.map(p => {
                            const isActive = period === p.id
                            return (
                                <button
                                    key={p.id}
                                    onClick={() => setPeriod(p.id)}
                                    className={`
                    relative px-2.5 py-1.5 rounded-md
                    text-[11px] font-semibold
                    cursor-pointer
                    transition-all duration-200 ease-out
                    whitespace-nowrap
                    ${isActive
                                            ? 'shadow-sm'
                                            : 'hover:text-stone-600 dark:hover:text-stone-300'
                                        }
                  `}
                                    style={{
                                        background: isActive ? 'var(--color-notion-bg)' : 'transparent',
                                        color: isActive ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)',
                                        ...(isActive ? { boxShadow: '0 1px 3px rgba(0,0,0,0.06)' } : {})
                                    }}
                                >
                                    {p.label}
                                </button>
                            )
                        })}
                    </div>

                    {/* Current doc word count */}
                    <div className="flex items-center gap-1.5 ml-auto flex-shrink-0">
                        <FileText size={11} className="text-stone-300 dark:text-stone-600 flex-shrink-0" />
                        <span
                            className="text-[10.5px] tabular-nums whitespace-nowrap"
                            style={{ color: 'var(--color-notion-text-dim)', opacity: 0.6 }}
                        >
                            <strong style={{ color: 'var(--color-notion-text)', opacity: 1 }}>
                                {wordCount.toLocaleString()}
                            </strong>
                            {' '}in doc
                        </span>
                    </div>
                </div>

                {/* ── Scrollable Content ── */}
                <div
                    className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar"
                    style={{
                        scrollbarWidth: 'thin',
                        scrollbarColor: 'color-mix(in srgb, var(--color-notion-text-dim) 15%, transparent) transparent'
                    }}
                >
                    <div className="px-5 py-4">
                        {isLoading ? (
                            <div className="h-64 flex flex-col items-center justify-center gap-3">
                                <div className="
                  w-10 h-10 rounded-xl
                  flex items-center justify-center
                  bg-blue-50/80 dark:bg-blue-900/15
                  border border-blue-100/60 dark:border-blue-800/20
                ">
                                    <div className="w-4 h-4 border-2 border-blue-400/30 border-t-blue-500 rounded-full animate-spin" />
                                </div>
                                <div className="text-center">
                                    <p className="text-[12px] font-medium" style={{ color: 'var(--color-notion-text-dim)' }}>
                                        Loading statistics
                                    </p>
                                    <p className="text-[10px] mt-0.5" style={{ color: 'var(--color-notion-text-dim)', opacity: 0.5 }}>
                                        Crunching numbers…
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <>
                                {/* ── Summary Cards ── */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
                                    <SummaryCard
                                        icon={TrendingUp}
                                        label="Total"
                                        value={summary.total.toLocaleString()}
                                        color="blue"
                                    />
                                    <SummaryCard
                                        icon={Calendar}
                                        label="Daily Avg"
                                        value={summary.avg.toLocaleString()}
                                        color="violet"
                                    />
                                    <SummaryCard
                                        icon={Flame}
                                        label="Streak"
                                        value={summary.streak}
                                        sublabel={summary.streak === 1 ? 'day' : 'days'}
                                        color="amber"
                                    />
                                    <SummaryCard
                                        icon={Trophy}
                                        label="Best Day"
                                        value={formatNumber(summary.best)}
                                        sublabel={summary.bestDate ? formatDateShort(summary.bestDate) : '—'}
                                        color="emerald"
                                    />
                                </div>

                                {/* ── Chart ── */}
                                <BarChart
                                    chartData={chartData}
                                    maxWords={maxWords}
                                    labelInterval={labelInterval}
                                />

                                {/* ── Files Edited ── */}
                                {activeFiles.length > 0 && (
                                    <div className="mt-4">
                                        <div className="flex items-center gap-2 mb-2.5">
                                            <h3
                                                className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                                                style={{ color: 'var(--color-notion-text-dim)', opacity: 0.55 }}
                                            >
                                                Documents edited
                                            </h3>
                                            <span
                                                className="
                          text-[10px] font-bold tabular-nums
                          px-1.5 py-[1px] rounded-md
                          bg-stone-100 dark:bg-stone-800
                          text-stone-400 dark:text-stone-500
                        "
                                            >
                                                {activeFiles.length}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5">
                                            {activeFiles.map(f => (
                                                <FilePill key={f.id || f.name} name={f.name} words={f.words} isDeleted={f.isDeleted} />
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* ── Footer (fixed) ── */}
                <div
                    className="px-5 py-2 flex items-center justify-between flex-shrink-0"
                    style={{ borderTop: '1px solid var(--color-notion-border)' }}
                >
                    <span
                        className="text-[10px] truncate"
                        style={{ color: 'var(--color-notion-text-dim)', opacity: 0.4 }}
                    >
                        Stats saved automatically
                    </span>
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => setConfirmClear(true)}
                            className="
                    flex items-center gap-1.5
                    px-2.5 py-1 rounded-md
                    text-[10px] font-semibold
                    text-stone-400 hover:text-red-500
                    dark:text-stone-500 dark:hover:text-red-400
                    hover:bg-red-50 dark:hover:bg-red-900/20
                    transition-all duration-150 group
                  "
                        >
                            <Trash size={10} className="opacity-60 group-hover:opacity-100" />
                            Clear All Stats
                        </button>
                        <span
                            className="text-[10px] tabular-nums flex-shrink-0"
                            style={{ color: 'var(--color-notion-text-dim)', opacity: 0.4 }}
                        >
                            {PERIODS.find(p => p.id === period)?.label}
                        </span>
                    </div>

                    <ConfirmationModal
                        isOpen={confirmClear}
                        title="Clear Statistics"
                        message="Are you sure you want to clear all writing statistics for this project? This action cannot be undone."
                        confirmText="Clear Stats"
                        confirmStyle="danger"
                        onConfirm={handleClearStats}
                        onCancel={() => setConfirmClear(false)}
                    />
                </div>
            </div>

            {/* Animations */}
            <style>{`
        @keyframes statsBackdropIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes statsModalIn {
          from {
            opacity: 0;
            transform: scale(0.97) translateY(6px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        @keyframes tooltipIn {
          from {
            opacity: 0;
            transform: translateX(-50%) translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
        }
      `}</style>
        </div>
    )
}