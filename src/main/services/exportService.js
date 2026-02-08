import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import JSZip from 'jszip'
import { v4 as uuidv4 } from 'uuid'
import { docxToHtml } from './docxService'

/**
 * Clean up HTML content for export
 * - Resolves asset paths (media:// -> file://)
 * - Wraps in standard HTML structure
 */
const prepareHtmlForExport = (contentHtml, title, projectPath) => {
    // Replace media:// paths with file:// paths for local rendering
    let processedHtml = contentHtml.replace(/media:\/\/([^"]+)/g, (match, path) => {
        // Decode the path
        const decodedPath = decodeURIComponent(path)
        // Check if it's already absolute or relative
        if (decodedPath.startsWith('assets/')) {
            return `file:///${join(projectPath, decodedPath).replace(/\\/g, '/')}`
        }
        return match
    })

    // Handle src="assets/..." directly (if not using media:// protocol in some contexts)
    processedHtml = processedHtml.replace(/src="assets\/([^"]+)"/g, (match, filename) => {
        return `src="file:///${join(projectPath, 'assets', filename).replace(/\\/g, '/')}"`
    })

    return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>${title}</title>
      <style>
        body { 
          font-family: 'Georgia', serif; 
          line-height: 1.6; 
          max-width: 800px; 
          margin: 0 auto; 
          padding: 40px;
          color: #333;
        }
        h1 { 
          margin-bottom: 1em; 
          font-size: 2em;
        }
        img { 
          max-width: 100%; 
          height: auto; 
          display: block; 
          margin: 20px auto; 
        }
        p { text-align: justify; margin-bottom: 1em; }
        .chapter-break {
           text-align: center;
           margin: 40px 0;
           color: #666;
        }
        .page-break {
            page-break-before: always;
            break-before: page;
            display: block;
            clear: both;
        }
      </style>
    </head>
    <body>
      ${processedHtml}
    </body>
    </html>
  `
}

/**
 * Generate HTML content combining all chapters
 */
export const generateCombinedHtml = async (filesData, options, projectPath) => {
    const { includeTitles = true, startNewPage = true, chapterBreakStyle = 'line' } = options
    let fullHtml = ''

    for (const [index, file] of filesData.entries()) {
        const isFirst = index === 0
        let chapterContent = ''

        // 1. Get Content (HTML)
        if (file.content) {
            // If standard Tiptap JSON, we might need to convert to HTML first
            // But assuming docxService/fileManager gives us HTML or we use basic parser
            // For now, let's assume we can get HTML. 
            // If file.content is JSON, we need a converter.
            // Re-using docxToHtml logic or a lightweight Tiptap->HTML converter would be ideal.
            // However, docxService.docxToHtml is for reading DOCX buffers.
            // Let's use a simple JSON->HTML converter here or assume we get HTML.

            // Actually, the simplest way is to use existing Tiptap HTML generator or basic parser.
            // Since we are in Main process, we don't have Tiptap React.
            // We can use a basic recursive JSON-to-HTML parser.
            chapterContent = jsonToHtml(file.content)
        }

        // 2. Chapter Break (formatted in HTML)
        if (!isFirst && chapterBreakStyle !== 'none') {
            let breakHtml = '<div class="chapter-break">'
            if (chapterBreakStyle === 'line') breakHtml += '<hr style="border:0; border-top:1px solid #ccc; width:50%; margin:20px auto;">'
            else if (chapterBreakStyle === 'ornamental') breakHtml += '✦  ✦  ✦'
            else if (chapterBreakStyle === 'spaced') breakHtml += '<br><br><br>'
            breakHtml += '</div>'

            fullHtml += breakHtml
        }

        // 3. Title
        let titleHtml = ''
        if (includeTitles) {
            titleHtml = `<h1>${file.name}</h1>`
        }

        // 4. Chapter Page Break
        // Apply page break class to the chapter wrapper
        const pageBreakClass = (!isFirst && startNewPage) ? 'page-break' : ''

        fullHtml += `<div class="chapter ${pageBreakClass}">${titleHtml}${chapterContent}</div>`
    }

    return prepareHtmlForExport(fullHtml, 'Exported Document', projectPath)
}

// Simple Tiptap JSON to HTML parser (Support basic nodes)
const jsonToHtml = (json) => {
    if (!json) return ''
    if (typeof json === 'string') return json // Already HTML?

    let html = ''
    if (json.content) {
        json.content.forEach(node => {
            html += parseNode(node)
        })
    }
    return html
}

const parseNode = (node) => {
    if (!node.type) return ''

    let content = ''
    if (node.content) {
        content = node.content.map(n => parseNode(n)).join('')
    } else if (node.text) {
        content = escapeHtml(node.text)
        if (node.marks) {
            node.marks.forEach(mark => {
                if (mark.type === 'bold') content = `<strong>${content}</strong>`
                if (mark.type === 'italic') content = `<em>${content}</em>`
                if (mark.type === 'underline') content = `<u>${content}</u>`
            })
        }
    }

    switch (node.type) {
        case 'doc': return content
        case 'paragraph': return `<p>${content}</p>`
        case 'heading': return `<h${node.attrs.level}>${content}</h${node.attrs.level}>`
        case 'blockquote': return `<blockquote>${content}</blockquote>`
        case 'image':
            // src will be resolved later in prepareHtmlForExport
            return `<img src="${node.attrs.src}" alt="${node.attrs.alt || ''}">`
        case 'text': return content // Should be handled above but safeguard
        case 'hardBreak': return '<br>'
        default: return content
    }
}

const escapeHtml = (text) => {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;")
}


/**
 * Export to PDF
 */
export const exportToPdf = async (filesData, options, projectPath, outputPath) => {
    try {
        const htmlContent = await generateCombinedHtml(filesData, options, projectPath)

        // Create hidden window to render
        const win = new BrowserWindow({
            show: false,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true
            }
        })

        // Load HTML
        await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`)

        // Wait for images? (simple generic wait)
        // Wait for rendering and layout
        await new Promise(r => setTimeout(r, 500))

        const pdfData = await win.webContents.printToPDF({
            pageSize: 'A4',
            printBackground: true,
            margins: { top: 1, bottom: 1, left: 1, right: 1 } // inches
        })

        writeFileSync(outputPath, pdfData)
        win.close()
        return { success: true }
    } catch (error) {
        console.error('PDF Export validation failed:', error)
        return { success: false, error: error.message }
    }
}


