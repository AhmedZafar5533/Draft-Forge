import PropTypes from 'prop-types'
import { useState } from 'react'
import { X } from 'lucide-react'

const LinkForm = ({ onClose, onSubmit, initialText, initialUrl }) => {
  const [text, setText] = useState(initialText || '')
  const [url, setUrl] = useState(initialUrl || '')

  const handleSubmit = () => onSubmit(url, text)

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-96 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Insert Link</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Link Text</label>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900"
              placeholder="Link Text"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">URL</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900"
              placeholder="https://example.com"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!url}
              className="px-4 py-2 text-sm font-medium bg-gray-900 text-white rounded-lg hover:bg-gray-800 disabled:opacity-50"
            >
              Insert Link
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
LinkForm.propTypes = {
  onClose: PropTypes.func,
  onSubmit: PropTypes.func,
  initialText: PropTypes.string,
  initialUrl: PropTypes.string
}
const LinkModal = ({ isOpen, ...props }) => (isOpen ? <LinkForm {...props} /> : null)
LinkModal.propTypes = {
  initialText: PropTypes.string,
  initialUrl: PropTypes.string,
  isOpen: PropTypes.bool,
  onClose: PropTypes.func,
  onSubmit: PropTypes.func
}

export default LinkModal
