import PropTypes from 'prop-types'
import { useEffect, useState, useMemo } from 'react'
import { Clock, Play, X, FileText } from 'lucide-react'
import nlp from 'compromise'
import { useStore } from '../store/store'

export default function ReentryCard({ sessionData, onResume, onDismiss }) {
  const [now, setNow] = useState(() => Date.now())

  const items = useStore((state) => state.items)
  const docName = useMemo(() => {
    if (!items || !sessionData?.docId) return 'Unknown Document'
    const item = items[sessionData.docId]
    return item ? item.name : 'Unknown Document'
  }, [items, sessionData])

  const summaryLine = useMemo(() => {
    // Generate summary from last paragraph
    if (sessionData?.lastParagraphText) {
      const doc = nlp(sessionData.lastParagraphText)
      const clauses = doc.clauses().out('array')

      if (clauses && clauses.length > 0) {
        // Find the main active clause or fallback to the first clause
        const mainClause = clauses[clauses.length - 1] // Often the concluding thought
        return mainClause
      } else {
        // Fallback to first few words
        const words = sessionData.lastParagraphText.split(' ').slice(0, 10).join(' ')
        return words + '...'
      }
    }
    return ''
  }, [sessionData])

  const timeAgo = useMemo(() => {
    // Calculate time ago
    const calculateTimeAgo = () => {
      if (!sessionData?.timestamp) return ''

      const seconds = Math.max(0, Math.floor((now - new Date(sessionData.timestamp)) / 1000))

      let interval = seconds / 31536000
      if (interval > 1) return Math.floor(interval) + ' years ago'
      interval = seconds / 2592000
      if (interval > 1) return Math.floor(interval) + ' months ago'
      interval = seconds / 86400
      if (interval > 1) return Math.floor(interval) + ' days ago'
      interval = seconds / 3600
      if (interval > 1) return Math.floor(interval) + ' hours ago'
      interval = seconds / 60
      if (interval > 1) return Math.floor(interval) + ' minutes ago'
      return Math.floor(seconds) + ' seconds ago'
    }

    return calculateTimeAgo()
  }, [sessionData, now])

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    // Auto-dismiss after 30 seconds
    const timeout = setTimeout(() => {
      onDismiss()
    }, 30000)
    return () => clearTimeout(timeout)
  }, [onDismiss])

  // Extract last 2 sentences
  const lastSentences = useMemo(() => {
    if (!sessionData?.lastParagraphText) return 'No text recorded in the last session.'
    const sentences = sessionData.lastParagraphText.split(/(?<=[.!?])\s+/)
    return sentences.slice(-2).join(' ') || sessionData.lastParagraphText
  }, [sessionData])

  return (
    <div className="absolute top-4 right-4 z-50 w-80 bg-white/80 dark:bg-stone-900/80 backdrop-blur-xl border border-stone-200/50 dark:border-white/10 rounded-2xl shadow-2xl p-4 transform transition-all animate-in fade-in slide-in-from-top-4 duration-500">
      <button
        onClick={onDismiss}
        className="absolute top-3 right-3 p-1.5 text-stone-400 hover:text-stone-600 dark:text-stone-500 dark:hover:text-stone-300 rounded-full hover:bg-stone-100 dark:hover:bg-white/5 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex items-center gap-2 mb-3 text-stone-500 dark:text-stone-400 text-xs font-medium uppercase tracking-wider">
        <Clock className="w-3.5 h-3.5" />
        <span>Last Session • {timeAgo}</span>
      </div>

      <div className="mb-4">
        <div className="flex items-center gap-1.5 mb-1.5 text-stone-800 dark:text-stone-200 font-medium text-sm">
          <FileText className="w-4 h-4 text-emerald-500" />
          <span className="truncate">{docName}</span>
        </div>

        <p className="text-stone-600 dark:text-stone-300 text-sm italic font-serif leading-relaxed line-clamp-3 mb-2 border-l-2 border-stone-200 dark:border-stone-700 pl-3">
          &quot;{lastSentences}&quot;
        </p>

        {summaryLine && (
          <div className="bg-stone-50 dark:bg-black/20 rounded-lg p-2 mt-2">
            <p className="text-xs text-stone-500 dark:text-stone-400 font-medium">Auto-Summary:</p>
            <p className="text-sm text-stone-700 dark:text-stone-300 capitalize-first">
              {summaryLine}
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mt-4">
        <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-full">
          +{sessionData.sessionWordCount || 0} words written
        </div>

        <button
          onClick={() => {
            onResume()
            onDismiss()
          }}
          className="flex items-center gap-1.5 bg-stone-900 dark:bg-white text-white dark:text-stone-900 px-3.5 py-1.5 rounded-full text-sm font-medium hover:bg-stone-800 dark:hover:bg-stone-100 transition-colors shadow-sm"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Resume
        </button>
      </div>
    </div>
  )
}
ReentryCard.propTypes = {
  onDismiss: PropTypes.func,
  onResume: PropTypes.func,
  sessionData: PropTypes.object
}
