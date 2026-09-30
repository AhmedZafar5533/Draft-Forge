import PropTypes from 'prop-types'
import { useEffect } from 'react'
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react'
import { useStore } from '../../store/store'

const Toast = ({ id, type, message, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose(id)
    }, 5000)
    return () => clearTimeout(timer)
  }, [id, onClose])

  const typeConfig = {
    error: {
      icon: AlertCircle,
      bg: 'bg-red-50 dark:bg-red-900/30',
      border: 'border-red-200 dark:border-red-900',
      text: 'text-red-800 dark:text-red-200',
      iconColor: 'text-red-500'
    },
    success: {
      icon: CheckCircle,
      bg: 'bg-green-50 dark:bg-green-900/30',
      border: 'border-green-200 dark:border-green-900',
      text: 'text-green-800 dark:text-green-200',
      iconColor: 'text-green-500'
    },
    info: {
      icon: Info,
      bg: 'bg-blue-50 dark:bg-blue-900/30',
      border: 'border-blue-200 dark:border-blue-900',
      text: 'text-blue-800 dark:text-blue-200',
      iconColor: 'text-blue-500'
    }
  }

  const { icon: Icon, bg, border, text, iconColor } = typeConfig[type] || typeConfig.info

  return (
    <div
      className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border ${bg} ${border} animate-in slide-in-from-bottom-2 fade-in duration-300 max-w-sm`}
    >
      <Icon className={iconColor} size={20} />
      <p className={`text-sm font-medium ${text}`}>{message}</p>
      <button
        onClick={() => onClose(id)}
        className={`bg-transparent hover:bg-black/5 p-1 rounded-md transition-colors ${text}`}
      >
        <X size={16} />
      </button>
    </div>
  )
}
Toast.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  message: PropTypes.string,
  onClose: PropTypes.func,
  type: PropTypes.string
}

const ToastContainer = () => {
  const notifications = useStore((state) => state.notifications)
  const removeNotification = useStore((state) => state.removeNotification)

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 items-end pointer-events-none">
      <div className="pointer-events-auto flex flex-col gap-2">
        {notifications.map((n) => (
          <Toast key={n.id} {...n} onClose={removeNotification} />
        ))}
      </div>
    </div>
  )
}

export default ToastContainer
