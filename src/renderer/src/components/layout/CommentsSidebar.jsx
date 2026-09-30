import PropTypes from 'prop-types'
import { useState, useEffect, useRef, useCallback } from 'react'
import { MessageSquare, PanelRightClose, Edit2, Trash2, Check, X, ChevronRight } from 'lucide-react'
import { useStore } from '../../store/store'

/* ─────────────────────────────────────────────────────────────────
   COMMENT TOOLTIP — Floats near a commented span in the editor
───────────────────────────────────────────────────────────────── */
export const CommentTooltip = ({
  comment,
  anchorRect,
  onEdit,
  onDelete,
  onClose,
  onMouseEnter,
  onMouseLeave
}) => {
  if (!anchorRect || !comment) return null
  return (
    <div
      style={{
        position: 'fixed',
        top: anchorRect.bottom + 8,
        left: Math.min(anchorRect.left, window.innerWidth - 280),
        zIndex: 9999,
        width: 260,
        background: 'var(--color-notion-bg)',
        borderColor: 'var(--color-notion-border)',
        boxShadow: '0 8px 30px rgb(0 0 0 / 0.18)'
      }}
      className="rounded-xl shadow-xl border overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* Header strip */}
      <div
        className="flex items-center justify-between px-3 py-2 border-b"
        style={{
          borderColor: 'var(--color-notion-border)',
          background: 'var(--color-notion-sidebar)'
        }}
      >
        <div className="flex items-center gap-1.5">
          <MessageSquare size={11} className="text-yellow-500" />
          <span
            className="text-[11px] font-semibold"
            style={{
              color: 'var(--color-notion-text-dim)'
            }}
          >
            Comment
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            onClick={(e) => {
              e.stopPropagation()
              onEdit()
            }}
            className="p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/30 text-stone-400 hover:text-blue-500 transition-colors"
            title="Edit comment"
          >
            <Edit2 size={11} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
            className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-stone-400 hover:text-red-500 transition-colors"
            title="Delete comment"
          >
            <Trash2 size={11} />
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-stone-100 dark:hover:bg-stone-700 text-stone-400 transition-colors"
          >
            <X size={11} />
          </button>
        </div>
      </div>
      {/* Comment text */}
      <div className="px-3 py-2.5">
        {comment.text ? (
          <p
            className="text-[12.5px] leading-relaxed whitespace-pre-wrap break-words"
            style={{
              color: 'var(--color-notion-text)'
            }}
          >
            {comment.text}
          </p>
        ) : (
          <p
            className="text-[12px] italic"
            style={{
              color: 'var(--color-notion-text-dim)'
            }}
          >
            No comment text yet — click Edit to add one.
          </p>
        )}
        {comment.timestamp && (
          <p
            className="text-[10px] mt-2"
            style={{
              color: 'var(--color-notion-text-dim)',
              opacity: 0.6
            }}
          >
            {new Date(parseInt(comment.timestamp)).toLocaleString(undefined, {
              dateStyle: 'short',
              timeStyle: 'short'
            })}
          </p>
        )}
      </div>
    </div>
  )
}
CommentTooltip.propTypes = {
  anchorRect: PropTypes.object,
  comment: PropTypes.object,
  onClose: PropTypes.func,
  onDelete: PropTypes.func,
  onEdit: PropTypes.func,
  onMouseEnter: PropTypes.func,
  onMouseLeave: PropTypes.func
}

