import { Extension } from '@tiptap/core'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Plugin, PluginKey } from 'prosemirror-state'
import spellCheckService from '../services/SpellCheckService'
import { buildOffsetMap } from '../utils/pmOffsetMap'

export const spellHighlightKey = new PluginKey('spellHighlight')

export const SpellHighlight = Extension.create({
    name: 'spellHighlight',

    addCommands() {
        return {
            setSpellCheckFileId: (fileId) => ({ tr, dispatch }) => {
                if (dispatch) {
                    tr.setMeta(spellHighlightKey, { type: 'fileId', fileId })
                }
                return true
            },
        }
    },

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: spellHighlightKey,
                state: {
                    init() {
                        return {
                            decorations: DecorationSet.empty,
                            activeFileId: null
                        }
                    },
                    apply(tr, prevState) {
                        let { decorations, activeFileId } = prevState

                        // 1. Check for file ID or decor updates
                        const meta = tr.getMeta(spellHighlightKey)
                        if (meta) {
                            if (meta.type === 'fileId') {
                                activeFileId = meta.fileId
                                decorations = DecorationSet.empty
                            } else if (meta.type === 'decorations') {
                                decorations = meta.decorations
                            }
                        } else {
                            // Map existing decorations
                            decorations = decorations.map(tr.mapping, tr.doc)
                        }

                        return { decorations, activeFileId }
                    }
                },
                props: {
                    decorations(state) {
                        return this.getState(state).decorations
                    },
                    // Add attributes to the editor (optional)
                    attributes: {
                        spellcheck: 'false' // Ensure native spellcheck is disabled
                    }
                },
                view(editorView) {
                    const updateDecorations = (documentId) => {
                        // Check if this update is for our active file
                        const pluginState = spellHighlightKey.getState(editorView.state)

                        if (pluginState && pluginState.activeFileId === documentId) {
                            if (!editorView.isDestroyed) {
                                // Fetch errors directly
                                const errors = spellCheckService.documents.get(documentId)?.flatErrors || []
                                const doc = editorView.state.doc
                                const decorations = []

                                // Build offset map to translate flat string offsets to PM positions
                                const offsetMap = buildOffsetMap(doc, '\n')

                                errors.forEach(error => {
                                    const from = offsetMap.map[error.globalStart]
                                    const to = offsetMap.map[error.globalEnd]

                                    if (from != null && to != null && from < to && to <= doc.content.size) {
                                        decorations.push(
                                            Decoration.inline(from, to, {
                                                class: 'spell-squiggle',
                                                'data-spell-error': 'true',
                                                'data-suggestions': JSON.stringify(error.suggestions || [])
                                            })
                                        )
                                    }
                                })

                                const decorationSet = DecorationSet.create(doc, decorations)
                                const tr = editorView.state.tr.setMeta(spellHighlightKey, { type: 'decorations', decorations: decorationSet })
                                editorView.dispatch(tr)
                            }
                        }
                    }

                    // Subscribe to spell check service
                    const unsubscribe = spellCheckService.subscribe((documentId) => {
                        updateDecorations(documentId)
                    })

                    return {
                        destroy() {
                            unsubscribe()
                        }
                    }
                }
            })
        ]
    }
})
