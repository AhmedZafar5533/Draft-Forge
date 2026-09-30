import { AlertTriangle } from 'lucide-react'
import { useStore } from '../../store/store'

const DeleteConfirmationModal = () => {
  const { itemToDeleteId, setItemToDelete, deleteItem, items } = useStore()

  if (!itemToDeleteId) return null

  const item = items[itemToDeleteId]
  if (!item) return null

  const handleDelete = () => {
    deleteItem(itemToDeleteId)
    setItemToDelete(null) // Close modal
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-sm bg-white dark:bg-neutral-800 rounded-xl shadow-2xl border border-gray-100 dark:border-neutral-700 p-6">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-full flex-shrink-0 text-red-600">
            <AlertTriangle size={24} />
          </div>
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
              Delete Item?
            </h3>
            <p className="text-sm text-gray-500 dark:text-neutral-400 mb-6">
              Are you sure you want to delete{' '}
              <span className="font-bold text-gray-700 dark:text-neutral-300">
                &quot;{item.name}&quot;
              </span>
              ?{item.type === 'folder' && ' This will permanently delete all contents inside.'}
              <br />
              This action cannot be undone.
            </p>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setItemToDelete(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-gray-600 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-500/20 transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default DeleteConfirmationModal
