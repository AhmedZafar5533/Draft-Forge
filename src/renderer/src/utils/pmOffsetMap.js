/**
 * pmOffsetMap.js
 * Maps plain-text character offsets (from Harper) to ProseMirror document positions.
 *
 * ProseMirror positions ≠ character positions:
 *  - Every block node opening costs +1 in the PM position count
 *  - Harper returns plain-text offsets (0-indexed character positions)
 *
 * This utility builds an array where map[textOffset] = pmPosition.
 */

/**
 * Build a lookup array: textOffset → ProseMirror position.
 *
 * @param {PMNode} doc - The ProseMirror document node
 * @param {string} blockSeparator - The separator used between blocks when extracting text (default '\n')
 * @returns {Int32Array} map where map[i] is the PM position for text character i
 */
export function buildOffsetMap(doc, blockSeparator = '\n') {
    // Upper bound: content size + extra for block separators
    const map = new Int32Array(doc.content.size + 1)
    let textPos = 0
    let isFirstBlock = true

    doc.descendants((node, pmPos) => {
        if (node.isBlock && node.isTextblock) {
            // Add separator position for block boundaries (except first block)
            if (!isFirstBlock && blockSeparator.length > 0) {
                for (let i = 0; i < blockSeparator.length; i++) {
                    map[textPos++] = pmPos
                }
            }
            isFirstBlock = false
            return true // continue into children
        }

        if (node.isText) {
            for (let i = 0; i < node.text.length; i++) {
                map[textPos++] = pmPos + i
            }
            return false
        }

        if (node.type.name === 'hardBreak') {
            map[textPos++] = pmPos
            return false
        }

        // Containers (doc, list, blockquote, listItem): recurse
        if (node.isBlock && !node.isTextblock) {
            return true
        }

        // Leaf nodes without text (hr, image): skip
        return false
    })

    // Sentinel: point past the last character to doc end
    map[textPos] = doc.content.size

    return { map, length: textPos }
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
