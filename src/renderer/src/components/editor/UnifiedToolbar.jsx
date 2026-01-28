import React, { useState, useCallback, useRef } from 'react';
import { 
  Bold, Italic, Underline, Strikethrough,
  AlignLeft, AlignCenter, AlignRight,
  List, ListOrdered, Quote, Link as LinkIcon, Image as ImageIcon, Minus,
  Undo, Redo, Heading1, Heading2, Heading3, Type,
  FileText, FolderOpen, Save, Search, Settings, Upload,
  Keyboard, Eye, Crosshair, PenLine,
  FolderInput, FolderPlus, FilePlus, StickyNote
} from 'lucide-react';
import LinkModal from '../ui/LinkModal';
import SearchableDropdown from '../ui/SearchableDropdown';
import Tooltip from '../ui/Tooltip';
import ThemeToggle from '../ui/ThemeToggle';
import { useStore } from '../../store/store';
import { useProjectStore } from '../../store/projectStore';

// Font sizes
const FONT_SIZES = Array.from({ length: 17 }, (_, i) => ({ value: i + 8, label: `${i + 8}` }));

// Font families
const FONT_FAMILIES = [
  { value: 'Arial', label: 'Arial' },
  { value: 'Calibri', label: 'Calibri' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'EB Garamond', label: 'EB Garamond' },
  { value: 'Merriweather', label: 'Merriweather' },
  { value: 'Lora', label: 'Lora' },
  { value: 'Inter', label: 'Inter' },
  { value: 'Roboto', label: 'Roboto' },
  { value: 'Verdana', label: 'Verdana' },
];

// Icon Button with Tooltip
const IconButton = ({ icon: Icon, onClick, isActive, isDisabled, title, desc, size = 18 }) => {
  const button = (
    <button 
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      disabled={isDisabled}
      className={`p-2 rounded-lg transition-all duration-150 cursor-pointer
        ${isDisabled ? 'opacity-40 !cursor-not-allowed' : ''}
        ${isActive 
          ? 'bg-gray-800 dark:bg-gray-200 text-white dark:text-gray-900' 
          : 'text-gray-600 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-neutral-700'
        }`}
    >
      <Icon size={size} strokeWidth={1.8} />
    </button>
  );

  return title ? <Tooltip title={title} description={desc}>{button}</Tooltip> : button;
};