/* ─────────────────────────────────────────────────────────────────
   COMMENTS SIDEBAR
───────────────────────────────────────────────────────────────── */
const CommentsSidebar = () => {
  const isCommentsSidebarOpen = useStore((s) => s.isCommentsSidebarOpen)
  const closeCommentsSidebar = useStore((s) => s.closeCommentsSidebar)
  const rightSidebarWidth = useStore((s) => s.rightSidebarWidth)
  const setRightSidebarWidth = useStore((s) => s.setRightSidebarWidth)
  const windowWidth = useStore((s) => s.windowWidth)
  const isOverlayMode = windowWidth < 900
  const sidebarRef = useRef(null)
  const [isResizing, setIsResizing] = useState(false)

  /* ── Resize ── */
  const startResizing = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])
  const stopResizing = useCallback(() => setIsResizing(false), [])
  const resize = useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        const w = window.innerWidth - e.clientX
        if (w >= 280 && w <= 600) setRightSidebarWidth(w)
      }
    },
    [isResizing, setRightSidebarWidth]
  )
  useEffect(() => {
    if (!isResizing) return
    window.addEventListener('mousemove', resize)
    window.addEventListener('mouseup', stopResizing)
    return () => {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
  }, [isResizing, resize, stopResizing])

  /* ── Comments State (from editor events) ── */
  const [comments, setComments] = useState([])
  const [editingId, setEditingId] = useState(null)
  const [editText, setEditText] = useState('')
  useEffect(() => {
    const handle = (e) => {
      const incoming = e.detail || []
      setComments(incoming)
      // Auto-open edit for newly added empty comment
      const emptyComment = incoming.find((c) => !c.text?.trim())
      if (emptyComment && editingId !== emptyComment.id) {
        setEditingId(emptyComment.id)
        setEditText('')
      }
    }
    window.addEventListener('comments:results', handle)
    return () => window.removeEventListener('comments:results', handle)
  }, [editingId])
  const handleSave = (id, text) => {
    window.dispatchEvent(
      new CustomEvent('comments:action', {
        detail: {
          action: 'update',
          id,
          text
        }
      })
    )
    setEditingId(null)
    setEditText('')
  }
  const handleDelete = (id) => {
    window.dispatchEvent(
      new CustomEvent('comments:action', {
        detail: {
          action: 'delete',
          id
        }
      })
    )
    if (editingId === id) {
      setEditingId(null)
      setEditText('')
    }
  }
  const handleNavigate = (comment) => {
    window.dispatchEvent(
      new CustomEvent('comments:action', {
        detail: {
          action: 'scroll',
          id: comment.id,
          from: comment.from,
          to: comment.to
        }
      })
    )
  }

  // Listen for edit requests emitted from the tooltip (hover popup)
  useEffect(() => {
    const handle = (e) => {
      const id = e.detail
      setEditingId(id)
      const comment = comments.find((c) => c.id === id)
      setEditText(comment?.text || '')
    }
    window.addEventListener('comments:editId', handle)
    return () => window.removeEventListener('comments:editId', handle)
  }, [comments])

  // Listen for scroll requests from editor clicks
  useEffect(() => {
    const handle = (e) => {
      const id = e.detail
      // Small timeout to ensure the element exists if the sidebar just opened
      setTimeout(() => {
        const element = document.getElementById(`comment-msg-${id}`)
        if (element) {
          element.scrollIntoView({
            behavior: 'smooth',
            block: 'center'
          })
          // Flash the message
          element.classList.add('bg-yellow-50/50', 'dark:bg-yellow-900/10')
          setTimeout(() => {
            element.classList.remove('bg-yellow-50/50', 'dark:bg-yellow-900/10')
          }, 1500)
        }
      }, 100)
    }
    window.addEventListener('comments:scrollToId', handle)
    return () => window.removeEventListener('comments:scrollToId', handle)
  }, [])
  if (!isCommentsSidebarOpen) return null
  return (
    <div
      ref={sidebarRef}
      className="h-full flex flex-col border-l relative"
      style={{
        width: isOverlayMode ? 320 : rightSidebarWidth,
        ...(isOverlayMode
          ? {
              position: 'fixed',
              right: 0,
              top: '32px',
              height: 'calc(100vh - 32px)',
              zIndex: 50
            }
          : {}),
        background: 'var(--color-notion-sidebar)',
        borderLeftColor: 'var(--color-notion-border)'
      }}
    >
      {/* Resize handle */}
      {!isOverlayMode && (
        <div
          onMouseDown={startResizing}
          className={`absolute top-0 left-0 w-[5px] h-full cursor-col-resize z-10 flex items-center justify-center group/resize transition-colors duration-150 ${isResizing ? 'bg-yellow-500/40' : 'hover:bg-yellow-500/20'}`}
        >
          <div
            className={`w-[3px] h-8 rounded-full transition-all duration-200 ${isResizing ? 'bg-yellow-500/60 scale-y-100' : 'bg-transparent group-hover/resize:bg-yellow-400/40 scale-y-75 group-hover/resize:scale-y-100'}`}
          />
        </div>
      )}

      {/* Header */}
      <div
        className="shrink-0 px-4 pt-3.5 pb-3 flex items-center justify-between border-b"
        style={{
          borderColor: 'var(--color-notion-border)'
        }}
      >
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md flex items-center justify-center bg-yellow-50 dark:bg-yellow-900/20">
            <MessageSquare size={13} className="text-yellow-500 dark:text-yellow-400" />
          </div>
          <div>
            <h2
              className="text-[13px] font-semibold leading-tight"
              style={{
                color: 'var(--color-notion-text)'
              }}
            >
              Comments
            </h2>
            <p
              className="text-[10px] mt-0.5 leading-tight"
              style={{
                color: 'var(--color-notion-text-dim)'
              }}
            >
              {comments.length > 0
                ? `${comments.length} comment${comments.length !== 1 ? 's' : ''}`
                : 'No comments yet'}
            </p>
          </div>
        </div>
        <button
          onClick={closeCommentsSidebar}
          className="p-1.5 rounded-md transition-colors text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
        >
          <PanelRightClose size={15} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {comments.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center pb-12 px-6">
            <div className="w-14 h-14 rounded-2xl mb-4 flex items-center justify-center bg-yellow-50/80 dark:bg-yellow-900/15 border border-yellow-100/60 dark:border-yellow-800/20">
              <MessageSquare
                size={22}
                strokeWidth={1.5}
                className="text-yellow-400 dark:text-yellow-500"
              />
            </div>
            <p
              className="text-[13px] font-medium mb-1 text-center"
              style={{
                color: 'var(--color-notion-text)'
              }}
            >
              No comments
            </p>
            <p className="text-[11px] text-stone-400 dark:text-stone-600 text-center leading-relaxed">
              Select text and right-click to add a comment
            </p>
          </div>
        ) : (
          <div className="p-3 space-y-3">
            {/* Group comments by their selection range to create 'threads' */}
            {(() => {
              const grouped = []
              comments.forEach((c) => {
                const key = `${c.from}-${c.to}`
                let group = grouped.find((g) => g.key === key)
                if (!group) {
                  group = {
                    key,
                    from: c.from,
                    to: c.to,
                    quote: c.quote,
                    thread: []
                  }
                  grouped.push(group)
                }
                group.thread.push(c)
              })
              return grouped.map((group, groupIdx) => (
                <CommentCard
                  key={group.key}
                  group={group}
                  index={groupIdx}
                  editingId={editingId}
                  editText={editText}
                  onStartEdit={(id, text) => {
                    setEditingId(id)
                    setEditText(text || '')
                  }}
                  onEditTextChange={setEditText}
                  onSave={(id, text) => handleSave(id, text)}
                  onCancelEdit={(id, isNew) => {
                    if (isNew) handleDelete(id)
                    else {
                      setEditingId(null)
                      setEditText('')
                    }
                  }}
                  onDelete={(id) => handleDelete(id)}
                  onNavigate={() => handleNavigate(group)}
                />
              ))
            })()}
          </div>
        )}
      </div>

      {/* Footer */}
      {comments.length > 0 && (
        <div
          className="shrink-0 px-4 py-2.5 border-t"
          style={{
            borderColor: 'var(--color-notion-border)'
          }}
        >
          <div
            className="flex items-center gap-2 text-[10.5px]"
            style={{
              color: 'var(--color-notion-text-dim)',
              opacity: 0.6
            }}
          >
            <div className="w-1 h-1 rounded-full bg-yellow-400/70 dark:bg-yellow-500/50" />
            <span>Click a comment to scroll to it</span>
          </div>
        </div>
      )}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   COMMENT CARD
───────────────────────────────────────────────────────────────── */
const CommentCard = ({
  group,
  editingId,
  editText,
  onStartEdit,
  onEditTextChange,
  onSave,
  onCancelEdit,
  onDelete,
  onNavigate
}) => {
  return (
    <div
      className="rounded-xl border overflow-hidden group/card transition-colors"
      style={{
        background: 'var(--color-notion-surface)',
        borderColor: 'var(--color-notion-border)'
      }}
    >
      {/* Quoted text - clickable to scroll editor */}
      <div
        className="px-3 pt-3 pb-2 flex items-start gap-2 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        onClick={onNavigate}
      >
        <div className="shrink-0 w-[4px] h-full self-stretch rounded-full bg-yellow-400/70 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p
            className="text-[12px] italic leading-relaxed break-words font-medium"
            style={{
              color: 'var(--color-notion-text-dim)'
            }}
          >
            &quot;{group.quote}&quot;
          </p>
        </div>
        <ChevronRight
          size={13}
          className="shrink-0 mt-0.5 opacity-30 group-hover/card:opacity-60 transition-opacity"
        />
      </div>

      {/* Divider */}
      <div
        className="h-px mx-3"
        style={{
          background: 'var(--color-notion-border)'
        }}
      />

      {/* Group Thread */}
      <div className="flex flex-col">
        {group.thread.map((comment, idx) => {
          const isEditing = editingId === comment.id
          const isLast = idx === group.thread.length - 1
          return (
            <div
              key={comment.id}
              id={`comment-msg-${comment.id}`}
              className={`px-4 py-3 transition-colors duration-500 ${!isLast ? 'border-b' : ''}`}
              style={{
                borderColor: 'var(--color-notion-border)'
              }}
            >
              {isEditing ? (
                <div className="flex flex-col gap-2">
                  <textarea
                    autoFocus
                    value={editText}
                    onChange={(e) => onEditTextChange(e.target.value)}
                    className="w-full text-[13px] p-2.5 rounded-lg border bg-stone-50/50 dark:bg-stone-900/30 outline-none focus:ring-1 focus:ring-yellow-400/60 resize-none min-h-[80px] leading-relaxed transition-all"
                    placeholder="Write your comment…"
                    style={{
                      borderColor: 'var(--color-notion-border)',
                      color: 'var(--color-notion-text)'
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        onSave(comment.id, editText)
                      }
                      if (e.key === 'Escape') onCancelEdit(comment.id, !comment.text?.trim())
                    }}
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-stone-400 font-medium">
                      Ctrl+Enter to save
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onCancelEdit(comment.id, !comment.text?.trim())}
                        className="px-3 py-1.5 text-[11px] rounded-md hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors"
                        style={{
                          color: 'var(--color-notion-text-dim)'
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => onSave(comment.id, editText)}
                        className="px-3.5 py-1.5 text-[11px] rounded-md font-semibold bg-yellow-400 hover:bg-yellow-500 text-yellow-950 transition-colors flex items-center gap-1.5 shadow-sm"
                      >
                        <Check size={11} strokeWidth={3} />
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="group/msg">
                  <div className="flex items-start justify-between gap-4">
                    <p
                      className="text-[13px] leading-relaxed whitespace-pre-wrap break-words flex-1"
                      style={{
                        color: 'var(--color-notion-text)'
                      }}
                    >
                      {comment.text || <span className="italic opacity-50">Empty comment…</span>}
                    </p>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover/msg:opacity-100 transition-opacity">
                      <button
                        onClick={() => onStartEdit(comment.id, comment.text)}
                        className="p-1.5 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/30 text-stone-400 hover:text-blue-500 transition-colors"
                        title="Edit"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        onClick={() => onDelete(comment.id)}
                        className="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-900/30 text-stone-400 hover:text-red-500 transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span
                      className="text-[10px] font-medium"
                      style={{
                        color: 'var(--color-notion-text-dim)',
                        opacity: 0.5
                      }}
                    >
                      {comment.timestamp
                        ? new Date(parseInt(comment.timestamp)).toLocaleString(undefined, {
                            hour: 'numeric',
                            minute: '2-digit',
                            month: 'short',
                            day: 'numeric'
                          })
                        : 'Just now'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Action to add a 'reply' in this thread */}
      <div className="px-4 py-2 bg-stone-50/50 dark:bg-stone-900/15">
        <button
          onClick={() => {
            crypto.randomUUID() // Dispatch to editor to add another mark on same range?
            // Actually, simplified: create a new comment with same from/to
            window.dispatchEvent(
              new CustomEvent('comments:action', {
                detail: {
                  action: 'add-to-range',
                  from: group.from,
                  to: group.to
                }
              })
            )
          }}
          className="text-[11px] font-semibold text-yellow-600 dark:text-yellow-500 hover:underline flex items-center gap-1"
        >
          <MessageSquare size={11} />
          Reply
        </button>
      </div>
    </div>
  )
}
CommentCard.propTypes = {
  editText: PropTypes.string,
  editingId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  group: PropTypes.object,
  onCancelEdit: PropTypes.func,
  onDelete: PropTypes.func,
  onEditTextChange: PropTypes.func,
  onNavigate: PropTypes.func,
  onSave: PropTypes.func,
  onStartEdit: PropTypes.func
}
export default CommentsSidebar
