
import { Extension } from '@tiptap/core'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Plugin, PluginKey } from 'prosemirror-state'

export const Search = Extension.create({
    name: 'search',

    addOptions() {
        return {
            searchTerm: '',
            searchResultClass: 'search-result',
            searchResultCurrentClass: 'search-result-current',
        }
    },

    addStorage() {
        return {
            searchTerm: '',
            results: [],
            currentIndex: -1,
        }
    },

    addCommands() {
        return {
            setSearchTerm:
                (searchTerm) =>
                    ({ editor, tr, dispatch }) => {
                        this.storage.searchTerm = searchTerm
                        this.storage.currentIndex = -1 // Reset index on new search

                        // Trigger update to refresh decorations
                        if (dispatch) {
                            // We can just use a metadata transaction to trigger plugin update
                            editor.view.dispatch(editor.state.tr.setMeta('search', { searchTerm }))
                        }
                        return true
                    },

            clearSearch:
                () =>
                    ({ editor, dispatch }) => {
                        this.storage.searchTerm = ''
                        this.storage.results = []
                        this.storage.currentIndex = -1

                        if (dispatch) {
                            editor.view.dispatch(editor.state.tr.setMeta('search', { clear: true }))
                        }
                        return true
                    },

            findNext:
                () =>
                    ({ editor, view }) => {
                        const { results, currentIndex } = this.storage
                        if (results.length === 0) return false

                        const nextIndex = (currentIndex + 1) % results.length
                        this.storage.currentIndex = nextIndex

                        const position = results[nextIndex]
                        if (position) {
                            // Scroll to view and select (optional, maybe just scroll)
                            // We want to update the "current" highlighting decoration
                            // And scroll the view

                            const tr = editor.state.tr

                            // Select only if we want to move cursor? 
                            // User requirement: "user view should follow the word as you navigate"
                            // "pressing enter should navigate to those words"

                            tr.setSelection(editor.state.selection.constructor.near(editor.state.doc.resolve(position.from)))
                            tr.scrollIntoView()

                            // Trigger decoration update for "current" class
                            view.dispatch(tr.setMeta('search', { move: true }))

                            // Manually scroll to the element (fallback)
                            requestAnimationFrame(() => {
                                const current = view.dom.querySelector(`.${this.options.searchResultCurrentClass}`)
                                if (current) {
                                    current.scrollIntoView({ behavior: 'smooth', block: 'center' })
                                }
                            })

                            return true
                        }
                        return false
                    },

            findPrevious:
                () =>
                    ({ editor, view }) => {
                        const { results, currentIndex } = this.storage
                        if (results.length === 0) return false

                        let prevIndex = currentIndex - 1
                        if (prevIndex < 0) prevIndex = results.length - 1

                        this.storage.currentIndex = prevIndex

                        const position = results[prevIndex]
                        if (position) {
                            const tr = editor.state.tr
                            tr.setSelection(editor.state.selection.constructor.near(editor.state.doc.resolve(position.from)))
                            tr.scrollIntoView()

                            view.dispatch(tr.setMeta('search', { move: true }))

                            requestAnimationFrame(() => {
                                const current = view.dom.querySelector(`.${this.options.searchResultCurrentClass}`)
                                if (current) {
                                    current.scrollIntoView({ behavior: 'smooth', block: 'center' })
                                }
                            })

                            return true
                        }
                        return false
                    },

            replace:
                (replacement) =>
                    ({ editor, state, dispatch }) => {
                        const { results, currentIndex } = this.storage
                        if (results.length === 0 || currentIndex === -1) return false

                        const currentResult = results[currentIndex]
                        if (!currentResult) return false

                        if (dispatch) {
                            // Replace text
                            const tr = state.tr.insertText(replacement, currentResult.from, currentResult.to)

                            // Let the search plugin update results automatically via apply()
                            // But we might want to keep the current index or move to next
                            // Since the current match is gone, we should probably check the next one.

                            editor.view.dispatch(tr)

                            // Re-trigger search to update indices? 
                            // The `apply` method handles doc changes, mapping old results.
                            // But the current match is now different text, so it won't match "searchTerm" anymore.
                            // The `currentIndex` should probably stay same (so it points to the *next* match which shifts into this slot)
                            // or loop.

                            // We should probably trigger findNext() after replace?
                            // Or just let the user click?
                            // Standard behavior: Replace, then select the next match.

                            // We need to wait for transaction to apply.
                            // We can chain commands? 
                        }
                        return true
                    },

            replaceAll:
                (replacement) =>
                    ({ editor, state, dispatch }) => {
                        const { results } = this.storage
                        if (results.length === 0) return false

                        if (dispatch) {
                            const tr = state.tr

                            // Replace in reverse order to preserve offsets
                            // But `results` are decorated on `doc`. 
                            // We must be careful if we are iterating.
                            // Results are likely sorted by position.

                            // Clone results to sort reverse
                            const sortedResults = [...results].sort((a, b) => b.from - a.from)

                            sortedResults.forEach(result => {
                                tr.insertText(replacement, result.from, result.to)
                            })

                            editor.view.dispatch(tr)
                        }
                        return true
                    }
        }
    },

    addProseMirrorPlugins() {
        const extensionThis = this

        return [
            new Plugin({
                key: new PluginKey('search'),
                state: {
                    init() {
                        return DecorationSet.empty
                    },
                    apply(tr, oldSet, oldState, newState) {
                        const searchTerm = extensionThis.storage.searchTerm

                        if (!searchTerm) {
                            extensionThis.storage.results = []
                            return DecorationSet.empty
                        }

                        // If document changed or search term changed, recalculate
                        if (!tr.docChanged && !tr.getMeta('search')) {
                            return oldSet.map(tr.mapping, tr.doc)
                        }

                        const { doc } = newState
                        const decorations = []
                        const results = []

                        const lowerSearchTerm = searchTerm.toLowerCase()

                        doc.descendants((node, pos) => {
                            if (node.isText) {
                                const text = node.text
                                const lowerText = text.toLowerCase()

                                let index = lowerText.indexOf(lowerSearchTerm)
                                while (index >= 0) {
                                    const from = pos + index
                                    const to = from + lowerSearchTerm.length

                                    results.push({ from, to })

                                    // We'll determine "current" class later or here if we knew
                                    // But wait, apply() returns the state storage.
                                    // We can't easily update this.storage in apply() synchronously for rendering 
                                    // if we rely on it... actually we can usage storage as a cache.

                                    index = lowerText.indexOf(lowerSearchTerm, index + 1)
                                }
                            }
                        })

                        // Update storage results
                        extensionThis.storage.results = results

                        // If we have results but no index, or index invalid, set to 0? 
                        // Or keep -1 until user navigates? 
                        // Often "Find" jumps to first result immediately.
                        // Requirement: "pressing enter should navigate" - implies manual trigger?
                        // "highlight matching things" - initial state
                        // Let's keep index where it is if possible, or reset if it's out of bounds?
                        // If results changed, we should probably try to map the old index?
                        // For simplicity, if results change drastically, maybe keep index if < length
                        // But if text changed, indices shift. logic is complex.
                        // Let's just clamp the index.

                        if (extensionThis.storage.currentIndex >= results.length) {
                            extensionThis.storage.currentIndex = results.length > 0 ? 0 : -1
                        }

                        // Generate decorations
                        results.forEach((res, i) => {
                            const isCurrent = i === extensionThis.storage.currentIndex
                            const className = isCurrent
                                ? extensionThis.options.searchResultCurrentClass
                                : extensionThis.options.searchResultClass

                            decorations.push(
                                Decoration.inline(res.from, res.to, { class: className })
                            )
                        })

                        return DecorationSet.create(doc, decorations)
                    },
                },
                props: {
                    decorations(state) {
                        return this.getState(state)
                    }
                }
            }),
        ]
    },
})
