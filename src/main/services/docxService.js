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
  WidthType
} from 'docx'
import mammoth from 'mammoth'

/**
 * Convert DOCX buffer to HTML (for Import)
 * Uses mammoth for best-effort HTML conversion
 */
export const docxToHtml = async (buffer) => {
  try {
    const result = await mammoth.convertToHtml({ buffer })
    return result.value // The generated HTML
  } catch (error) {
    console.error('[DocxService] Convert to HTML error:', error)
    throw error
  }
}

/**
 * Convert Tiptap JSON to DOCX Buffer (for Export)
 */
export const jsonToDocx = async (jsonContent) => {
  try {
    // Determine content array
    // Tiptap doc structure: { type: 'doc', content: [...] }
    const content = jsonContent.content || []

    // Transform nodes
    const children = content.map((node) => transformNode(node)).filter(Boolean)

    // Create Document
    const doc = new Document({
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

// Helper: Transform Tiptap Node to Docx Node
const transformNode = (node) => {
  switch (node.type) {
    case 'heading':
      return new Paragraph({
        text: getNodeText(node), // Helper to extract raw text if needed, OR children handling
        heading: getHeadingLevel(node.attrs?.level),
        children: transformChildText(node.content)
      })

    case 'paragraph':
      return new Paragraph({
        children: transformChildText(node.content),
        // Handle alignment if present
        alignment: node.attrs?.textAlign // 'left', 'center', 'right', 'justify'
      })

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
        return new TextRun({
          text: node.text,
          bold: hasMark(node, 'bold'),
          italics: hasMark(node, 'italic'),
          strike: hasMark(node, 'strike'),
          underline: hasMark(node, 'underline') ? {} : undefined
          // Font size/family could be mapped here if stored in marks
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
