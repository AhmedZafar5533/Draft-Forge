import PropTypes from 'prop-types'
import { useEffect, useRef } from 'react'
import { BookOpen, Plus, Pencil, Trash2, AlertTriangle, X, ChevronRight } from 'lucide-react'
import { useAIStore } from '../../store/aiStore'

/**
 * BibleDiffModal
 * Shown when the router detects a high-confidence commit intent.
 * Displays a structured diff of what would change in the story bible.
 */
const displayValue = (value) =>
  typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '')

const BibleDiffModal = ({ sessionId }) => {
  const { pendingBibleDiff, confirmBiblePatch, dismissBibleDiff } = useAIStore()
  const confirmBtnRef = useRef(null)

  useEffect(() => {
    if (pendingBibleDiff) {
      setTimeout(() => confirmBtnRef.current?.focus(), 100)
    }
  }, [pendingBibleDiff])

  // Close on Escape
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') dismissBibleDiff()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [dismissBibleDiff])

  if (!pendingBibleDiff) return null

  const { extractedIdea, diff } = pendingBibleDiff
  const hasContent =
    diff.adding?.length ||
    diff.modifying?.length ||
    diff.removing?.length ||
    diff.consequences?.length

  return (
    <>
      <style>{`
        @keyframes bibleModalIn {
          from { opacity: 0; transform: translateY(16px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        .bible-modal-enter { animation: bibleModalIn 0.22s cubic-bezier(0.34,1.26,0.64,1) both; }
      `}</style>

      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/40 backdrop-blur-[3px]"
        onClick={dismissBibleDiff}
      >
        {/* Modal card */}
        <div
          className="bible-modal-enter w-full max-w-md bg-[var(--surface-1)] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--border)] bg-[var(--surface-2)]">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center text-amber-500 shrink-0">
              <BookOpen size={15} strokeWidth={2} />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text)]">Update Story Bible?</h3>
              {extractedIdea && (
                <p className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                  &quot;{extractedIdea}&quot;
                </p>
              )}
            </div>
            <button
              onClick={dismissBibleDiff}
              className="text-[var(--muted)] hover:text-[var(--text)] p-1 rounded-md hover:bg-[var(--surface-3)] transition-colors shrink-0"
            >
              <X size={14} />
            </button>
          </div>

          {/* Diff body */}
          <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
            {!hasContent && (
              <p className="text-xs text-[var(--muted)] text-center py-4">
                No direct bible changes identified for this idea.
              </p>
            )}

            {/* ADDING */}
            {diff.adding?.length > 0 && (
              <DiffSection
                icon={<Plus size={12} />}
                label="ADDING"
                labelColor="text-emerald-600 dark:text-emerald-400"
                bgColor="bg-emerald-50 dark:bg-emerald-950/20"
                borderColor="border-emerald-200 dark:border-emerald-800/40"
                items={diff.adding.map((item) =>
                  typeof item === 'object'
                    ? `${item.field?.split('.').pop() || 'item'}: ${displayValue(item.value)}`
                    : String(item)
                )}
                prefix="+"
                itemColor="text-emerald-700 dark:text-emerald-300"
              />
            )}

            {/* MODIFYING */}
            {diff.modifying?.length > 0 && (
              <DiffSection
                icon={<Pencil size={12} />}
                label="MODIFYING"
                labelColor="text-blue-600 dark:text-blue-400"
                bgColor="bg-blue-50 dark:bg-blue-950/20"
                borderColor="border-blue-200 dark:border-blue-800/40"
                items={diff.modifying.map((m) =>
                  typeof m === 'object'
                    ? `${m.field?.split('.').pop() || 'field'}: "${displayValue(m.previous ?? m.from)}" → "${displayValue(m.updated ?? m.to)}"`
                    : String(m)
                )}
                prefix="~"
                itemColor="text-blue-700 dark:text-blue-300"
              />
            )}

            {/* REMOVING */}
            {diff.removing?.length > 0 && (
              <DiffSection
                icon={<Trash2 size={12} />}
                label="REMOVING"
                labelColor="text-red-600 dark:text-red-400"
                bgColor="bg-red-50 dark:bg-red-950/20"
                borderColor="border-red-200 dark:border-red-800/40"
                items={diff.removing.map((item) =>
                  typeof item === 'object'
                    ? `${item.field?.split('.').pop() || 'item'}${item.reason ? ` (${item.reason})` : ''}`
                    : String(item)
                )}
                prefix="−"
                itemColor="text-red-700 dark:text-red-300"
              />
            )}

            {/* CONSEQUENCES */}
            {diff.consequences?.length > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-950/20 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle size={11} className="text-amber-500 shrink-0" />
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                    Flagged Consequences
                  </span>
                </div>
                {diff.consequences.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 text-[12px] text-amber-700 dark:text-amber-300"
                  >
                    <ChevronRight size={11} className="shrink-0 mt-0.5 opacity-60" />
                    <span>{typeof item === 'object' ? item.description : String(item)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2.5 px-5 py-4 border-t border-[var(--border)] bg-[var(--surface-2)]">
            <button
              onClick={dismissBibleDiff}
              className="flex-1 px-3 py-2 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-3)] transition-colors"
            >
              Keep Brainstorming
            </button>
            <button
              ref={confirmBtnRef}
              onClick={() => confirmBiblePatch(sessionId)}
              className="flex-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors shadow-sm active:scale-[0.98]"
            >
              Confirm & Update
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
BibleDiffModal.propTypes = {
  sessionId: PropTypes.oneOfType([PropTypes.string, PropTypes.number])
}

// ── DiffSection subcomponent ──────────────────────────────────────────────────
const DiffSection = ({
  icon,
  label,
  labelColor,
  bgColor,
  borderColor,
  items,
  prefix,
  itemColor
}) => (
  <div className={`rounded-xl border ${borderColor} ${bgColor} p-3.5 space-y-2`}>
    <div className="flex items-center gap-1.5">
      <span className={`${labelColor} shrink-0`}>{icon}</span>
      <span className={`text-[10px] font-semibold uppercase tracking-widest ${labelColor}`}>
        {label}
      </span>
    </div>
    {items.map((item, i) => (
      <div key={i} className={`flex items-start gap-2 text-[12px] ${itemColor}`}>
        <span className="shrink-0 font-mono font-bold opacity-70 mt-0.5">{prefix}</span>
        <span>{item}</span>
      </div>
    ))}
  </div>
)
DiffSection.propTypes = {
  bgColor: PropTypes.string,
  borderColor: PropTypes.string,
  icon: PropTypes.elementType,
  itemColor: PropTypes.string,
  items: PropTypes.array,
  label: PropTypes.node,
  labelColor: PropTypes.string,
  prefix: PropTypes.string
}

export default BibleDiffModal
