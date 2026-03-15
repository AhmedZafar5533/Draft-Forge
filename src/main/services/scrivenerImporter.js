/**
 * Scrivener Importer Service
 * Selectively imports content from .scriv projects into Zen Writer.
 *
 * What gets imported:
 *   - Draft/Manuscript → Chapters (files) inside a "Manuscript" folder (icon: book)
 *   - Research items   → Mapped to Characters/Places/Notes based on folder names
 *   - Snapshots        → Imported into Zen Writer's .snapshots system
 *   - Synopsis/Notes   → Story Bible notes (children of the parent file)
 *
 * What is skipped:
 *   - Trash folder, Templates, Settings, internal Scrivener metadata
 */

import { XMLParser } from 'fast-xml-parser'
import rtfToHTML from '@iarna/rtf-to-html'
import {
    existsSync,
    readdirSync,
    readFileSync,
    mkdirSync,
    writeFileSync
} from 'fs'
import { join, basename } from 'path'
import crypto from 'crypto'
import { gzipSync } from 'zlib'
import { jsonToDocx } from './docxService.js'

// ─── Helpers ───────────────────────────────────────────────

const generateId = () => crypto.randomBytes(8).toString('hex')

function findScrivxFile(scrivPath) {
    const entries = readdirSync(scrivPath)
    const scrivx = entries.find(f => f.endsWith('.scrivx'))
    if (!scrivx) throw new Error('No .scrivx file found inside the .scriv folder')
    return join(scrivPath, scrivx)
}

function parseScrivx(scrivxPath) {
    const xml = readFileSync(scrivxPath, 'utf-8')
    const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        isArray: (name) => name === 'BinderItem'
    })
    return parser.parse(xml)
}

function rtfBufferToHtml(rtfBuffer) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            reject(new Error('RTF conversion timed out'))
        }, 10000)

        try {
            rtfToHTML.fromString(rtfBuffer.toString('utf-8'), {}, (err, html) => {
                clearTimeout(timeout)
                if (err) reject(err)
                else resolve(html || '')
            })
        } catch (e) {
            clearTimeout(timeout)
            reject(e)
        }
    })
}

/**
 * State-machine RTF text extractor.
 * Properly handles Scrivener's nested font groups like {\\f1\\fs24 actual text}.
 * Parses character-by-character rather than using regex (which strips text WITH groups).
 */
