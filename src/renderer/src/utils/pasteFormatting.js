// Font sizes in the document and toolbar are points. Clipboard HTML commonly uses pixels.
export function fontSizeInPoints(value, parentSize = 12) {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d*\.?\d+)\s*(pt|px|pc|in|cm|mm|q|em|rem|%)?$/i)
  if (!match) return null
  const size = Number(match[1])
  const unit = (match[2] || 'pt').toLowerCase()
  const factors = {
    pt: 1,
    px: 0.75,
    pc: 12,
    in: 72,
    cm: 72 / 2.54,
    mm: 72 / 25.4,
    q: 72 / 101.6,
    em: parentSize,
    rem: 12,
    '%': parentSize / 100
  }
  return size > 0 ? String(Number((size * factors[unit]).toFixed(4))) : null
}

const TEXT_STYLES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'background-color',
  'letter-spacing',
  'line-height',
  'text-decoration'
]
const INHERITED_STYLES = [...TEXT_STYLES, 'text-align', 'text-indent']
const BLOCK_STYLES = ['line-height', 'text-align', 'text-indent']
const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])

// Word puts formatting in class rules; browsers and Google Docs usually use inline styles.
// Parse embedded CSS without attaching source HTML or loading its external resources.
function clipboardRules(source, ownerDocument) {
  const rules = []
  const Sheet = ownerDocument.defaultView?.CSSStyleSheet
  if (!Sheet) return rules
  for (const style of source.querySelectorAll('style')) {
    try {
      const sheet = new Sheet()
      sheet.replaceSync(style.textContent)
      for (const rule of sheet.cssRules) {
        if (!rule.selectorText || !rule.style) continue
        for (const selector of rule.selectorText.split(',')) {
          // Clipboard styles use ordinary tag, class, and ID selectors.
          // Leave conditional and interactive website rules out of the manuscript.
          if (selector.includes(':')) continue
          const ids = (selector.match(/#[\w-]+/g) || []).length
          const classes = (selector.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length
          const tags = (
            selector.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g, '').match(/[a-z][\w-]*/gi) || []
          ).length
          rules.push({
            selector: selector.trim(),
            style: rule.style,
            specificity: [ids, classes, tags]
          })
        }
      }
    } catch {
      // Malformed or unsupported stylesheet: inline formatting still works.
    }
  }
  return rules
}

function applyRules(element, rules) {
  const declarations = new Map()
  for (const rule of rules) {
    try {
      if (!element.matches(rule.selector)) continue
    } catch {
      continue
    }
    for (let i = 0; i < rule.style.length; i++) {
      const property = rule.style.item(i)
      const rank = [
        rule.style.getPropertyPriority(property) === 'important' ? 1 : 0,
        0,
        ...rule.specificity
      ]
      const previous = declarations.get(property)
      const difference =
        previous && rank.map((n, index) => n - previous.rank[index]).find((n) => n !== 0)
      if (!previous || !difference || difference > 0) {
        declarations.set(property, { value: rule.style.getPropertyValue(property), rank })
      }
    }
  }
  const inline = element.style
  for (let i = 0; i < inline.length; i++) {
    const property = inline.item(i)
    const previous = declarations.get(property)
    if (!previous || !previous.rank[0] || inline.getPropertyPriority(property) === 'important') {
      declarations.set(property, { value: inline.getPropertyValue(property) })
    }
  }
  for (const [property, declaration] of declarations) {
    element.style.setProperty(property, declaration.value)
  }
}

export function normalizePastedHTML(html, ownerDocument = document) {
  const parser = new ownerDocument.defaultView.DOMParser()
  const source = parser.parseFromString(html, 'text/html')
  const rules = clipboardRules(source, ownerDocument)
  source
    .querySelectorAll('style, script, link, meta, iframe, object, embed')
    .forEach((node) => node.remove())

  const visit = (element, inherited = {}) => {
    applyRules(element, rules)
    // Let the editor theme supply foreground colors, including after a theme switch.
    element.style.removeProperty('color')
    element.removeAttribute('color')
    if (element.tagName === 'FONT') {
      if (!element.style.fontFamily && element.getAttribute('face')) {
        element.style.fontFamily = element.getAttribute('face')
      }
    }
    // Some editors emit a div per paragraph instead of p elements.
    if (
      element.tagName === 'DIV' &&
      !element.hasAttribute('data-pm-slice') &&
      !element.querySelector(
        'p, div, h1, h2, h3, h4, h5, h6, ul, ol, li, table, blockquote, pre, section, article'
      )
    ) {
      const paragraph = source.createElement('p')
      for (const attribute of element.attributes)
        paragraph.setAttribute(attribute.name, attribute.value)
      paragraph.append(...element.childNodes)
      element.replaceWith(paragraph)
      element = paragraph
    }
    const effective = { ...inherited }
    // Semantic tags must override inherited normal weight/style on the source container.
    if (['B', 'STRONG'].includes(element.tagName)) effective['font-weight'] = 'bold'
    if (['I', 'EM'].includes(element.tagName)) effective['font-style'] = 'italic'
    if (element.tagName === 'U') effective['text-decoration'] = 'underline'
    if (['S', 'STRIKE', 'DEL'].includes(element.tagName))
      effective['text-decoration'] = 'line-through'
    for (const property of INHERITED_STYLES) {
      const value = element.style.getPropertyValue(property)
      if (!value || value === 'inherit' || value === 'unset') continue
      if (value === 'initial') delete effective[property]
      else effective[property] = value
    }
    if (element.style.fontSize && !['inherit', 'unset'].includes(element.style.fontSize)) {
      const size = fontSizeInPoints(
        element.style.fontSize,
        Number(fontSizeInPoints(inherited['font-size'])) || 12
      )
      if (size) effective['font-size'] = `${size}pt`
    }
    // Preserve spacing and alignment inherited from a source container on real text blocks.
    if (BLOCK_TAGS.has(element.tagName)) {
      for (const property of BLOCK_STYLES) {
        if (effective[property]) element.style.setProperty(property, effective[property])
      }
    }
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === 1) visit(child, effective)
      else if (child.nodeType === 3 && child.textContent.trim()) {
        // TextStyle only recognizes spans. Materialize paragraph/container typography
        // on each text run, allowing nested styles to override their parents.
        const span = source.createElement('span')
        for (const property of TEXT_STYLES) {
          if (effective[property]) span.style.setProperty(property, effective[property])
        }
        if (span.style.length) {
          child.replaceWith(span)
          span.appendChild(child)
        }
      }
    }
  }
  visit(source.documentElement)
  return source.body.innerHTML
}

export function primaryFontFamily(value) {
  const match = String(value ?? '')
    .trim()
    .match(/^(?:"([^"]+)"|'([^']+)'|([^,]+))/)
  return match ? (match[1] || match[2] || match[3]).trim() : ''
}

// Use ProseMirror's paste pipeline for both menu and keyboard paste (including paste rules).
export async function pasteFromClipboard(editor, clipboard = navigator.clipboard) {
  let html = ''
  let text = ''
  if (clipboard.read) {
    try {
      const items = await clipboard.read()
      for (const item of items) {
        if (!item.types.includes('text/html')) continue
        html = await (await item.getType('text/html')).text()
        if (html) break
      }
      for (const item of items) {
        if (!item.types.includes('text/plain')) continue
        if (html) break
        text = await (await item.getType('text/plain')).text()
        if (text) break
      }
    } catch {
      // Some platforms expose readText but do not permit rich clipboard reads.
    }
  }
  if (html) {
    editor.commands.focus()
    return editor.view.pasteHTML(html)
  }
  if (!text) text = await clipboard.readText()
  if (!text) return false
  editor.commands.focus()
  return editor.view.pasteText(text)
}
