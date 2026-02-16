import { Extension } from '@tiptap/core'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Plugin, PluginKey } from 'prosemirror-state'
import spellCheckService from '../services/SpellCheckService'

export const SpellHighlight = Extension.create({
    name: 'spellHighlight',

    addCommands() {
        return {
            setSpellCheckFileId: (fileId) => ({ tr, dispatch }) => {
                if (dispatch) {
                    tr.setMeta('spellHighlightFileId', fileId)
                }
                return true
            },
        }
    },

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: new PluginKey('spellHighlight'),
                state: {
                    init() {
                        return {
                            decorations: DecorationSet.empty,
                            activeFileId: null
                        }
                    },
                    apply(tr, prevState) {
                        let { decorations, activeFileId } = prevState

                        // 1. Check for file ID update
                        const newFileId = tr.getMeta('spellHighlightFileId')
                        if (newFileId) {
                            activeFileId = newFileId
                            // Clear decorations on file switch
                            decorations = DecorationSet.empty
                        }

                        // 2. Check for new decorations
                        const newDecorations = tr.getMeta('spellHighlightDecorations')
                        if (newDecorations) {
                            decorations = newDecorations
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
                        const pluginState = editorView.state.plugins.find(p => p.key === 'spellHighlight$')?.getState(editorView.state)

                        if (pluginState && pluginState.activeFileId === documentId) {
                            if (!editorView.isDestroyed) {
                                // Fetch errors directly
                                const errors = spellCheckService.documents.get(documentId)?.flatErrors || []
                                const doc = editorView.state.doc
                                const decorations = []

                                errors.forEach(error => {
                                    // Check strictly within bounds
                                    if (error.offset < doc.content.size && error.offset + error.length <= doc.content.size) {
                                        decorations.push(
                                            Decoration.inline(error.offset, error.offset + error.length, {
                                                class: 'border-b-2 border-red-400 dark:border-red-500 cursor-pointer',
                                                'data-spell-error': 'true',
                                                'data-suggestions': JSON.stringify(error.suggestions || [])
                                            })
                                        )
                                    }
                                })

                                const decorationSet = DecorationSet.create(doc, decorations)
                                const tr = editorView.state.tr.setMeta('spellHighlightDecorations', decorationSet)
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