function rawTextFromRtf(rtfStr) {
    const paragraphs = []
    let currentPara = ''
    let i = 0
    let depth = 0
    const skipGroups = new Set() // Track depths of metadata-only groups to skip

    while (i < rtfStr.length) {
        const ch = rtfStr[i]

        if (ch === '{') {
            depth++
            i++
            // Check if this group starts with a metadata keyword we should skip entirely
            if (rtfStr[i] === '\\') {
                const peekWord = rtfStr.substring(i, i + 20)
                if (/^\\(fonttbl|colortbl|stylesheet|info|pict|object|listtable|listoverridetable|pgdsctbl|rsidtbl)\b/.test(peekWord)) {
                    skipGroups.add(depth)
                }
            }
            // Also skip {\*\... } destination groups
            if (rtfStr[i] === '\\' && rtfStr[i + 1] === '*') {
                skipGroups.add(depth)
            }
            continue
        }

        if (ch === '}') {
            skipGroups.delete(depth)
            depth--
            i++
            continue
        }

        // Skip content inside metadata groups
        if (skipGroups.size > 0) {
            let shouldSkip = false
            for (const skipDepth of skipGroups) {
                if (depth >= skipDepth) { shouldSkip = true; break }
            }
            if (shouldSkip) { i++; continue }
        }

        // RTF control word
        if (ch === '\\') {
            i++
            if (i >= rtfStr.length) break

            const nextCh = rtfStr[i]

            // Escaped characters
            if (nextCh === '\\' || nextCh === '{' || nextCh === '}') {
                currentPara += nextCh
                i++
                continue
            }

            // Newlines
            if (nextCh === '\r' || nextCh === '\n') {
                i++
                if (i < rtfStr.length && rtfStr[i] === '\n') i++
                continue
            }

            // Unicode: \uNNNN followed by a replacement char
            if (nextCh === 'u' && /\d/.test(rtfStr[i + 1] || '')) {
                i++ // skip 'u'
                let numStr = ''
                while (i < rtfStr.length && /[\d-]/.test(rtfStr[i])) {
                    numStr += rtfStr[i]
                    i++
                }
                const code = parseInt(numStr, 10)
                if (!isNaN(code)) {
                    currentPara += code < 0
                        ? String.fromCharCode(code + 65536)
                        : String.fromCharCode(code)
                }
                // Skip replacement character(s)
                if (i < rtfStr.length && rtfStr[i] === '?') i++
                else if (i < rtfStr.length && rtfStr[i] === ' ') i++
                continue
            }

            // Hex escape: \'XX
            if (nextCh === "'") {
                i++ // skip '
                const hex = rtfStr.substring(i, i + 2)
                i += 2
                const code = parseInt(hex, 16)
                if (!isNaN(code)) currentPara += String.fromCharCode(code)
                continue
            }

            // Named control word
            let word = ''
            while (i < rtfStr.length && /[a-zA-Z]/.test(rtfStr[i])) {
                word += rtfStr[i]
                i++
            }
            // Optional numeric parameter
            let param = ''
            while (i < rtfStr.length && /[\d-]/.test(rtfStr[i])) {
                param += rtfStr[i]
                i++
            }
            // Trailing space delimiter
            if (i < rtfStr.length && rtfStr[i] === ' ') i++

            // Act on meaningful control words
            if (word === 'par' || word === 'pard') {
                if (currentPara.trim()) {
                    paragraphs.push(currentPara.trim())
                    currentPara = ''
                }
            } else if (word === 'line') {
                currentPara += '\n'
            } else if (word === 'tab') {
                currentPara += '\t'
            } else if (word === 'emdash') {
                currentPara += '—'
            } else if (word === 'endash') {
                currentPara += '–'
            } else if (word === 'lquote') {
                currentPara += '\u2018'
            } else if (word === 'rquote') {
                currentPara += '\u2019'
            } else if (word === 'ldblquote') {
                currentPara += '\u201C'
            } else if (word === 'rdblquote') {
                currentPara += '\u201D'
            } else if (word === 'bullet') {
                currentPara += '\u2022'
            }
            // All other control words (font, size, color, etc.) are silently skipped
            continue
        }

        // Regular character - but skip \r and \n that aren't in control words
        if (ch === '\r' || ch === '\n') {
            i++
            continue
        }

        // Actual text character!
        currentPara += ch
        i++
    }

    // Flush last paragraph
    if (currentPara.trim()) {
        paragraphs.push(currentPara.trim())
    }

    return paragraphs.join('\n\n')
}

function sanitizeFileName(name) {
    return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim() || 'Untitled'
}

function getUniqueFilePath(dir, baseName, ext) {
    let fileName = `${baseName}${ext}`
    let filePath = join(dir, fileName)
    let counter = 1
    while (existsSync(filePath)) {
        fileName = `${baseName} (${counter})${ext}`
        filePath = join(dir, fileName)
        counter++
    }
    return { fileName, filePath }
}

// ─── RTF / HTML → TipTap Conversion ───────────────────────

