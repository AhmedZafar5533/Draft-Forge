/**
 * pmOffsetMap.js
 * Maps plain-text character offsets to ProseMirror document positions.
 *
 * ProseMirror positions ≠ character positions:
 *  - Every block node opening/closing costs +1 in the PM position count
 *  - Spell/grammar checkers return plain-text offsets (0-indexed character positions)
 *
 * IMPORTANT: Both the text extraction AND the offset map must be produced by the
 * SAME traversal so they are byte-for-byte identical. Any mismatch causes squiggles
 * to land in the wrong place, with the drift accumulating further down the document.
 */

/**
 * Build a lookup array (textOffset → ProseMirror position) AND the equivalent
 * flat text string in ONE synchronized pass through the document tree.
 *
 * @param {PMNode} doc - The ProseMirror document node
 * @param {string} blockSeparator - Separator inserted between blocks (default '\n')
 * @returns {{ map: Int32Array, text: string, length: number }}
 */
export function buildOffsetMap(doc, blockSeparator = '\n') {
    // Upper bound for the map array
    const map = new Int32Array(doc.content.size + blockSeparator.length + 2)
    const textParts = []
    let textPos = 0
    let isFirstBlock = true
    // PM position immediately after the last character we processed.
    // Used as the map target for block-separator characters, which have no PM token.
    let lastPmEndPos = 1

    doc.descendants((node, pmPos) => {
        if (node.isBlock && node.isTextblock) {
            if (!isFirstBlock && blockSeparator.length > 0) {
                // Separator maps to the position right after the previous block's
                // last character — NOT the start of the next block.
                for (let i = 0; i < blockSeparator.length; i++) {
                    map[textPos++] = lastPmEndPos
                }
                textParts.push(blockSeparator)
            }
            isFirstBlock = false
            return true // descend into children
        }

        if (node.isText) {
            const t = node.text
            for (let i = 0; i < t.length; i++) {
                map[textPos++] = pmPos + i
            }
            lastPmEndPos = pmPos + t.length
            textParts.push(t)
            return false
        }

        if (node.type.name === 'hardBreak') {
            map[textPos++] = pmPos
            lastPmEndPos = pmPos + 1
            textParts.push('\n')
            return false
        }

        // Container nodes (doc, list, blockquote, listItem): recurse
        if (node.isBlock && !node.isTextblock) {
            return true
        }

        // Leaf nodes without text (hr, image): skip
        return false
    })

    // Sentinel: map the position one past the end to doc.content.size
    map[textPos] = doc.content.size

    return { map, text: textParts.join(''), length: textPos }
}

/**
 * Convert a plain-text offset to a ProseMirror position using a pre-built map.
 *
 * @param {{ map: Int32Array, length: number }} offsetMap
 * @param {number} textOffset
 * @returns {number|null} ProseMirror position, or null if out of bounds
 */
export function textOffsetToPmPos(offsetMap, textOffset) {
    if (textOffset < 0 || textOffset > offsetMap.length) return null
    return offsetMap.map[textOffset]
}
