import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Window } from 'happy-dom'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle, FontFamily, Color, BackgroundColor } from '@tiptap/extension-text-style'
import FontSize from '../src/renderer/src/extensions/FontSize.js'
import PasteFormatting from '../src/renderer/src/extensions/PasteFormatting.js'
import LineHeight, { getSelectionLineHeight } from '../src/renderer/src/extensions/LineHeight.js'
import {
  fontSizeInPoints,
  normalizePastedHTML,
  pasteFromClipboard,
  primaryFontFamily
} from '../src/renderer/src/utils/pasteFormatting.js'

function setup(t, content = '<p></p>') {
  const window = new Window()
  const original = new Map()
  for (const name of [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'Node',
    'ClipboardEvent',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame'
  ]) {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    const value =
      typeof window[name] === 'function' &&
      !['HTMLElement', 'Node', 'ClipboardEvent'].includes(name)
        ? window[name].bind(window)
        : window[name]
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
  }
  const editor = new Editor({
    element: window.document.body.appendChild(window.document.createElement('div')),
    extensions: [
      StarterKit,
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      BackgroundColor,
      PasteFormatting,
      LineHeight,
      TextAlign.configure({ types: ['paragraph', 'heading'] })
    ],
    content
  })
  t.after(() => {
    editor.destroy()
    window.happyDOM.abort()
    for (const [name, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  })
  return { editor, window }
}

const textStyle = (node) => node.marks.find((mark) => mark.type === 'textStyle').attrs

test('external paste preserves paragraph fonts, nested overrides, and pixel sizes', (t) => {
  const { editor } = setup(t)
  editor.view.pasteHTML(
    `<p style="font-family: 'Times New Roman', serif; font-size: 16px; line-height: 2; margin: 0 0 18pt; text-indent: 24pt; text-align: justify">First <span style="font-family: Arial; font-size: 10.5pt; font-style: italic">nested</span></p>`
  )
  const paragraph = editor.getJSON().content[0]
  assert.equal(paragraph.attrs.lineHeight, '2')
  assert.equal(paragraph.attrs.marginBottom, '18pt')
  assert.equal(paragraph.attrs.marginTop, '0px')
  assert.equal(paragraph.attrs.textIndent, '24pt')
  assert.equal(paragraph.attrs.textAlign, 'justify')
  assert.equal(primaryFontFamily(textStyle(paragraph.content[0]).fontFamily), 'Times New Roman')
  assert.equal(textStyle(paragraph.content[0]).fontSize, '12')
  assert.equal(textStyle(paragraph.content[1]).fontFamily, 'Arial')
  assert.equal(textStyle(paragraph.content[1]).fontSize, '10.5')
  assert.ok(paragraph.content[1].marks.some((mark) => mark.type === 'italic'))
  assert.ok(!editor.getHTML().includes('pxpt'))
})

test('Word stylesheet formatting and container inheritance survive paste and JSON reload', (t) => {
  const { editor } = setup(t)
  editor.view.pasteHTML(`<html><head><style>
    .MsoNormal { font-family: Calibri; font-size: 11pt; margin: 0; line-height: 150%; }
    p.MsoNormal { margin-bottom: 8pt; }
    .MsoNormal { margin-bottom: 2pt; }
  </style></head><body><div style="text-align: center"><p class="MsoNormal">One</p><p class="MsoNormal" style="line-height: 24pt; margin-bottom: 12pt">Two</p></div></body></html>`)
  const original = editor.getJSON()
  assert.equal(original.content[0].attrs.lineHeight, '150%')
  assert.equal(original.content[0].attrs.marginBottom, '8pt')
  assert.equal(original.content[0].attrs.textAlign, 'center')
  assert.equal(textStyle(original.content[0].content[0]).fontFamily, 'Calibri')
  assert.equal(textStyle(original.content[0].content[0]).fontSize, '11')
  assert.equal(original.content[1].attrs.lineHeight, '24pt')
  assert.equal(original.content[1].attrs.marginBottom, '12pt')
  editor.commands.setContent(JSON.parse(JSON.stringify(original)))
  assert.deepEqual(editor.getJSON(), original)
  const html = editor.getHTML()
  editor.commands.setContent(html)
  assert.deepEqual(editor.getJSON(), original)
})

test('container typography, relative sizes, highlights, and existing semantic marks are retained', (t) => {
  const { editor } = setup(t)
  editor.view.pasteHTML(
    `<div style="font-family: Verdana; font-size: 20px; line-height: 1.75; letter-spacing: 1px"><h2>Heading</h2><p><strong>Bold</strong> <em>italic</em> <span style="font-size: 80%; color: #123456; background-color: yellow">colored</span> <a href="https://example.com">link</a></p></div>`
  )
  const [heading, paragraph] = editor.getJSON().content
  assert.equal(heading.type, 'heading')
  assert.equal(heading.attrs.lineHeight, '1.75')
  assert.equal(textStyle(heading.content[0]).fontFamily, 'Verdana')
  assert.equal(textStyle(heading.content[0]).fontSize, '15')
  assert.equal(textStyle(heading.content[0]).letterSpacing, '1px')
  assert.ok(
    paragraph.content
      .find((node) => node.text === 'Bold')
      .marks.some((mark) => mark.type === 'bold')
  )
  assert.ok(
    paragraph.content
      .find((node) => node.text === 'italic')
      .marks.some((mark) => mark.type === 'italic')
  )
  const colored = textStyle(paragraph.content.find((node) => node.text === 'colored'))
  assert.equal(colored.fontSize, '12')
  assert.ok(!colored.color)
  assert.equal(colored.backgroundColor, 'yellow')
  assert.ok(
    paragraph.content
      .find((node) => node.text === 'link')
      .marks.some((mark) => mark.type === 'link')
  )
})

test('right-click clipboard paste prefers HTML and goes through the formatting pipeline', async (t) => {
  const { editor } = setup(t)
  await pasteFromClipboard(editor, {
    read: async () => [
      {
        types: ['text/plain', 'text/html'],
        getType: async (type) =>
          new Blob([
            type === 'text/html'
              ? '<p style="font-family: Courier New; line-height: 2.5">Rich</p>'
              : 'Plain'
          ])
      }
    ],
    readText: async () => assert.fail('HTML should be preferred')
  })
  assert.equal(editor.getText(), 'Rich')
  assert.equal(editor.getJSON().content[0].attrs.lineHeight, '2.5')
  assert.equal(
    primaryFontFamily(textStyle(editor.getJSON().content[0].content[0]).fontFamily),
    'Courier New'
  )
})

test('plain clipboard fallback keeps literal HTML as text and preserves line breaks', async (t) => {
  const { editor } = setup(t)
  await pasteFromClipboard(editor, {
    read: async () => {
      throw new Error('Not available')
    },
    readText: async () => '<b>literal</b>\nsecond line'
  })
  assert.equal(editor.getJSON().content.length, 2)
  assert.equal(editor.getJSON().content[0].content[0].text, '<b>literal</b>')
  assert.equal(editor.getJSON().content[1].content[0].text, 'second line')
  assert.ok(!editor.getJSON().content[0].content[0].marks)
})

test('ordinary paste still replaces selections and supports undo', (t) => {
  const { editor } = setup(t, '<p>before replace after</p>')
  editor.commands.setTextSelection({ from: 8, to: 15 })
  editor.view.pasteHTML('<p><span style="font-family: Arial; font-size: 18px">new</span></p>')
  assert.equal(editor.getText(), 'before new after')
  assert.equal(textStyle(editor.getJSON().content[0].content[1]).fontSize, '13.5')
  editor.commands.undo()
  assert.equal(editor.getText(), 'before replace after')
})

test('div paragraphs preserve spacing and semantic marks override normal container styles', (t) => {
  const { editor } = setup(t)
  editor.view.pasteHTML(
    '<div style="line-height: 2; margin-bottom: 6pt; font-weight: normal; font-style: normal"><strong>Bold</strong> <em>italic</em></div><div style="line-height: 1.25">Second</div>'
  )
  const [first, second] = editor.getJSON().content
  assert.equal(first.type, 'paragraph')
  assert.equal(first.attrs.lineHeight, '2')
  assert.equal(first.attrs.marginBottom, '6pt')
  assert.ok(first.content[0].marks.some((mark) => mark.type === 'bold'))
  assert.ok(
    first.content
      .find((node) => node.text === 'italic')
      .marks.some((mark) => mark.type === 'italic')
  )
  assert.equal(second.attrs.lineHeight, '1.25')
})

test('inline clipboard line height is retained when pasting into an existing paragraph', (t) => {
  const { editor } = setup(t, {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Existing ' }] }]
  })
  editor.commands.setTextSelection(10)
  editor.view.pasteHTML('<span style="font-family: Arial; line-height: 2">pasted</span>')
  assert.equal(editor.getText(), 'Existing pasted')
  assert.equal(textStyle(editor.getJSON().content[0].content[1]).lineHeight, '2')
})

test('font conversion handles supported units and font labels handle quoted fallback stacks', () => {
  assert.equal(fontSizeInPoints('16px'), '12')
  assert.equal(fontSizeInPoints('10.5pt'), '10.5')
  assert.equal(fontSizeInPoints(14), '14')
  assert.equal(fontSizeInPoints('1in'), '72')
  assert.equal(fontSizeInPoints('1.5em', 10), '15')
  assert.equal(fontSizeInPoints('120%', 10), '12')
  assert.equal(fontSizeInPoints('invalid'), null)
  assert.equal(primaryFontFamily('"Times New Roman", serif'), 'Times New Roman')
  assert.equal(primaryFontFamily("'Custom, Font', sans-serif"), 'Custom, Font')
})

test('clipboard normalization strips active embedded content without dropping formatting', (t) => {
  const { window } = setup(t)
  const html = normalizePastedHTML(
    '<script>alert(1)</script><iframe src="https://example.com"></iframe><p style="font-family: Arial">Safe</p>',
    window.document
  )
  assert.ok(!html.includes('script'))
  assert.ok(!html.includes('iframe'))
  assert.ok(html.includes('Arial'))
})

test('editor typography defaults allow explicit pasted line height and margins to win', (t) => {
  const { editor, window } = setup(t)
  const css = fs.readFileSync(
    new URL('../src/renderer/src/assets/main.css', import.meta.url),
    'utf8'
  )
  const style = window.document.createElement('style')
  style.textContent = [...css.matchAll(/\.ProseMirror p(?::last-child)?\s*\{[^}]+\}/g)]
    .map(([rule]) => rule)
    .join('\n')
  window.document.head.appendChild(style)
  editor.view.pasteHTML(
    '<p style="line-height: 2; margin-bottom: 18px">First</p><p style="line-height: 2.5; margin-bottom: 12px">Last</p>'
  )
  const [first, last] = editor.view.dom.querySelectorAll('p')
  assert.equal(window.getComputedStyle(first).lineHeight, '2')
  assert.equal(window.getComputedStyle(first).marginBottom, '18px')
  assert.equal(window.getComputedStyle(last).lineHeight, '2.5')
  assert.equal(window.getComputedStyle(last).marginBottom, '12px')
})

test('pasted foreground colors inherit the theme and update on theme changes and reload', (t) => {
  const { editor, window } = setup(t)
  const css = fs.readFileSync(
    new URL('../src/renderer/src/assets/main.css', import.meta.url),
    'utf8'
  )
  const style = window.document.createElement('style')
  style.textContent = css.match(/\.ProseMirror\s*\{[^}]+\}/)[0]
  window.document.head.appendChild(style)
  editor.view.pasteHTML(`<style>.source { color: black !important; font-family: Arial; }</style>
    <p class="source">Black <span style="color: white; font-style: italic">white</span>
    <font color="#ff0000" face="Georgia">legacy</font></p>`)
  const json = editor.getJSON()
  assert.ok(!/color:\s*(black|white|#ff0000)/.test(editor.getHTML()))
  for (const node of json.content[0].content) {
    assert.ok(!node.marks?.find((mark) => mark.type === 'textStyle')?.attrs.color)
  }
  window.document.documentElement.style.setProperty('--color-notion-text', '#e0e0e0')
  assert.equal(window.getComputedStyle(editor.view.dom.querySelector('span')).color, '#e0e0e0')
  editor.commands.setContent(json)
  window.document.documentElement.style.setProperty('--color-notion-text', '#37352f')
  assert.equal(window.getComputedStyle(editor.view.dom.querySelector('span')).color, '#37352f')
  assert.ok(
    editor
      .getJSON()
      .content[0].content.some((node) => node.marks?.some((mark) => mark.type === 'italic'))
  )
})

test('line spacing applies to the current whole paragraph and clears conflicting inline spacing', (t) => {
  const { editor } = setup(
    t,
    '<p><span style="font-family: Arial; line-height: 3">First</span> plain</p><p>Second</p>'
  )
  editor.commands.setTextSelection(3)
  assert.equal(editor.commands.setLineHeight(1.15), true)
  const [first, second] = editor.getJSON().content
  assert.equal(first.attrs.lineHeight, '1.15')
  assert.equal(second.attrs.lineHeight, null)
  assert.equal(textStyle(first.content[0]).lineHeight, null)
  assert.equal(textStyle(first.content[0]).fontFamily, 'Arial')
  assert.equal(getSelectionLineHeight(editor), '1.15')
})

test('line spacing applies across selected headings and list paragraphs and reports mixed values', (t) => {
  const { editor } = setup(
    t,
    '<h2 style="line-height: 1">Heading</h2><ul><li><p style="line-height: 2">List</p></li></ul><p>Outside</p>'
  )
  let outside
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.textContent === 'Outside') outside = pos
  })
  editor.commands.setTextSelection({ from: 1, to: outside - 3 })
  assert.equal(getSelectionLineHeight(editor), '')
  assert.equal(editor.commands.setLineHeight('2.5'), true)
  const [heading, list, paragraph] = editor.getJSON().content
  assert.equal(heading.attrs.lineHeight, '2.5')
  assert.equal(list.content[0].content[0].attrs.lineHeight, '2.5')
  assert.equal(paragraph.attrs.lineHeight, null)
  assert.equal(getSelectionLineHeight(editor), '2.5')
})