function htmlToTipTapJson(html) {
    if (!html || !html.trim()) {
        return { type: 'doc', content: [{ type: 'paragraph' }] }
    }

    const content = []
    let body = html
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)
    if (bodyMatch) body = bodyMatch[1]

    // First try: standard block-level tags
    const blockRegex = /<(p|h[1-6]|ul|ol|blockquote|pre|div)[^>]*>([\s\S]*?)<\/\1>/gi
    let match

    while ((match = blockRegex.exec(body)) !== null) {
        const tag = match[1].toLowerCase()
        const inner = match[2]

        if (tag.startsWith('h') && tag.length === 2) {
            const level = parseInt(tag[1], 10)
            const runs = parseInlineContent(inner)
            content.push({
                type: 'heading',
                attrs: { level },
                content: runs.length ? runs : [{ type: 'text', text: ' ' }]
            })
        } else if (tag === 'ul' || tag === 'ol') {
            const listType = tag === 'ul' ? 'bulletList' : 'orderedList'
            const items = parseListItems(inner)
            if (items.length) content.push({ type: listType, content: items })
        } else if (tag === 'blockquote') {
            const runs = parseInlineContent(inner)
            content.push({
                type: 'blockquote',
                content: [{ type: 'paragraph', content: runs.length ? runs : [{ type: 'text', text: ' ' }] }]
            })
        } else if (tag === 'pre') {
            const text = stripTags(inner)
            content.push({ type: 'codeBlock', content: text ? [{ type: 'text', text }] : [] })
        } else {
            const runs = parseInlineContent(inner)
            content.push(runs.length ? { type: 'paragraph', content: runs } : { type: 'paragraph' })
        }
    }

    // Fallback: if no block-level tags found, try splitting on double-newline or <br> pairs
    // This handles the @iarna/rtf-to-html output which sometimes uses bare text with <br> or <font>/<span>
    if (content.length === 0) {
        const stripped = stripTags(body).trim()
        if (stripped) {
            // Split on double newlines or paragraph-like breaks
            const paragraphs = stripped.split(/\n\s*\n|\r\n\s*\r\n/)
            for (const para of paragraphs) {
                const lines = para.trim()
                if (lines) {
                    // Each paragraph may contain single newlines — join them as text
                    const text = lines.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
                    if (text) content.push({ type: 'paragraph', content: [{ type: 'text', text }] })
                    else content.push({ type: 'paragraph' })
                }
            }
        }

        // If STILL nothing, try line-by-line as ultimate fallback
        if (content.length === 0) {
            const lines = stripped ? stripped.split(/\n/) : []
            if (lines.length > 0) {
                for (const line of lines) {
                    const t = line.trim()
                    content.push(t
                        ? { type: 'paragraph', content: [{ type: 'text', text: t }] }
                        : { type: 'paragraph' }
                    )
                }
            } else {
                content.push({ type: 'paragraph' })
            }
        }
    }

    return { type: 'doc', content }
}

function parseInlineContent(html) {
    if (!html) return []
    const runs = []
    let processed = html.replace(/<br\s*\/?>/gi, '\n')
    const segments = extractTextSegments(processed)
    for (const seg of segments) {
        if (!seg.text) continue
        const node = { type: 'text', text: seg.text }
        if (seg.marks.length > 0) node.marks = seg.marks.map(m => ({ type: m }))
        runs.push(node)
    }
    return runs
}

function extractTextSegments(html) {
    const segments = []
    const markStack = []
    const tokenRegex = /(<\/?(?:b|strong|i|em|u|a|span|sub|sup|s|strike|del)[^>]*>)|([^<]+)/gi
    let token
    while ((token = tokenRegex.exec(html)) !== null) {
        if (token[1]) {
            const tag = token[1]
            const isClosing = tag.startsWith('</')
            const tagName = (tag.match(/<\/?(\w+)/i) || [])[1]?.toLowerCase()
            const mark = tagToMark(tagName)
            if (mark) {
                if (!isClosing) markStack.push(mark)
                else {
                    const idx = markStack.lastIndexOf(mark)
                    if (idx >= 0) markStack.splice(idx, 1)
                }
            }
        } else if (token[2]) {
            const text = decodeHtmlEntities(token[2])
            if (text) segments.push({ text, marks: [...markStack] })
        }
    }
    return segments
}

function tagToMark(tagName) {
    const map = { b: 'bold', strong: 'bold', i: 'italic', em: 'italic', u: 'underline', s: 'strike', strike: 'strike', del: 'strike', sub: 'subscript', sup: 'superscript' }
    return map[tagName] || null
}

function parseListItems(html) {
    const items = []
    const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi
    let match
    while ((match = liRegex.exec(html)) !== null) {
        const runs = parseInlineContent(match[1])
        items.push({
            type: 'listItem',
            content: [{ type: 'paragraph', content: runs.length ? runs : [{ type: 'text', text: ' ' }] }]
        })
    }
    return items
}

function stripTags(html) { return decodeHtmlEntities(html.replace(/<[^>]+>/g, '')) }

function decodeHtmlEntities(text) {
    return text
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
}

function extractPlainText(doc) {
    if (!doc) return ''
    function walk(node) {
        if (node.text) return node.text
        if (node.content && Array.isArray(node.content))
            return node.content.map(walk).join(node.type === 'paragraph' ? '\n' : '')
        return ''
    }
    return walk(doc).trim()
}

// ─── Scrivener Content Locators ────────────────────────────

