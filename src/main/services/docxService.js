import JSZip from 'jszip'
import { XMLParser } from 'fast-xml-parser'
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
  ImageRun,
  PageBreak,
  AlignmentType,
  ExternalHyperlink,
  CommentRangeStart,
  CommentRangeEnd,
  CommentReference,
  LevelFormat
} from 'docx'
import mammoth from 'mammoth'
import { readFileSync, existsSync } from 'fs'
import { extname } from 'path'
import { fileURLToPath } from 'url'
import { resolveWithin } from './projectPaths.js'
import { normalizeManuscript } from './manuscriptHtml.js'
import sizeOf from 'image-size'

/**
 * Convert DOCX buffer to HTML (Custom Parser for Style Fidelity)
 * Extracts font size/family from document.xml manually.
 */
export const docxToHtml = async (buffer) => {
  // Mammoth parses OOXML elements and relationships; it preserves all text runs,
  // lists, headings, tables, breaks and embedded images without regex splitting.
  const styleMap = ['u => u', "p[style-name='Quote'] => blockquote > p:fresh"]
  const styles = []
  const result = await mammoth.convertToHtml(
    { buffer },
    {
      includeEmbeddedStyleMap: false,
      ignoreEmptyParagraphs: false,
      styleMap,
      transformDocument: (document) => {
        const visit = (element) => {
          if (element.children) element.children = element.children.map(visit)
          if (element.type === 'run' && (element.font || element.fontSize)) {
            const id = `ZenFont${styles.length}`
            styles.push([
              id,
              [
                element.font
                  ? `font-family: '${String(element.font).replace(/["'<>;]/g, '')}'`
                  : '',
                Number.isFinite(element.fontSize) ? `font-size: ${element.fontSize}pt` : ''
              ]
                .filter(Boolean)
                .join('; ')
            ])
            styleMap.push(`r.${id} => span.${id}`)
            element.styleId = id
          }
          if (element.type === 'paragraph' && element.alignment && !element.numbering) {
            const id = `ZenParagraph${styles.length}`
            const heading = String(element.styleId || element.styleName || '').match(
              /^heading\s*([1-6])$/i
            )
            const quote = /quote/i.test(element.styleName || element.styleId || '')
            styles.push([
              id,
              `text-align: ${['left', 'right', 'center', 'justify'].includes(element.alignment) ? element.alignment : 'left'}`
            ])
            styleMap.push(
              `p.${id} => ${quote ? 'blockquote > ' : ''}${heading ? 'h' + heading[1] : 'p'}.${id}:fresh`
            )
            element.styleId = id
          }
          return element
        }
        return visit(document)
      }
    }
  )
  let html = result.value
  for (const [id, css] of styles) html = html.replaceAll(`class="${id}"`, `style="${css}"`)
  return restoreListStarts(buffer, html)
}

