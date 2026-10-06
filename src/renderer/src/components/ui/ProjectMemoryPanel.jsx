import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { MEMORY_KINDS, MEMORY_STATUSES } from '../../../../shared/aiContext.js'

export default function ProjectMemoryPanel({ projectPath, onClose, onResume }) {
  const [record, setRecord] = useState({ entries: [], outlines: [] })
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [kind, setKind] = useState('preference')
  const [globalPreference, setGlobalPreference] = useState(false)
  const [editing, setEditing] = useState(null)
  const load = async () => setRecord(await window.api.memory.read(projectPath))
  useEffect(() => {
    let active = true
    window.api.memory
      .read(projectPath)
      .then((value) => {
        if (active) setRecord(value)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [projectPath])
  const act = async (task) => {
    try {
      await task()
      await load()
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <div
      className="fixed inset-0 z-[300] bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Project memory"
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-xl bg-[var(--surface-1)] text-[var(--text)] p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between">
          <strong>Project memory</strong>
          <button onClick={onClose} aria-label="Close project memory">
            Close
          </button>
        </div>
        <p className="text-sm text-[var(--muted)]">
          Shared across this book’s chats. Approved plans remain separate from events established in
          the manuscript.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <select
            aria-label="Memory type"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="bg-[var(--surface-2)] rounded p-2"
          >
            {MEMORY_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input
            aria-label="New memory"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="A preference or decision to remember…"
            className="flex-1 min-w-0 bg-[var(--surface-2)] rounded p-2 text-sm"
          />
          <button
            disabled={!text.trim()}
            onClick={() =>
              act(async () => {
                await window.api.memory.update(projectPath, {
                  kind,
                  text,
                  status: 'approved',
                  global: globalPreference && ['preference', 'style'].includes(kind)
                })
                setText('')
              })
            }
            className="rounded bg-[var(--accent)] text-white px-3 text-sm"
          >
            Add
          </button>
        </div>
        {['preference', 'style'].includes(kind) && (
          <label className="flex gap-2 text-xs">
            <input
              type="checkbox"
              checked={globalPreference}
              onChange={(e) => setGlobalPreference(e.target.checked)}
            />
            Apply this preference to all my books on this device
          </label>
        )}
        {record.entries.length === 0 && (
          <p className="text-sm text-[var(--muted)]">
            No saved entries yet. Earlier chats remain searchable when cross-chat memory is enabled.
          </p>
        )}
        {[...(record.authorPreferences || []), ...record.entries]
          .slice()
          .reverse()
          .map((entry) => (
            <div key={entry.id} className="border border-[var(--border)] rounded p-3 space-y-2">
              <div className="text-xs text-[var(--muted)]">
                {entry.kind} · {entry.global ? 'All my books' : entry.topic || 'Author note'}
              </div>
              {editing?.id === entry.id ? (
                <textarea
                  aria-label="Memory text"
                  className="w-full bg-[var(--surface-2)] p-2 text-sm"
                  value={editing.text}
                  onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                />
              ) : (
                <p className="text-sm whitespace-pre-wrap">{entry.text}</p>
              )}
              {entry.source?.quote && (
                <details className="text-xs text-[var(--muted)]">
                  <summary>Source</summary>
                  <p>{entry.source.quote}</p>
                  <p>
                    Conversation {entry.source.sessionId} · Turn {(entry.source.turnIndex || 0) + 1}
                  </p>
                </details>
              )}
              <div className="flex gap-2 text-xs">
                <select
                  aria-label="Memory status"
                  value={entry.status}
                  onChange={(e) =>
                    act(() =>
                      window.api.memory.update(projectPath, { ...entry, status: e.target.value })
                    )
                  }
                  className="bg-[var(--surface-2)] p-1 rounded"
                >
                  {MEMORY_STATUSES.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    editing?.id === entry.id
                      ? act(async () => {
                          await window.api.memory.update(projectPath, editing)
                          setEditing(null)
                        })
                      : setEditing(entry)
                  }
                >
                  {editing?.id === entry.id ? 'Save' : 'Edit'}
                </button>
                <button onClick={() => act(() => window.api.memory.forget(projectPath, entry.id))}>
                  Forget
                </button>
              </div>
            </div>
          ))}
        {record.style && (
          <details className="text-sm">
            <summary>Observed writing style</summary>
            <p className="whitespace-pre-wrap mt-2">{record.style.guidance}</p>
            <p className="text-xs text-[var(--muted)] mt-2">
              Add a style entry above to specify your preferred voice. Explicit preferences take
              priority over these observations.
            </p>
          </details>
        )}
        {record.outlines.length > 0 && (
          <div className="space-y-2">
            <strong className="text-sm">Saved chapter outlines</strong>
            {record.outlines
              .slice()
              .reverse()
              .map((outline) => (
                <div key={outline.id} className="flex justify-between gap-2 text-sm">
                  <span>
                    {outline.title} · v{outline.version} · {outline.status}
                  </span>
                  <button
                    className="text-[var(--accent)]"
                    onClick={() => {
                      onResume(outline)
                      onClose()
                    }}
                  >
                    Resume
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  )
}
ProjectMemoryPanel.propTypes = {
  projectPath: PropTypes.string,
  onClose: PropTypes.func,
  onResume: PropTypes.func
}
