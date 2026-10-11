import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Fragment, Slice } from '@tiptap/pm/model'
import { normalizePastedHTML } from '../utils/pasteFormatting.js'

const paragraphStyles = {
  marginTop: 'margin-top',
  marginBottom: 'margin-bottom',
  marginLeft: 'margin-left',
  marginRight: 'margin-right',
  textIndent: 'text-indent'
}

const styleAttribute = (name, property) => ({
  default: null,
  parseHTML: (element) => element.style.getPropertyValue(property) || null,
  renderHTML: (attributes) => {
    return attributes[name] ? { style: `${property}: ${attributes[name]}` } : {}
  }
})

const PasteFormatting = Extension.create({
  name: 'pasteFormatting',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: Object.fromEntries(
          Object.entries(paragraphStyles).map(([name, property]) => [
            name,
            styleAttribute(name, property)
          ])
        )
      },
      {
        types: ['textStyle'],
        attributes: {
          letterSpacing: styleAttribute('letterSpacing', 'letter-spacing')
        }
      }
    ]
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPastedHTML: (html, view) => normalizePastedHTML(html, view.dom.ownerDocument),
          transformPasted: (slice, view, plainText) => {
            // Internal clipboard slices can carry mark attributes outside their HTML styles.
            const adaptColors = (fragment) =>
              Fragment.fromArray(
                fragment.content.map((node) => {
                  const marks = node.marks.map((mark) =>
                    mark.type.name === 'textStyle' && mark.attrs.color
                      ? mark.type.create({ ...mark.attrs, color: '' })
                      : mark
                  )
                  return node.copy(adaptColors(node.content)).mark(marks)
                })
              )
            slice = new Slice(adaptColors(slice.content), slice.openStart, slice.openEnd)
            const { selection } = view.state
            // An open clipboard slice normally merges into the empty destination paragraph,
            // discarding the source paragraph's attributes. Keep whole source blocks here.
            if (
              !plainText &&
              selection.$from.parent.isTextblock &&
              selection.$from.parent.content.size === 0 &&
              selection.$from.sameParent(selection.$to) &&
              slice.openStart === 1 &&
              slice.openEnd === 1
            ) {
              return new Slice(slice.content, 0, 0)
            }
            return slice
          }
        }
      })
    ]
  }
})

export default PasteFormatting