async function restoreListStarts(buffer, html) {
  const zip = await JSZip.loadAsync(buffer)
  if (!zip.file('word/numbering.xml')) return html
  const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false })
  const name = (node) => Object.keys(node).find((key) => key !== ':@')
  const walk = (nodes) =>
    nodes.flatMap((node) => [
      node,
      ...(Array.isArray(node[name(node)]) ? walk(node[name(node)]) : [])
    ])
  const attr = (node, key) => node?.[':@']?.[`@_w:${key}`]
  const children = (node) => (Array.isArray(node?.[name(node || {})]) ? node[name(node)] : [])
  const all = walk(parser.parse(await zip.file('word/numbering.xml').async('string')))
  const abstracts = new Map(
    all
      .filter((node) => name(node) === 'w:abstractNum')
      .map((node) => [attr(node, 'abstractNumId'), node])
  )
  const concrete = new Map(
    all.filter((node) => name(node) === 'w:num').map((node) => [attr(node, 'numId'), node])
  )
  const paragraphs = walk(parser.parse(await zip.file('word/document.xml').async('string'))).filter(
    (node) => name(node) === 'w:p'
  )
  const starts = [],
    seen = new Set()
  for (const paragraph of paragraphs) {
    const props = walk(children(paragraph)).find((node) => name(node) === 'w:numPr')
    if (!props) continue
    const values = children(props),
      id = attr(
        values.find((node) => name(node) === 'w:numId'),
        'val'
      )
    const level =
      attr(
        values.find((node) => name(node) === 'w:ilvl'),
        'val'
      ) || '0'
    if (seen.has(id + ':' + level)) continue
    seen.add(id + ':' + level)
    const num = concrete.get(id),
      abstractId = attr(
        children(num).find((node) => name(node) === 'w:abstractNumId'),
        'val'
      )
    const definition = children(abstracts.get(abstractId)).find(
      (node) => name(node) === 'w:lvl' && attr(node, 'ilvl') === level
    )
    if (
      attr(
        children(definition).find((node) => name(node) === 'w:numFmt'),
        'val'
      ) === 'bullet'
    )
      continue
    const override = walk(children(num)).find((node) => name(node) === 'w:startOverride')
    starts.push(
      Number(
        attr(override, 'val') ||
          attr(
            children(definition).find((node) => name(node) === 'w:start'),
            'val'
          )
      ) || 1
    )
  }
  return html.replace(/<ol>/g, () => {
    const start = starts.shift() || 1
    return start === 1 ? '<ol>' : `<ol start="${start}">`
  })
}

/**
 * Convert Tiptap JSON to DOCX Buffer (for Export)
 */