test('line spacing changes undo, redo, and persist through JSON and HTML reload', (t) => {
  const { editor } = setup(
    t,
    '<p style="line-height: 24pt"><span style="font-size: 10pt; line-height: 24pt">Text</span></p>'
  )
  const before = editor.getJSON()
  assert.equal(getSelectionLineHeight(editor), '24pt')
  editor.commands.setLineHeight('2')
  const after = editor.getJSON()
  assert.ok(editor.commands.undo())
  assert.deepEqual(editor.getJSON(), before)
  assert.ok(editor.commands.redo())
  assert.deepEqual(editor.getJSON(), after)
  editor.commands.setContent(JSON.parse(JSON.stringify(after)))
  assert.deepEqual(editor.getJSON(), after)
  editor.commands.setContent(editor.getHTML())
  assert.deepEqual(editor.getJSON(), after)
})

test('line spacing rejects invalid input, supports capability checks, and leaves unrelated formatting', (t) => {
  const { editor } = setup(t, '<p><strong>Bold</strong></p>')
  const before = editor.getJSON()
  for (const value of [0, -1, 'bad', '1; color: red', NaN, Infinity, '']) {
    assert.equal(editor.commands.setLineHeight(value), false)
  }
  assert.equal(editor.can().setLineHeight(1.5), true)
  assert.deepEqual(editor.getJSON(), before)
  editor.commands.setLineHeight(1.5)
  assert.ok(editor.getJSON().content[0].content[0].marks.some((mark) => mark.type === 'bold'))
  editor.commands.setLineHeight(null)
  assert.deepEqual(editor.getJSON(), before)
})

test('new paragraphs inherit selected spacing and typing retains font without old inline spacing', (t) => {
  const { editor } = setup(t, '<p>One</p>')
  editor.commands.setTextSelection(4)
  editor.commands.setMark('textStyle', { fontFamily: 'Georgia', lineHeight: '3' })
  editor.commands.setLineHeight('2')
  editor.commands.insertContent(' typed')
  const typed = editor.getJSON().content[0].content.find((node) => node.text === ' typed')
  assert.equal(textStyle(typed).fontFamily, 'Georgia')
  assert.equal(textStyle(typed).lineHeight, null)
  editor.commands.splitBlock()
  const paragraphs = editor.getJSON().content
  assert.equal(paragraphs[1].attrs.lineHeight, '2')
})
