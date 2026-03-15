import { Extension, InputRule } from '@tiptap/core'

export const AutoCapitalize = Extension.create({
    name: 'autoCapitalize',

    addInputRules() {
        return [
            // Capitalize lonely 'i' to 'I'
            new InputRule({
                find: /(?:^|[\s"'(])(i)([\s"',.!?:-])$/,
                handler: ({ state, range, match }) => {
                    const offset = match[0].lastIndexOf(match[1])
                    const insert = 'I' + match[0].slice(offset + 1)
                    const start = range.from + offset
                    const end = range.to
                    state.tr.insertText(insert, start, end)
                }
            }),
            // Capitalize first letter of a sentence or start of the document
            new InputRule({
                find: /(?:^|[.!?]\s+)([a-z])([^A-Z\s]*)([\s"',.!?:-])$/,
                handler: ({ state, range, match }) => {
                    const offset = match[0].lastIndexOf(match[1])
                    const insert = match[1].toUpperCase() + match[0].slice(offset + 1)
                    const start = range.from + offset
                    const end = range.to
                    state.tr.insertText(insert, start, end)
                }
            })
        ]
    }
})
