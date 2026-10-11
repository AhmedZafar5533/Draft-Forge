import StarterKit from '@tiptap/starter-kit'
import Typography from '@tiptap/extension-typography'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Link from '@tiptap/extension-link'
import { TextStyle, Color, BackgroundColor } from '@tiptap/extension-text-style'
import { FontFamily } from '@tiptap/extension-font-family'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import Placeholder from '@tiptap/extension-placeholder'

import FontSize from '../../extensions/FontSize'
import FocusContext from '../../extensions/FocusContext'
import ResizableImage from '../../extensions/ResizableImage'
import { Search } from '../../extensions/Search'
import { SpellHighlight } from '../../extensions/SpellHighlight'
import { GrammarHighlight } from '../../extensions/GrammarHighlight'
import { AutoCapitalize } from '../../extensions/AutoCapitalize'
import { CommentExtension } from '../../extensions/CommentExtension'
import WordLimit from '../../extensions/WordLimit'
import PasteFormatting from '../../extensions/PasteFormatting'
import LineHeight from '../../extensions/LineHeight'

export const getEditorExtensions = () => [
  StarterKit.configure({
    history: {
      depth: 10,
      newGroupDelay: 500
    }
  }),
  AutoCapitalize,
  CommentExtension,
  Typography,
  Underline,
  ResizableImage.configure({ inline: false, allowBase64: true }),
  TextStyle,
  FontFamily,
  FontSize,
  Color,
  BackgroundColor,
  PasteFormatting,
  LineHeight,
  FocusContext,
  Search,
  SpellHighlight,
  GrammarHighlight,
  WordLimit,
  Link.configure({
    openOnClick: false,
    autolink: false,
    HTMLAttributes: { class: 'text-blue-600 dark:text-blue-400 underline cursor-pointer' }
  }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Placeholder.configure({ placeholder: 'Start writing your story...' }),
  Table.configure({
    resizable: true
  }),
  TableRow,
  TableHeader,
  TableCell
]
