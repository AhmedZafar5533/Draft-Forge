import PropTypes from 'prop-types'
import { memo } from 'react'
import {
  AlertCircle,
  Info,
  SpellCheck,
  ChevronRight,
  ArrowRight,
  Loader2,
  Plus,
  Slash
} from 'lucide-react'

import { getIssueKey, getErrorKey, MAX_SUGGESTIONS } from '../../utils/proofreading'

const THEMES = {
  grammar: {
    icon: AlertCircle,
    label: 'Grammar',
    color: 'text-amber-600 dark:text-amber-400',
    mark: 'bg-amber-100/60 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200'
  },
  style: {
    icon: Info,
    label: 'Style',
    color: 'text-blue-600 dark:text-blue-400',
    mark: 'bg-blue-100/60 dark:bg-blue-900/20 text-blue-800 dark:text-blue-200'
  },
  spelling: {
    icon: SpellCheck,
    label: 'Spelling',
    color: 'text-red-600 dark:text-red-400',
    mark: 'bg-red-100/60 dark:bg-red-900/20 text-red-800 dark:text-red-200'
  }
}
const actionClass =
  'flex items-center gap-2 rounded-md px-2.5 py-2 text-[11.5px] text-left cursor-pointer hover:bg-[var(--color-notion-hover)] focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-1'

