/**
 * spellcheck.worker.js
 * Background worker for heavy text processing (splitting, hashing, diffing)
 * Supports INCREMENTAL updates: only the changed paragraph is re-processed on edits.
 */

const MAX_CHUNK_SIZE = 2000

// Document Registry: Map<documentId, { chunks, flatErrors, textLength, ignoredWords: Set<string> }>
const documents = new Map()

// Word Cache (Global across all docs)
const knownWords = new Set()
const misspelledWords = new Set()
const ignoredWords = new Set()

/**
 * Fast deterministic hash for change detection
 */
function hashContent(text) {
    if (!text) return '0'
    let hash = 0
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) - hash) + text.charCodeAt(i)
        hash |= 0
    }
    return text.length + '-' + hash.toString(36)
}

/**
 * Split document into logical chunks (paragraphs)
 */
function splitIntoChunks(text) {
    if (!text) return []

    const result = []
    let currentIndex = 0
    const len = text.length

    while (currentIndex < len) {
        let limit = Math.min(currentIndex + MAX_CHUNK_SIZE, len)
        let splitIndex = -1

        let nextNewline = text.indexOf('\n', currentIndex)
        if (nextNewline !== -1 && nextNewline < limit) {
            splitIndex = nextNewline + 1
        } else {
            if (limit < len) {
                let lastSpace = text.lastIndexOf(' ', limit)
                if (lastSpace > currentIndex) {
                    splitIndex = lastSpace + 1
                }
            }
        }

        if (splitIndex === -1) {
            splitIndex = limit
        }

        const chunkText = text.slice(currentIndex, splitIndex)
        result.push({
            id: result.length,
            text: chunkText,
            hash: hashContent(chunkText),
            startOffset: currentIndex
        })
        currentIndex = splitIndex
    }

    return result
}

/**
 * Extract unique words from text that haven't been checked yet
 */
