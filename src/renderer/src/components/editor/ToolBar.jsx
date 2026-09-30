import PropTypes from 'prop-types'
import { useState, useCallback } from 'react'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Quote,
  Code,
  Link as LinkIcon,
  Image as ImageIcon,
  Minus,
  Undo,
  Redo,
  Heading1,
  Heading2,
  Heading3,
  Type,
  Focus,
  AlignVerticalJustifyCenter
} from 'lucide-react'
import LinkModal from '../ui/LinkModal'
import SearchableDropdown from '../ui/SearchableDropdown'
import Tooltip from '../ui/Tooltip'
import { useStore } from '../../store/store'

// Font Size Options (8-24 linear)
const FONT_SIZES = Array.from({ length: 17 }, (_, i) => ({
  value: i + 8,
  label: `${i + 8}px`
}))

// Font Family Options (expanded)
const FONT_FAMILIES = [
  { value: 'Arial', label: 'Arial' },
  { value: 'Calibri', label: 'Calibri' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'EB Garamond', label: 'EB Garamond' },
  { value: 'Merriweather', label: 'Merriweather' },
  { value: 'Lora', label: 'Lora' },
  { value: 'Crimson Pro', label: 'Crimson Pro' },
  { value: 'Source Serif Pro', label: 'Source Serif' },
  { value: 'Playfair Display', label: 'Playfair Display' },
  { value: 'Libre Baskerville', label: 'Libre Baskerville' },
  { value: 'Inter', label: 'Inter' },
  { value: 'Roboto', label: 'Roboto' },
  { value: 'Open Sans', label: 'Open Sans' },
  { value: 'Verdana', label: 'Verdana' },
  { value: 'Tahoma', label: 'Tahoma' },
  { value: 'Trebuchet MS', label: 'Trebuchet MS' },
  { value: 'Comic Sans MS', label: 'Comic Sans MS' },
  { value: 'system-ui', label: 'System UI' }
]

// Toolbar Button Component with Tooltip
const ToolbarButton = ({ icon: Icon, onClick, isActive, isDisabled, tooltip }) => (
  <Tooltip content={tooltip}>
    <button
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      disabled={isDisabled}
      className={`p-2 rounded-lg transition-all duration-150 relative group
        ${isDisabled ? 'opacity-40 cursor-not-allowed' : ''}
        ${
          isActive
            ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
            : 'text-gray-500 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-neutral-700 hover:text-gray-700 dark:hover:text-gray-200'
        }`}
    >
      <Icon size={16} strokeWidth={2} />
    </button>
  </Tooltip>
)
ToolbarButton.propTypes = {
  icon: PropTypes.elementType,
  isActive: PropTypes.bool,
  isDisabled: PropTypes.bool,
  onClick: PropTypes.func,
  tooltip: PropTypes.string
}

const Divider = () => (
  <div className="w-px h-6 bg-gray-200 dark:bg-neutral-600 mx-1 hidden sm:block" />
)