// Icon + Text Button for Project tab
const LabeledButton = ({ icon: Icon, label, onClick, title, desc }) => {
  const button = (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer text-gray-600 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-neutral-700 transition-colors"
    >
      <Icon size={18} strokeWidth={1.8} />
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
  return title ? <Tooltip title={title} description={desc}>{button}</Tooltip> : button;
};

// Mode Button with icon
const ModeButton = ({ icon: Icon, label, onClick, isActive, title, desc }) => {
  const button = (
    <button
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer
        ${isActive 
          ? 'bg-blue-600 text-white' 
          : 'text-gray-600 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-neutral-700'
        }`}
    >
      <Icon size={16} strokeWidth={1.8} />
      <span>{label}</span>
    </button>
  );
  return title ? <Tooltip title={title} description={desc}>{button}</Tooltip> : button;
};

const Divider = () => <div className="w-px h-6 bg-gray-200 dark:bg-neutral-600 mx-1 self-center" />;

// Tabs: Project → Tools → Editor (as per user request)
const TABS = [
  { id: 'project', label: 'Project' },
  { id: 'tools', label: 'Tools' },
  { id: 'editor', label: 'Editor' },
];

const UnifiedToolbar = ({ editor }) => {
  const [activeTab, setActiveTab] = useState('editor');
  const [showLinkModal, setShowLinkModal] = useState(false);
  const { 
    isFocusMode, toggleFocusMode,
    isTypewriterMode, toggleTypewriterMode,
    setCreationState, addItem,
    fontSize: globalFontSize,
    fontFamily: globalFontFamily,
  } = useStore();

  // Project store for project management
  const { 
    createProject: createNewProject, 
    openProjectWithDialog, 
    isProjectLoaded,
    currentProject
  } = useProjectStore();

  // Force re-render on editor updates to ensure toolbar active states are correct
  // This replaces the reliance on store updates or parent re-renders
  const [, forceUpdate] = useState({});
  React.useEffect(() => {
    if (!editor) return;
    const handleUpdate = () => forceUpdate({});
    editor.on('transaction', handleUpdate);
    editor.on('selectionUpdate', handleUpdate);
    return () => {
      editor.off('transaction', handleUpdate);
      editor.off('selectionUpdate', handleUpdate);
    };
  }, [editor]);

  // Derive current font values from selection, fallback to global store defaults
  const fontFamily = editor?.getAttributes('textStyle')?.fontFamily || globalFontFamily;
  // FontSize extension stores size in 'fontSize' mark, property 'size'
  const fontSize = editor?.getAttributes('fontSize')?.size || String(globalFontSize);

  // Apply font family to selection ONLY (not global store)
  const applyFontFamily = useCallback((family) => {
    if (editor) {
      editor.chain().focus().setFontFamily(family).run();
    }
  }, [editor]);

  // Apply font size to selection ONLY
  const applyFontSize = useCallback((size) => {
    if (editor) {
      editor.chain().focus().setFontSize(size).run();
    }
  }, [editor]);

  // Image Insertion - File Picker
  const fileInputRef = useRef(null);

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file && editor) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target.result;
        editor.chain().focus().setImage({ src: base64 }).run();
      };
      reader.readAsDataURL(file);
    }
    // Reset input so same file can be selected again if needed
    e.target.value = '';
  };

  const insertImage = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleLinkClick = useCallback(() => {
    if (!editor) return;
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run();
    } else {
      setShowLinkModal(true);
    }
  }, [editor]);

  const submitLink = useCallback((url) => {
    if (url && editor) editor.chain().focus().setLink({ href: url }).run();
    setShowLinkModal(false);
  }, [editor]);

  // PROJECT TAB - Project management + file creation
  const renderProjectTab = () => (
    <div className="flex items-center gap-1 flex-wrap">
      {/* Project Actions */}
      <LabeledButton 
        icon={FolderInput} 
        label="New Project" 
        onClick={async () => {
          const name = prompt('Enter project name:');
          if (name) await createNewProject(name);
        }} 
        title="New Project" 
        desc="Create a new project" 
      />
      <LabeledButton 
        icon={FolderOpen} 
        label="Open" 
        onClick={openProjectWithDialog} 
        title="Open Project" 
        desc="Load existing work" 
      />
      <LabeledButton 
        icon={Save} 
        label="Save" 
        onClick={async () => {
          if (isProjectLoaded) {
            await window.api.project.save();
          }
        }} 
        title="Save" 
        desc="Save current progress" 
      />
      <Divider />
      
      {/* File Creation */}
      <LabeledButton icon={FilePlus} label="File" onClick={() => setCreationState('root', 'file')} title="New File" desc="Create a new document" />
      <LabeledButton icon={FolderPlus} label="Folder" onClick={() => setCreationState('root', 'folder')} title="New Folder" desc="Create a new folder" />
      <LabeledButton icon={StickyNote} label="Note" onClick={() => addItem('root', 'note', 'New Note')} title="New Note" desc="Create a quick note" />
      <Divider />
      
      {/* Utilities */}
      <LabeledButton icon={Search} label="Search" onClick={() => {}} title="Search" desc="Find text in project" />
      <LabeledButton icon={Settings} label="Settings" onClick={() => {}} title="Settings" desc="App configuration" />
      <LabeledButton icon={Upload} label="Export" onClick={() => {}} title="Export" desc="Convert to PDF/Word" />
      <Divider />
      <div className="flex items-center gap-1">
        <ThemeToggle />
      </div>
    </div>
  );

  // TOOLS TAB - Typewriter mode and other tools
  const renderToolsTab = () => (
    <div className="flex items-center gap-2 flex-wrap">
      <ModeButton 
        icon={PenLine} 
        label="Typewriter" 
        onClick={toggleTypewriterMode} 
        isActive={isTypewriterMode} 
        title="Typewriter Mode" 
        desc="Keeps cursor centered"
      />
      <Divider />
      <LabeledButton icon={Eye} label="Statistics" onClick={() => {}} title="Statistics" desc="Word count & more" />
      <LabeledButton icon={Keyboard} label="Shortcuts" onClick={() => {}} title="Shortcuts" desc="Keyboard cheatsheet" />
    </div>
  );

  // EDITOR TAB - Formatting with stacked layout for less clutter
  const renderEditorTab = () => (
    <div className="flex items-start justify-between w-full gap-4">
      {/* Left side - Formatting tools in stacked grid */}
      <div className="flex flex-wrap items-start gap-2">
        {/* Font Controls - First row */}
        <div className="flex items-center gap-1">
          <SearchableDropdown
            value={fontFamily}
            options={FONT_FAMILIES}
            onChange={applyFontFamily}
            width="w-28"
            placeholder="Font..."
            renderOption={(opt) => <span style={{ fontFamily: opt.value }}>{opt.label}</span>}
            renderValue={(opt) => <span style={{ fontFamily: opt?.value }}>{opt?.label}</span>}
          />
          <SearchableDropdown
            value={fontSize}
            options={FONT_SIZES}
            onChange={applyFontSize}
            width="w-14"
            placeholder="Size"
            allowCustom
          />
        </div>

        {/* Formatting Grid - 2x2 stacked layout */}
        <div className="grid grid-cols-4 gap-0.5 p-1 bg-gray-50 dark:bg-neutral-700/50 rounded-lg">
          <IconButton icon={Bold} onClick={() => editor?.chain().focus().toggleBold().run()} isActive={editor?.isActive('bold')} title="Bold" desc="Make text bold" size={16} />
          <IconButton icon={Italic} onClick={() => editor?.chain().focus().toggleItalic().run()} isActive={editor?.isActive('italic')} title="Italic" desc="Italicize text" size={16} />
          <IconButton icon={Underline} onClick={() => editor?.chain().focus().toggleUnderline().run()} isActive={editor?.isActive('underline')} title="Underline" desc="Underline text" size={16} />
          <IconButton icon={Strikethrough} onClick={() => editor?.chain().focus().toggleStrike().run()} isActive={editor?.isActive('strike')} title="Strikethrough" desc="Cross out text" size={16} />
        </div>

        {/* Headings - stacked */}
        <div className="grid grid-cols-4 gap-0.5 p-1 bg-gray-50 dark:bg-neutral-700/50 rounded-lg">
          <IconButton icon={Type} onClick={() => editor?.chain().focus().setParagraph().run()} isActive={editor?.isActive('paragraph')} title="Paragraph" desc="Normal text" size={16} />
          <IconButton icon={Heading1} onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()} isActive={editor?.isActive('heading', { level: 1 })} title="Heading 1" desc="Largest section title" size={16} />
          <IconButton icon={Heading2} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} isActive={editor?.isActive('heading', { level: 2 })} title="Heading 2" desc="Subsection title" size={16} />
          <IconButton icon={Heading3} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} isActive={editor?.isActive('heading', { level: 3 })} title="Heading 3" desc="Small section title" size={16} />
        </div>

        {/* Alignment + Lists - stacked */}
        <div className="grid grid-cols-3 gap-0.5 p-1 bg-gray-50 dark:bg-neutral-700/50 rounded-lg">
          <IconButton icon={AlignLeft} onClick={() => editor?.chain().focus().setTextAlign('left').run()} isActive={editor?.isActive({ textAlign: 'left' })} title="Align Left" desc="Align text left" size={16} />
          <IconButton icon={AlignCenter} onClick={() => editor?.chain().focus().setTextAlign('center').run()} isActive={editor?.isActive({ textAlign: 'center' })} title="Align Center" desc="Center text" size={16} />
          <IconButton icon={AlignRight} onClick={() => editor?.chain().focus().setTextAlign('right').run()} isActive={editor?.isActive({ textAlign: 'right' })} title="Align Right" desc="Align text right" size={16} />
          <IconButton icon={List} onClick={() => editor?.chain().focus().toggleBulletList().run()} isActive={editor?.isActive('bulletList')} title="Bullet List" desc="Unordered list" size={16} />
          <IconButton icon={ListOrdered} onClick={() => editor?.chain().focus().toggleOrderedList().run()} isActive={editor?.isActive('orderedList')} title="Numbered List" desc="Ordered list" size={16} />
          <IconButton icon={Quote} onClick={() => editor?.chain().focus().toggleBlockquote().run()} isActive={editor?.isActive('blockquote')} title="Blockquote" desc="Quote block" size={16} />
        </div>

        {/* Inserts - horizontal */}
        <div className="flex items-center gap-0.5 p-1 bg-gray-50 dark:bg-neutral-700/50 rounded-lg">
          <IconButton icon={Minus} onClick={() => editor?.chain().focus().setHorizontalRule().run()} title="Divider" desc="Insert line" size={16} />
          <IconButton icon={LinkIcon} onClick={handleLinkClick} isActive={editor?.isActive('link')} title="Link" desc="Insert hyperlink" size={16} />
          <IconButton icon={ImageIcon} onClick={insertImage} title="Image" desc="Insert image" size={16} />
        </div>

        {/* Focus Mode */}
        <ModeButton 
          icon={Crosshair} 
          label="Focus" 
          onClick={toggleFocusMode} 
          isActive={isFocusMode} 
          title="Focus Mode" 
          desc="Highlight current text"
        />
      </div>

      {/* Right side - Undo/Redo */}
      <div className="flex items-center gap-0.5 p-1 bg-gray-50 dark:bg-neutral-700/50 rounded-lg">
        <IconButton icon={Undo} onClick={() => editor?.chain().focus().undo().run()} isDisabled={!editor?.can().undo()} title="Undo" desc="Revert action" size={16} />
        <IconButton icon={Redo} onClick={() => editor?.chain().focus().redo().run()} isDisabled={!editor?.can().redo()} title="Redo" desc="Restore action" size={16} />
      </div>
    </div>
  );

  return (
    <>
      {/* Hidden File Input for Images */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleImageUpload} 
        className="hidden" 
        accept="image/*" 
      />

      <div className="sticky top-0 z-50 bg-white dark:bg-neutral-800 border-b border-gray-200 dark:border-neutral-700">
        {/* Tab Bar */}
        <div className="flex items-center px-4 py-2 border-b border-gray-100 dark:border-neutral-700 gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer
                ${activeTab === tab.id 
                  ? 'bg-gray-100 dark:bg-neutral-700 text-gray-900 dark:text-white' 
                  : 'text-gray-500 dark:text-neutral-400 hover:text-gray-700'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Active Tab Content - overflow-visible to allow dropdowns to show */}
        <div className="px-4 py-2 overflow-visible">
          {activeTab === 'project' && renderProjectTab()}
          {activeTab === 'tools' && renderToolsTab()}
          {activeTab === 'editor' && renderEditorTab()}
        </div>
      </div>

      <LinkModal isOpen={showLinkModal} onClose={() => setShowLinkModal(false)} onSubmit={submitLink} />
    </>
  );
};

export default UnifiedToolbar;
