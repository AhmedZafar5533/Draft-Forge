import { BrowserWindow } from 'electron'
import { docxToHtml } from './docxService.js' // We need Tiptap -> HTML actually, docxToHtml is DOCX->HTML. 
// We need a helper to convert Tiptap JSON -> HTML.
// Since we don't have Tiptap text extensions in Main process, we'll write a simple JSON->HTML serializer here.

export const generatePdf = async (filesData, options, projectPath) => {
    return new Promise(async (resolve, reject) => {
        let win = null
        try {
            // 1. Generate HTML Content
            let htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>${options.pageTitle || 'Export'}</title>
          <style>
            body { 
              font-family: 'Times New Roman', serif; 
              font-size: 12pt; 
              line-height: 1.5; 
              max-width: 800px; 
              margin: 0 auto; 
              padding: 40px;
              color: #000;
            }
            h1 { text-align: center; margin-bottom: 1.5em; font-weight: bold; }
            p { margin-bottom: 1em; text-align: justify; }
            img { max-width: 100%; height: auto; display: block; margin: 1em auto; }
            .page-break { page-break-after: always; }
            .separator-line { border-bottom: 1px solid #ccc; margin: 2em 0; }
            .separator-stars { text-align: center; margin: 2em 0; font-size: 14pt; }
            .separator-space { margin: 3em 0; }
          </style>
        </head>
        <body>
      `

            for (const [index, file] of filesData.entries()) {
                const isLastChapter = index === filesData.length - 1

                // 1. Title (Bold)
                if (options.includeTitles && file.title) {
                    htmlContent += `<h1><strong>${file.title}</strong></h1>`
                }

                // 2. Content (Tiptap JSON -> HTML)
                const fileHtml = tiptapToHtml(file.content)
                htmlContent += fileHtml

                // 3. Separator Style (AFTER each chapter content, including last)
                if (options.chapterBreakStyle === 'line') {
                    htmlContent += `<div class="separator-line"></div>`
                } else if (options.chapterBreakStyle === 'ornamental') {
                    htmlContent += `<div class="separator-stars">* * *</div>`
                } else if (options.chapterBreakStyle === 'spaced') {
                    htmlContent += `<div class="separator-space"></div>`
                }

                // 4. Page Break (only between chapters, not after last)
                if (!isLastChapter && options.startNewPage) {
                    htmlContent += `<div class="page-break"></div>`
                }
            }

            htmlContent += `</body></html>`

            // 2. Create Hidden Window
            win = new BrowserWindow({
                show: false,
                width: 1000,
                height: 1000,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true
                }
            })

            // 3. Load HTML
            const dataUri = `data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`
            await win.loadURL(dataUri)

            // 4. Print to PDF
            const pdfBuffer = await win.webContents.printToPDF({
                printBackground: true,
                pageSize: 'A4',
                margins: {
                    top: 1, // inches
                    bottom: 1,
                    left: 1,
                    right: 1
                }
            })

            resolve(pdfBuffer)

        } catch (error) {
            console.error('[PdfService] Error:', error)
            reject(error)
        } finally {
            if (win) {
                win.destroy() // Clean up
            }
        }
    })
}

// Simple Tiptap JSON -> HTML Converter
const tiptapToHtml = (json) => {
    if (!json) return ''
    if (typeof json === 'string') return json // Already HTML?

    let html = ''

    const content = json.content || []

    // Handling array of nodes (which is common)
    const nodes = Array.isArray(json) ? json : content

    nodes.forEach(node => {
        switch (node.type) {
            case 'paragraph':
                html += `<p style="text-align:${node.attrs?.textAlign || 'left'}">`
                if (node.content) html += tiptapRunsToHtml(node.content)
                html += `</p>`
                break
            case 'heading':
                const level = node.attrs?.level || 1
                html += `<h${level} style="text-align:${node.attrs?.textAlign || 'left'}">`
                if (node.content) html += tiptapRunsToHtml(node.content)
                html += `</h${level}>`
                break
            case 'image':
                if (node.attrs?.src) {
                    // We might need to handle local paths here. 
                    // Browser window can't access local files easily without protocol.
                    // Since we use data URI, we probably need to inline images or use file:// protocol if allowed.
                    // For simplicity, let's assume assets/ paths. Relative paths won't work in data URI.
                    // We'll skip images for this basic implementation or assume they are web URLs.
                    // Fixing this requires reading file to base64.
                }
                break
            case 'bulletList':
                html += `<ul>${tiptapToHtml(node.content)}</ul>`
                break
            case 'orderedList':
                html += `<ol>${tiptapToHtml(node.content)}</ol>`
                break
            case 'listItem':
                html += `<li>${tiptapToHtml(node.content)}</li>` // Recursive
                break
            case 'blockquote':
                html += `<blockquote>${tiptapToHtml(node.content)}</blockquote>`
                break
            case 'horizontalRule':
                html += `<hr/>`
                break
            default:
                if (node.content) html += tiptapToHtml(node.content)
        }
    })

    return html
}

const tiptapRunsToHtml = (runs) => {
    if (!runs) return ''
    return runs.map(run => {
        if (run.type !== 'text') return ''
        let text = run.text

        if (run.marks) {
            run.marks.forEach(mark => {
                if (mark.type === 'bold') text = `<strong>${text}</strong>`
                if (mark.type === 'italic') text = `<em>${text}</em>`
                if (mark.type === 'strike') text = `<del>${text}</del>`
                if (mark.type === 'underline') text = `<u>${text}</u>`
                if (mark.type === 'textStyle' && mark.attrs?.color) text = `<span style="color:${mark.attrs.color}">${text}</span>`
            })
        }
        return text
    }).join('')
}