/**
 * Export to EPUB
 * Uses JSZip to build minimal EPUB container
 */
export const exportToEpub = async (filesData, options, projectPath, outputPath) => {
    try {
        const zip = new JSZip()
        const uuid = uuidv4()
        const title = "Project Export" // Could pass project name in options

        // 1. Mimetype
        zip.file("mimetype", "application/epub+zip")

        // 2. Container
        zip.folder("META-INF").file("container.xml",
            `<?xml version="1.0"?>
            <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                <rootfiles>
                    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                </rootfiles>
            </container>`)

        // 3. OEBPS Folder
        const oebps = zip.folder("OEBPS")

        // CSS
        oebps.file("styles.css", `
            body { font-family: sans-serif; }
            h1 { text-align: center; page-break-before: always; }
            p { margin-bottom: 1em; text-align: justify; }
            .chapter-break { text-align: center; margin: 2em 0; }
            img { max-width: 100%; }
        `)

        // Chapters
        const manifestItems = []
        const spineItems = []
        let navPoints = ''

        // Add Cover? (Skip for now)

        // Process Content
        for (const [index, file] of filesData.entries()) {
            const id = `chapter_${index + 1}`
            const filename = `${id}.xhtml`

            let contentHtml = jsonToHtml(file.content || '')

            // Resolve Images for EPUB
            // Need to copy images into the zip and update paths
            // contentHtml = processImagesForEpub(contentHtml, oebps, projectPath) 
            // Parsing HTML string to find images is fragile here without DOM. 
            // Simple regex approach for 'src="assets/..."' or 'media://' needed.

            const processedContent = await processImagesForEpub(contentHtml, oebps, projectPath)

            const chapterDoc = `<?xml version="1.0" encoding="UTF-8"?>
            <!DOCTYPE html>
            <html xmlns="http://www.w3.org/1999/xhtml">
            <head>
                <title>${file.name}</title>
                <link rel="stylesheet" type="text/css" href="styles.css"/>
            </head>
            <body>
                <h1>${file.name}</h1>
                ${processedContent}
            </body>
            </html>`

            oebps.file(filename, chapterDoc)

            manifestItems.push(`<item id="${id}" href="${filename}" media-type="application/xhtml+xml"/>`)
            spineItems.push(`<itemref idref="${id}"/>`)

            navPoints += `
            <navPoint id="navPoint-${index + 1}" playOrder="${index + 1}">
                <navLabel><text>${file.name}</text></navLabel>
                <content src="${filename}"/>
            </navPoint>`
        }

        // 4. Content.opf
        const opf = `<?xml version="1.0" encoding="UTF-8"?>
        <package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="2.0">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
                <dc:title>${title}</dc:title>
                <dc:language>en</dc:language>
                <dc:identifier id="BookId">urn:uuid:${uuid}</dc:identifier>
                <dc:creator>Writer</dc:creator>
            </metadata>
            <manifest>
                <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
                <item id="css" href="styles.css" media-type="text/css"/>
                ${manifestItems.join('\n')}
            </manifest>
            <spine toc="ncx">
                ${spineItems.join('\n')}
            </spine>
        </package>`

        oebps.file("content.opf", opf)

        // 5. TOC.ncx
        const ncx = `<?xml version="1.0" encoding="UTF-8"?>
        <ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
            <head>
                <meta name="dtb:uid" content="urn:uuid:${uuid}"/>
                <meta name="dtb:depth" content="1"/>
                <meta name="dtb:totalPageCount" content="0"/>
                <meta name="dtb:maxPageNumber" content="0"/>
            </head>
            <docTitle><text>${title}</text></docTitle>
            <navMap>
                ${navPoints}
            </navMap>
        </ncx>`

        oebps.file("toc.ncx", ncx)

        // Generate
        const content = await zip.generateAsync({ type: "nodebuffer" })
        writeFileSync(outputPath, content)
        return { success: true }
    } catch (error) {
        console.error('EPUB Export failed:', error)
        return { success: false, error: error.message }
    }
}

