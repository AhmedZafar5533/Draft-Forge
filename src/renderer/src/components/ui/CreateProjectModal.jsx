import PropTypes from 'prop-types'
import { useState, useEffect, useRef } from 'react'
import { X, FolderPlus } from 'lucide-react'

const CreateProjectForm = ({ onClose, onSubmit }) => {
  const [name, setName] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 50)
    return () => clearTimeout(timer)
  }, [])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (name.trim()) {
      onSubmit(name.trim())
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div
        className="rounded-xl shadow-xl border w-96 transform transition-all"
        style={{
          background: 'var(--modal-bg)',
          borderColor: 'var(--modal-border)',
          color: 'var(--modal-text)'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'var(--modal-border)' }}
        >
          <h3
            className="text-sm font-semibold flex items-center gap-2"
            style={{ color: 'var(--modal-text)' }}
          >
            <FolderPlus size={16} className="text-blue-500" />
            Create New Project
          </h3>
          <button
            onClick={onClose}
            className="transition-colors"
            style={{ color: 'var(--modal-text-dim)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--modal-text)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--modal-text-dim)'
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-4">
          <label
            className="block text-xs font-medium mb-1.5 uppercase tracking-wide"
            style={{ color: 'var(--modal-text-dim)' }}
          >
            Project Name
          </label>
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My Awesome Novel"
            className="w-full px-3 py-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all placeholder-gray-400"
            style={{
              background: 'var(--modal-surface)',
              borderColor: 'var(--modal-border)',
              color: 'var(--modal-text)'
            }}
            autoFocus
          />

          <div className="flex justify-end gap-2 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm rounded-lg transition-colors"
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
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium"
            >
              Create Project
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
CreateProjectForm.propTypes = { onClose: PropTypes.func, onSubmit: PropTypes.func }
const CreateProjectModal = ({ isOpen, onClose, onSubmit }) =>
  isOpen ? <CreateProjectForm onClose={onClose} onSubmit={onSubmit} /> : null
CreateProjectModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func,
  onSubmit: PropTypes.func
}

export default CreateProjectModal
