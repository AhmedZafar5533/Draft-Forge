import { Mark, mergeAttributes } from '@tiptap/core'

export const CommentExtension = Mark.create({
  name: 'comment',

  // Allow overlapping comments and multiple marks on the same range
  excludes: '',

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: element => element.getAttribute('data-comment-id'),
        renderHTML: attributes => {
          if (!attributes.id) return {}
          return { 'data-comment-id': attributes.id }
        }
      },
      text: {
        default: '',
        parseHTML: element => element.getAttribute('data-comment-text') || '',
        renderHTML: attributes => {
          return { 'data-comment-text': attributes.text ?? '' }
        }
      },
      timestamp: {
        default: null,
        parseHTML: element => element.getAttribute('data-comment-timestamp'),
        renderHTML: attributes => {
          if (!attributes.timestamp) return {}
          return { 'data-comment-timestamp': String(attributes.timestamp) }
        }
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-comment-id]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ class: 'comment-highlight' }, HTMLAttributes),
      0,
    ]
  },

  addCommands() {
    return {
      // Apply a comment mark to the current selection
      setComment:
        (attributes) =>
        ({ commands }) => {
          return commands.setMark(this.name, attributes)
        },

      // Remove all spans of a specific comment id from the whole doc
      removeComment:
        (id) =>
        ({ tr, state, dispatch }) => {
          let found = false
          state.doc.descendants((node, pos) => {
            if (!node.isText) return true
            const marks = node.marks.filter(
              m => m.type.name === this.name && m.attrs.id === id
            )
            if (marks.length > 0) {
              found = true
              if (dispatch) {
                marks.forEach(mark => {
                  tr.removeMark(pos, pos + node.nodeSize, mark)
                })
              }
            }
            return true
          })
          return found
        },

      // Update attributes (e.g. text) for all spans of a specific comment id
      updateComment:
        (id, newAttrs) =>
        ({ tr, state, dispatch }) => {
          let found = false
          // Collect all ranges first, then apply (safe iteration)
          const ranges = []
          state.doc.descendants((node, pos) => {
            if (!node.isText) return true
            const targetMark = node.marks.find(
              m => m.type.name === this.name && m.attrs.id === id
            )
            if (targetMark) {
              found = true
              ranges.push({ pos, size: node.nodeSize, oldMark: targetMark })
            }
            return true
          })

          if (dispatch && found) {
            // Apply in reverse order so positions don't shift
            ranges.reverse().forEach(({ pos, size, oldMark }) => {
              tr.removeMark(pos, pos + size, oldMark)
              const updatedMark = this.type.create({ ...oldMark.attrs, ...newAttrs })
              tr.addMark(pos, pos + size, updatedMark)
            })
            dispatch(tr)
          }

          return found
        }
    }
  },
})
