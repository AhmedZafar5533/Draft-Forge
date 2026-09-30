import { useMemo, useSyncExternalStore } from 'react'
import { createEditorProjection } from '../utils/editorProjection'

export function useEditorProjection(editor, project, delay = 0) {
  const store = useMemo(
    () => createEditorProjection(editor, project, delay),
    [editor, project, delay]
  )
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
