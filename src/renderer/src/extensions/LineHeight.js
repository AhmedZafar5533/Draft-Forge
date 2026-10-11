import { Extension } from '@tiptap/core'

const BLOCK_TYPES = ['paragraph', 'heading']

export function getSelectionLineHeight(editor) {
  if (!editor) return '1.5'
  const values = new Set()
  for (const { $from, $to } of editor.state.selection.ranges) {
    editor.state.doc.nodesBetween($from.pos, $to.pos, (node) => {
      if (!BLOCK_TYPES.includes(node.type.name)) return
      values.add(node.attrs.lineHeight || '1.5')
      return false
    })
  }
  return values.size === 1 ? [...values][0] : ''
}

const LineHeight = Extension.create({
  name: 'lineHeight',

  addGlobalAttributes() {
    return [
      {
        types: [...BLOCK_TYPES, 'textStyle'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: ({ lineHeight }) =>
              lineHeight ? { style: `line-height: ${lineHeight}` } : {}
          }
        }
      }
    ]
  },

  addCommands() {
    return {
      setLineHeight:
        (value) =>
        ({ tr, dispatch }) => {
          const lineHeight = value === null ? null : String(value).trim()
          if (
            lineHeight !== null &&
            lineHeight !== 'normal' &&
            (!/^\d*\.?\d+(px|pt|em|rem|%)?$/.test(lineHeight) || parseFloat(lineHeight) <= 0)
          ) {
            return false
          }
          const storedMarks = tr.storedMarks
          let applied = false
          for (const { $from, $to } of tr.selection.ranges) {
            tr.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
              if (!BLOCK_TYPES.includes(node.type.name)) return
              applied = true
              if (!dispatch) return false
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight })
              // Spacing belongs to the whole paragraph. Clear source inline spacing
              // across it so a pasted span cannot override the chosen paragraph spacing.
              node.descendants((child, offset) => {
                for (const mark of child.marks) {
                  if (mark.type.name !== 'textStyle' || !mark.attrs.lineHeight) continue
                  const start = pos + 1 + offset
                  const attrs = { ...mark.attrs, lineHeight: null }
                  tr.removeMark(start, start + child.nodeSize, mark.type)
                  if (
                    Object.values(attrs).some((attribute) => attribute != null && attribute !== '')
                  ) {
                    tr.addMark(start, start + child.nodeSize, mark.type.create(attrs))
                  }
                }
              })
              return false
            })
          }
          if (applied && dispatch && storedMarks) {
            tr.setStoredMarks(
              storedMarks.map((mark) =>
                mark.type.name === 'textStyle'
                  ? mark.type.create({ ...mark.attrs, lineHeight: null })
                  : mark
              )
            )
          }
          return applied
        }
    }
  }
})

export default LineHeight
