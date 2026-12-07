/**
 * spellcheck.worker.js
 * Background worker for heavy text processing (splitting, hashing, diffing)
 * Reuses unchanged chunk analyses while each result retains its snapshot revision.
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
    hash = (hash << 5) - hash + text.charCodeAt(i)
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
    if (
      knownWords.has(word) ||
      misspelledWords.has(word) ||
      ignoredWords.has(word) ||
      docIgnoredWords.has(word)
    ) {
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
        if (doc.pending) break
        const errors = generateErrors(doc)
        doc.flatErrors = errors
        self.postMessage({
          type: 'COMMIT',
          payload: { documentId: payload.documentId, errors, revision: doc.revision }
        })
      }
      break
  }
}

/**
 * Process a complete snapshot, retaining unchanged chunk analyses.
 */
function handleProcessDocument({ documentId, text, ignoredWords, ignoredWordsOnce, revision }) {
  const docIgnoredWords = ignoredWords ? new Set(ignoredWords) : new Set()
  const docIgnoredWordsOnce = ignoredWordsOnce ? new Set(ignoredWordsOnce) : new Set()
  // Reuse analyses only for identical chunk text. Offsets always come from
  // the current snapshot, so inserts and paragraph splits cannot shift results.
  const previous = new Map(
    (documents.get(documentId)?.chunks || []).map((chunk) => [chunk.text, chunk])
  )
  const newChunks = splitIntoChunks(text).map((chunk) => {
    const cached = previous.get(chunk.text)
    return cached ? { ...cached, ...chunk } : chunk
  })
  const uniqueUnknown = extractUnknownWords(text, docIgnoredWords)

  const docState = {
    revision,
    pending: uniqueUnknown.length > 0,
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
      payload: { documentId, words: uniqueUnknown, revision }
    })
  } else {
    const errors = generateErrors(docState)
    docState.flatErrors = errors
    self.postMessage({
      type: 'COMMIT',
      payload: { documentId, errors, revision: documents.get(documentId)?.revision }
    })
  }
}

function handleCheckWordsResult({ documentId, misspelled, checkedWords, revision }) {
  const doc = documents.get(documentId)
  if (!doc || doc.revision !== revision) return
  doc.pending = false
  const badSet = new Set(misspelled)
  for (const word of checkedWords) {
    if (badSet.has(word)) {
      misspelledWords.add(word)
    } else {
      knownWords.add(word)
    }
  }

  // A refresh may have scanned chunks before the IPC check finished.
  // Rebuild them now that all requested word statuses are available.
  for (const chunk of doc.chunks) chunk._analyzed = false
  const errors = generateErrors(doc)
  doc.flatErrors = errors
  self.postMessage({
    type: 'COMMIT',
    payload: { documentId, errors, revision: doc.revision }
  })
}

function handleDictionaryUpdate({ word }) {
  misspelledWords.delete(word)
  knownWords.add(word)

  for (const [docId, doc] of documents) {
    for (const chunk of doc.chunks) {
      if (chunk._analyzed && chunk._cachedErrors) {
        chunk._cachedErrors = chunk._cachedErrors.filter((e) => e.word !== word)
      }
    }

    if (doc.pending) continue
    const errors = generateErrors(doc)
    doc.flatErrors = errors

    self.postMessage({
      type: 'COMMIT',
      payload: { documentId: docId, errors, revision: doc.revision }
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
  if (doc.pending) return

  const errors = generateErrors(doc)
  doc.flatErrors = errors

  self.postMessage({
    type: 'COMMIT',
    payload: { documentId, errors, revision: documents.get(documentId)?.revision }
  })
}

function handleIgnoreWordOnce({ documentId, hash }) {
  const doc = documents.get(documentId)
  if (!doc) return

  if (!doc.ignoredWordsOnce) {
    doc.ignoredWordsOnce = new Set()
  }
  doc.ignoredWordsOnce.add(hash)
  if (doc.pending) return

  const errors = generateErrors(doc)
  doc.flatErrors = errors

  self.postMessage({
    type: 'COMMIT',
    payload: { documentId, errors, revision: documents.get(documentId)?.revision }
  })
}
