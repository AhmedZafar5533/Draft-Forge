import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import { DecorationSet, Decoration } from 'prosemirror-view'
import { buildOffsetMap } from '../utils/pmOffsetMap'

export const grammarPluginKey = new PluginKey('grammarHighlight')

export const GrammarHighlight = Extension.create({
    name: 'grammarHighlight',

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: grammarPluginKey,
                state: {
                    init() {
                        return DecorationSet.empty
                    },
                    apply(tr, oldSet) {
                        const issues = tr.getMeta(grammarPluginKey)
                        if (issues) {
                            return buildDecorationSet(issues, tr.doc)
                        }
                        // If doc changed, map existing decorations to new positions
                        if (tr.docChanged) {
                            return oldSet.map(tr.mapping, tr.doc)
                        }
                        return oldSet
                    }
                },
                props: {
                    decorations(state) {
                        return grammarPluginKey.getState(state)
                    }
                }
            })
        ]
    }
})

function buildDecorationSet(issues, doc) {
    const offsetMap = buildOffsetMap(doc, '\n')
    const decos = []

    for (const issue of issues) {
        const from = offsetMap.map[issue.start]
        const to = offsetMap.map[issue.end]

        if (from == null || to == null || from >= to || to > doc.content.size) {
            continue
        }

        const isGrammar = issue.type === 'grammar'

        decos.push(
            Decoration.inline(from, to, {
                class: isGrammar ? 'grammar-squiggle-grammar' : 'grammar-squiggle-style',
                'data-grammar-msg': issue.message,
                'data-grammar-rule': issue.ruleId,
                'data-grammar-fixes': JSON.stringify(issue.expected || [])
            })
        )
    }

    return DecorationSet.create(doc, decos)
}
