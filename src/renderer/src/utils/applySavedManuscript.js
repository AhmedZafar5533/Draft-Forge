import { serializeManuscript } from '../../../shared/manuscriptContent.js'

export function applySavedManuscript(editor, detail) {
  if (!detail?.saved || !detail.revision || !detail.content || editor.isDestroyed) return false
  // Title is application metadata rather than part of the editor's ProseMirror tree.
  const withoutTitle = (content) => {
    const copy = { ...content }
    delete copy.title
    return copy
  }
  const expected =
    detail.editorVersions?.find((version) => version.editor === editor)?.content ||
    detail.previousContent
  if (
    !expected ||
    typeof expected !== 'object' ||
    serializeManuscript(withoutTitle(editor.getJSON())) !==
      serializeManuscript(withoutTitle(expected))
  )
    return false
  if (editor.commands.setContentBypass)
    editor.commands.setContentBypass(detail.content, { emitUpdate: false })
  else editor.commands.setContent(detail.content, { emitUpdate: false })
  return true
}
