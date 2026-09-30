import PropTypes from 'prop-types'

import { BookOpen, Plus, Pencil, Trash2, AlertTriangle, CheckCircle } from 'lucide-react'

/**
 * BibleUpdateSummary
 * Rendered inline in the chat thread as a special system message
 * after the user confirms a bible patch. Shows a clean, formatted
 * diff view — not raw JSON.
 *
 * Used by StreamingBubble when msg.type === 'bible_update'.
 */
const BibleUpdateSummary = ({ patch, extractedIdea }) => {
  if (!patch) return null

  const hasAdding = patch.adding?.length > 0
  const hasModifying = patch.modifying?.length > 0
  const hasRemoving = patch.removing?.length > 0
  const hasConsequences = patch.consequences?.length > 0

  if (!hasAdding && !hasModifying && !hasRemoving && !hasConsequences) return null

  return (
    <>
      <style>{`
        @keyframes bibleUpdateIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .bible-update-enter { animation: bibleUpdateIn 0.3s ease-out both; }
      `}</style>

      <div className="bible-update-enter my-2 rounded-xl border border-amber-200/60 dark:border-amber-800/30 bg-amber-50/60 dark:bg-amber-950/10 overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-amber-200/40 dark:border-amber-800/20 bg-amber-100/40 dark:bg-amber-950/20">
          <div className="w-6 h-6 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-500">
            <BookOpen size={13} strokeWidth={2} />
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400">
              Story Bible — Updated
            </span>
          </div>
          <CheckCircle size={13} className="text-emerald-500 shrink-0" />
        </div>

        {/* Diff body */}
        <div className="px-4 py-3 space-y-3 text-[12px]">
          {extractedIdea && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 italic leading-relaxed">
              &quot;{extractedIdea}&quot;
            </p>
          )}

          {/* Adding */}
          {hasAdding && (
            <UpdateSection
              icon={<Plus size={10} />}
              label="ADDED"
              labelClass="text-emerald-600 dark:text-emerald-400"
              items={patch.adding.map((item) =>
                typeof item === 'object'
                  ? `${item.field || 'field'}: ${Array.isArray(item.value) ? item.value.join(', ') : String(item.value ?? '')}`
                  : String(item)
              )}
              prefix="✦"
              badge="NEW"
              badgeClass="bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
              textClass="text-emerald-800 dark:text-emerald-200"
            />
          )}

          {/* Modifying */}
          {hasModifying && (
            <UpdateSection
              icon={<Pencil size={10} />}
              label="UPDATED"
              labelClass="text-blue-600 dark:text-blue-400"
              items={patch.modifying.map((m) =>
                typeof m === 'object'
                  ? `${m.field?.split('.').pop() || 'field'}: ${m.previous ? `"${m.previous}" → ` : ''}"${m.updated ?? m.to ?? ''}"`
                  : String(m)
              )}
              prefix="✦"
              badge="UPDATED"
              badgeClass="bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
              textClass="text-blue-800 dark:text-blue-200"
            />
          )}

          {/* Removing */}
          {hasRemoving && (
            <UpdateSection
              icon={<Trash2 size={10} />}
              label="REMOVED"
              labelClass="text-red-500 dark:text-red-400"
              items={patch.removing.map((item) =>
                typeof item === 'object'
                  ? `${item.field || ''}${item.reason ? ` (${item.reason})` : ''}`
                  : String(item)
              )}
              prefix="✕"
              badge="REMOVED"
              badgeClass="bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
              textClass="text-red-700 dark:text-red-300 line-through opacity-70"
            />
          )}

          {/* Consequences / open threads */}
          {hasConsequences && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center gap-1.5">
                <AlertTriangle size={10} className="text-amber-500" />
                <span className="text-[9.5px] font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                  Open Threads
                </span>
              </div>
              {patch.consequences.map((item, i) => (
                <div key={i} className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
                  <span className="shrink-0 mt-0.5">⚠</span>
                  <span className="leading-relaxed">
                    {typeof item === 'object'
                      ? item.description || JSON.stringify(item)
                      : String(item)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
BibleUpdateSummary.propTypes = {
  extractedIdea: PropTypes.string,
  patch: PropTypes.object
}

// ── Section subcomponent ──────────────────────────────────────────────────────
const UpdateSection = ({
  icon,
  label,
  labelClass,
  items,
  prefix,
  badge,
  badgeClass,
  textClass
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center gap-1.5">
      <span className={`${labelClass} shrink-0`}>{icon}</span>
      <span className={`text-[9.5px] font-semibold uppercase tracking-widest ${labelClass}`}>
        {label}
      </span>
    </div>
    {items.map((item, i) => (
      <div key={i} className={`flex items-start gap-2 ${textClass}`}>
        <span className="shrink-0 mt-0.5 font-medium opacity-70">{prefix}</span>
        <span className="flex-1 leading-relaxed">{item}</span>
        <span
          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 mt-0.5 ${badgeClass}`}
        >
          {badge}
        </span>
      </div>
    ))}
  </div>
)
UpdateSection.propTypes = {
  badge: PropTypes.node,
  badgeClass: PropTypes.string,
  icon: PropTypes.elementType,
  items: PropTypes.array,
  label: PropTypes.node,
  labelClass: PropTypes.string,
  prefix: PropTypes.string,
  textClass: PropTypes.string
}

export default BibleUpdateSummary