// A real disclosure button keeps nested suggestion and ignore buttons accessible.
const ProofreadingCard = memo(function ProofreadingCard({
  style,
  ariaAttributes,
  type,
  title,
  actual,
  context,
  selected,
  onSelect,
  suggestions = [],
  loading = false,
  onApply,
  onIgnoreOnce,
  onIgnoreAll,
  onAddToDictionary,
  stale = false
}) {
  const config = THEMES[type] || THEMES.grammar
  const Icon = config.icon
  return (
    <div {...ariaAttributes} style={style} className="px-3 py-1">
      <article
        className={`relative rounded-lg border overflow-hidden group/card ${selected ? 'ring-1 ring-blue-400/40' : ''}`}
        style={{
          background: 'var(--color-notion-surface)',
          borderColor: 'var(--color-notion-border)'
        }}
      >
        <button
          type="button"
          disabled={stale}
          aria-expanded={selected}
          onClick={onSelect}
          className="w-full flex items-start gap-2.5 pl-4 pr-3 py-3 text-left cursor-pointer hover:bg-[var(--color-notion-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50"
        >
          <Icon size={15} className={`shrink-0 mt-0.5 ${config.color}`} />
          <span className="flex-1 min-w-0">
            <span
              className="block text-[13px] font-semibold leading-snug"
              style={{ color: 'var(--color-notion-text)' }}
            >
              {stale ? 'Text changed — checking again…' : title}
            </span>
            <span
              className="block mt-1.5 text-[11.5px] leading-relaxed break-words whitespace-pre-wrap"
              style={{ color: 'var(--color-notion-text-dim)' }}
            >
              {context?.before}
              <mark className={`rounded px-1 font-semibold ${config.mark}`}>{actual}</mark>
              {context?.after}
            </span>
          </span>
          <ChevronRight
            size={13}
            className={`shrink-0 mt-1 transition-transform ${selected ? 'rotate-90' : ''}`}
            style={{ color: 'var(--color-notion-text-dim)' }}
          />
        </button>
        {selected && !stale && (
          <div
            className="mx-3 ml-4 border-t py-2.5 space-y-2"
            style={{ borderColor: 'var(--color-notion-border)' }}
          >
            <div
              className="text-[10px] uppercase tracking-wider font-semibold"
              style={{ color: 'var(--color-notion-text-dim)' }}
            >
              Suggestions
            </div>
            {loading ? (
              <div
                role="status"
                className="flex items-center gap-2 text-xs py-2"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <Loader2 size={12} className="animate-spin" />
                Finding suggestions…
              </div>
            ) : suggestions.length ? (
              <div className="space-y-1">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => onApply(suggestion)}
                    className={`${actionClass} w-full border text-[12.5px] font-medium`}
                    style={{
                      color: 'var(--color-notion-text)',
                      borderColor: 'var(--color-notion-border)'
                    }}
                  >
                    <ArrowRight size={12} className="shrink-0 text-emerald-500" />
                    <span className="break-words whitespace-pre-wrap min-w-0">
                      {suggestion || 'Remove'}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs py-1" style={{ color: 'var(--color-notion-text-dim)' }}>
                No replacement available. Review this passage in context.
              </p>
            )}
            {onAddToDictionary && (
              <button
                type="button"
                onClick={onAddToDictionary}
                className={`${actionClass} w-full`}
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <Plus size={12} className="shrink-0" />
                <span className="break-words min-w-0">Add “{actual}” to dictionary</span>
              </button>
            )}
            <div
              className="flex flex-wrap items-center gap-1"
              style={{ color: 'var(--color-notion-text-dim)' }}
            >
              <span className={`text-[10px] font-semibold uppercase mr-auto ${config.color}`}>
                {config.label}
              </span>
              {onIgnoreOnce && (
                <button type="button" onClick={onIgnoreOnce} className={actionClass}>
                  <Slash size={11} />
                  Ignore once
                </button>
              )}
              {onIgnoreAll && (
                <button type="button" onClick={onIgnoreAll} className={actionClass}>
                  <Slash size={11} />
                  Ignore all
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    </div>
  )
})
ProofreadingCard.propTypes = {
  style: PropTypes.object,
  ariaAttributes: PropTypes.object,
  type: PropTypes.string,
  title: PropTypes.string,
  actual: PropTypes.string,
  context: PropTypes.object,
  selected: PropTypes.bool,
  stale: PropTypes.bool,
  loading: PropTypes.bool,
  suggestions: PropTypes.array,
  onSelect: PropTypes.func,
  onApply: PropTypes.func,
  onIgnoreOnce: PropTypes.func,
  onIgnoreAll: PropTypes.func,
  onAddToDictionary: PropTypes.func
}
export const GrammarRow = memo(function GrammarRow({
  index,
  style,
  ariaAttributes,
  issues,
  selectedKey,
  onItemClick,
  fullTextLength,
  onApplySuggestion,
  onIgnoreOnce,
  onIgnoreAll
}) {
  const issue = issues[index]
  if (!issue) return null
  return (
    <ProofreadingCard
      style={style}
      ariaAttributes={ariaAttributes}
      type={issue.type}
      title={issue.message}
      actual={issue.actual}
      context={issue.context}
      selected={selectedKey === getIssueKey(issue)}
      stale={issue.end > fullTextLength}
      onSelect={() => onItemClick(issue, index)}
      suggestions={issue.expected}
      onApply={(suggestion) => onApplySuggestion(issue, suggestion)}
      onIgnoreOnce={onIgnoreOnce && (() => onIgnoreOnce(issue))}
      onIgnoreAll={onIgnoreAll && (() => onIgnoreAll(issue))}
    />
  )
})
GrammarRow.propTypes = {
  index: PropTypes.number,
  style: PropTypes.object,
  ariaAttributes: PropTypes.object,
  issues: PropTypes.array,
  selectedKey: PropTypes.string,
  onItemClick: PropTypes.func,
  fullTextLength: PropTypes.number,
  onApplySuggestion: PropTypes.func,
  onIgnoreOnce: PropTypes.func,
  onIgnoreAll: PropTypes.func
}
export const SpellRow = memo(function SpellRow({
  index,
  style,
  ariaAttributes,
  errors,
  selectedKey,
  suggestions,
  loadingSuggestions,
  onItemClick,
  onSuggestionClick,
  onAddToDictionary,
  onIgnoreOnce,
  onIgnoreAll,
  fullTextLength
}) {
  const error = errors[index]
  if (!error) return null
  return (
    <ProofreadingCard
      style={style}
      ariaAttributes={ariaAttributes}
      type="spelling"
      title="Possible spelling mistake"
      actual={error.word}
      context={error.context}
      selected={selectedKey === getErrorKey(error)}
      stale={error.globalEnd > fullTextLength}
      onSelect={() => onItemClick(error)}
      suggestions={suggestions.slice(0, MAX_SUGGESTIONS)}
      loading={loadingSuggestions}
      onApply={(suggestion) => onSuggestionClick(error, suggestion)}
      onAddToDictionary={() => onAddToDictionary(error.word)}
      onIgnoreOnce={onIgnoreOnce && (() => onIgnoreOnce(error))}
      onIgnoreAll={onIgnoreAll && (() => onIgnoreAll(error.word))}
    />
  )
})
SpellRow.propTypes = {
  index: PropTypes.number,
  style: PropTypes.object,
  ariaAttributes: PropTypes.object,
  errors: PropTypes.array,
  selectedKey: PropTypes.string,
  suggestions: PropTypes.array,
  loadingSuggestions: PropTypes.bool,
  onItemClick: PropTypes.func,
  onSuggestionClick: PropTypes.func,
  onAddToDictionary: PropTypes.func,
  onIgnoreOnce: PropTypes.func,
  onIgnoreAll: PropTypes.func,
  fullTextLength: PropTypes.number
}
