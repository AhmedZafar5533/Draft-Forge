import { BrowserWindow } from 'electron'
import { tiptapToHtml, escapeHtml } from './pdfHtml.js'

export const generatePdf = async (filesData, options, projectPath) => {
  let win = null
  try {
    // 1. Generate HTML Content
    let htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
          <title>${escapeHtml(options.pageTitle || 'Export')}</title>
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
        htmlContent += `<h1><strong>${escapeHtml(file.title)}</strong></h1>`
      }

      // 2. Content (Tiptap JSON -> HTML)
      const fileHtml = tiptapToHtml(file.content, projectPath, { strict: true })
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
        contextIsolation: true,
        sandbox: true,
        javascript: false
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

    return pdfBuffer
  } catch (error) {
    console.error('[PdfService] Error:', error)
    throw error
  } finally {
    if (win) {
      win.destroy() // Clean up
    }
  }
}