// Helper to find images in HTML, add to ZIP, and update src
const processImagesForEpub = async (html, folder, projectPath) => {
    // This regex matches src="assets/..." or src="media://..."
    // Note: Simple regex, might miss some edge cases.
    let processed = html

    // Find all image matches
    const regex = /src=["'](assets\/[^"']+|media:\/\/[^"']+)["']/g
    let match

    // We can't use replace async easily with standard string.replace
    // So we collect replacements first
    const replacements = []

    while ((match = regex.exec(html)) !== null) {
        const fullMatch = match[0]
        const src = match[1]

        let localPath = ''
        let msg = ''

        if (src.startsWith('assets/')) {
            localPath = join(projectPath, src)
        } else if (src.startsWith('media://')) {
            const decoded = decodeURIComponent(src.replace('media://', ''))
            if (decoded.startsWith('assets/')) {
                localPath = join(projectPath, decoded)
            }
        }

        if (localPath) {
            try {
                // Read file using standard FS
                // Note: We need to use fs from 'fs' (imported)
                // We just re-read the file. Optimally we cache.
                // We need the filename
                const filename = localPath.split(/[\\/]/).pop()
                const fileData = readFileSync(localPath)

                // Add to zip (images folder)
                folder.file(`images/${filename}`, fileData)

                // New src
                replacements.push({
                    original: fullMatch,
                    new: `src="images/${filename}"`
                })
            } catch (e) {
                console.warn('Failed to embed image in EPUB:', localPath, e)
            }
        }
    }

    // Apply replacements
    for (const rep of replacements) {
        processed = processed.replace(rep.original, rep.new)
    }

    return processed
}
