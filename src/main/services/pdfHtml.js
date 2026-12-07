import fs from 'node:fs'
import path from 'node:path'
import { resolveWithin } from './projectPaths.js'

export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  )
const alignment = (value) =>
  ['left', 'right', 'center', 'justify'].includes(value) ? value : 'left'
const imageSource = (source, projectPath) => {
  if (typeof source !== 'string') return ''
  if (/^data:image\/(png|jpeg|gif|webp);base64,[a-zA-Z0-9+/=]+$/.test(source)) return source
  if (!projectPath) return ''
  try {
    const candidate = source.startsWith('media://')
      ? decodeURIComponent(source.replace(/^media:\/\//, ''))
      : source
    const file = resolveWithin(projectPath, candidate)
    const extension = path.extname(file).toLowerCase()
    const mime = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp'
    }[extension]
    if (!mime || fs.statSync(file).size > 20 * 1024 * 1024) return ''
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`
  } catch {
    return ''
  }
}
export function tiptapToHtml(json, projectPath, { strict = false } = {}) {
  if (!json) return ''
  if (typeof json === 'string') return `<p>${escapeHtml(json).replace(/\n/g, '<br>')}</p>`
  const nodes = Array.isArray(json) ? json : json.type === 'doc' ? json.content || [] : [json]
  return nodes
    .map((node) => {
      if (!node || typeof node !== 'object') return ''
      const content = () => tiptapToHtml(node.content || [], projectPath, { strict })
      switch (node.type) {
        case 'text': {
          let text = escapeHtml(node.text)
          for (const mark of node.marks || []) {
            const tag = { bold: 'strong', italic: 'em', strike: 'del', underline: 'u' }[mark.type]
            if (tag) text = `<${tag}>${text}</${tag}>`
            if (mark.type === 'textStyle' && /^#[a-fA-F0-9]{3,8}$/.test(mark.attrs?.color || ''))
              text = `<span style="color:${mark.attrs.color}">${text}</span>`
            if (mark.type === 'textStyle') {
              const font = String(mark.attrs?.fontFamily || '').replace(/[^\w ,-]/g, '')
              const size = /^(\d+(\.\d+)?)(pt|px|em)$/.test(mark.attrs?.fontSize || '')
                ? mark.attrs.fontSize
                : ''
              if (font || size)
                text = `<span style="${font ? `font-family:${font};` : ''}${size ? `font-size:${size};` : ''}">${text}</span>`
            }
            if (mark.type === 'link' && /^(https?:|mailto:)/i.test(mark.attrs?.href || ''))
              text = `<a href="${escapeHtml(mark.attrs.href)}">${text}</a>`
          }
          return text
        }
        case 'paragraph':
          return `<p style="text-align:${alignment(node.attrs?.textAlign)}">${content()}</p>`
        case 'heading': {
          const level = Math.min(6, Math.max(1, Number(node.attrs?.level) || 1))
          return `<h${level} style="text-align:${alignment(node.attrs?.textAlign)}">${content()}</h${level}>`
        }
        case 'hardBreak':
          return '<br>'
        case 'horizontalRule':
          return '<hr>'
        case 'bulletList':
          return `<ul>${content()}</ul>`
        case 'orderedList':
          return `<ol start="${Math.max(1, Number(node.attrs?.start) || 1)}">${content()}</ol>`
        case 'listItem':
          return `<li>${content()}</li>`
        case 'blockquote':
          return `<blockquote>${content()}</blockquote>`
        case 'codeBlock':
          return `<pre>${content()}</pre>`
        case 'table':
          return `<table>${content()}</table>`
        case 'tableRow':
          return `<tr>${content()}</tr>`
        case 'tableCell':
          return `<td${Number(node.attrs?.colspan) > 1 ? ` colspan="${Math.floor(node.attrs.colspan)}"` : ''}${Number(node.attrs?.rowspan) > 1 ? ` rowspan="${Math.floor(node.attrs.rowspan)}"` : ''}>${content()}</td>`
        case 'tableHeader':
          return `<th>${content()}</th>`
        case 'image': {
          const source = imageSource(node.attrs?.src, projectPath)
          if (!source && strict)
            throw new Error('A manuscript image is missing or unsupported. PDF export was stopped.')
          return source ? `<img src="${source}" alt="${escapeHtml(node.attrs?.alt)}">` : ''
        }
        default:
          if (strict)
            throw new Error(`Unsupported manuscript node: ${node.type}. PDF export was stopped.`)
          return content()
      }
    })
    .join('')
}