function findDocumentContent(scrivPath, uuid) {
    if (!uuid) return null
    // Scrivener 3: Files/Data/<UUID>/content.rtf
    const s3rtf = join(scrivPath, 'Files', 'Data', uuid, 'content.rtf')
    if (existsSync(s3rtf)) return s3rtf
    const s3txt = join(scrivPath, 'Files', 'Data', uuid, 'content.txt')
    if (existsSync(s3txt)) return s3txt
    // Scrivener 2: Files/Docs/<number>.rtf
    const s2dir = join(scrivPath, 'Files', 'Docs')
    if (existsSync(s2dir)) {
        const f = join(s2dir, `${uuid}.rtf`)
        if (existsSync(f)) return f
    }
    return null
}

function findSynopsis(scrivPath, uuid) {
    if (!uuid) return null
    // Scrivener 3: Files/Data/<UUID>/synopsis.txt
    const synPath = join(scrivPath, 'Files', 'Data', uuid, 'synopsis.txt')
    if (existsSync(synPath)) return readFileSync(synPath, 'utf-8').trim()
    return null
}

function findNotes(scrivPath, uuid) {
    if (!uuid) return null
    // Scrivener 3: Files/Data/<UUID>/notes.rtf
    const notesPath = join(scrivPath, 'Files', 'Data', uuid, 'notes.rtf')
    if (existsSync(notesPath)) return notesPath
    return null
}

function findSnapshots(scrivPath, uuid) {
    if (!uuid) return []
    // Scrivener 3: Files/Data/<UUID>/Snapshots/
    const snapDir = join(scrivPath, 'Files', 'Data', uuid, 'Snapshots')
    if (!existsSync(snapDir)) return []
    try {
        return readdirSync(snapDir)
            .filter(f => f.endsWith('.rtf'))
            .map(f => ({ path: join(snapDir, f), name: f.replace('.rtf', '') }))
    } catch { return [] }
}

// ─── Binder Tree Helpers ───────────────────────────────────

function getChildren(item) {
    let children = item.Children
    if (!children) return []
    if (Array.isArray(children)) {
        const result = []
        for (const child of children) {
            if (child.BinderItem) {
                const bi = child.BinderItem
                if (Array.isArray(bi)) result.push(...bi)
                else result.push(bi)
            } else if (child['@_Type'] || child.Title || child['@_UUID']) {
                result.push(child)
            }
        }
        return result
    }
    if (children.BinderItem) {
        const bi = children.BinderItem
        return Array.isArray(bi) ? bi : [bi]
    }
    return []
}

function countBinderItems(items) {
    let count = 0
    for (const item of items) {
        count++
        count += countBinderItems(getChildren(item))
    }
    return count
}

/**
 * Guess the semantic category of a folder from its name
 * Returns a Zen Writer icon id
 */
function guessIconFromName(name) {
    const lower = name.toLowerCase()
    if (/character|cast|people|person/i.test(lower)) return 'users'
    if (/location|place|setting|world/i.test(lower)) return 'map'
    if (/idea|brainstorm|concept/i.test(lower)) return 'idea'
    if (/resource|reference|research/i.test(lower)) return 'box'
    if (/manuscript|draft|chapter/i.test(lower)) return 'book'
    return 'folder'
}


// ─── Content Converter ─────────────────────────────────────

async function convertContentFile(contentPath) {
    const buffer = readFileSync(contentPath)
    const fullText = buffer.toString('utf-8')
    const header = fullText.substring(0, 10)

    if (header.startsWith('{\\rtf')) {
        try {
            const html = await rtfBufferToHtml(buffer)
            const result = htmlToTipTapJson(html)

            // Validate the result actually has content
            const hasContent = result.content && result.content.some(node => {
                if (node.content && node.content.length > 0) {
                    return node.content.some(c => c.text && c.text.trim())
                }
                return false
            })

            if (hasContent) return result

            // HTML conversion produced empty result - fall back to raw RTF parsing
            console.warn('[ScrivImport] HTML conversion empty, trying raw RTF extraction for:', contentPath)
            const rawText = rawTextFromRtf(fullText)
            if (rawText) return plainTextToTipTap(rawText)

            return result
        } catch (err) {
            console.warn('[ScrivImport] RTF conversion failed, using raw text fallback:', err.message)
            const rawText = rawTextFromRtf(fullText)
            if (rawText) return plainTextToTipTap(rawText)
            return { type: 'doc', content: [{ type: 'paragraph' }] }
        }
    }

    if (header.startsWith('<?xml') || header.startsWith('<html')) {
        return htmlToTipTapJson(fullText)
    }

    return plainTextToTipTap(fullText)
}


