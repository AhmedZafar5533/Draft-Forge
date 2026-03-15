import { useState, useEffect, useCallback } from 'react'

export function useSessionReentry() {
  const [sessionData, setSessionData] = useState(null)
  const [isDismissed, setIsDismissed] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    const fetchSession = async () => {
      try {
        const data = await window.api.session.get()
        if (mounted) {
          // Handle both new format { docId, ... } and old double-wrapped format { data: { docId, ... } }
          const sessionObj = data?.docId ? data : data?.data?.docId ? data.data : null
          if (sessionObj) {
            setSessionData(sessionObj)
          }
          setIsLoading(false)
        }
      } catch (error) {
        console.error('[useSessionReentry] Error fetching session:', error)
        if (mounted) setIsLoading(false)
      }
    }

    fetchSession()

    return () => {
      mounted = false
    }
  }, [])

  const dismissSession = useCallback(() => {
    setIsDismissed(true)
  }, [])

  const clearSessionBackend = useCallback(async () => {
    await window.api.session.save(null)
    setSessionData(null)
    setIsDismissed(true)
  }, [])

  return {
    sessionData,
    isDismissed,
    isLoading,
    dismissSession,
    clearSessionBackend
  }
}
