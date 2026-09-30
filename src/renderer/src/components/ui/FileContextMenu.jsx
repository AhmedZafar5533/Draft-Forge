import PropTypes from 'prop-types'
import { useEffect, useRef } from 'react'
import { Pencil, Trash, FileText, FolderPlus } from 'lucide-react'
import { useStore } from '../../store/store'

const FileContextMenu = ({ position, itemId, onClose }) => {
  const menuRef = useRef(null)
  const { setRenamingId, setItemToDelete, items, setCreationState, openCreateModal } = useStore()

  const item = items[itemId]
  const isFolder = item?.type === 'folder'
  const isFile = item?.type === 'file'

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [onClose])

  if (!item) return null

  return (
    <div
      ref={menuRef}
      style={{ top: position.y, left: position.x }}
      className="fixed z-[100] w-48 bg-white dark:bg-neutral-800 rounded-lg shadow-xl border border-gray-100 dark:border-neutral-700 py-1"
    >
      {/* Context Actions */}
      {isFolder && (
        <>
          <button
            onClick={() => {
              setCreationState(itemId, 'file')
              onClose()
            }}
            className="w-full text-left px-3 py-2 text-sm text-gray-600 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2"
          >
            <FileText size={14} />
            New File
          </button>
          <button
            onClick={() => {
              openCreateModal(itemId)
              onClose()
            }}
            className="w-full text-left px-3 py-2 text-sm text-gray-600 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2"
          >
            <FolderPlus size={14} />
            New Folder
          </button>
          <div className="h-px bg-gray-100 dark:bg-neutral-700 my-1" />
        </>
      )}

      {isFile && (
        <>
          <button
            onClick={() => {
              setCreationState(itemId, 'note')
              onClose()
            }}
            className="w-full text-left px-3 py-2 text-sm text-gray-600 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2"
          >
            <Pencil size={14} />
            Add Note
          </button>
          <div className="h-px bg-gray-100 dark:bg-neutral-700 my-1" />
        </>
      )}

      <button
        onClick={() => {
          setRenamingId(itemId)
          onClose()
        }}
        className="w-full text-left px-3 py-2 text-sm text-gray-600 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-700 flex items-center gap-2"
      >
        <Pencil size={14} />
        Rename
      </button>

      <button
        onClick={() => {
          setItemToDelete(itemId)
          onClose()
        }}
        className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2"
      >
        <Trash size={14} />
        Delete
      </button>
    </div>
  )
}
FileContextMenu.propTypes = {
  itemId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onClose: PropTypes.func,
  position: PropTypes.object
}

export default FileContextMenu
