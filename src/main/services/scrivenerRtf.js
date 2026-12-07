// Read RTF directly into editor nodes. Going through the old HTML converter lost
// literal angle brackets, default fonts, empty paragraphs and Unicode fallbacks.
const destinations = new Set([
  'stylesheet',
  'info',
  'generator',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'xmlnstbl',
  'datastore',
  'themedata',
  'colorschememapping',
  'header',
  'headerl',
  'headerr',
  'footer',
  'footerl',
  'footerr',
  'object',
  'filetbl',
  'pgdsctbl',
  'nonshppict'
])
const symbols = {
  emdash: '—',
  endash: '–',
  lquote: '‘',
  rquote: '’',
  ldblquote: '“',
  rdblquote: '”',
  bullet: '•',
  enspace: '\u2002',
  emspace: '\u2003',
  qmspace: '\u2005'
}
const charsetPages = {
  0: 1252,
  77: 'macintosh',
  128: 932,
  129: 949,
  134: 936,
  136: 950,
  161: 1253,
  162: 1254,
  163: 1258,
  177: 1255,
  178: 1256,
  186: 1257,
  204: 1251,
  222: 874,
  238: 1250
}

export function scrivenerRtfToJson(buffer, onWarning = () => {}) {
  // latin1 is intentional: RTF is a byte stream; \ansicpg controls decoding.
  const source = buffer
    .toString('latin1')
    .replace(/^\u00ef\u00bb\u00bf/, '')
    .replace(/^[\r\n\t ]+/, '')
  if (!source.startsWith('{\\rtf')) throw new Error('Invalid RTF header')
  const warnings = new Set()
  const warn = (message) => {
    if (!warnings.has(message)) {
      warnings.add(message)
      onWarning(message)
    }
  }
  const fonts = new Map(),
    colors = []
  let defaultFont = 0,
    page = 1252,
    fallback = 0,
    i = 0
  let state = { chars: {}, para: {}, uc: 1, destination: '', skip: false }
  const stack = [],
    blocks = []
  let runs = [],
    paragraphAttrs = {},
    tableRows = [],
    cells = [],
    cellBlocks = []
  let color = {},
    fontId = null,
    fontName = '',
    fontPage = null
  const saveFont = () => {
    if (fontId !== null && fontName.trim()) {
      fonts.set(fontId, { name: fontName.trim(), page: fontPage })
      fontId = null
      fontName = ''
      fontPage = null
    }
  }
  const decode = (bytes) => {
    const encoding = fonts.get(state.chars.font ?? defaultFont)?.page || page
    const label =
      typeof encoding === 'number'
        ? { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 65001: 'utf-8' }[encoding] ||
          `windows-${encoding}`
        : encoding
    try {
      return new TextDecoder(label).decode(Uint8Array.from(bytes))
    } catch {
      warn(`Unsupported RTF character encoding ${label}`)
      return Buffer.from(bytes).toString('latin1')
    }
  }
  const marks = () => {
    const result = []
    for (const name of ['bold', 'italic', 'underline', 'strike'])
      if (state.chars[name]) result.push({ type: name })
    if (state.link && /^(https?:|mailto:)/i.test(state.link))
      result.push({ type: 'link', attrs: { href: state.link } })
    const style = {}
    const font = fonts.get(state.chars.font ?? defaultFont)
    if (font?.name) style.fontFamily = font.name
    if (state.chars.size) style.fontSize = String(state.chars.size / 2)
    if (colors[state.chars.color]) style.color = colors[state.chars.color]
    if (colors[state.chars.background]) style.backgroundColor = colors[state.chars.background]
    if (state.chars.spacing) style.letterSpacing = `${state.chars.spacing / 20}pt`
    if (Object.keys(style).length) result.push({ type: 'textStyle', attrs: style })
    return result
  }
  const append = (text) => {
    if (!text || state.skip) return
    if (state.destination === 'fonttbl') {
      if (text === ';') saveFont()
      else fontName += text
      return
    }
    if (state.destination === 'colortbl') return
    if (state.destination === 'fldinst') {
      state.field.instruction += text
      return
    }
    if (state.destination === 'pict') {
      state.picture.hex += text
      return
    }
    if (state.chars.hidden) {
      warn('Hidden text is retained in the source archive')
      return
    }
    paragraphAttrs = { ...state.para }
    const currentMarks = marks(),
      last = runs.at(-1)
    if (last?.type === 'text' && JSON.stringify(last.marks || []) === JSON.stringify(currentMarks))
      last.text += text
    else runs.push({ type: 'text', text, ...(currentMarks.length ? { marks: currentMarks } : {}) })
  }
  const flushTable = () => {
    if (tableRows.length) {
      blocks.push({ type: 'table', content: tableRows })
      tableRows = []
    }
  }
  const paragraph = (force = false) => {
    if (!runs.length && !force) return
    const attrs = runs.length ? paragraphAttrs : state.para
    const node = {
      type: 'paragraph',
      ...(Object.keys(attrs).length ? { attrs: { ...attrs } } : {}),
      ...(runs.length ? { content: runs } : {})
    }
    runs = []
    if (state.inTable) cellBlocks.push(node)
    else {
      flushTable()
      blocks.push(node)
    }
  }
  const cell = () => {
    paragraph()
    cells.push({
      type: 'tableCell',
      attrs: { colspan: 1, rowspan: 1 },
      content: cellBlocks.length ? cellBlocks : [{ type: 'paragraph' }]
    })
    cellBlocks = []
  }
  while (i < source.length) {
    const ch = source[i++]
    if (ch === '{') {
      const uprChild = state.upr ? ++state.uprChildren : 0
      stack.push(state)
      state = {
        ...state,
        chars: { ...state.chars },
        para: { ...state.para },
        upr: false,
        skip: state.skip || uprChild === 1
      }
      continue
    }
    if (ch === '}') {
      if (!stack.length) throw new Error('Unbalanced RTF groups')
      const parent = stack.pop()
      if (state.destination === 'fonttbl' && fontId !== null && fontName.trim()) {
        saveFont()
      }
      if (state.destination === 'fldinst' && parent.destination !== 'fldinst') {
        const match = state.field.instruction.match(/HYPERLINK\s+(?:"([^"]+)"|(\S+))/i)
        if (match) state.field.href = match[1] || match[2]
      }
      if (state.destination === 'pict' && parent.destination !== 'pict') {
        const hex = state.picture.hex.replace(/\s/g, '')
        if (state.picture.mime && /^(?:[\da-f]{2})+$/i.test(hex)) {
          paragraph()
          const image = {
            type: 'image',
            attrs: {
              src: `data:${state.picture.mime};base64,${Buffer.from(hex, 'hex').toString('base64')}`
            }
          }
          if (state.inTable) cellBlocks.push(image)
          else {
            flushTable()
            blocks.push(image)
          }
        } else warn('An unsupported embedded image is retained in the source archive')
      }
      state = parent
      continue
    }
    if (ch === '\r' || ch === '\n') continue
    if (ch !== '\\') {
      if (fallback > 0) {
        fallback--
        continue
      }
      if (state.destination === 'colortbl' && ch === ';') {
        colors.push(
          Object.keys(color).length
            ? `rgb(${color.red || 0}, ${color.green || 0}, ${color.blue || 0})`
            : null
        )
        color = {}
        continue
      }
      if (ch.charCodeAt(0) >= 128 && !state.skip) {
        const bytes = [ch.charCodeAt(0)]
        while (i < source.length && source.charCodeAt(i) >= 128) bytes.push(source.charCodeAt(i++))
        append(decode(bytes))
      } else append(ch)
      continue
    }
    if (i >= source.length) throw new Error('Incomplete RTF control')
    const next = source[i++]
    if (next === "'") {
      const bytes = []
      let more = true
      while (more) {
        const hex = source.slice(i, i + 2)
        if (!/^[\da-f]{2}$/i.test(hex)) throw new Error('Invalid RTF hex escape')
        i += 2
        if (fallback > 0) fallback--
        else bytes.push(parseInt(hex, 16))
        more = source.slice(i, i + 2) === "\\'"
        if (more) i += 2
      }
      if (bytes.length) append(decode(bytes))
      continue
    }
    if (!/[a-z]/i.test(next)) {
      if (next === '*') state.ignorable = true
      else if (fallback > 0) fallback--
      else if (next === '\r' || next === '\n') {
        if (next === '\r' && source[i] === '\n') i++
        // Cocoa commonly writes backslash + physical newline instead of \par.
        if (!state.skip && !state.destination) paragraph(true)
      } else if (next === '\\' || next === '{' || next === '}') append(next)
      else if (next === '~') append('\u00a0')
      else if (next === '_') append('\u2011')
      else if (next === '-') append('\u00ad')
      continue
    }
    const start = i - 1
    while (/[a-z]/i.test(source[i] || '') && i < source.length) i++
    const word = source.slice(start, i)
    const param = source.slice(i).match(/^-?\d+/)?.[0]
    const number = param === undefined ? undefined : Number(param)
    if (param) i += param.length
    if (source[i] === ' ') i++
    if (word === 'bin') {
      if (number === undefined || number < 0 || i + number > source.length)
        throw new Error('Invalid binary RTF payload')
      i += number
      warn('Binary RTF content is retained in the source archive')
      continue
    }
    if (state.ignorable) {
      state.ignorable = false
      if (!['fldinst', 'shppict', 'listtext', 'pntext', 'ud'].includes(word)) state.skip = true
    }
    if (destinations.has(word)) {
      state.skip = true
      if (['object', 'header', 'footer'].includes(word))
        warn(`RTF ${word} content is retained in the source archive`)
    }
    if (state.skip) continue
    if (word === 'upr') {
      state.upr = true
      state.uprChildren = 0
      continue
    }
    if (word === 'fonttbl' || word === 'colortbl') {
      state.destination = word
      continue
    }
    if (state.destination === 'fonttbl') {
      if (word === 'f') {
        fontId = number
        fontName = ''
        fontPage = null
      }
      if (word === 'fcharset') fontPage = charsetPages[number]
      if (word === 'cpg') fontPage = number
      continue
    }
    if (state.destination === 'colortbl') {
      if (['red', 'green', 'blue'].includes(word)) color[word] = number
      continue
    }
    if (word === 'field') {
      state.field = { instruction: '' }
      continue
    }
    if (word === 'fldinst') {
      state.destination = word
      state.field ||= { instruction: '' }
      continue
    }
    if (word === 'fldrslt') {
      state.destination = ''
      state.link = state.field?.href
      continue
    }
    if (word === 'pict') {
      state.destination = word
      state.picture = { hex: '' }
      continue
    }
    if (state.destination === 'pict') {
      if (word === 'pngblip') state.picture.mime = 'image/png'
      if (word === 'jpegblip') state.picture.mime = 'image/jpeg'
      continue
    }
    if (word === 'ansicpg') page = number
    else if (word === 'deff') defaultFont = number
    else if (word === 'uc') state.uc = number ?? 1
    else if (word === 'u') {
      append(String.fromCharCode(number & 0xffff))
      fallback = state.uc
    } else if (word === 'plain') state.chars = {}
    else if (word === 'pard') {
      state.para = {}
      state.inTable = false
    } else if (['b', 'i', 'ul', 'strike', 'v'].includes(word)) {
      const key = { b: 'bold', i: 'italic', ul: 'underline', strike: 'strike', v: 'hidden' }[word]
      state.chars[key] = number !== 0
    } else if (word === 'ulnone') state.chars.underline = false
    else if (['f', 'fs', 'cf', 'highlight', 'cb', 'expndtw'].includes(word)) {
      state.chars[
        {
          f: 'font',
          fs: 'size',
          cf: 'color',
          highlight: 'background',
          cb: 'background',
          expndtw: 'spacing'
        }[word]
      ] = number
    } else if (['ql', 'qr', 'qc', 'qj'].includes(word))
      state.para.textAlign = { ql: 'left', qr: 'right', qc: 'center', qj: 'justify' }[word]
    else if (['fi', 'li', 'ri', 'sb', 'sa'].includes(word))
      state.para[
        {
          fi: 'textIndent',
          li: 'marginLeft',
          ri: 'marginRight',
          sb: 'marginTop',
          sa: 'marginBottom'
        }[word]
      ] = `${number / 20}pt`
    else if (word === 'sl') {
      state.lineSpacing = number
      state.para.lineHeight = `${Math.abs(number) / 20}pt`
    } else if (word === 'slmult' && number === 1 && state.lineSpacing)
      state.para.lineHeight = String(Math.abs(state.lineSpacing) / 240)
    else if (word === 'par') paragraph(true)
    else if (word === 'line') {
      runs.push({ type: 'hardBreak' })
      paragraphAttrs = { ...state.para }
    } else if (word === 'tab') append('\t')
    else if (symbols[word]) append(symbols[word])
    else if (word === 'intbl' || word === 'trowd') state.inTable = true
    else if (word === 'cell') cell()
    else if (word === 'row') {
      if (runs.length || cellBlocks.length) cell()
      if (cells.length) tableRows.push({ type: 'tableRow', content: cells })
      cells = []
      state.inTable = false
    } else if (['footnote', 'annotation'].includes(word)) {
      warn(
        `Inline ${word} text is included in the document; the original is retained in the source archive`
      )
    } else if (['super', 'sub'].includes(word))
      warn('Superscript/subscript formatting is retained in the source archive')
    else if (word === 'ls')
      warn(
        'List text and indentation are imported; automatic numbering definitions are retained in the source archive'
      )
    else if (word === 'page' || word === 'sect') {
      paragraph(true)
      warn('Page/section breaks are represented as paragraph breaks')
    }
  }
  if (stack.length) throw new Error('Unbalanced RTF groups')
  paragraph()
  if (cells.length || cellBlocks.length) throw new Error('Incomplete RTF table')
  flushTable()
  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] }
}
