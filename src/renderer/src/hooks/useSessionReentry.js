import { useState, useEffect, useCallback } from 'react'
import { useProjectStore } from '../store/projectStore'

export function useSessionReentry() {
  const projectPath = useProjectStore((state) => state.currentProject?.path)
  const [sessionData, setSessionData] = useState(null)
  const [isDismissed, setIsDismissed] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [loadedProjectPath, setLoadedProjectPath] = useState(null)

  useEffect(() => {
    let mounted = true
    const fetchSession = async () => {
      try {
        const data = await window.api.session.get(projectPath)
        if (mounted) {
          // Handle both new format { docId, ... } and old double-wrapped format { data: { docId, ... } }
          const sessionObj = data?.docId ? data : data?.data?.docId ? data.data : null
          setSessionData(sessionObj)
          setIsDismissed(false)
          setLoadedProjectPath(projectPath)
          setIsLoading(false)
        }
      } catch (error) {
        console.error('[useSessionReentry] Error fetching session:', error)
        if (mounted) {
          setSessionData(null)
          setIsDismissed(false)
          setLoadedProjectPath(projectPath)
          setIsLoading(false)
        }
      }
    }

    fetchSession()

    return () => {
      mounted = false
    }
  }, [projectPath])

  const dismissSession = useCallback(() => {
    setIsDismissed(true)
  }, [])

  const clearSessionBackend = useCallback(async () => {
    if (useProjectStore.getState().currentProject?.path !== projectPath) return
    if ((await window.api.session.save(null, projectPath)) !== true)
      throw new Error('The saved reading position could not be cleared')
    if (useProjectStore.getState().currentProject?.path !== projectPath) return
    setSessionData(null)
    setIsDismissed(true)
  }, [projectPath])

  return {
    sessionData: loadedProjectPath === projectPath ? sessionData : null,
    isDismissed: loadedProjectPath === projectPath && isDismissed,
    isLoading: isLoading || loadedProjectPath !== projectPath,
    dismissSession,
    clearSessionBackend
  }
}