function extractUnknownWords(text, docIgnoredWords = new Set()) {
    if (!text) return []
    const wordRegex = /[a-zA-Z]+(?:['’][a-zA-Z]+)?/g
    const unique = new Set()
    let match

    while ((match = wordRegex.exec(text)) !== null) {
        const word = match[0]
        if (knownWords.has(word) || misspelledWords.has(word) || ignoredWords.has(word) || docIgnoredWords.has(word)) {
            continue
        }
        if (word.length < 2) continue
        if (word === word.toUpperCase() && word.length <= 4) continue
        unique.add(word)
    }
    return Array.from(unique)
}

/**
 * Scan chunks and generate error list using cached word status
 */
function generateErrors(doc) {
    const flatErrors = []
    const docIgnoredWords = doc.ignoredWords || new Set()

    for (const chunk of doc.chunks) {
        if (!chunk.text) continue

        if (!chunk._analyzed) {
            chunk._cachedErrors = []
            const wordRegex = /[a-zA-Z]+(?:['’][a-zA-Z]+)?/g
            let match
            while ((match = wordRegex.exec(chunk.text)) !== null) {
                const word = match[0]
                if (misspelledWords.has(word)) {
                    chunk._cachedErrors.push({ word, localIndex: match.index })
                }
            }
            chunk._analyzed = true
        }

        for (const err of chunk._cachedErrors) {
            const word = err.word
            if (docIgnoredWords.has(word)) continue

            const localIndex = err.localIndex
            const contextBefore = chunk.text.slice(Math.max(0, localIndex - 20), localIndex)
            const contextAfter = chunk.text.slice(
                localIndex + word.length,
                Math.min(chunk.text.length, localIndex + word.length + 20)
            )

            const hash = `${word}|${contextBefore}|${contextAfter}`
            if (doc.ignoredWordsOnce && doc.ignoredWordsOnce.has(hash)) continue

            const globalStart = chunk.startOffset + localIndex
            flatErrors.push({
                word,
                localIndex,
                globalStart,
                globalEnd: globalStart + word.length,
                chunkId: chunk.id,
                context: {
                    before: contextBefore,
                    after: contextAfter
                }
            })
        }
    }
    return flatErrors
}


/**
 * Handle incoming messages
 */
self.onmessage = (e) => {
    const { type, payload } = e.data

    switch (type) {
        case 'PROCESS_DOCUMENT':
            handleProcessDocument(payload)
            break

        case 'PROCESS_DOCUMENT_JSON':
            handleProcessDocumentJSON(payload)
            break

        case 'UPDATE_PARAGRAPH':
            handleUpdateParagraph(payload)
            break

        case 'CHECK_WORDS_RESULT':
            handleCheckWordsResult(payload)
            break

        case 'DICTIONARY_UPDATE':
            handleDictionaryUpdate(payload)
            break

        case 'IGNORE_WORD':
            handleIgnoreWord(payload)
            break

        case 'IGNORE_WORD_ONCE':
            handleIgnoreWordOnce(payload)
            break

        case 'CLEAR_DOCUMENT':
            documents.delete(payload.documentId)
            break

        case 'CLEAR_ALL':
            documents.clear()
            knownWords.clear()
            misspelledWords.clear()
            ignoredWords.clear()
            break

        case 'REFRESH_DOCUMENT':
            if (documents.has(payload.documentId)) {
                const doc = documents.get(payload.documentId)
                if (payload.ignoredWords) {
                    doc.ignoredWords = new Set(payload.ignoredWords)
                }
                if (payload.ignoredWordsOnce) {
                    doc.ignoredWordsOnce = new Set(payload.ignoredWordsOnce)
                }
                const errors = generateErrors(doc)
                doc.flatErrors = errors
                self.postMessage({
                    type: 'COMMIT',
                    payload: { documentId: payload.documentId, errors }
                })
            }
            break
    }
}

/**
 * FULL document scan — used only on initial load / file switch
 */
function handleProcessDocument({ documentId, text, ignoredWords, ignoredWordsOnce }) {
    const docIgnoredWords = ignoredWords ? new Set(ignoredWords) : new Set()
    const docIgnoredWordsOnce = ignoredWordsOnce ? new Set(ignoredWordsOnce) : new Set()
    const newChunks = splitIntoChunks(text)
    const uniqueUnknown = extractUnknownWords(text, docIgnoredWords)

    const docState = {
        chunks: newChunks,
        flatErrors: [],
        textLength: text.length,
        ignoredWords: docIgnoredWords,
        ignoredWordsOnce: docIgnoredWordsOnce
    }
    documents.set(documentId, docState)

    if (uniqueUnknown.length > 0) {
        self.postMessage({
            type: 'CHECK_WORDS',
            payload: { documentId, words: uniqueUnknown }
        })
    } else {
        const errors = generateErrors(docState)
        docState.flatErrors = errors
        self.postMessage({
            type: 'COMMIT',
            payload: { documentId, errors }
        })
    }
}

/**
 * Extract plain text from ProseMirror JSON structure.
 * Mirrors Grammar sidebar's extractText — runs OFF the main thread in the worker.
 * Uses Array.map + join (fast in V8) instead of ProseMirror's textBetween (string += concat).
 */
const TEXTBLOCK_TYPES = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])

function extractTextFromJSON(node) {
    if (!node) return ''
    if (typeof node === 'string') return node
    if (node.text) return node.text
    if (node.type === 'hardBreak') return '\n'

    if (!node.content || !Array.isArray(node.content) || node.content.length === 0) {
        return ''
    }

    const childTexts = node.content.map(extractTextFromJSON).filter(t => t !== '')

    // Text blocks (paragraph, heading) — join inline children directly
    // Container blocks (doc, list, blockquote) — join with newlines
    if (TEXTBLOCK_TYPES.has(node.type)) {
        return childTexts.join('')
    } else {
        return childTexts.join('\n')
    }
}

/**
 * Process document from JSON — text extraction happens HERE (off main thread)
 * instead of on the main thread via editor.getText()
 */
function handleProcessDocumentJSON({ documentId, json, ignoredWords, ignoredWordsOnce }) {
    const text = extractTextFromJSON(json)
    handleProcessDocument({ documentId, text, ignoredWords, ignoredWordsOnce })
}

/**
 * INCREMENTAL update — used on every edit
 * Only processes the changed paragraph, not the entire document.
 * 
 * paragraphText: plain text of the changed paragraph
 * paragraphOffset: character offset of the paragraph start within the full document
 * fullLength: full document text length (for adjusting subsequent chunk offsets)
 */
function handleUpdateParagraph({ documentId, paragraphText, paragraphOffset, fullLength, ignoredWords, ignoredWordsOnce }) {
    const doc = documents.get(documentId)
    if (!doc) {
        // No prior state — fall back to full scan approach
        // The service should call PROCESS_DOCUMENT instead
        return
    }

    // 1. Find which chunk(s) overlap the changed region
    const paragraphEnd = paragraphOffset + paragraphText.length
    const oldFullLength = doc.textLength || 0
    const suffixLength = fullLength - paragraphEnd
    const oldParagraphEnd = oldFullLength - suffixLength
    const oldChunks = doc.chunks

    // Find the range of chunks that are fully or partially covered
    let firstIdx = -1
    let lastIdx = -1
    for (let i = 0; i < oldChunks.length; i++) {
        const c = oldChunks[i]
        const cEnd = c.startOffset + c.text.length
        if (firstIdx === -1 && cEnd > paragraphOffset) {
            firstIdx = i
        }
        if (c.startOffset < oldParagraphEnd) {
            lastIdx = i
        }
    }

    if (firstIdx === -1) {
        // Paragraph is beyond all existing chunks (text was appended)
        firstIdx = oldChunks.length
        lastIdx = oldChunks.length - 1
    }

    // 2. Calculate the old length of the region these chunks covered
    const oldRegionStart = firstIdx < oldChunks.length ? oldChunks[firstIdx].startOffset : paragraphOffset
    let oldRegionEnd = oldRegionStart
    if (lastIdx >= 0 && lastIdx < oldChunks.length) {
        const lc = oldChunks[lastIdx]
        oldRegionEnd = lc.startOffset + lc.text.length
    }
    const oldRegionLength = oldRegionEnd - oldRegionStart

    // 3. Build the replacement chunk for the changed paragraph
    // The new chunk text spans from oldRegionStart to the new end.
    // But we only have the changed paragraph text; the region before paragraphOffset 
    // and after paragraphEnd within the old chunks also needs to be included.
    let preamble = ''
    if (oldRegionStart < paragraphOffset && firstIdx < oldChunks.length) {
        preamble = oldChunks[firstIdx].text.slice(0, paragraphOffset - oldRegionStart)
    }
    let postamble = ''
    if (lastIdx >= 0 && lastIdx < oldChunks.length) {
        const lc = oldChunks[lastIdx]
        const lcEnd = lc.startOffset + lc.text.length
        if (oldParagraphEnd < lcEnd) {
            postamble = lc.text.slice(oldParagraphEnd - lc.startOffset)
        }
    }

    const newRegionText = preamble + paragraphText + postamble
    const newRegionLength = newRegionText.length
    const delta = newRegionLength - oldRegionLength

    // 4. Build new chunk(s) for this region
    const newRegionChunks = splitIntoChunks(newRegionText)
    // Adjust offsets: splitIntoChunks starts at 0, but these start at oldRegionStart
    for (const c of newRegionChunks) {
        c.startOffset += oldRegionStart
    }

    // 5. Rebuild the chunks array:
    //    [before firstIdx] + [newRegionChunks] + [after lastIdx, with shifted offsets]
    const before = oldChunks.slice(0, firstIdx)
    const after = oldChunks.slice(lastIdx + 1).map(c => ({
        ...c,
        startOffset: c.startOffset + delta
    }))

    const allChunks = [...before, ...newRegionChunks, ...after]
    // Re-index chunk ids
    for (let i = 0; i < allChunks.length; i++) {
        allChunks[i].id = i
    }

    doc.chunks = allChunks
    doc.textLength = fullLength
    if (ignoredWords) {
        doc.ignoredWords = new Set(ignoredWords)
    }
    if (ignoredWordsOnce) {
        doc.ignoredWordsOnce = new Set(ignoredWordsOnce)
    }

    // 6. Check for unknown words in just the changed text
    const unknowns = extractUnknownWords(paragraphText, doc.ignoredWords)

    if (unknowns.length > 0) {
        // Need to check these new words first
        self.postMessage({
            type: 'CHECK_WORDS',
            payload: { documentId, words: unknowns }
        })
    } else {
        // All words known — regenerate errors from cache immediately
        const errors = generateErrors(doc)
        doc.flatErrors = errors
        self.postMessage({
            type: 'COMMIT',
            payload: { documentId, errors }
        })
    }
}

function handleCheckWordsResult({ documentId, misspelled, checkedWords }) {
    const badSet = new Set(misspelled)
    for (const word of checkedWords) {
        if (badSet.has(word)) {
            misspelledWords.add(word)
        } else {
            knownWords.add(word)
        }
    }

    const doc = documents.get(documentId)
    if (!doc) return

    const errors = generateErrors(doc)
    doc.flatErrors = errors

    self.postMessage({
        type: 'COMMIT',
        payload: { documentId, errors }
    })
}

function handleDictionaryUpdate({ word }) {
    misspelledWords.delete(word)
    knownWords.add(word)

    for (const [docId, doc] of documents) {
        for (const chunk of doc.chunks) {
            if (chunk._analyzed && chunk._cachedErrors) {
                chunk._cachedErrors = chunk._cachedErrors.filter(e => e.word !== word)
            }
        }
        
        const errors = generateErrors(doc)
        doc.flatErrors = errors

        self.postMessage({
            type: 'COMMIT',
            payload: { documentId: docId, errors }
        })
    }
}

function handleIgnoreWord({ documentId, word }) {
    const doc = documents.get(documentId)
    if (!doc) return

    if (!doc.ignoredWords) {
        doc.ignoredWords = new Set()
    }
    doc.ignoredWords.add(word)

    const errors = generateErrors(doc)
    doc.flatErrors = errors

    self.postMessage({
        type: 'COMMIT',
        payload: { documentId, errors }
    })
}

function handleIgnoreWordOnce({ documentId, hash }) {
    const doc = documents.get(documentId)
    if (!doc) return

    if (!doc.ignoredWordsOnce) {
        doc.ignoredWordsOnce = new Set()
    }
    doc.ignoredWordsOnce.add(hash)

    const errors = generateErrors(doc)
    doc.flatErrors = errors

    self.postMessage({
        type: 'COMMIT',
        payload: { documentId, errors }
    })
}
