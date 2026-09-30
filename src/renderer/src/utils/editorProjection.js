const EMPTY = Object.freeze([])

export function createEditorProjection(editor, project, delay = 0) {
  let lastDocument
  let snapshot = EMPTY
  return {
    getSnapshot() {
      const document = editor && !editor.isDestroyed ? editor.state.doc : null
      if (document !== lastDocument) {
        lastDocument = document
        snapshot = document ? project(document) : EMPTY
      }
      return snapshot
    },
    subscribe(notify) {
      if (!editor || editor.isDestroyed) return () => {}
      let timer
      const update = () => {
        clearTimeout(timer)
        if (delay) timer = setTimeout(notify, delay)
        else notify()
      }
      editor.on('update', update)
      editor.on('destroy', update)
      return () => {
        clearTimeout(timer)
        editor.off('update', update)
        editor.off('destroy', update)
      }
    }
  }
}
