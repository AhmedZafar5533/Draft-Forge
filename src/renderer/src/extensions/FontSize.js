import { Extension } from '@tiptap/core'
import { fontSizeInPoints } from '../utils/pasteFormatting.js'

/**
 * Custom FontSize extension for TipTap
 * Extends 'textStyle' mark to add font-size attribute
 */
const FontSize = Extension.create({
  name: 'fontSize',

  addOptions() {
    return {
      types: ['textStyle']
    }
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => fontSizeInPoints(element.style.fontSize),
            renderHTML: (attributes) => {
              const size = fontSizeInPoints(attributes.fontSize)
              if (!size) {
                return {}
              }
              return {
                style: `font-size: ${size}pt`
              }
            }
          }
        }
      }
    ]
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize) =>
        ({ chain }) => {
          return chain().setMark('textStyle', { fontSize }).run()
        },
      unsetFontSize:
        () =>
        ({ chain }) => {
          return chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run()
        }
    }
  }
})

export default FontSize
