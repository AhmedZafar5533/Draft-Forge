import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { useAIStore } from '../../store/aiStore'
import { useStore } from '../../store/store'

export default function ChapterOutlineCard({
  projectPath,
  sessionId,
  outlineId,
  onSend,
  disabled
}) {
  const [outline, setOutline] = useState(null)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    window.api?.memory
      ?.read(projectPath)
      .then((record) => {
        const current = record.outlines.find((o) => o.id === outlineId)
        if (active && current) {
          setOutline(current)
          setText(current.text)
        }
      })
      .catch((error) => useStore.getState().addNotification('error', error.message))
    return () => {
      active = false
    }
  }, [projectPath, outlineId])
  const act = async (approve) => {
    setBusy(true)
    try {
      let current = outline
      if (text !== outline.text)
        current = await useAIStore.getState().saveChapterOutline(sessionId, outline, text)
      setOutline(current)
      setEditing(false)
      if (approve) {
        await useAIStore.getState().resumeChapterOutline(sessionId, current)
        await onSend('write it')
      }
    } catch (error) {
      useStore.getState().addNotification('error', error.message)
    } finally {
      setBusy(false)
    }
  }
  if (!outline) return null
  return (
    <div className="rounded-xl border border-[var(--border)] p-3 space-y-2">
      <p className="text-xs text-[var(--muted)]">
        Saved outline · Version {outline.version} ·{' '}
        {outline.status === 'approved' ? 'Approved' : 'Awaiting approval'}
      </p>
      {editing && (
        <textarea
          aria-label="Edit chapter outline"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={12}
          className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] p-2 text-sm"
        />
      )}
      <div className="flex gap-2">
        <button
          disabled={disabled || busy}
          onClick={() => setEditing(!editing)}
          className="text-xs rounded border border-[var(--border)] px-2 py-1"
        >
          {editing ? 'Close editor' : 'Edit outline'}
        </button>
        {editing && (
          <button
            disabled={disabled || busy || !text.trim()}
            onClick={() => act(false)}
            className="text-xs rounded border border-[var(--border)] px-2 py-1"
          >
            Save changes
          </button>
        )}
        <button
          disabled={disabled || busy || !text.trim()}
          onClick={() => act(true)}
          className="text-xs rounded bg-[var(--accent)] text-white px-2 py-1"
        >
          Approve &amp; write chapter
        </button>
      </div>
    </div>
  )
}
ChapterOutlineCard.propTypes = {
  projectPath: PropTypes.string,
  sessionId: PropTypes.string,
  outlineId: PropTypes.string,
  onSend: PropTypes.func,
  disabled: PropTypes.bool
}