const Toolbar = ({ editor }) => {
  const [showLinkModal, setShowLinkModal] = useState(false)
  const {
    fontSize,
    setFontSize,
    fontFamily,
    setFontFamily,
    isFocusMode,
    toggleFocusMode,
    isTypewriterMode,
    toggleTypewriterMode
  } = useStore()

  const insertImage = useCallback(() => {
    const url = prompt('Enter image URL:')
    if (url) {
      editor.chain().focus().setImage({ src: url }).run()
    }
  }, [editor])

  const handleLinkClick = useCallback(() => {
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run()
      return
    }
    setShowLinkModal(true)
  }, [editor])

  const submitLink = useCallback(
    (url) => {
      if (url) {
        editor.chain().focus().setLink({ href: url }).run()
      }
      setShowLinkModal(false)
    },
    [editor]
  )

  if (!editor) return null

  return (
    <>
      <div className="sticky top-0 z-10 bg-[#F9F9F9]/95 dark:bg-neutral-800/95 backdrop-blur-sm border-b border-gray-100 dark:border-neutral-700 px-2 sm:px-4 py-2 mt-16">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center gap-0.5 sm:gap-1 flex-wrap">
            {/* Undo/Redo */}
            <ToolbarButton
              icon={Undo}
              onClick={() => editor.chain().focus().undo().run()}
              isDisabled={!editor.can().undo()}
              tooltip="Undo (Ctrl+Z)"
            />
            <ToolbarButton
              icon={Redo}
              onClick={() => editor.chain().focus().redo().run()}
              isDisabled={!editor.can().redo()}
              tooltip="Redo (Ctrl+Y)"
            />
            <Divider />

            {/* Font Family Dropdown */}
            <Tooltip content="Font Family">
              <div>
                <SearchableDropdown
                  value={fontFamily}
                  options={FONT_FAMILIES}
                  onChange={setFontFamily}
                  width="w-28 sm:w-36"
                  placeholder="Search fonts..."
                  renderOption={(opt, _query) => (
                    <span style={{ fontFamily: opt.value }}>{opt.label}</span>
                  )}
                  renderValue={(opt) => (
                    <span className="truncate" style={{ fontFamily: opt?.value }}>
                      {opt?.label}
                    </span>
                  )}
                />
              </div>
            </Tooltip>

            {/* Font Size Dropdown */}
            <Tooltip content="Font Size">
              <div>
                <SearchableDropdown
                  value={fontSize}
                  options={FONT_SIZES}
                  onChange={setFontSize}
                  width="w-16 sm:w-20"
                  placeholder="Size..."
                  allowCustom={true}
                />
              </div>
            </Tooltip>
            <Divider />

            {/* Headings */}
            <ToolbarButton
              icon={Type}
              onClick={() => editor.chain().focus().setParagraph().run()}
              isActive={editor.isActive('paragraph') && !editor.isActive('heading')}
              tooltip="Normal Text"
            />
            <ToolbarButton
              icon={Heading1}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              isActive={editor.isActive('heading', { level: 1 })}
              tooltip="Heading 1"
            />
            <ToolbarButton
              icon={Heading2}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              isActive={editor.isActive('heading', { level: 2 })}
              tooltip="Heading 2"
            />
            <ToolbarButton
              icon={Heading3}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              isActive={editor.isActive('heading', { level: 3 })}
              tooltip="Heading 3"
            />
            <Divider />

            {/* Text Formatting */}
            <ToolbarButton
              icon={Bold}
              onClick={() => editor.chain().focus().toggleBold().run()}
              isActive={editor.isActive('bold')}
              tooltip="Bold (Ctrl+B)"
            />
            <ToolbarButton
              icon={Italic}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              isActive={editor.isActive('italic')}
              tooltip="Italic (Ctrl+I)"
            />
            <ToolbarButton
              icon={Underline}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              isActive={editor.isActive('underline')}
              tooltip="Underline (Ctrl+U)"
            />
            <ToolbarButton
              icon={Strikethrough}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              isActive={editor.isActive('strike')}
              tooltip="Strikethrough"
            />
            <ToolbarButton
              icon={Code}
              onClick={() => editor.chain().focus().toggleCode().run()}
              isActive={editor.isActive('code')}
              tooltip="Inline Code"
            />
            <Divider />

            {/* Text Alignment - Hidden on small screens */}
            <div className="hidden md:flex items-center gap-0.5">
              <ToolbarButton
                icon={AlignLeft}
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                isActive={editor.isActive({ textAlign: 'left' })}
                tooltip="Align Left"
              />
              <ToolbarButton
                icon={AlignCenter}
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                isActive={editor.isActive({ textAlign: 'center' })}
                tooltip="Align Center"
              />
              <ToolbarButton
                icon={AlignRight}
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                isActive={editor.isActive({ textAlign: 'right' })}
                tooltip="Align Right"
              />
              <Divider />
            </div>

            {/* Lists & Blocks */}
            <ToolbarButton
              icon={List}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              isActive={editor.isActive('bulletList')}
              tooltip="Bullet List"
            />
            <ToolbarButton
              icon={ListOrdered}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              isActive={editor.isActive('orderedList')}
              tooltip="Numbered List"
            />
            <ToolbarButton
              icon={Quote}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              isActive={editor.isActive('blockquote')}
              tooltip="Blockquote"
            />
            <Divider />

            {/* Inserts */}
            <ToolbarButton
              icon={Minus}
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
              tooltip="Horizontal Rule"
            />
            <ToolbarButton
              icon={LinkIcon}
              onClick={handleLinkClick}
              isActive={editor.isActive('link')}
              tooltip="Insert/Remove Link"
            />
            <ToolbarButton icon={ImageIcon} onClick={insertImage} tooltip="Insert Image" />
            <Divider />

            {/* Mode Toggles */}
            <ToolbarButton
              icon={Focus}
              onClick={toggleFocusMode}
              isActive={isFocusMode}
              tooltip="Focus Mode"
            />
            <ToolbarButton
              icon={AlignVerticalJustifyCenter}
              onClick={toggleTypewriterMode}
              isActive={isTypewriterMode}
              tooltip="Typewriter Mode"
            />
          </div>
        </div>
      </div>
      <LinkModal
        isOpen={showLinkModal}
        onClose={() => setShowLinkModal(false)}
        onSubmit={submitLink}
      />
    </>
  )
}
Toolbar.propTypes = {
  editor: PropTypes.object
}

export default Toolbar
