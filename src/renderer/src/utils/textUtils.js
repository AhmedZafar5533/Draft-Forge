/**
 * textUtils.js - Shared utilities for text processing and manuscript traversal
 */

/**
 * Recursively extract clean plain text from ProseMirror JSON nodes, stringified JSON, or raw text.
 * @param {any} content
 * @returns {string}
 */
export const extractPlainText = (content) => {
  if (!content) return ''

  if (typeof content === 'object') {
    const extract = (node) => {
      if (!node) return ''
      if (node.text) return node.text
      if (node.type === 'hardBreak') return '\n'
      if (node.content && Array.isArray(node.content)) {
        const textblocks = new Set(['paragraph', 'heading', 'codeBlock', 'title', 'subheading'])
        const children = node.content.map(extract).filter(Boolean)
        return textblocks.has(node.type) ? children.join('') : children.join('\n')
      }
      return ''
    }
    return extract(content).trim()
  }

  if (typeof content === 'string') {
    const trimmed = content.trim()

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        return extractPlainText(parsed)
      } catch {
        // Fall through
      }
    }
    if (/<[a-z][\s\S]*>/i.test(trimmed)) {
      const formattedHtml = trimmed
        .replace(/<\/p>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/h[1-6]>/gi, '\n')
        .replace(/<\/li>/gi, '\n')

      if (typeof DOMParser !== 'undefined') {
        try {
          const doc = new DOMParser().parseFromString(formattedHtml, 'text/html')
          return (doc.body.textContent || doc.body.innerText || '').trim()
        } catch {
          // Fallback
        }
      }
      return trimmed.replace(/<[^>]+>/g, '').trim()
    }
    return trimmed
  }

  return String(content)
}

/**
 * Traverse the project manifest tree in depth-first order starting from root.
 * Follows the visual reading order seen in the Binder (via `children` arrays).
 * Excludes notes, folders, and non-manuscript files (like 'ai-chat').
 *
 * @param {Record<string, any>} items
 * @returns {Array<any>}
 */
export const getOrderedManuscriptFiles = (items) => {
  if (!items || typeof items !== 'object') return []

  const orderedFiles = []
  const visited = new Set()

  function walk(id) {
    if (!id || visited.has(id)) return
    visited.add(id)

    const item = items[id]
    if (!item) return

    // If item is a manuscript document, include it
    if (item.type === 'file' && item.id !== 'ai-chat') {
      orderedFiles.push(item)
    }

    // Traverse children in strict sequential order
    if (Array.isArray(item.children)) {
      for (const childId of item.children) {
        walk(childId)
      }
    }
  }

  if (items.root) {
    walk('root')
  }

  // Graceful fallback for any files not reachable from root (orphans)
  Object.values(items).forEach((item) => {
    if (item && item.type === 'file' && item.id !== 'ai-chat' && !visited.has(item.id)) {
      orderedFiles.push(item)
    }
  })

  return orderedFiles
}

/**
 * Convert inline markdown syntax (italics, bold, strikethrough, code, links) into ProseMirror inline nodes.
 *
 * @param {string} text
 * @param {Array<{type: string, attrs?: object}>} [existingMarks=[]]
 * @returns {Array<object>}
 */