function plainTextToTipTap(text) {
    const trimmed = text.trim()
    if (!trimmed) return { type: 'doc', content: [{ type: 'paragraph' }] }
    return {
        type: 'doc',
        content: trimmed.split('\n').map(line =>
            line.trim()
                ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
                : { type: 'paragraph' }
        )
    }
}


// ─── Main Importer ─────────────────────────────────────────

/**
 * Import a Scrivener .scriv project into a Zen Writer project.
 * Selectively imports: chapters, notes, snapshots, characters, places.
 * Skips: trash, templates, internal metadata.
 */
export async function importScrivenerProject(scrivPath, destPath, onProgress = () => { }) {
    const stats = { folders: 0, files: 0, notes: 0, snapshots: 0, errors: [] }

    try {
        if (!existsSync(scrivPath)) throw new Error(`Scrivener project not found: ${scrivPath}`)

        onProgress({ phase: 'parsing', current: 0, total: 0, currentFile: 'Reading project structure...' })

        // ── 1. Parse .scrivx ──
        const scrivxPath = findScrivxFile(scrivPath)
        const parsed = parseScrivx(scrivxPath)
        const project = parsed.ScrivenerProject
        if (!project) throw new Error('Invalid .scrivx: missing ScrivenerProject root')
        const binder = project.Binder
        if (!binder) throw new Error('Invalid .scrivx: missing Binder element')

        let binderItems = binder.BinderItem
        if (!Array.isArray(binderItems)) binderItems = binderItems ? [binderItems] : []

        const totalItems = countBinderItems(binderItems)

        // ── 2. Project name ──
        const projectName = project['@_Title']
            || basename(scrivPath).replace(/\.scriv$/i, '')
            || 'Imported Project'

        // ── 3. Create Zen Writer project ──
        const filesDir = join(destPath, 'Documents')
        const notesDir = join(destPath, 'Notes')
        mkdirSync(filesDir, { recursive: true })
        mkdirSync(notesDir, { recursive: true })

        const manifest = {
            name: projectName,
            version: '1.0',
            projectPath: destPath,
            created: new Date().toISOString(),
            lastModified: new Date().toISOString(),
            tree: {
                root: {
                    id: 'root',
                    type: 'project-root',
                    name: projectName,
                    icon: 'folder-open',
                    children: []
                }
            }
        }

        // ── 4. Walk binder and selectively import ──
        let processedCount = 0

        /**
         * Process a binder item and its children
         * @param {Object} item     - The BinderItem from the scrivx
         * @param {string} parentId - The Zen Writer parent ID
         * @param {string} context  - 'draft' | 'research' | 'skip'
         */
        async function processBinderItem(item, parentId, context) {
            const title = item.Title || item['@_Title'] || 'Untitled'
            const uuid = item['@_UUID'] || item.UUID || ''
            const type = item['@_Type'] || item.Type || ''

            processedCount++
            onProgress({ phase: 'importing', current: processedCount, total: totalItems, currentFile: title })

            // ── SKIP these types entirely ──
            if (type === 'TrashFolder' || type === 'TemplateFolder') return

            // ── DETERMINE CONTEXT ──
            let itemContext = context
            if (type === 'DraftFolder') itemContext = 'draft'
            else if (type === 'ResearchFolder') itemContext = 'research'

            const children = getChildren(item)

            // ── ROOT-LEVEL SPECIAL FOLDERS ──
            if (type === 'DraftFolder' || type === 'ResearchFolder') {
                // Create a top-level folder
                const icon = type === 'DraftFolder' ? 'book' : 'box'
                const folderName = type === 'DraftFolder' ? (title || 'Manuscript') : (title || 'Research')
                const folderId = `folder-${generateId()}`

                manifest.tree[folderId] = {
                    id: folderId, type: 'folder', name: folderName, icon, children: []
                }
                manifest.tree[parentId].children.push(folderId)
                stats.folders++

                for (const child of children) {
                    await processBinderItem(child, folderId, itemContext)
                }
                return
            }

            // ── FOLDER (sub-folder) ──
            if (type === 'Folder') {
                const icon = guessIconFromName(title)
                const folderId = `folder-${generateId()}`

                manifest.tree[folderId] = {
                    id: folderId, type: 'folder', name: title, icon, children: []
                }
                if (!manifest.tree[parentId].children) manifest.tree[parentId].children = []
                manifest.tree[parentId].children.push(folderId)
                stats.folders++

                // Folder might have its own content too (Scrivener allows this)
                const contentPath = findDocumentContent(scrivPath, uuid)
                if (contentPath) {
                    await importAsFile(title, uuid, contentPath, folderId)
                }

                for (const child of children) {
                    await processBinderItem(child, folderId, itemContext)
                }
                return
            }

            // ── TEXT DOCUMENT ──
            if (type === 'Text' || !type) {
                const contentPath = findDocumentContent(scrivPath, uuid)

                if (itemContext === 'draft') {
                    // Draft text → Zen Writer file (chapter/scene)
                    await importAsFile(title, uuid, contentPath, parentId)
                } else if (itemContext === 'research') {
                    // Research text → Zen Writer note (Story Bible)
                    await importAsNote(title, uuid, contentPath, parentId)
                } else {
                    // Unknown context → import as file by default
                    await importAsFile(title, uuid, contentPath, parentId)
                }

                // Process nested text documents (Scrivener allows sub-documents)
                for (const child of children) {
                    await processBinderItem(child, parentId, itemContext)
                }
            }
        }

        /**
         * Import a Scrivener document as a Zen Writer file (.docx + .json)
         */
        async function importAsFile(title, uuid, contentPath, parentId) {
            try {
                let tiptapJson = { type: 'doc', content: [{ type: 'paragraph' }] }
                if (contentPath) {
                    tiptapJson = await convertContentFile(contentPath)
                }

                const fileId = `file-${generateId()}`
                const sanitized = sanitizeFileName(title)
                const { fileName } = getUniqueFilePath(filesDir, sanitized, '.docx')
                const jsonName = fileName.replace('.docx', '.json')

                // Write JSON cache
                writeFileSync(join(filesDir, jsonName), JSON.stringify(tiptapJson), 'utf-8')

                // Generate DOCX
                try {
                    const docxBuffer = await jsonToDocx(tiptapJson, destPath)
                    writeFileSync(join(filesDir, fileName), docxBuffer)
                } catch (docxErr) {
                    console.warn(`[ScrivImport] DOCX generation failed for "${title}":`, docxErr.message)
                }

                const fileItem = {
                    id: fileId, type: 'file', name: title,
                    filePath: `Documents/${fileName}`, icon: 'file', children: []
                }
                manifest.tree[fileId] = fileItem
                if (!manifest.tree[parentId].children) manifest.tree[parentId].children = []
                manifest.tree[parentId].children.push(fileId)
                stats.files++

                // ── Import synopsis as a child note ──
                const synopsis = findSynopsis(scrivPath, uuid)
                if (synopsis) {
                    await createChildNote(fileId, `${title} — Synopsis`, synopsis)
                }

                // ── Import notes.rtf as a child note ──
                const notesRtfPath = findNotes(scrivPath, uuid)
                if (notesRtfPath) {
                    try {
                        const notesHtml = await rtfBufferToHtml(readFileSync(notesRtfPath))
                        const notesJson = htmlToTipTapJson(notesHtml)
                        const notesText = extractPlainText(notesJson)
                        if (notesText) {
                            await createChildNote(fileId, `${title} — Notes`, notesText)
                        }
                    } catch (e) {
                        console.warn(`[ScrivImport] Notes RTF failed for "${title}":`, e.message)
                    }
                }

                // ── Import snapshots ──
                const snapshots = findSnapshots(scrivPath, uuid)
                if (snapshots.length > 0) {
                    await importSnapshots(fileId, snapshots)
                }

            } catch (err) {
                console.error(`[ScrivImport] Failed to import file "${title}":`, err.message)
                stats.errors.push(`${title}: ${err.message}`)
            }
        }

        /**
         * Import a Scrivener document as a Zen Writer note
         */
        async function importAsNote(title, uuid, contentPath, parentId) {
            try {
                let text = ''
                if (contentPath) {
                    const tiptapJson = await convertContentFile(contentPath)
                    text = extractPlainText(tiptapJson)
                }

                const noteId = `note-${generateId()}`
                const sanitized = sanitizeFileName(title)
                const { fileName } = getUniqueFilePath(notesDir, sanitized, '.json')

                const noteData = {
                    id: noteId,
                    content: text,
                    priority: 'low',
                    created: new Date().toISOString(),
                    lastModified: new Date().toISOString()
                }

                writeFileSync(join(notesDir, fileName), JSON.stringify(noteData, null, 2), 'utf-8')

                const noteItem = {
                    id: noteId, type: 'note', name: title,
                    filePath: `Notes/${fileName}`, icon: 'sticky-note', priority: 'low'
                }
                manifest.tree[noteId] = noteItem
                if (!manifest.tree[parentId].children) manifest.tree[parentId].children = []
                manifest.tree[parentId].children.push(noteId)
                stats.notes++

            } catch (err) {
                console.error(`[ScrivImport] Failed to import note "${title}":`, err.message)
                stats.errors.push(`${title}: ${err.message}`)
            }
        }

        /**
         * Create a child note (Story Bible) for a file
         */
        async function createChildNote(parentFileId, title, text) {
            try {
                const noteId = `note-${generateId()}`
                const sanitized = sanitizeFileName(title)
                const { fileName } = getUniqueFilePath(notesDir, sanitized, '.json')

                const noteData = {
                    id: noteId,
                    content: text,
                    priority: 'low',
                    created: new Date().toISOString(),
                    lastModified: new Date().toISOString()
                }

                writeFileSync(join(notesDir, fileName), JSON.stringify(noteData, null, 2), 'utf-8')

                const noteItem = {
                    id: noteId, type: 'note', name: title,
                    filePath: `Notes/${fileName}`, icon: 'sticky-note', priority: 'low'
                }
                manifest.tree[noteId] = noteItem
                if (!manifest.tree[parentFileId].children) manifest.tree[parentFileId].children = []
                manifest.tree[parentFileId].children.push(noteId)
                stats.notes++
            } catch (err) {
                console.warn(`[ScrivImport] Failed to create child note "${title}":`, err.message)
            }
        }

        /**
         * Import Scrivener snapshots into Zen Writer's .snapshots system
         */
        async function importSnapshots(fileId, snapshots) {
            try {
                const snapshotDir = join(destPath, '.snapshots', fileId)
                mkdirSync(snapshotDir, { recursive: true })

                const index = []

                for (let i = 0; i < snapshots.length; i++) {
                    const snap = snapshots[i]
                    try {
                        const tiptapJson = await convertContentFile(snap.path)
                        const jsonStr = JSON.stringify(tiptapJson)
                        const compressed = gzipSync(Buffer.from(jsonStr, 'utf-8'))

                        const timestamp = Date.now() - (snapshots.length - i) * 60000 // Space them out
                        const versionId = i + 1
                        const snapshotId = `snap-${versionId}-${timestamp}`

                        writeFileSync(join(snapshotDir, `${snapshotId}.json.gz`), compressed)

                        index.push({
                            snapshotId,
                            versionId,
                            timestamp,
                            label: snap.name || `Snapshot ${versionId}`,
                            isManual: true,
                            charCount: jsonStr.length
                        })

                        stats.snapshots++
                    } catch (e) {
                        console.warn(`[ScrivImport] Snapshot import failed:`, e.message)
                    }
                }

                if (index.length > 0) {
                    writeFileSync(join(snapshotDir, 'index.json'), JSON.stringify(index, null, 2))
                }
            } catch (err) {
                console.warn(`[ScrivImport] Snapshots import failed for ${fileId}:`, err.message)
            }
        }

        // ── Process all top-level binder items ──
        for (const item of binderItems) {
            await processBinderItem(item, 'root', 'unknown')
        }

        // ── 5. Save manifest ──
        onProgress({ phase: 'saving', current: totalItems, total: totalItems, currentFile: 'Saving project...' })
        manifest.lastModified = new Date().toISOString()
        writeFileSync(join(destPath, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8')

        console.log(`[ScrivImport] Complete: ${stats.files} files, ${stats.folders} folders, ${stats.notes} notes, ${stats.snapshots} snapshots`)

        return { success: true, path: destPath, manifest, stats }

    } catch (error) {
        console.error('[ScrivImport] Import failed:', error)
        return { success: false, error: error.message, stats }
    }
}

export default { importScrivenerProject }
