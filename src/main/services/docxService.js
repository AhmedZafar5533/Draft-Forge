import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  BorderStyle,
  WidthType,
  ImageRun
} from 'docx'
import mammoth from 'mammoth'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import sizeOf from 'image-size'

import JSZip from 'jszip'

/**
 * Convert DOCX buffer to HTML (Custom Parser for Style Fidelity)
 * Extracts font size/family from document.xml manually.
 */
export const docxToHtml = async (buffer) => {
  try {
    const zip = await JSZip.loadAsync(buffer)
    const xmlFile = zip.file("word/document.xml")
    if (!xmlFile) {
      throw new Error("Invalid DOCX: missing word/document.xml")
    }

    const xmlContent = await xmlFile.async("string")

    // Minimalist Custom Parser
    // 1. Extract Body
    const bodyMatch = xmlContent.match(/<w:body>([\s\S]*?)<\/w:body>/)
    if (!bodyMatch) return ""

    const body = bodyMatch[1]

    // 2. Split into Paragraphs (<w:p>)
    // Regex global match for <w:p> blocks is tricky without a real parser
    // We'll split by <w:p but text can contain it? No, raw text is simple.
    // Safe enough for standard docx validation.
    const paragraphs = body.split('<w:p')

    let html = ""

    for (const pRaw of paragraphs) {
      if (!pRaw.includes('</w:p>')) continue // Skip empty/malformed parts

      const p = '<w:p' + pRaw // Re-add split token

      // Alignment
      let align = 'left'
      const alignMatch = p.match(/<w:jc\s+[^>]*w:val=["'](\w+)["']/)
      if (alignMatch) align = alignMatch[1] // center, right, both

      // Runs (<w:r>)
      const runs = p.split('<w:r')
      let innerHtml = ""

      for (const rRaw of runs) {
        if (!rRaw.includes('</w:r>')) continue

        const r = '<w:r' + rRaw

        // Extract Text (<w:t>)
        // Handle w:t with spaces? <w:t xml:space="preserve">
        const textMatch = r.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/)
        if (!textMatch) continue

        let text = textMatch[1]

        // Styles
        let styles = []

        // Helper to check toggle property (w:b, w:i, w:u)
        // Default if tag exists is TRUE, unless w:val="0" or "false"
        const checkToggle = (tag) => {
          const tagMatch = r.match(new RegExp(`<${tag}[^>]*>`))
          if (!tagMatch) return false
          const tagContent = tagMatch[0]
          if (tagContent.match(/w:val=["'](0|false)["']/)) return false
          return true
        }

        // Bold
        if (checkToggle('w:b')) styles.push('font-weight: bold')

        // Italic
        if (checkToggle('w:i')) styles.push('font-style: italic')

        // Underline
        if (checkToggle('w:u')) styles.push('text-decoration: underline')

        // Font Size (Half-points)
        const szMatch = r.match(/<w:sz\s+[^>]*w:val=["'](\d+)["']/)
        if (szMatch) {
          const hp = parseInt(szMatch[1], 10)
          styles.push(`font-size: ${hp / 2}pt`)
        }

        // Font Family
        // <w:rFonts w:ascii="Times New Roman" .../>
        const fontMatch = r.match(/<w:rFonts\s+[^>]*w:ascii=["']([^"']+)["']/)
        if (fontMatch) {
          // Use single quotes for inner CSS string
          styles.push(`font-family: '${fontMatch[1]}'`)
        }

        let styleStr = styles.length ? ` style="${styles.join('; ')}"` : ''

        // Simple Bold/Italic wrapping (Tiptap prefers tags over styles sometimes, but marks handle styles too)
        // Let's use span with style for font/size, and tags for b/i/u if needed, 
        // BUT standard Tiptap 'textStyle' works best with spans.
        // 'Bold' mark handles <strong>, but our styles here are explicit.
        // Let's output clean HTML span.

        innerHtml += `<span${styleStr}>${text}</span>`
      }

      // Skip empty paragraphs usually, unless just spacing
      // But we wrap in <p>
      if (innerHtml) {
        html += `<p style="text-align: ${align}">${innerHtml}</p>`
      } else {
        html += "<p></p>"
      }
    }

    return html

  } catch (error) {
    console.error('[DocxService] Custom Convert error:', error)
    // Fallback to mammoth if custom fails?
    try {
      const result = await mammoth.convertToHtml({ buffer })
      return result.value
    } catch (e) {
      throw error
    }
  }
}

/**
 * Convert Tiptap JSON to DOCX Buffer (for Export)
 */
export const jsonToDocx = async (jsonContent, projectPath) => {
  try {
    // Determine content array
    // Tiptap doc structure: { type: 'doc', content: [...] }
    const content = jsonContent.content || []

    // Transform nodes (use flatMap to allow lists to return multiple paragraphs)
    const children = content.flatMap((node) => transformNode(node, projectPath)).filter(Boolean)

    // Create Document
    const doc = new Document({
      styles: {
        paragraphStyles: [
          {
            id: "Normal",
            name: "Normal",
            run: {
              size: 24, // 12pt
              font: "Calibri" // Standard Word font
            },
            paragraph: {
              spacing: {
                line: 276, // 1.15 spacing (approx)
                before: 0,
                after: 0
              }
            }
          }
        ]
      },
      sections: [
        {
          properties: {},
          children: children
        }
      ]
    })

    // Pack to Buffer
    return await Packer.toBuffer(doc)
  } catch (error) {
    console.error('[DocxService] Convert to DOCX error:', error)
    throw error
  }
}

// Helper: Transform Tiptap Node to Docx Node(s)
const transformNode = (node, projectPath) => {
  switch (node.type) {
    case 'image':
      if (node.attrs && node.attrs.src && projectPath) {
        try {
          // Resolve src. It might be 'assets/foo.png' or 'file:///...' or even base64 (though fileManager extracts it first)
          let imagePath = node.attrs.src

          // 1. Normalize Protocol
          if (imagePath.startsWith('media://')) {
            imagePath = decodeURI(imagePath.replace(/^media:\/\//, ''))
          }

          if (imagePath.startsWith('file://')) {
            imagePath = imagePath.replace(/^file:\/\/\/?/, '')
          }

          // 2. Resolve Relative Path (e.g. 'assets/foo.png')
          if (imagePath.startsWith('assets/') && projectPath) {
            imagePath = join(projectPath, imagePath)
          }

          if (existsSync(imagePath)) {
            const buffer = readFileSync(imagePath)

            // Get Dimensions
            let width = 600 // Default fallback
            let height = 400

            try {
              const dimensions = sizeOf(buffer)
              if (dimensions) {
                width = dimensions.width
                height = dimensions.height

                // Constrain to Page Width (approx 600px for standard margins)
                const MAX_WIDTH = 600
                if (width > MAX_WIDTH) {
                  const ratio = MAX_WIDTH / width
                  width = MAX_WIDTH
                  height = Math.round(height * ratio)
                }
              }
            } catch (dimError) {
              console.warn('[DocxService] Failed to get image dimensions:', dimError)
            }

            return new Paragraph({
              children: [
                new ImageRun({
                  data: buffer,
                  transformation: {
                    width,
                    height
                  }
                })
              ]
            })
          }
        } catch (e) {
          console.error('[DocxService] Failed to embed image:', e)
        }
      }
      return null

    case 'heading':
      return new Paragraph({
        text: getNodeText(node),
        heading: getHeadingLevel(node.attrs?.level),
        children: transformChildText(node.content),
        spacing: { before: 240, after: 120 }
      })

    case 'paragraph':
      return new Paragraph({
        children: transformChildText(node.content),
        alignment: node.attrs?.textAlign
      })

    case 'bulletList':
    case 'orderedList':
      // Flatten list items into paragraphs with bullet/numbering
      if (node.content) {
        return node.content.flatMap(li => transformNode(li, projectPath))
      }
      return []

    case 'listItem':
      // List Item contains paragraphs.
      // We need to apply 'bullet' prop to them.
      if (node.content) {
        return node.content.flatMap(child => {
          // If the child is a paragraph, we want its text content (runs)
          // but wrapped in a NEW Paragraph that has the bullet property.
          if (child.type === 'paragraph') {
            return new Paragraph({
              children: transformChildText(child.content),
              bullet: { level: 0 }, // Basic bullet level
              alignment: child.attrs?.textAlign
            })
          }

          // If it's a nested list, recurse?
          // For now, just try to transform it (might return empty if not handled)
          return transformNode(child, projectPath)
        })
      }
      return []


    case 'blockquote':
      return new Paragraph({
        indent: { left: 720 },
        children: transformChildText(node.content),
        border: { left: { color: "#cccccc", space: 1, value: "single", size: 6 } }
      })

    case 'horizontalRule':
      return new Paragraph({
        border: { bottom: { color: 'auto', space: 1, value: 'single', size: 6 } }
      })

    // Basic Table Support
    case 'table':
      if (node.content) {
        const rows = node.content.map(row => {
          if (row.type === 'tableRow' && row.content) {
            const cells = row.content.map(cell => {
              // cell.content is usually paragraph(s)
              const cellChildren = cell.content ? cell.content.flatMap(c => transformNode(c, projectPath)).filter(Boolean) : []
              return new TableCell({
                children: cellChildren,
                width: { size: 3000, type: WidthType.DXA }, // Auto width fallback
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 1 },
                  bottom: { style: BorderStyle.SINGLE, size: 1 },
                  left: { style: BorderStyle.SINGLE, size: 1 },
                  right: { style: BorderStyle.SINGLE, size: 1 },
                }
              })
            })
            return new TableRow({ children: cells })
          }
          return null
        }).filter(Boolean)

        return new Table({ rows: rows })
      }
      return null

    case 'blockquote':
      // Simple blockquote as indented paragraph
      return new Paragraph({
        indent: { left: 720 }, // ~0.5 inch
        children: transformChildText(node.content)
      })

    case 'horizontalRule':
      // Return empty paragraph with bottom border? Or special element?
      // docx doesn't handle HR natively well without hacks. Skipping for now or using strict border.
      return new Paragraph({
        border: { bottom: { color: 'auto', space: 1, value: 'single', size: 6 } }
      })

    // TODO: List support (bulletList, orderedList)
    // For now, treat lists as paragraphs with bullets?
    // Implementing proper abstract numbering is complex.
    // Fallback: simple paragraphs.

    default:
      // Fallback for unknown nodes
      return null
  }
}

// Helper: Transform text content (runs)
const transformChildText = (content) => {
  if (!content) return []

  return content
    .map((node) => {
      if (node.type === 'text') {
        const fontSizePx = getMarkAttribute(node, 'textStyle', 'fontSize')
        const fontFamily = getMarkAttribute(node, 'textStyle', 'fontFamily')

        // Input is now in POINTS (pt) from editor
        // Word uses Half-Points (1/144 inch) -> 1pt = 2hp
        let size = undefined
        if (fontSizePx) {
          const val = parseInt(fontSizePx, 10)
          if (!isNaN(val)) {
            size = val * 2 // Simple multiplication
          }
        }

        // Clean font family string (remove quotes)
        // Map common web fonts to Windows Safe fonts if needed
        let font = fontFamily ? fontFamily.replace(/['"]/g, '') : undefined

        // If explicitly Inter (default tailwind sans), map to Calibri or Arial
        if (font === 'Inter') font = 'Calibri'

        return new TextRun({
          text: node.text,
          bold: hasMark(node, 'bold'),
          italics: hasMark(node, 'italic'),
          strike: hasMark(node, 'strike'),
          underline: hasMark(node, 'underline') ? {} : undefined,
          size: size, // If undefined, inherits Normal (12pt)
          font: font // If undefined, inherits Normal (Calibri)
        })
      }
      return null
    })
    .filter(Boolean)
}

// Helper: Get raw text from node (for simple cases)
const getNodeText = (node) => {
  if (!node.content) return ''
  return node.content.map((c) => c.text).join('')
}

const getHeadingLevel = (level) => {
  switch (level) {
    case 1:
      return HeadingLevel.HEADING_1
    case 2:
      return HeadingLevel.HEADING_2
    case 3:
      return HeadingLevel.HEADING_3
    case 4:
      return HeadingLevel.HEADING_4
    case 5:
      return HeadingLevel.HEADING_5
    case 6:
      return HeadingLevel.HEADING_6
    default:
      return HeadingLevel.HEADING_1
  }
}

const hasMark = (node, type) => {
  return node.marks?.some((m) => m.type === type)
}

const getMarkAttribute = (node, type, attribute) => {
  const mark = node.marks?.find((m) => m.type === type)
  if (mark && mark.attrs) {
    return mark.attrs[attribute]
  }
  return null
}

/**
 * Combine multiple Tiptap JSON documents into a single DOCX Buffer
 * @param {Array} filesData - Array of { id, name, content (JSON) } in order
 * @param {Object} options - { includeTitles, startNewPage, chapterBreakStyle }
 * @param {string} projectPath - Project path for resolving assets
 */
export const combineToDocx = async (filesData, options, projectPath) => {
  try {
    const { includeTitles = true, startNewPage = true, chapterBreakStyle = 'line' } = options

    const allChildren = []

    filesData.forEach((file, index) => {
      const isFirstFile = index === 0

      // Add page break for new chapters (except first)
      if (!isFirstFile && startNewPage) {
        allChildren.push(
          new Paragraph({
            pageBreakBefore: true
          })
        )
      }

      // Add chapter break decoration (except first and if not starting new page)
      if (!isFirstFile && !startNewPage && chapterBreakStyle !== 'none') {
        allChildren.push(...getChapterBreakDecoration(chapterBreakStyle))
      }

      // Add chapter title if enabled
      if (includeTitles) {
        allChildren.push(
          new Paragraph({
            text: file.name || 'Untitled',
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 400, after: 200 }
          })
        )
      }

      // Transform and add file content
      const content = file.content?.content || []
      const fileChildren = content.flatMap((node) => transformNode(node, projectPath)).filter(Boolean)
      allChildren.push(...fileChildren)

      // Add chapter break decoration after content (if not starting new page and not last file)
      if (chapterBreakStyle !== 'none' && startNewPage === false && index < filesData.length - 1) {
        // Break is added before next chapter, so no need here
      }
    })

    // Create combined document
    const doc = new Document({
      styles: {
        paragraphStyles: [
          {
            id: 'Normal',
            name: 'Normal',
            run: {
              size: 24, // 12pt
              font: 'Calibri'
            },
            paragraph: {
              spacing: {
                line: 276,
                before: 0,
                after: 0
              }
            }
          }
        ]
      },
      sections: [
        {
          properties: {},
          children: allChildren
        }
      ]
    })

    return await Packer.toBuffer(doc)
  } catch (error) {
    console.error('[DocxService] Combine to DOCX error:', error)
    throw error
  }
}

/**
 * Get decoration paragraphs for chapter breaks
 */
const getChapterBreakDecoration = (style) => {
  switch (style) {
    case 'line':
      return [
        new Paragraph({ spacing: { before: 400, after: 200 } }),
        new Paragraph({
          border: { bottom: { color: 'auto', space: 1, value: 'single', size: 6 } },
          spacing: { after: 400 }
        })
      ]
    case 'ornamental':
      return [
        new Paragraph({ spacing: { before: 400 } }),
        new Paragraph({
          alignment: 'center',
          children: [
            new TextRun({
              text: '✦  ✦  ✦',
              size: 24,
              color: '666666'
            })
          ],
          spacing: { before: 200, after: 200 }
        }),
        new Paragraph({ spacing: { after: 400 } })
      ]
    case 'spaced':
      return [
        new Paragraph({ spacing: { before: 600 } }),
        new Paragraph({ spacing: { after: 600 } })
      ]
    default:
      return []
  }
}