export const parseInlineMarkdown = (text, existingMarks = []) => {
  if (!text || typeof text !== 'string') return []

  const results = []

  // Token regex in priority order:
  // 1. \n -> hardBreak
  // 2. `...` -> code
  // 3. ***...*** or ___...___ -> bold + italic
  // 4. **...** or __...__ -> bold
  // 5. ~~...~~ -> strike
  // 6. *...* or _..._ -> italic
  // 7. [text](url) -> link
  const tokenRegex =
    /(\n)|(`([^`]+)`)|(\*\*\*(?!\s|\*)([\s\S]+?)(?<!\s|\*)\*\*\*|(?<!\w)___(?!\s|_)([\s\S]+?)(?<!\s|_)___(?!\w))|(\*\*(?!\s|\*)([\s\S]+?)(?<!\s|\*)\*\*|(?<!\w)__(?!\s|_)([\s\S]+?)(?<!\s|_)__(?!\w))|(~~(?!\s|~)([\s\S]+?)(?<!\s|~)~~)|(\*(?!\s|\*)([\s\S]+?)(?<!\s|\*)\*|(?<!\w)_(?!\s|_)([\s\S]+?)(?<!\s|_)_(?!\w))|(\[([^\]]+)\]\(([^)\s]+)\))/g

  let lastIndex = 0
  let match

  while ((match = tokenRegex.exec(text)) !== null) {
    const matchStart = match.index
    const matchEnd = tokenRegex.lastIndex

    // 1. Plain text before this token
    if (matchStart > lastIndex) {
      const beforeText = text.slice(lastIndex, matchStart)
      if (beforeText.length > 0) {
        results.push(makeTextNode(beforeText, existingMarks))
      }
    }

    // 2. Determine token type
    if (match[1] !== undefined) {
      // Newline -> hardBreak
      results.push({ type: 'hardBreak' })
    } else if (match[2] !== undefined) {
      // Code
      results.push(makeTextNode(match[3], mergeMarks(existingMarks, [{ type: 'code' }])))
    } else if (match[4] !== undefined) {
      // Bold + Italic
      const inner = match[5] || match[6]
      const nextMarks = mergeMarks(existingMarks, [{ type: 'bold' }, { type: 'italic' }])
      results.push(...parseInlineMarkdown(inner, nextMarks))
    } else if (match[7] !== undefined) {
      // Bold
      const inner = match[8] || match[9]
      const nextMarks = mergeMarks(existingMarks, [{ type: 'bold' }])
      results.push(...parseInlineMarkdown(inner, nextMarks))
    } else if (match[10] !== undefined) {
      // Strike
      const inner = match[11]
      const nextMarks = mergeMarks(existingMarks, [{ type: 'strike' }])
      results.push(...parseInlineMarkdown(inner, nextMarks))
    } else if (match[12] !== undefined) {
      // Italic
      const inner = match[13] || match[14]
      const nextMarks = mergeMarks(existingMarks, [{ type: 'italic' }])
      results.push(...parseInlineMarkdown(inner, nextMarks))
    } else if (match[15] !== undefined) {
      // Link
      const linkText = match[16]
      const linkUrl = match[17]
      const nextMarks = mergeMarks(existingMarks, [{ type: 'link', attrs: { href: linkUrl } }])
      results.push(...parseInlineMarkdown(linkText, nextMarks))
    }

    lastIndex = matchEnd
  }

  // Trailing text
  if (lastIndex < text.length) {
    const remaining = text.slice(lastIndex)
    if (remaining.length > 0) {
      results.push(makeTextNode(remaining, existingMarks))
    }
  }

  return compactInlineNodes(results)
}

function makeTextNode(text, marks) {
  const node = { type: 'text', text }
  if (marks && marks.length > 0) {
    node.marks = marks
  }
  return node
}

function mergeMarks(existingMarks = [], newMarks = []) {
  const map = new Map()
  for (const m of existingMarks) {
    map.set(m.type, m)
  }
  for (const m of newMarks) {
    map.set(m.type, m)
  }
  return Array.from(map.values())
}

function compactInlineNodes(nodes) {
  if (nodes.length <= 1) return nodes

  const compacted = []
  for (const node of nodes) {
    if (compacted.length === 0) {
      compacted.push(node)
      continue
    }

    const prev = compacted[compacted.length - 1]
    if (prev.type === 'text' && node.type === 'text' && areMarksEqual(prev.marks, node.marks)) {
      prev.text += node.text
    } else {
      compacted.push(node)
    }
  }
  return compacted
}

function areMarksEqual(a = [], b = []) {
  if (!a && !b) return true
  const listA = a || []
  const listB = b || []
  if (listA.length !== listB.length) return false

  const sortedA = [...listA]
    .map((m) => m.type)
    .sort()
    .join(',')
  const sortedB = [...listB]
    .map((m) => m.type)
    .sort()
    .join(',')
  return sortedA === sortedB
}

/**
 * Convert raw text or markdown prose into canonical ProseMirror JSON format.
 * Compatible with Tiptap editor and fileManager storage.
 *
 * @param {string} text
 * @param {string} [title]
 * @returns {object}
 */
export const textToProseMirrorDoc = (text, title = '') => {
  if (!text || typeof text !== 'string') {
    return {
      type: 'doc',
      content: [{ type: 'paragraph' }],
      title
    }
  }

  const normalized = text.replace(/\r\n/g, '\n')
  const rawBlocks = normalized
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean)
  const content = []

  for (const block of rawBlocks) {
    // 1. Horizontal scene break
    if (/^(?:---|___|\*\*\*|\*\s*\*\s*\*)$/.test(block)) {
      content.push({ type: 'horizontalRule' })
      continue
    }

    // 2. Heading
    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/s)
    if (headingMatch) {
      const headingProse = headingMatch[2].trim()
      const inlineHeading = parseInlineMarkdown(headingProse)
      content.push({
        type: 'heading',
        attrs: { level: headingMatch[1].length },
        content: inlineHeading.length > 0 ? inlineHeading : [{ type: 'text', text: headingProse }]
      })
      continue
    }

    // 3. Blockquote
    const lines = block.split('\n')
    if (lines.length > 0 && lines.every((l) => l.trim().startsWith('>'))) {
      const quoteProse = lines.map((l) => l.trim().replace(/^>\s?/, '')).join('\n')
      const inlineQuote = parseInlineMarkdown(quoteProse)
      content.push({
        type: 'blockquote',
        content: [
          {
            type: 'paragraph',
            content: inlineQuote.length > 0 ? inlineQuote : [{ type: 'text', text: '' }]
          }
        ]
      })
      continue
    }

    // 4. Bullet list
    if (lines.length > 0 && lines.every((l) => /^[-*+]\s+/.test(l.trim()))) {
      content.push({
        type: 'bulletList',
        content: lines.map((l) => {
          const itemText = l.trim().replace(/^[-*+]\s+/, '')
          const itemInline = parseInlineMarkdown(itemText)
          return {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: itemInline.length > 0 ? itemInline : [{ type: 'text', text: '' }]
              }
            ]
          }
        })
      })
      continue
    }

    // 5. Ordered list
    if (lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l.trim()))) {
      content.push({
        type: 'orderedList',
        attrs: { start: 1 },
        content: lines.map((l) => {
          const itemText = l.trim().replace(/^\d+\.\s+/, '')
          const itemInline = parseInlineMarkdown(itemText)
          return {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: itemInline.length > 0 ? itemInline : [{ type: 'text', text: '' }]
              }
            ]
          }
        })
      })
      continue
    }

    // 6. Regular paragraph
    const inlineContent = parseInlineMarkdown(block)
    if (inlineContent.length > 0) {
      content.push({
        type: 'paragraph',
        content: inlineContent
      })
    }
  }

  if (content.length === 0) {
    content.push({ type: 'paragraph' })
  }

  return {
    type: 'doc',
    content,
    title
  }
}

/**
 * Detect if text content represents a chapter/scene outline, beat sheet, or structural plan
 * rather than manuscript narrative fiction prose.
 *
 * @param {string} text
 * @param {string} [userPrompt='']
 * @returns {boolean}
 */
export const isOutlineContent = (text, userPrompt = '') => {
  if (!text || typeof text !== 'string') return false

  const lowerPrompt = (userPrompt || '').toLowerCase()

  // 1. User explicitly requested an outline/beat sheet/summary and NOT full prose
  const userRequestedOutline =
    /\b(outline|beat\s*sheet|beats|plan|brainstorm|summary|summarize|ideas?|structure|synopsis)\b/i.test(
      lowerPrompt
    ) &&
    !/\b(full\s+prose|actual\s+prose|write\s+(?:the\s+)?prose|draft\s+(?:the\s+)?prose|write\s+it|draft\s+it)\b/i.test(
      lowerPrompt
    )

  // 2. Explicit outline / structural headers in markdown:
  // e.g. "### Chapter Outline: ...", "# Outline", "## Scene Breakdown", "### Beat Sheet", "### Story Beats", "### Premise:"
  const outlineHeaderRegex =
    /(?:^|\n)#{1,6}\s*(?:Chapter\s+\w+\s+)?(?:Outline|Beat\s+Sheet|Scene\s+Breakdown|Story\s+Beats|Act\s+[I|V|X\d]+|Premise|Synopsis)\b/i
  if (outlineHeaderRegex.test(text)) return true

  // 3. Explicit outline keyword labels in bold or start of line:
  // e.g. "**Premise:**", "**Beat Sheet:**", "**Scene Breakdown:**", "**Core Conflict:**"
  const outlineKeywordRegex =
    /(?:^|\n)(?:\*\*|__)?(?:Premise|Logline|Story\s+Beats|Beat\s+Sheet|Scene\s+Breakdown|Key\s+Objectives|Core\s+Conflict|Emotional\s+Arc|Turning\s+Point|Cliffhanger):(?:\*\*|__)?/i
  if (outlineKeywordRegex.test(text)) return true

  // 4. Multiple scene or beat breakdown headers: e.g. "Scene 1:", "Scene 2:", "Scene 3:" or "Beat 1:", "Beat 2:"
  const sceneHeaderMatches = text.match(/(?:^|\n)(?:#{1,6}\s*|\*\*)?(?:Scene|Beat)\s+\d+[:\s—–-]/gi)
  if (sceneHeaderMatches && sceneHeaderMatches.length >= 2) {
    return true
  }

  // 5. High density of bullet points or numbered lists (typical of outlines, rare in fiction prose)
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length >= 4) {
    const listLines = lines.filter((l) => /^[-*•]\s+|\d+\.\s+/.test(l))
    const listRatio = listLines.length / lines.length
    // If >=20% of non-empty lines are bullets or if there are 3+ bullets with an outline prompt
    if (listRatio >= 0.2 || (userRequestedOutline && listLines.length >= 3)) {
      return true
    }
  }

  if (userRequestedOutline) {
    return true
  }

  return false
}

/**
 * Detect if text is a conversational greeting, recap, or meta-discussion rather than story prose.
 *
 * @param {string} text
 * @returns {boolean}
 */
export const isConversationalContent = (text) => {
  if (!text || typeof text !== 'string') return false
  const trimmed = text.trim()

  // Starts with common conversational greeting
  if (
    /^(?:hello|hi|hey|greetings|welcome back|good (?:morning|afternoon|evening)|good to be back)\b/i.test(
      trimmed
    )
  ) {
    return true
  }

  // Common conversational/meta sections
  if (
    /(?:^|\n)#{1,6}\s*(?:What'?s\s+alive\s+right\s+now|Active\s+Threads|Next\s+Steps|Discussion\s+Points|Key\s+Questions)\b/i.test(
      trimmed
    )
  ) {
    return true
  }

  return false
}

/**
 * Parse an assistant message into Claude-style artifacts and surrounding conversational chat.
 * Separates model commentary (preamble and postscript) from pure manuscript chapter prose.
 *
 * @param {string} content - Assistant response content
 * @param {string} [userPrompt=''] - Preceding user request
 * @returns {{
 *   preamble: string,
 *   postscript: string,
 *   hasArtifact: boolean,
 *   artifact: {
 *     type: 'chapter',
 *     title: string,
 *     prose: string,
 *     wordCount: number,
 *     isComplete: boolean
 *   } | null,
 *   fullContent: string
 * }}
 */
export const parseMessageArtifacts = (content, userPrompt = '') => {
  if (!content || typeof content !== 'string') {
    return {
      preamble: '',
      postscript: '',
      hasArtifact: false,
      artifact: null,
      fullContent: ''
    }
  }

  // 1. Explicit XML artifact tag check:
  // <manuscript_chapter title="..."> ... </manuscript_chapter> OR <artifact type="chapter" title="..."> ... </artifact>
  const tagRegex =
    /<(?:manuscript_chapter|artifact(?:\s+type=["']chapter["'])?)(?:\s+title=["']([^"']*)["'])?[^>]*>([\s\S]*?)(?:<\/(?:manuscript_chapter|artifact)>|$)/i

  const match = content.match(tagRegex)
  if (match) {
    const fullMatch = match[0]
    const matchIndex = match.index
    const tagTitle = (match[1] || '').trim()
    const innerProse = (match[2] || '').trim()
    const isComplete = content.includes('</manuscript_chapter>') || content.includes('</artifact>')

    const preamble = content.slice(0, matchIndex).trim()
    const postscript = isComplete ? content.slice(matchIndex + fullMatch.length).trim() : ''

    let title = tagTitle
    if (!title) {
      const headingMatch = innerProse.match(
        /^(?:#+\s*|\*\*)(Chapter\s+[^:\n*]+(?::\s*[^\n*]+)?|Scene\s+[^:\n*]+(?::\s*[^\n*]+)?|Prologue(?::\s*[^\n*]+)?|Epilogue(?::\s*[^\n*]+)?)/im
      )
      if (headingMatch) {
        title = headingMatch[1].replace(/[*_#]/g, '').trim()
      } else if (userPrompt) {
        const promptTitleMatch = userPrompt.match(
          /\b((?:Chapter|Scene)\s+\d+(?::\s*[^\n,.]+)?|Prologue|Epilogue)/i
        )
        if (promptTitleMatch) title = promptTitleMatch[1].trim()
      }
    }
    if (!title) title = 'New Chapter Draft'

    const words = innerProse ? innerProse.split(/\s+/).filter(Boolean) : []

    return {
      preamble,
      postscript,
      hasArtifact: true,
      artifact: {
        type: 'chapter',
        title,
        prose: innerProse,
        wordCount: words.length,
        isComplete
      },
      fullContent: content
    }
  }

  // 2. Heuristic extraction for responses without explicit tags:
  // If text is outline or conversational, it's not an artifact
  if (isOutlineContent(content, userPrompt) || isConversationalContent(content)) {
    return {
      preamble: content,
      postscript: '',
      hasArtifact: false,
      artifact: null,
      fullContent: content
    }
  }

  // Check for chapter heading: "# Chapter X: ..." or "**Chapter X: ...**"
  const headingRegex =
    /(?:^|\n)(#{1,6}\s*(?:Chapter\s+[^:\n]+(?::\s*[^\n]+)?|Scene\s+[^:\n]+(?::\s*[^\n]+)?|Prologue|Epilogue)[^\n]*)/i
  const headingMatch = content.match(headingRegex)

  if (headingMatch) {
    const headingIndex = headingMatch.index + (headingMatch[0].startsWith('\n') ? 1 : 0)
    const preamble = content.slice(0, headingIndex).trim()
    const rawProseAndAfter = content.slice(headingIndex).trim()

    // Extract title from heading
    const titleMatch = headingMatch[1].replace(/^[#*\s]+/, '').trim()
    const title = titleMatch || 'New Chapter Draft'

    // Separate prose from trailing conversational questions/afterword
    const paragraphs = rawProseAndAfter.split(/\n\n+/)
    const proseParagraphs = []
    const postscriptParagraphs = []
    let foundPostscript = false

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i].trim()
      if (foundPostscript) {
        postscriptParagraphs.push(p)
        continue
      }
      if (
        i > 0 &&
        /^(?:let me know|what do you think|how does that sound|would you like to|what should we explore|i focused on|in this scene|notes?:)\b/i.test(
          p
        )
      ) {
        foundPostscript = true
        postscriptParagraphs.push(p)
      } else {
        proseParagraphs.push(p)
      }
    }

    const cleanProse = proseParagraphs.join('\n\n').trim()
    const postscript = postscriptParagraphs.join('\n\n').trim()
    const words = cleanProse.split(/\s+/).filter(Boolean)

    if (words.length >= 40) {
      return {
        preamble,
        postscript,
        hasArtifact: true,
        artifact: {
          type: 'chapter',
          title,
          prose: cleanProse,
          wordCount: words.length,
          isComplete: true
        },
        fullContent: content
      }
    }
  }

  return {
    preamble: content,
    postscript: '',
    hasArtifact: false,
    artifact: null,
    fullContent: content
  }
}

/**
 * Inspect an assistant message to determine if it contains a manuscript or scene draft.
 * Extracts a suggested title, clean prose, and word count.
 * Excludes outlines, beat sheets, and conversational recaps.
 *
 * @param {string} content - Assistant response content
 * @param {string} [userPrompt=''] - Preceding user request
 * @returns {{
 *   isDraft: boolean,
 *   isOutline: boolean,
 *   hasArtifact: boolean,
 *   suggestedTitle: string,
 *   cleanProse: string,
 *   preamble: string,
 *   postscript: string,
 *   wordCount: number
 * }}
 */
export const extractDraftDetails = (content, userPrompt = '') => {
  if (!content || typeof content !== 'string') {
    return {
      isDraft: false,
      isOutline: false,
      hasArtifact: false,
      suggestedTitle: '',
      cleanProse: '',
      preamble: '',
      postscript: '',
      wordCount: 0
    }
  }

  // Strip code fences if the entire prose was wrapped in markdown code blocks
  let text = content.trim()
  if (text.startsWith('```markdown') || text.startsWith('```md') || text.startsWith('```text')) {
    text = text
      .replace(/^```[a-z]*\n?/i, '')
      .replace(/\n?```$/i, '')
      .trim()
  }

  const parsed = parseMessageArtifacts(text, userPrompt)
  if (parsed.hasArtifact && parsed.artifact) {
    return {
      isDraft: true,
      isOutline: false,
      hasArtifact: true,
      suggestedTitle: parsed.artifact.title,
      cleanProse: parsed.artifact.prose,
      preamble: parsed.preamble,
      postscript: parsed.postscript,
      wordCount: parsed.artifact.wordCount
    }
  }

  const isOutline = isOutlineContent(text, userPrompt)
  const isConversational = isConversationalContent(text)

  // Count words
  const words = text.split(/\s+/).filter(Boolean)
  const wordCount = words.length

  // If it's an outline or conversational message, it is NOT a manuscript chapter draft
  if (isOutline || isConversational) {
    return {
      isDraft: false,
      isOutline,
      hasArtifact: false,
      suggestedTitle: '',
      cleanProse: text,
      preamble: text,
      postscript: '',
      wordCount
    }
  }

  // Story draft or scene rewrite fallback when no chapter heading is present
  const userRequestedDraft =
    /\b(draft|write|rewrite|revise|continue)\b/i.test(userPrompt || '') &&
    /\b(chapter|scene|passage|prose|story|section|it)\b/i.test(userPrompt || '')

  if (userRequestedDraft && wordCount >= 40) {
    const promptTitleMatch = userPrompt.match(
      /\b((?:Chapter|Scene)\s+\d+(?::\s*[^\n,.]+)?|Prologue|Epilogue)/i
    )
    const suggestedTitle = promptTitleMatch
      ? promptTitleMatch[1].trim()
      : /\b(rewrite|revise)\b/i.test(userPrompt)
        ? 'Scene Rewrite'
        : 'New Chapter Draft'

    return {
      isDraft: true,
      isOutline: false,
      hasArtifact: false,
      suggestedTitle,
      cleanProse: text,
      preamble: '',
      postscript: '',
      wordCount
    }
  }

  return {
    isDraft: false,
    isOutline: false,
    hasArtifact: false,
    suggestedTitle: '',
    cleanProse: text,
    preamble: text,
    postscript: '',
    wordCount
  }
}
