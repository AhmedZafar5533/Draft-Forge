import React, { useState } from 'react'
import {
  Folder,
  FileText,
  Users,
  MapPin,
  Book,
  Lightbulb,
  Trash,
  X,
  Check,
  Box
} from 'lucide-react'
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

  const { addItem, isCreateModalOpen, closeCreateModal, createModalParentId } = useStore()

  if (!isCreateModalOpen) return null

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!name.trim()) return

    // ALways create folder from modal
    addItem(createModalParentId, 'folder', name, selectedIcon)

    // Reset and close
    setName('')
    setSelectedIcon('folder')
    closeCreateModal()
  }

  const handleClose = () => {
    closeCreateModal()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-neutral-700 overflow-hidden transform transition-all">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-neutral-700 bg-gray-50/50 dark:bg-neutral-800/50">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Create New Folder
          </h3>
          <button
            onClick={handleClose}
            className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-neutral-700 transition-colors"
          >
            <X size={20} className="text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Item Type - Hidden/Hardcoded */}

          {/* Name Input */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-500">
              Folder Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Characters"
              className="w-full px-4 py-2.5 rounded-xl bg-gray-50 dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-gray-900 dark:text-gray-100"
              autoFocus
            />
          </div>

          {/* Icon Selection (Always Visible) */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-500">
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
                        : 'bg-transparent border-transparent hover:bg-gray-100 dark:hover:bg-neutral-900 text-gray-500 dark:text-neutral-400'
                    }
                  `}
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
