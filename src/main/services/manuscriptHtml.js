import { XMLParser } from 'fast-xml-parser'

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  trimValues: false,
  parseTagValue: false,
  htmlEntities: true,
  unpairedTags: ['br', 'hr', 'img', 'meta', 'link', 'input']
})
const tag = (node) => Object.keys(node).find((key) => key !== ':@')
const attributes = (node) =>
  Object.fromEntries(Object.entries(node[':@'] || {}).map(([key, value]) => [key.slice(2), value]))
const blockTypes = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'table',
  'image',
  'horizontalRule',
  'codeBlock'
])
function blocks(nodes) {
  const result = [],
    inline = []
  const flush = () => {
    if (inline.length) result.push({ type: 'paragraph', content: inline.splice(0) })
  }
  for (const node of nodes) {
    if (blockTypes.has(node.type)) {
      flush()
      result.push(node)
    } else inline.push(node)
  }
  flush()
  return result
}
export function normalizeManuscript(value) {
  if (typeof value === 'string') {
    if (value.trim().startsWith('{')) {
      let parsed
      try {
        parsed = JSON.parse(value)
      } catch {
        /* Parse as prose below. */
      }
      if (parsed !== undefined) return normalizeManuscript(parsed)
    }
    if (!/<\/?[a-z][^>]*>/i.test(value))
      return {
        type: 'doc',
        content: value.split(/\r?\n/).map((text) => ({
          type: 'paragraph',
          ...(text ? { content: [{ type: 'text', text }] } : {})
        }))
      }
    const convert = (nodes, marks = []) =>
      nodes.flatMap((node) => {
        const name = tag(node),
          attrs = attributes(node)
        if (name === '#text')
          return node[name]
            ? [{ type: 'text', text: String(node[name]), ...(marks.length ? { marks } : {}) }]
            : []
        if (['script', 'style', 'iframe', 'object'].includes(name))
          throw new Error('Unsupported executable HTML in manuscript')
        const next = [...marks]
        const mark = {
          b: 'bold',
          strong: 'bold',
          i: 'italic',
          em: 'italic',
          u: 'underline',
          s: 'strike',
          del: 'strike',
          code: 'code'
        }[name]
        if (mark) next.push({ type: mark })
        if (name === 'a' && /^(https?:|mailto:)/i.test(attrs.href || ''))
          next.push({ type: 'link', attrs: { href: attrs.href } })
        if (attrs['data-comment-id'])
          next.push({
            type: 'comment',
            attrs: {
              id: attrs['data-comment-id'],
              text: attrs['data-comment-text'] || '',
              timestamp: attrs['data-comment-timestamp'] || null
            }
          })
        const style = Object.fromEntries(
          String(attrs.style || '')
            .split(';')
            .map((part) => {
              const at = part.indexOf(':')
              return [part.slice(0, at).trim(), part.slice(at + 1).trim()]
            })
        )
        const textStyle = {
          ...(style['font-family']
            ? { fontFamily: style['font-family'].replace(/^['"]|['"]$/g, '') }
            : {}),
          ...(style['font-size'] ? { fontSize: style['font-size'] } : {}),
          ...(style.color ? { color: style.color } : {})
        }
        if (Object.keys(textStyle).length) next.push({ type: 'textStyle', attrs: textStyle })
        const content = convert(node[name] || [], next)
        const paragraphAttrs = style['text-align'] ? { textAlign: style['text-align'] } : undefined
        if (name === 'div') return blocks(content)
        if (name === 'p' && content.some((node) => blockTypes.has(node.type)))
          return blocks(content)
        if (/^h[1-6]$/.test(name))
          return [
            { type: 'heading', attrs: { ...paragraphAttrs, level: Number(name[1]) }, content }
          ]
        if (name === 'br') return [{ type: 'hardBreak' }]
        if (name === 'hr') return [{ type: 'horizontalRule' }]
        if (name === 'img')
          return [{ type: 'image', attrs: { src: attrs.src || '', alt: attrs.alt || '' } }]
        const type = {
          p: 'paragraph',
          blockquote: 'blockquote',
          ul: 'bulletList',
          ol: 'orderedList',
          li: 'listItem',
          table: 'table',
          tr: 'tableRow',
          td: 'tableCell',
          th: 'tableHeader',
          pre: 'codeBlock'
        }[name]
        if (!type) return content
        const nested = ['blockquote', 'listItem', 'tableCell', 'tableHeader'].includes(type)
          ? blocks(content)
          : content
        return [
          {
            type,
            ...(paragraphAttrs || name === 'ol' || name === 'td' || name === 'th'
              ? {
                  attrs: {
                    ...paragraphAttrs,
                    ...(name === 'ol' ? { start: Number(attrs.start) || 1 } : {}),
                    ...(['td', 'th'].includes(name)
                      ? { colspan: Number(attrs.colspan) || 1, rowspan: Number(attrs.rowspan) || 1 }
                      : {})
                  }
                }
              : {}),
            content: nested
          }
        ]
      })
    return { type: 'doc', content: blocks(convert(parser.parse(value))) }
  }
  if (Array.isArray(value)) return { type: 'doc', content: structuredClone(value) }
  if (value?.type === 'doc' && Array.isArray(value.content)) return structuredClone(value)
  throw new Error('Unsupported manuscript format; export was stopped to preserve its content')
}
