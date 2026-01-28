import { Mark, mergeAttributes } from '@tiptap/core';

/**
 * Custom FontSize extension for TipTap
 * Allows selection-based font sizing (not just global)
 */
export const FontSize = Mark.create({
  name: 'fontSize',

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      size: {
        default: null,
        parseHTML: element => element.style.fontSize?.replace('px', '') || null,
        renderHTML: attributes => {
          if (!attributes.size) {
            return {};
          }
          return {
            style: `font-size: ${attributes.size}px`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span',
        getAttrs: element => {
          const size = element.style.fontSize;
          if (!size) return false;
          return { size: size.replace('px', '') };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setFontSize: (size) => ({ chain }) => {
        return chain()
          .setMark(this.name, { size })
          .run();
      },
      unsetFontSize: () => ({ chain }) => {
        return chain()
          .unsetMark(this.name)
          .run();
      },
    };
  },
});

export default FontSize;
