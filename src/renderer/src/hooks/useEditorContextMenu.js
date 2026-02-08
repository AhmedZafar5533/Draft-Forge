
import { useState, useCallback } from 'react'

/**
 * Custom Hook to manage Editor Context Menu state and logic.
 * Handles right-click events, spellcheck lookup, and menu positioning.
 * 
 * @param {Editor} editor - The Tiptap editor instance
 * @returns {{ contextMenu, handleContextMenu, closeContextMenu }}
 */
export const useEditorContextMenu = (editor) => {
    const [contextMenu, setContextMenu] = useState({
        isOpen: false,
        x: 0,
        y: 0,
        spellCheckData: null
    })

    const closeContextMenu = useCallback(() => {
        setContextMenu(prev => ({ ...prev, isOpen: false }))
    }, [])

    const handleContextMenu = useCallback(async (e) => {
        e.preventDefault()
        if (!editor) return

        const { clientX, clientY } = e

        // 1. Determine Position
        const pos = editor.view.posAtCoords({ left: clientX, top: clientY })
        let spellCheckData = null

        if (pos) {
            try {
                const resolvedPos = editor.view.state.doc.resolve(pos.pos)
                const parent = resolvedPos.parent
                const parentOffset = resolvedPos.parentOffset
                const parentText = parent.textContent

                // Helper: Check for word characters
                const isWordChar = (char) => /[\w'-]/.test(char)

                // 2. Identify Word Boundaries (Current word under cursor)
                let from = parentOffset
                // Look backwards
                if (from > 0 && from < parentText.length && !isWordChar(parentText[from]) && isWordChar(parentText[from - 1])) {
                    from--
                }
                while (from > 0 && isWordChar(parentText[from - 1])) from--

                // Look forwards
                let to = parentOffset
                if (to < from) to = from
                while (to < parentText.length && isWordChar(parentText[to])) to++

                const word = parentText.slice(from, to)

                // 3. Clean and Validate Word
                const cleanWord = word.replace(/^['-]+|['-]+$/g, '')
                const trimLeft = word.indexOf(cleanWord)
                const trueFrom = from + (trimLeft >= 0 ? trimLeft : 0)

                if (cleanWord && cleanWord.length > 0) {
                    const absFrom = resolvedPos.start() + trueFrom
                    const absTo = resolvedPos.start() + trueFrom + cleanWord.length

                    // 4. Handle Selection Logic
                    // If the click is outside current selection, select the word automatically
                    const { from: selFrom, to: selTo } = editor.state.selection
                    const isClickInSelection = pos.pos >= selFrom && pos.pos <= selTo && (selTo > selFrom)

                    if (!isClickInSelection) {
                        editor.chain().setTextSelection({ from: absFrom, to: absTo }).run()
                    }

                    // 5. Perform Spell Check Lookup (On-Demand)
                    // This is distinct from the sidebar's full document scan.
                    const results = await window.api.spellcheck.checkSpelling(cleanWord)
                    const match = results.find(r => r.word === cleanWord)

                    if (match && match.suggestions) {
                        spellCheckData = {
                            word: match.word,
                            suggestions: match.suggestions,
                            range: { from: absFrom, to: absTo }
                        }
                    }
                }
            } catch (err) {
                console.warn('[ContextMenu] Spell check lookup failed', err)
            }
        }

        setContextMenu({
            isOpen: true,
            x: clientX,
            y: clientY,
            spellCheckData
        })
    }, [editor])

    return {
        contextMenu,
        handleContextMenu,
        closeContextMenu
    }
}
