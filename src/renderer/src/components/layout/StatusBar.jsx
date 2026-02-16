import React from 'react'
import { CheckCircle, Lock, ShieldCheck, Cloud, CloudOff, RefreshCw, AlertCircle } from 'lucide-react'
import { useStore } from '../../store/store'

const StatusBar = () => {
  const { wordCount, isPrivacyActive, togglePrivacy, syncStatus, isAuth } = useStore()

  const renderSyncStatus = () => {
    if (!isAuth) {
      return (
        <>
          <span>Offline</span>
          <CloudOff size={14} />
        </>
      )
    }

    switch (syncStatus) {
      case 'syncing':
        return (
          <>
            <span>Syncing...</span>
            <RefreshCw size={14} className="animate-spin" />
          </>
        )
      case 'success':
        return (
          <>
            <span>Synced</span>
            <CheckCircle size={14} className="text-emerald-500" />
          </>
        )
      case 'error':
        return (
          <>
            <span>Sync Error</span>
            <AlertCircle size={14} className="text-red-500" />
          </>
        )
      default:
        return (
          <>
            <span>Connected</span>
            <Cloud size={14} className="text-blue-500" />
          </>
        )
    }
  }

  return (
    <footer className="h-12 border-t border-gray-200 dark:border-neutral-700 flex items-center justify-between px-6 text-xs bg-[#FAFAFA] dark:bg-neutral-800">
      {/* Left - Word Count */}
      <div className="font-mono tracking-wide text-gray-500 dark:text-neutral-400">
        <span className="text-gray-700 dark:text-gray-300 font-semibold">
          {wordCount.toLocaleString()}
        </span>{' '}
        words
      </div>

      {/* Center - Sync Status */}
      <div className="flex items-center gap-2 text-gray-400 dark:text-neutral-500">
        {renderSyncStatus()}
      </div>

      {/* Right - Human-Only Toggle */}
      <div
        onClick={togglePrivacy}
        className="flex items-center gap-2 cursor-pointer group px-3 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors"
      >
        <div
          className={`relative w-9 h-5 rounded-full transition-colors ${isPrivacyActive ? 'bg-green-600' : 'bg-gray-300 dark:bg-neutral-600'}`}
        >
          <div
            className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow-sm flex items-center justify-center transition-transform ${isPrivacyActive ? 'translate-x-4' : ''}`}
          >
            {isPrivacyActive ? (
              <ShieldCheck size={10} className="text-green-600" />
            ) : (
              <Lock size={10} className="text-gray-500" />
            )}
          </div>
        </div>
        <span
          className={`text-xs font-medium transition-colors ${isPrivacyActive ? 'text-green-600' : 'text-gray-500 dark:text-neutral-400'}`}
        >
          Human-Only
        </span>
      </div>
    </footer>
  )
}

export default StatusBar