export const jsonToDocx = async (jsonContent, projectPath) => {
  try {
    // Determine content array
    // Tiptap doc structure: { type: 'doc', content: [...] }
    const content = normalizeManuscript(jsonContent).content
    const context = { numbering: [], comments: [], commentIds: new Map() }

    // Transform nodes (use flatMap to allow lists to return multiple paragraphs)
    const children = content
      .flatMap((node) => transformNode(node, projectPath, context))
      .filter(Boolean)

    // Prepend Title if present (for Word compatibility)
    if (jsonContent.title) {
      children.unshift(
        new Paragraph({
          children: [
            new TextRun({
              text: jsonContent.title,
              bold: true,
              size: 32 // 16pt (Headings are usually larger)
            })
          ],
          heading: HeadingLevel.HEADING_1,
          spacing: { after: 240 }
        })
      )
    }

    // Create Document
    const doc = new Document({
      numbering: { config: context.numbering },
      comments: { children: context.comments },
      styles: {
        paragraphStyles: [
          { id: 'Quote', name: 'Quote', basedOn: 'Normal', paragraph: { indent: { left: 720 } } },
          {
            id: 'Normal',
            name: 'Normal',
            run: {
              size: 24, // 12pt
              font: 'Calibri' // Standard Word font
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

/**
 * Export Multiple Files to Single DOCX
 * @param {Array} filesData - Array of { title, content } objects
 * @param {Object} options - { includeTitles, chapterBreaks }
 * @param {String} projectPath - Path for resolving assets
 */
export const exportFilesToDocx = async (filesData, options, projectPath) => {
  try {
    const allChildren = []
    const context = { numbering: [], comments: [], commentIds: new Map() }

    for (const [index, file] of filesData.entries()) {
      const isLastChapter = index === filesData.length - 1

      // 1. Add Title (Bold)
      if (options.includeTitles && file.title) {
        allChildren.push(
          new Paragraph({
            children: [
              new TextRun({
                text: file.title,
                bold: true,
                size: 32 // 16pt for heading
              })
            ],
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 240 }
          })
        )
      }

      // 2. Transform Content
      {
        const nodes = normalizeManuscript(file.content)
          .content.flatMap((node) => transformNode(node, projectPath, context))
          .filter(Boolean)
        allChildren.push(...nodes)
      }

      // 3. Separator Style (AFTER each chapter content, including last)
      if (options.chapterBreakStyle === 'line') {
        allChildren.push(
          new Paragraph({
            border: { bottom: { color: 'auto', space: 1, value: 'single', size: 6 } },
            spacing: { before: 240, after: 240 }
          })
        )
      } else if (options.chapterBreakStyle === 'ornamental') {
        allChildren.push(
          new Paragraph({
            text: '* * *',
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 240 },
            style: 'Normal'
          })
        )
      } else if (options.chapterBreakStyle === 'spaced') {
        allChildren.push(new Paragraph({ text: '', spacing: { before: 480, after: 480 } }))
      }

      // 4. Page Break (only between chapters, not after last)
      if (!isLastChapter && options.startNewPage) {
        allChildren.push(new Paragraph({ children: [new PageBreak()] }))
      }
    }

    // Create Document
    const doc = new Document({
      numbering: { config: context.numbering },
      comments: { children: context.comments },
      styles: {
        paragraphStyles: [
          { id: 'Quote', name: 'Quote', basedOn: 'Normal', paragraph: { indent: { left: 720 } } },
          {
            id: 'Normal',
            name: 'Normal',
            run: {
              size: 24, // 12pt
              font: 'Calibri'
            },
            paragraph: {
              spacing: {
                line: 276, // 1.15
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
    console.error('[DocxService] Export Files error:', error)
    throw error // Re-throw for main process to handle
  }
}

// All content-bearing nodes are handled explicitly. Unknown nodes fail visibly.
const transformNode = (node, projectPath, context, inherited = {}) => {
  const children = () =>
    (node.content || [])
      .flatMap((child) => transformNode(child, projectPath, context, inherited))
      .filter(Boolean)
  switch (node.type) {
    case 'image': {
      let source = node.attrs?.src || '',
        buffer
      if (/^data:image\/(png|jpe?g|gif);base64,/i.test(source))
        buffer = Buffer.from(source.split(',')[1], 'base64')
      else {
        if (source.startsWith('file:')) source = fileURLToPath(source)
        if (source.startsWith('media://')) source = decodeURIComponent(source.slice(8))
        const imagePath = resolveWithin(projectPath, source)
        if (!existsSync(imagePath)) throw new Error('An image is missing. Export was stopped.')
        buffer = readFileSync(imagePath)
      }
      const dimensions = sizeOf(buffer),
        width = Math.min(600, Number(node.attrs?.width) || dimensions.width)
      const type = dimensions.type === 'jpg' ? 'jpg' : dimensions.type
      if (!['png', 'jpg', 'gif', 'bmp'].includes(type))
        throw new Error(`Unsupported Word image format: ${type || extname(source)}`)
      return new Paragraph({
        children: [
          new ImageRun({
            type,
            data: buffer,
            transformation: {
              width,
              height: Math.round((width * dimensions.height) / dimensions.width)
            }
          })
        ]
      })
    }
    case 'heading':
    case 'paragraph':
    case 'codeBlock':
      return new Paragraph({
        ...inherited,
        ...(node.type === 'heading' ? { heading: getHeadingLevel(node.attrs?.level) } : {}),
        children: transformChildText(node.content, context, node.type === 'codeBlock'),
        alignment: node.attrs?.textAlign || inherited.alignment,
        ...(node.type === 'heading' ? { spacing: { before: 240, after: 120 } } : {})
      })
    case 'blockquote':
      return (node.content || []).flatMap((child) =>
        transformNode(child, projectPath, context, {
          ...inherited,
          indent: { left: 720 },
          style: 'Quote'
        })
      )
    case 'bulletList':
    case 'orderedList': {
      const reference = `list-${context.numbering.length}`,
        level = Math.min(inherited.listLevel || 0, 8)
      context.numbering.push({
        reference,
        levels: Array.from({ length: 9 }, (_, index) => ({
          level: index,
          format: node.type === 'orderedList' ? LevelFormat.DECIMAL : LevelFormat.BULLET,
          text: node.type === 'orderedList' ? `%${index + 1}.` : '•',
          start: Number(node.attrs?.start) || 1,
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720 * (index + 1), hanging: 260 } } }
        }))
      })
      return (node.content || []).flatMap((item) => {
        let numbered = false
        return (item.content || []).flatMap((child) => {
          const nested = ['orderedList', 'bulletList'].includes(child.type)
          const options = nested
            ? { ...inherited, listLevel: level + 1 }
            : { ...inherited, ...(numbered ? {} : { numbering: { reference, level } }) }
          if (!nested) numbered = true
          return transformNode(child, projectPath, context, options)
        })
      })
    }
    case 'listItem':
      return children()
    case 'horizontalRule':
      return new Paragraph({
        border: { bottom: { color: 'auto', space: 1, value: 'single', size: 6 } }
      })
    case 'table':
      return new Table({
        rows: (node.content || []).map(
          (row) =>
            new TableRow({
              children: (row.content || []).map(
                (cell) =>
                  new TableCell({
                    children: (cell.content || []).flatMap((child) =>
                      transformNode(child, projectPath, context)
                    ),
                    columnSpan: cell.attrs?.colspan || 1,
                    rowSpan: cell.attrs?.rowspan || 1,
                    width: { size: 3000, type: WidthType.DXA },
                    borders: Object.fromEntries(
                      ['top', 'bottom', 'left', 'right'].map((side) => [
                        side,
                        { style: BorderStyle.SINGLE, size: 1 }
                      ])
                    )
                  })
              )
            })
        )
      })
    default:
      throw new Error(
        `Unsupported manuscript node “${node.type}”. Export was stopped to avoid losing content.`
      )
  }
}
const getHeadingLevel = (level) =>
  HeadingLevel[`HEADING_${Math.min(6, Math.max(1, Number(level) || 1))}`]
const transformChildText = (content = [], context, code = false) =>
  content.flatMap((node) => {
    if (node.type === 'hardBreak') return [new TextRun({ break: 1 })]
    if (node.type !== 'text') throw new Error(`Unsupported inline manuscript node: ${node.type}`)
    const marks = node.marks || [],
      has = (type) => marks.some((mark) => mark.type === type)
    const style = Object.assign(
      {},
      ...marks.filter((mark) => mark.type === 'textStyle').map((mark) => mark.attrs)
    )
    const fontSize = parseFloat(style.fontSize)
    const run = new TextRun({
      text: node.text,
      bold: has('bold'),
      italics: has('italic'),
      strike: has('strike'),
      underline: has('underline') ? {} : undefined,
      font: code || has('code') ? 'Consolas' : style.fontFamily?.replace(/["']/g, ''),
      size: Number.isFinite(fontSize)
        ? fontSize * (/px$/.test(style.fontSize) ? 1.5 : 2)
        : undefined,
      color: /^#[a-f0-9]{6}$/i.test(style.color || '') ? style.color.slice(1) : undefined
    })
    const link = marks.find((mark) => mark.type === 'link')
    let result =
      link && /^(https?:|mailto:)/i.test(link.attrs?.href || '')
        ? new ExternalHyperlink({ link: link.attrs.href, children: [run] })
        : run
    for (const comment of marks.filter((mark) => mark.type === 'comment')) {
      const key = comment.attrs?.id || JSON.stringify(comment.attrs)
      if (!context.commentIds.has(key)) {
        const id = context.comments.length
        context.commentIds.set(key, id)
        context.comments.push({
          id,
          author: 'Author',
          children: [new Paragraph({ text: comment.attrs?.text || '' })]
        })
      }
      const id = context.commentIds.get(key)
      result = [
        new CommentRangeStart(id),
        ...(Array.isArray(result) ? result : [result]),
        new CommentRangeEnd(id),
        new CommentReference(id)
      ]
    }
    return result
  })
