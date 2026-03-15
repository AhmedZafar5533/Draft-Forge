import React, { useState, useEffect } from 'react'
import { Check, Lock, ShieldCheck, Cloud, CloudOff, RefreshCw, AlertCircle } from 'lucide-react'
import { useStore } from '../../store/store'

const StatusBar = () => {
  const { wordCount, sessionWordCount, isPrivacyActive, togglePrivacy, syncStatus, isAuth } = useStore()

  // Offline Detection
  const [isOnline, setIsOnline] = useState(navigator.onLine)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return (
    <footer className="h-12 border-t flex items-center justify-between px-6 text-xs" style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)' }}>
      {/* Left - Word Count */}
      <div className="flex items-center gap-3 font-mono tracking-wide" style={{ color: 'var(--color-notion-text-dim)' }}>
        <div>
          <span className="font-semibold" style={{ color: 'var(--color-notion-text)' }}>
            {wordCount.toLocaleString()}
          </span> word{wordCount !== 1 ? 's' : ''}
        </div>
        
        {sessionWordCount > 0 && (
          <div className="text-emerald-600 dark:text-emerald-500 font-medium">
            +{sessionWordCount.toLocaleString()} this session
          </div>
        )}
      </div>

      {/* Right - Status, Privacy, Sync */}
      <div className="flex items-center gap-4">
        {/* Sync Status */}
        {isAuth && (
          <div className="flex items-center gap-2" style={{ color: 'var(--color-notion-text-dim)' }}>
            {!isOnline ? (
              <>
                <CloudOff size={14} className="text-red-500" />
                <span className="text-red-500">Offline</span>
              </>
            ) : (
              <>
                {syncStatus === 'syncing' && <RefreshCw size={14} className="animate-spin text-blue-500" />}
                {syncStatus === 'success' && <Check size={14} className="text-emerald-500" />}
                {syncStatus === 'error' && <AlertCircle size={14} className="text-red-500" />}
                {syncStatus === 'idle' && <span className="opacity-0 w-3.5"></span>}
                <span>
                  {syncStatus === 'syncing' ? 'Syncing...' :
                    syncStatus === 'success' ? 'Synced' :
                      syncStatus === 'error' ? 'Sync Failed' : 'Saved'}
                </span>
              </>
            )}
          </div>
        )}

        {/* Human-Only Toggle */}
        {/* <div
          onClick={togglePrivacy}
          className="flex items-center gap-2 cursor-pointer group px-3 py-1.5 rounded-lg transition-colors"
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-notion-hover)'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
        >
          <div
            className={`relative w-9 h-5 rounded-full transition-colors`}
            style={{ background: isPrivacyActive ? 'var(--color-notion-active)' : 'var(--color-notion-border)' }}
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
            className={`text-xs font-medium transition-colors`}
            style={{ color: isPrivacyActive ? 'var(--color-notion-active)' : 'var(--color-notion-text-dim)' }}
          >
            Human-Only
          </span>
        </div> */}
      </div>
    </footer>
  )
}

export default StatusBar
