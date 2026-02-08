
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { useStore } from '../store/store'

/**
 * Helper to extract text from a ProseMirror document while maintaining 
 * a mapping from text indices back to document positions.
 * 
 * @param {Node} doc - The ProseMirror document node
 * @returns {{ text: string, mappings: Array<{textStart: number, textEnd: number, nodeFrom: number}> }}
 */
const extractTextWithMappings = (doc) => {
    let text = ''
    const mappings = []

    doc.descendants((node, pos) => {
        if (node.isText) {
            mappings.push({
                textStart: text.length,
                textEnd: text.length + node.text.length,
                nodeFrom: pos
            })
            text += node.text
        } else if (node.isBlock) {
            // Add a space separator for blocks to ensure words don't merge
            text += ' '
        }
    })

    return { text, mappings }
}

export const SpellCheck = Extension.create({
    name: 'spellCheck',

    addCommands() {
        return {
            runSpellCheck: () => ({ view }) => {
                if (view && view.runSpellCheck) {
                    view.runSpellCheck()
                    return true
                }
                return false
            }
        }
    },

    addProseMirrorPlugins() {
        // Unique key for the plugin state
        const key = new PluginKey('spellCheck')

        return [
            new Plugin({
                key,
                state: {
                    init() {
                        return DecorationSet.empty
                    },
                    apply(tr, oldDecos) {
                        // Check if we have new decorations sourced from the meta transaction
                        const meta = tr.getMeta('spellCheck')
                        if (meta && meta.decorations) {
                            return meta.decorations
                        }
                        // Otherwise, map existing decorations forward through changes
                        return oldDecos.map(tr.mapping, tr.doc)
                    }
                },
                view(editorView) {
                    let timeout
                    let isScanning = false

                    // Core Spell Check Logic
                    const scan = async () => {
                        // 1. Capture document state at start of scan
                        const startDoc = editorView.state.doc

                        // 2. Extract text efficiently
                        const { text, mappings } = extractTextWithMappings(startDoc)

                        isScanning = true

                        try {
                            // 3. Perform Async Check (Main Process)
                            // This uses the restored IPC handler which runs synchronously in chunks
                            const results = await window.api.spellcheck.checkSpelling(text)

                            // 4. Verification: Ensure doc hasn't changed during async op
                            if (!editorView.state.doc.eq(startDoc)) {
                                // Document changed, results are invalid. Abort.
                                return
                            }

                            // 5. Map results to decorations
                            const decorations = []

                            results.forEach(({ word, index, length }) => {
                                // Find the specific text node mapping that contains this error
                                const mapping = mappings.find(m => index >= m.textStart && index < m.textEnd)

                                if (mapping) {
                                    const offset = index - mapping.textStart

                                    // Safety check for bounds
                                    if (offset >= 0) {
                                        const from = mapping.nodeFrom + offset
                                        const to = from + length

                                        // Create Decoration
                                        decorations.push(
                                            Decoration.inline(from, to, {
                                                class: 'spell-error border-b-2 border-red-400/50 hover:bg-red-100 dark:hover:bg-red-900/30 cursor-pointer transition-colors',
                                                'data-word': word
                                            })
                                        )
                                    }
                                }
                            })

                            // 6. Dispatch Decorations to Editor State
                            if (!editorView.isDestroyed) {
                                const tr = editorView.state.tr
                                tr.setMeta('spellCheck', { decorations: DecorationSet.create(startDoc, decorations) })
                                editorView.dispatch(tr)
                            }

                        } catch (e) {
                            console.error('[SpellCheck] Scan error:', e)
                        } finally {
                            isScanning = false
                        }
                    }

                    // Expose scan method for commands
                    editorView.runSpellCheck = scan

                    // Trigger initial scan
                    scan()

                    return {
                        update(view, prevState) {
                            const docChanged = !view.state.doc.eq(prevState.doc)

                            // 1. Handle Re-scan on Change
                            if (docChanged) {
                                clearTimeout(timeout)
                                timeout = setTimeout(scan, 1000) // Debounce 1s
                            }

                            // 2. Sync Errors to Store
                            // We access the plugin state using the captured key
                            const oldDecos = key.getState(prevState)
                            const newDecos = key.getState(view.state)

                            // If decorations changed (either new scan results OR mapping updates)
                            if (docChanged || oldDecos !== newDecos) {
                                const errors = []

                                if (newDecos) {
                                    // Extract error data from the current decorations
                                    newDecos.find().forEach(deco => {
                                        const word = deco.spec['data-word']
                                        if (word) {
                                            errors.push({
                                                word,
                                                from: deco.from,
                                                to: deco.to,
                                                index: errors.length // stable-ish id for reacting keys
                                            })
                                        }
                                    })
                                }

                                // Update Global Store
                                // Use getState() to avoid react hook rules outside component
                                useStore.getState().setSpellCheckErrors(errors)
                            }
                        },
                        destroy() {
                            clearTimeout(timeout)
                        }
                    }
                },
                props: {
                    decorations(state) {
                        return this.getState(state)
                    }
                }
            })
        ]
    }
})
