import { useState } from 'react'
import { useModalAccessibility } from '../../hooks/useModalAccessibility'
import { Folder, Users, MapPin, Book, Lightbulb, Trash, X, Box } from 'lucide-react'
import { useStore } from '../../store/store'

const ICONS = [
  { id: 'folder', icon: Folder, label: 'Generic' },
  { id: 'book', icon: Book, label: 'Manuscript' },
  { id: 'users', icon: Users, label: 'Characters' },
  { id: 'map', icon: MapPin, label: 'Locations' },
  { id: 'idea', icon: Lightbulb, label: 'Ideas' },
  { id: 'box', icon: Box, label: 'Resources' },
  { id: 'trash', icon: Trash, label: 'Trash' }
]

const CreateItemModal = () => {
  const [name, setName] = useState('')
  const [selectedIcon, setSelectedIcon] = useState('folder')
  const [error, setError] = useState('')

  const { addItem, isCreateModalOpen, closeCreateModal, createModalParentId, items } = useStore()
  const modal = useModalAccessibility(
    isCreateModalOpen,
    () => {
      setError('')
      setName('')
      closeCreateModal()
    },
    'Create folder'
  )

  if (!isCreateModalOpen) return null

  const handleNameChange = (e) => {
    setName(e.target.value)
    if (error) setError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return

    // Check sibling duplicate
    const parent = items?.[createModalParentId]
    if (parent && parent.children) {
      const isDuplicate = parent.children.some((childId) => {
        const child = items[childId]
        return child && child.name && child.name.trim().toLowerCase() === trimmed.toLowerCase()
      })
      if (isDuplicate) {
        setError(`A folder or file named "${trimmed}" already exists in this location.`)
        return
      }
    }

    // Always create folder from modal
    const result = await addItem(createModalParentId, 'folder', trimmed, selectedIcon)
    if (result && !result.success) {
      setError(result.error || 'Failed to create folder')
      return
    }

    // Reset and close
    setName('')
    setError('')
    setSelectedIcon('folder')
    closeCreateModal()
  }

  const handleClose = () => {
    setError('')
    setName('')
    closeCreateModal()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div
        {...modal}
        className="w-full max-w-md rounded-2xl shadow-2xl border overflow-hidden transform transition-all"
        style={{
          background: 'var(--modal-bg)',
          borderColor: 'var(--modal-border)',
          color: 'var(--modal-text)'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b"
          style={{ background: 'var(--modal-surface)', borderColor: 'var(--modal-border)' }}
        >
          <h3 className="text-lg font-semibold" style={{ color: 'var(--modal-text)' }}>
            Create New Folder
          </h3>
          <button
            aria-label="Close create folder dialog"
            onClick={handleClose}
            className="p-1 rounded-full transition-colors"
            style={{ color: 'var(--modal-text-dim)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--modal-hover)'
              e.currentTarget.style.color = 'var(--modal-text)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent'
              e.currentTarget.style.color = 'var(--modal-text-dim)'
            }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Item Type - Hidden/Hardcoded */}

          {/* Name Input */}
          <div className="space-y-2">
            <label
              htmlFor="create-folder-name"
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--modal-text-dim)' }}
            >
              Folder Name
            </label>
            <input
              id="create-folder-name"
              type="text"
              value={name}
              onChange={handleNameChange}
              placeholder="e.g., Characters"
              className={`w-full px-4 py-2.5 rounded-xl border focus:outline-none focus:ring-2 ${
                error ? 'border-rose-500 focus:ring-rose-500/50' : 'focus:ring-blue-500/50'
              }`}
              style={{
                background: 'var(--modal-surface)',
                borderColor: error ? undefined : 'var(--modal-border)',
                color: 'var(--modal-text)'
              }}
              autoFocus
            />
            {error && (
              <p className="text-xs text-rose-500 dark:text-rose-400 mt-1 font-medium">{error}</p>
            )}
          </div>

          {/* Icon Selection (Always Visible) */}
          <div className="space-y-2">
            <label
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--modal-text-dim)' }}
            >
              Icon
            </label>
            <div className="grid grid-cols-4 gap-2">
              {ICONS.map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedIcon(id)}
                  className={`
                    flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all border
                    ${
                      selectedIcon === id
                        ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-500/50 text-blue-600 dark:text-blue-400'
                        : ''
                    }
                  `}
                  style={
                    selectedIcon !== id
                      ? {
                          borderColor: 'transparent',
                          color: 'var(--modal-text-dim)'
                        }
                      : {}
                  }
                  onMouseEnter={(e) => {
                    if (selectedIcon !== id) {
                      e.currentTarget.style.backgroundColor = 'var(--modal-hover)'
                      e.currentTarget.style.color = 'var(--modal-text)'
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedIcon !== id) {
                      e.currentTarget.style.backgroundColor = 'transparent'
                      e.currentTarget.style.color = 'var(--modal-text-dim)'
                    }
                  }}
                  title={label}
                >
                  <Icon size={20} strokeWidth={selectedIcon === id ? 2 : 1.5} />
                  <span className="text-[10px] font-medium">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={!name.trim()}
              className={`
                w-full py-2.5 rounded-xl font-medium shadow-lg shadow-blue-500/20 transition-all
                ${
                  !name.trim()
                    ? 'bg-gray-100 dark:bg-neutral-700 text-gray-400 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700 text-white transform hover:scale-[1.02] active:scale-[0.98]'
                }
              `}
            >
              Create Folder
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CreateItemModal
