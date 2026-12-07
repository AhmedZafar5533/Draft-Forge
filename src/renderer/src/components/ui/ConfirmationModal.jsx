import { useModalAccessibility } from '../../hooks/useModalAccessibility'
import PropTypes from 'prop-types'

import { AlertTriangle, X } from 'lucide-react'

const ConfirmationModal = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = 'Confirm',
  confirmStyle = 'danger',
  showCancel = true
}) => {
  const modal = useModalAccessibility(isOpen, onCancel, title)
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        {...modal}
        className="bg-white dark:bg-neutral-800 rounded-xl shadow-2xl max-w-md w-full border border-gray-100 dark:border-neutral-700 overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-neutral-700 bg-gray-50/50 dark:bg-neutral-900/50">
          <h3 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
            <AlertTriangle size={18} className="text-amber-500" />
            {title}
          </h3>
          <button
            onClick={onCancel}
            aria-label="Close dialog"
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          <p className="text-gray-600 dark:text-gray-300 leading-relaxed text-sm">{message}</p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 bg-gray-50 dark:bg-neutral-900/30 border-t border-gray-100 dark:border-neutral-700">
          {showCancel && (
            <button
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-lg transition-colors"
            >
              Cancel
            </button>
          )}
          <button
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-bold text-white rounded-lg shadow-sm transition-all transform active:scale-95
              ${
                confirmStyle === 'danger'
                  ? 'bg-red-500 hover:bg-red-600 shadow-red-500/20'
                  : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20'
              }
            `}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
ConfirmationModal.propTypes = {
  confirmStyle: PropTypes.string,
  confirmText: PropTypes.string,
  isOpen: PropTypes.bool,
  message: PropTypes.string,
  onCancel: PropTypes.func,
  onConfirm: PropTypes.func,
  showCancel: PropTypes.bool,
  title: PropTypes.string
}

export default ConfirmationModal
