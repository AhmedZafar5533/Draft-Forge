import { Extension } from '@tiptap/core'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Plugin, PluginKey } from 'prosemirror-state'
import spellCheckService from '../services/SpellCheckService'

export const spellHighlightKey = new PluginKey('spellHighlight')

// ── WeakMap cache ───────────────────────────────────────────────
// Maps each ProseMirror Node reference → Array of node-local error objects.
//
// IMPORTANT: we cache LOCAL error data (offsets relative to the node's own
// text), NOT Decoration objects. Decorations embed absolute PM positions
// and would become stale whenever other nodes are inserted/deleted above
// the cached node. By caching local data we can always reconstruct correct
// Decoration objects using the current `pos` from doc.descendants().
//
// Because ProseMirror is a persistent data structure, only the node(s)
// that were actually modified in a transaction receive a new object
// reference. All other nodes keep their identity, so a WeakMap lookup
// returns the previously sliced error list for "free" without scanning
// the full flatErrors array again.
//
// Declared outside the Plugin so the cache persists for the entire
// lifetime of the editor page.
let spellCache = new WeakMap()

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

                        const meta = tr.getMeta(spellHighlightKey)
                        if (meta) {
                            if (meta.type === 'fileId') {
                                // File switched — reset decorations.
                                // The new doc's nodes are different objects so the
                                // WeakMap entries from the old doc are automatically
                                // unreachable and will be GC'd.
                                activeFileId = meta.fileId
                                decorations = DecorationSet.empty
                            } else if (meta.type === 'decorations') {
                                // Fresh decoration set computed by updateDecorations()
                                decorations = meta.decorations
                            }
                        } else if (tr.docChanged) {
                            // Map surviving decorations to their new positions.
                            // Changed nodes have new object identities, so their
                            // WeakMap cache entries are automatically invalidated
                            // (new node reference = cache miss on next updateDecorations).
                            decorations = decorations.map(tr.mapping, tr.doc)
                        }

                        return { decorations, activeFileId }
                    }
                },
                props: {
                    decorations(state) {
                        return this.getState(state).decorations
                    },
                    attributes: {
                        spellcheck: 'false'
                    }
                },
                view(editorView) {
                    const updateDecorations = (documentId) => {
                        const pluginState = spellHighlightKey.getState(editorView.state)
                        if (!pluginState || pluginState.activeFileId !== documentId) return
                        if (editorView.isDestroyed) return

                        // Grab the flat error list produced by the worker.
                        // These are plain-text offsets (globalStart / globalEnd)
                        // over the full document text (textblocks joined with '\n').
                        const errors = spellCheckService.documents.get(documentId)?.flatErrors || []
                        const doc = editorView.state.doc

                        // Pre-sort errors by globalStart once so per-node slicing
                        // can use an early-break linear scan (O(n) amortised total).
                        const sorted = errors.slice().sort((a, b) => a.globalStart - b.globalStart)

                        const ignoreVer = spellCheckService.ignoreVersion || 0
                        const dictVer = spellCheckService.dictionaryVersion || 0
                        const currentFiltersVersion = ignoreVer + dictVer

                        if (editorView._spellCacheVersion !== currentFiltersVersion) {
                            spellCache = new WeakMap()
                            editorView._spellCacheVersion = currentFiltersVersion
                        }

                        // ── Node-level cached decoration builder ──────────────
                        // Walk every textblock via doc.descendants().
                        //
                        // Cache hit  → reuse the local error slice for this node
                        //              (skip the O(errors) scan entirely)
                        // Cache miss → slice errors that fall within this node's
                        //              text range and store them
                        //
                        // In both cases we always re-create Decoration.inline()
                        // objects using the CURRENT `pos` so positions are correct
                        // even when the node has moved in the document.
                        const allDecos = []
                        let textOffset = 0  // running plain-text offset (same convention as buildOffsetMap + worker)

                        doc.descendants((node, pos) => {
                            if (!node.isTextblock) return

                            const nodeTextLen   = node.textContent.length
                            const nodeTextStart = textOffset
                            const nodeTextEnd   = textOffset + nodeTextLen

                            // ──── Resolve local errors ────────────────────────
                            let localErrors
                            if (spellCache.has(node)) {
                                // Cache hit: reuse the previously sliced error list.
                                localErrors = spellCache.get(node)
                            } else {
                                // Cache miss: slice global errors for this node's range.
                                // Store node-relative offsets so the cache stays valid
                                // regardless of where the node sits in the document.
                                localErrors = []
                                for (const error of sorted) {
                                    if (error.globalStart < nodeTextStart) continue
                                    if (error.globalStart >= nodeTextEnd) break
                                    localErrors.push({
                                        localFrom:   error.globalStart - nodeTextStart,
                                        localTo:     error.globalEnd   - nodeTextStart,
                                        suggestions: error.suggestions
                                    })
                                }
                                spellCache.set(node, localErrors)
                            }

                            // ──── Build Decoration objects using current `pos` ─
                            for (const le of localErrors) {
                                const from = pos + 1 + le.localFrom
                                const to   = pos + 1 + le.localTo

                                if (from >= to || to > doc.content.size) continue

                                allDecos.push(
                                    Decoration.inline(from, to, {
                                        class: 'spell-squiggle',
                                        'data-spell-error': 'true',
                                        'data-suggestions': JSON.stringify(le.suggestions || [])
                                    })
                                )
                            }

                            // Advance by nodeTextLen + 1 ('\n' separator between textblocks)
                            textOffset += nodeTextLen + 1
                        })

                        const decorationSet = DecorationSet.create(doc, allDecos)
                        const tr = editorView.state.tr.setMeta(spellHighlightKey, {
                            type: 'decorations',
                            decorations: decorationSet
                        })
                        editorView.dispatch(tr)
                    }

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
