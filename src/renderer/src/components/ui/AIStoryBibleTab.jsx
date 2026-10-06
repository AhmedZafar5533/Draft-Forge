import StoryRulesPanel from './StoryRulesPanel'
import PropTypes from 'prop-types'
import { aiRequest } from '../../utils/aiRequest'
import { useState, useEffect, useCallback } from 'react'
import {
  Book,
  Trash2,
  Save,
  RefreshCw,
  PlusCircle,
  X,
  User,
  Map,
  TrendingUp,
  Sliders,
  Clock,
  Check,
  FileText,
  Copy,
  Sparkles,
  Layers
} from 'lucide-react'
import { useStore } from '../../store/store'
import { useProjectStore } from '../../store/projectStore'
import { useAIStore } from '../../store/aiStore'
export default function AIStoryBibleTab() {
  const currentProject = useProjectStore((state) => state.currentProject)
  const projectPath = currentProject?.path || ''
  const projectId = currentProject?.manifest?.id || ''
  const {
    storyBible: storedBible,
    bibleProjectId,
    storyBibleChangeLog,
    isBibleLoading,
    fetchStoryBible,
    updateStoryBible
  } = useAIStore()
  const storyBible = bibleProjectId === projectId ? storedBible : null

  // Tabs: 'metadata', 'characters', 'world', 'plot', 'changelog'
  const [activeSection, setActiveSection] = useState('metadata')
  const [ruleStatus, setRuleStatus] = useState(null)
  useEffect(() => {
    if (!projectPath || !window.api?.rules?.index) return
    let cancelled = false
    const load = async () => {
      try {
        const status = await window.api.rules.index(projectPath)
        if (!cancelled) setRuleStatus({ projectId, ...status })
      } catch {
        if (!cancelled) setRuleStatus(null)
      }
    }
    load()
    window.addEventListener('story-rules-updated', load)
    return () => {
      cancelled = true
      window.removeEventListener('story-rules-updated', load)
    }
  }, [projectId, projectPath])

  // Local state copy of the bible for editing
  const [editedBible, setEditedBible] = useState(() =>
    storyBible ? structuredClone(storyBible) : null
  )
  const [isDirty, setIsDirty] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  // Character selection for Character tab details view
  const [selectedCharIndex, setSelectedCharIndex] = useState(0)

  // Load story bible on mount / project change
  useEffect(() => {
    if (projectPath) {
      fetchStoryBible(projectId)
    }
  }, [projectId, projectPath, fetchStoryBible])

  const [previousBible, setPreviousBible] = useState(storyBible)
  const [previousProject, setPreviousProject] = useState(projectId)
  if (previousBible !== storyBible || previousProject !== projectId) {
    setPreviousBible(storyBible)
    setPreviousProject(projectId)
    if (!isDirty || previousProject !== projectId) {
      setEditedBible(storyBible ? structuredClone(storyBible) : null)
      setIsDirty(false)
    }
  }

  // Handle saving to server
  const handleSave = async () => {
    if (!projectPath || !editedBible) return
    setIsSaving(true)
    const success = await updateStoryBible(projectId, editedBible)
    if (success) {
      setIsDirty(false)
    }
    setIsSaving(false)
  }

  // Update helper
  const updateField = (path, value) => {
    if (!editedBible) return
    const newBible = JSON.parse(JSON.stringify(editedBible))

    // Resolve nested path (e.g. ['metadata', 'title'])
    let current = newBible
    for (let i = 0; i < path.length - 1; i++) {
      if (!current[path[i]]) current[path[i]] = {}
      current = current[path[i]]
    }
    current[path[path.length - 1]] = value
    setEditedBible(newBible)
    setIsDirty(true)
  }

  // Helper for adding tag item
  const handleAddTag = (path, tag) => {
    if (!tag.trim()) return
    const currentTags = getNestedValue(editedBible, path) || []
    if (currentTags.includes(tag.trim())) return
    updateField(path, [...currentTags, tag.trim()])
  }

  // Helper for removing tag item
  const handleRemoveTag = (path, index) => {
    const currentTags = getNestedValue(editedBible, path) || []
    const updated = currentTags.filter((_, idx) => idx !== index)
    updateField(path, updated)
  }
  const getNestedValue = (obj, path) => {
    let current = obj
    for (const key of path) {
      if (current == null) return undefined
      current = current[key]
    }
    return current
  }
  if (isBibleLoading && !editedBible) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--color-notion-bg)] text-[var(--color-notion-text-dim)]">
        <RefreshCw size={24} className="animate-spin text-indigo-500 mb-2" />
        <span className="text-sm font-medium">Loading Story Bible...</span>
      </div>
    )
  }
  if (!editedBible) {
    return (
      <div className="flex-1 overflow-y-auto p-8 bg-[var(--color-notion-bg)] text-[var(--color-notion-text)]">
        <Book size={48} className="text-stone-300 dark:text-stone-700 mb-3" />
        <p className="text-sm font-medium">No approved Story Bible entries yet.</p>
        <p className="mt-2 text-sm text-[var(--color-notion-text-dim)]">
          Manuscript rules and their review are available below. Initialize the Bible to add author
          canon.
        </p>
        <button
          onClick={() => {
            // Initialize empty story bible structure
            const initial = {
              metadata: {
                title: currentProject?.name || '',
                genre: '',
                tone: '',
                themes: [],
                pov_style: '',
                narrative_tense: '',
                target_audience: ''
              },
              world: {
                setting: '',
                factions: [],
                lore: []
              },
              characters: [],
              plot: {
                premise: '',
                acts: [],
                chapter_log: [],
                open_threads: []
              },
              style_guide: {
                author_notes: '',
                motifs: [],
                tone_markers: []
              }
            }
            setEditedBible(initial)
            setIsDirty(true)
          }}
          className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-md transition-colors duration-150"
        >
          Initialize Story Bible
        </button>
        <div className="mt-8 max-w-3xl">
          <StoryRulesPanel
            projectPath={projectPath}
            projectId={projectId}
            bible={null}
            onEditBible={() => setActiveSection('world')}
          />
        </div>
      </div>
    )
  }
  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--color-notion-bg)] text-[var(--color-notion-text)] overflow-hidden font-sans">
      {/* ── Header Bar ── */}
      <header className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-[var(--color-notion-border)] bg-[var(--color-notion-bg)]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Book size={18} />
          </div>
          <div>
            <h1 className="text-sm font-bold leading-tight">Story Bible</h1>
            <p className="text-[10px] text-[var(--color-notion-text-dim)] mt-0.5 leading-none">
              Project source-of-truth for consistency check & memory
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isDirty && (
            <span className="text-[10px] font-medium text-amber-500 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Unsaved changes
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={!isDirty || isSaving}
            className={`
              flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all duration-200
              ${isDirty ? 'bg-indigo-600 hover:bg-indigo-500 text-white hover:shadow' : 'bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-600 cursor-not-allowed'}
            `}
          >
            {isSaving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
            Save Changes
          </button>
        </div>
      </header>

      {/* ── Main Layout ── */}
      <div className="flex-1 flex min-h-0">
        {/* Navigation Sidebar */}
        <aside className="w-48 flex-shrink-0 border-r border-[var(--color-notion-border)] bg-[var(--color-notion-sidebar)] flex flex-col justify-between py-4">
          <nav className="flex flex-col gap-1 px-2.5">
            <button
              onClick={() => setActiveSection('metadata')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left transition-all duration-150 ${activeSection === 'metadata' ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/40'}`}
            >
              <Sliders size={14} />
              Metadata & Style
            </button>
            <button
              onClick={() => setActiveSection('characters')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left transition-all duration-150 ${activeSection === 'characters' ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/40'}`}
            >
              <User size={14} />
              Characters ({editedBible.characters?.length || 0})
            </button>
            <button
              onClick={() => setActiveSection('world')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left transition-all duration-150 ${activeSection === 'world' ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/40'}`}
            >
              <Map size={14} />
              World & Setting
            </button>
            <button
              onClick={() => setActiveSection('rules')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left ${activeSection === 'rules' ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/20' : 'text-stone-500'}`}
            >
              <Check size={14} />
              <span>
                Story Rules
                {ruleStatus?.projectId === projectId && (
                  <span className="block mt-0.5 text-[10px] font-normal">
                    {ruleStatus.count} accepted
                    {ruleStatus.pendingCount ? ` · ${ruleStatus.pendingCount} to review` : ''}
                  </span>
                )}
              </span>
            </button>
            <button
              onClick={() => setActiveSection('plot')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left transition-all duration-150 ${activeSection === 'plot' ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/40'}`}
            >
              <TrendingUp size={14} />
              Plot & Acts
            </button>
            <button
              onClick={() => setActiveSection('summaries')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left transition-all duration-150 ${activeSection === 'summaries' ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/40'}`}
            >
              <FileText size={14} />
              Outline & Summaries
            </button>
            <button
              onClick={() => setActiveSection('changelog')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-left transition-all duration-150 ${activeSection === 'changelog' ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800/40'}`}
            >
              <Clock size={14} />
              Changelog
            </button>
          </nav>

          <div className="px-4 text-[10px] text-stone-400 dark:text-stone-600 leading-tight">
            Story Bible values are used directly as system prompts for consistency checking.
          </div>
        </aside>

        {/* Content Pane */}
        <main className="flex-1 overflow-y-auto p-8 max-w-4xl mx-auto w-full">
          {activeSection === 'metadata' && (
            <MetadataTab
              editedBible={editedBible}
              updateField={updateField}
              handleAddTag={handleAddTag}
              handleRemoveTag={handleRemoveTag}
            />
          )}
          {activeSection === 'characters' && (
            <CharactersTab
              editedBible={editedBible}
              updateField={updateField}
              handleAddTag={handleAddTag}
              handleRemoveTag={handleRemoveTag}
              selectedIndex={selectedCharIndex}
              setSelectedIndex={setSelectedCharIndex}
            />
          )}
          {activeSection === 'world' && (
            <WorldTab
              editedBible={editedBible}
              updateField={updateField}
              handleAddTag={handleAddTag}
              handleRemoveTag={handleRemoveTag}
            />
          )}
          {activeSection === 'rules' && (
            <StoryRulesPanel
              projectPath={projectPath}
              projectId={projectId}
              bible={storyBible}
              onEditBible={() => setActiveSection('world')}
            />
          )}
          {activeSection === 'plot' && (
            <PlotTab
              editedBible={editedBible}
              updateField={updateField}
              handleAddTag={handleAddTag}
              handleRemoveTag={handleRemoveTag}
            />
          )}
          {activeSection === 'summaries' && <SummariesTab projectPath={projectPath} />}
          {activeSection === 'changelog' && <ChangelogTab changeLog={storyBibleChangeLog} />}
        </main>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   SUBCOMPONENTS
   ───────────────────────────────────────────────────────────────────────────── */

// ── Tag Input Utility ──
const TagInput = ({ label, tags = [], onAdd, onRemove, placeholder = 'Add item...' }) => {
  const [val, setVal] = useState('')
  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (val.trim()) {
        onAdd(val.trim())
        setVal('')
      }
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
        {label}
      </label>
      <div className="flex flex-wrap gap-1.5 p-2 rounded-lg border border-[var(--color-notion-border)] bg-[var(--color-notion-surface, var(--color-notion-bg))]">
        {tags.map((tag, idx) => (
          <span
            key={idx}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 text-xs font-semibold select-none"
          >
            {tag}
            <button onClick={() => onRemove(idx)} className="hover:text-red-500 p-px rounded">
              <X size={10} />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="flex-1 min-w-[120px] bg-transparent outline-none text-xs placeholder:text-stone-300 dark:placeholder:text-stone-700"
        />
      </div>
    </div>
  )
}
TagInput.propTypes = {
  label: PropTypes.node,
  onAdd: PropTypes.func,
  onRemove: PropTypes.func,
  placeholder: PropTypes.string,
  tags: PropTypes.array
}

// ── 📘 Metadata Tab ──
const MetadataTab = ({ editedBible, updateField, handleAddTag, handleRemoveTag }) => {
  const meta = editedBible.metadata || {}
  const style = editedBible.style_guide || {}
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <div>
        <h2 className="text-base font-bold mb-1">Metadata & Style</h2>
        <p className="text-xs text-[var(--color-notion-text-dim)]">
          Configure the core parameters and style guidelines for the project.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            Story Title
          </label>
          <input
            type="text"
            value={meta.title || ''}
            onChange={(e) => updateField(['metadata', 'title'], e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            Genre
          </label>
          <input
            type="text"
            value={meta.genre || ''}
            onChange={(e) => updateField(['metadata', 'genre'], e.target.value)}
            placeholder="e.g. Sci-Fi, Dark Fantasy"
            className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            POV Style
          </label>
          <select
            value={meta.pov_style || ''}
            onChange={(e) => updateField(['metadata', 'pov_style'], e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-[var(--color-notion-bg)] text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
          >
            <option value="">Select POV...</option>
            <option value="First-person">First-person</option>
            <option value="Third-person limited">Third-person limited</option>
            <option value="Third-person omniscient">Third-person omniscient</option>
            <option value="Second-person">Second-person</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            Narrative Tense
          </label>
          <select
            value={meta.narrative_tense || ''}
            onChange={(e) => updateField(['metadata', 'narrative_tense'], e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-[var(--color-notion-bg)] text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
          >
            <option value="">Select Tense...</option>
            <option value="Past tense">Past tense</option>
            <option value="Present tense">Present tense</option>
            <option value="Future tense">Future tense</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            Target Audience
          </label>
          <input
            type="text"
            value={meta.target_audience || ''}
            onChange={(e) => updateField(['metadata', 'target_audience'], e.target.value)}
            placeholder="e.g. Young Adult, Adult"
            className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
          Narrative Tone & Atmosphere
        </label>
        <textarea
          value={meta.tone || ''}
          onChange={(e) => updateField(['metadata', 'tone'], e.target.value)}
          placeholder="Describe the emotional tone, styling cues, or general vibe..."
          rows={3}
          className="px-3 py-2.5 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none resize-y"
        />
      </div>

      <TagInput
        label="Themes"
        tags={meta.themes || []}
        onAdd={(tag) => handleAddTag(['metadata', 'themes'], tag)}
        onRemove={(idx) => handleRemoveTag(['metadata', 'themes'], idx)}
        placeholder="Add theme..."
      />

      <div className="border-t border-[var(--color-notion-border)] pt-5">
        <h3 className="text-sm font-bold mb-3">Writing Style & Guidelines</h3>
        <div className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
              Author Style Notes
            </label>
            <textarea
              value={style.author_notes || ''}
              onChange={(e) => updateField(['style_guide', 'author_notes'], e.target.value)}
              placeholder="Instructions on sentence structure, descriptive style, prose voice, etc..."
              rows={3}
              className="px-3 py-2.5 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none resize-y"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <TagInput
              label="Recurring Motifs"
              tags={style.motifs || []}
              onAdd={(tag) => handleAddTag(['style_guide', 'motifs'], tag)}
              onRemove={(idx) => handleRemoveTag(['style_guide', 'motifs'], idx)}
              placeholder="Add motif..."
            />
            <TagInput
              label="Style/Tone Markers"
              tags={style.tone_markers || []}
              onAdd={(tag) => handleAddTag(['style_guide', 'tone_markers'], tag)}
              onRemove={(idx) => handleRemoveTag(['style_guide', 'tone_markers'], idx)}
              placeholder="Add marker..."
            />
          </div>
        </div>
      </div>
    </div>
  )
}
MetadataTab.propTypes = {
  editedBible: PropTypes.object,
  handleAddTag: PropTypes.func,
  handleRemoveTag: PropTypes.func,
  updateField: PropTypes.func
}

// ── 👥 Characters Tab ──
const CharactersTab = ({
  editedBible,
  updateField,
  handleAddTag,
  handleRemoveTag,
  selectedIndex,
  setSelectedIndex
}) => {
  const chars = editedBible.characters || []
  const activeChar = chars[selectedIndex]
  const handleAddCharacter = () => {
    const newChar = {
      name: 'New Character',
      age: '',
      backstory: '',
      key_item: '',
      traits: [],
      details: {}
    }
    const updated = [...chars, newChar]
    updateField(['characters'], updated)
    setSelectedIndex(updated.length - 1)
  }
  const handleRemoveCharacter = (idx, e) => {
    e.stopPropagation()
    const updated = chars.filter((_, i) => i !== idx)
    updateField(['characters'], updated)
    if (selectedIndex >= updated.length) {
      setSelectedIndex(Math.max(0, updated.length - 1))
    }
  }
  return (
    <div className="flex gap-6 h-[65vh] animate-in fade-in slide-in-from-bottom-2 duration-200">
      {/* Left List Pane */}
      <div className="w-56 flex-shrink-0 flex flex-col border border-[var(--color-notion-border)] rounded-xl bg-[var(--color-notion-sidebar)] overflow-hidden">
        <div className="p-3 border-b border-[var(--color-notion-border)] flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            Characters
          </span>
          <button
            onClick={handleAddCharacter}
            className="p-1 rounded-md text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors"
          >
            <PlusCircle size={14} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {chars.map((c, idx) => (
            <button
              key={idx}
              onClick={() => setSelectedIndex(idx)}
              className={`
                w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150 text-left group
                ${idx === selectedIndex ? 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400' : 'text-[var(--color-notion-text-dim)] hover:bg-stone-50 dark:hover:bg-stone-850/40'}
              `}
            >
              <span className="truncate">{c.name || 'Unnamed Character'}</span>
              <button
                onClick={(e) => handleRemoveCharacter(idx, e)}
                className="opacity-0 group-hover:opacity-100 hover:text-red-500 p-0.5 rounded transition-all"
              >
                <Trash2 size={11} />
              </button>
            </button>
          ))}
          {chars.length === 0 && (
            <div className="text-center py-8 text-[11px] text-stone-400 dark:text-stone-600 italic">
              No characters yet
            </div>
          )}
        </div>
      </div>

      {/* Right Details Form */}
      <div className="flex-1 overflow-y-auto border border-[var(--color-notion-border)] rounded-xl p-5 bg-[var(--color-notion-bg)] space-y-4">
        {activeChar ? (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
                  Name
                </label>
                <input
                  type="text"
                  value={activeChar.name || ''}
                  onChange={(e) =>
                    updateField(['characters', selectedIndex, 'name'], e.target.value)
                  }
                  className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none font-medium"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
                  Age / Bio details
                </label>
                <input
                  type="text"
                  value={activeChar.age || ''}
                  onChange={(e) =>
                    updateField(['characters', selectedIndex, 'age'], e.target.value)
                  }
                  placeholder="e.g. 18, Immortal"
                  className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
                Key Item / Association
              </label>
              <input
                type="text"
                value={activeChar.key_item || ''}
                onChange={(e) =>
                  updateField(['characters', selectedIndex, 'key_item'], e.target.value)
                }
                placeholder="e.g. A broken compass pointing to unmapped lands"
                className="px-3 py-2 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none"
              />
            </div>

            <TagInput
              label="Traits"
              tags={activeChar.traits || []}
              onAdd={(tag) => handleAddTag(['characters', selectedIndex, 'traits'], tag)}
              onRemove={(idx) => handleRemoveTag(['characters', selectedIndex, 'traits'], idx)}
              placeholder="Add trait..."
            />

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
                Backstory & Motivations
              </label>
              <textarea
                value={activeChar.backstory || ''}
                onChange={(e) =>
                  updateField(['characters', selectedIndex, 'backstory'], e.target.value)
                }
                placeholder="Detailed character arc, motivations, origin details..."
                rows={4}
                className="px-3 py-2.5 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none resize-y"
              />
            </div>
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-stone-400 dark:text-stone-600 italic text-xs">
            <User size={32} className="mb-2 opacity-50" />
            Select or add a character to view/edit details.
          </div>
        )}
      </div>
    </div>
  )
}
CharactersTab.propTypes = {
  editedBible: PropTypes.object,
  handleAddTag: PropTypes.func,
  handleRemoveTag: PropTypes.func,
  selectedIndex: PropTypes.number,
  setSelectedIndex: PropTypes.func,
  updateField: PropTypes.func
}

// ── 🗺️ World Tab ──
const WorldTab = ({ editedBible, updateField, handleAddTag, handleRemoveTag }) => {
  const world = editedBible.world || {}
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <div>
        <h2 className="text-base font-bold mb-1">World & Setting</h2>
        <p className="text-xs text-[var(--color-notion-text-dim)]">
          Detail your world setting, factions, and rules of nature.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
          Core Setting & Lore Outline
        </label>
        <textarea
          value={world.setting || ''}
          onChange={(e) => updateField(['world', 'setting'], e.target.value)}
          placeholder="Describe the environment, rules of physics, magic systems, history..."
          rows={5}
          className="px-3 py-2.5 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none resize-y"
        />
      </div>

      <TagInput
        label="Key Factions / Organizations"
        tags={world.factions || []}
        onAdd={(tag) => handleAddTag(['world', 'factions'], tag)}
        onRemove={(idx) => handleRemoveTag(['world', 'factions'], idx)}
        placeholder="Add faction..."
      />

      <TagInput
        label="World Rules & Lore Truths"
        tags={world.lore || []}
        onAdd={(tag) => handleAddTag(['world', 'lore'], tag)}
        onRemove={(idx) => handleRemoveTag(['world', 'lore'], idx)}
        placeholder="Add custom world rule..."
      />
    </div>
  )
}
WorldTab.propTypes = {
  editedBible: PropTypes.object,
  handleAddTag: PropTypes.func,
  handleRemoveTag: PropTypes.func,
  updateField: PropTypes.func
}

// ── 📈 Plot Tab ──
const PlotTab = ({ editedBible, updateField, handleAddTag, handleRemoveTag }) => {
  const plot = editedBible.plot || {}
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <div>
        <h2 className="text-base font-bold mb-1">Plot & Narrative Structure</h2>
        <p className="text-xs text-[var(--color-notion-text-dim)]">
          Set down the premise, main narrative arc, and consequences/open threads.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
          Premise
        </label>
        <textarea
          value={plot.premise || ''}
          onChange={(e) => updateField(['plot', 'premise'], e.target.value)}
          placeholder="Summarize the core conflict or logline..."
          rows={3}
          className="px-3 py-2.5 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none resize-y"
        />
      </div>

      <TagInput
        label="Open Threads & Consequences"
        tags={plot.open_threads || []}
        onAdd={(tag) => handleAddTag(['plot', 'open_threads'], tag)}
        onRemove={(idx) => handleRemoveTag(['plot', 'open_threads'], idx)}
        placeholder="e.g. Leo learned about the Inverted City's anchor"
      />

      <div className="border-t border-[var(--color-notion-border)] pt-5">
        <h3 className="text-sm font-bold mb-3">Acts & Narrative Chapters</h3>
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
            Act Breakdowns
          </label>
          <textarea
            value={
              typeof plot.acts === 'string'
                ? plot.acts
                : plot.acts
                  ? JSON.stringify(plot.acts, null, 2)
                  : ''
            }
            onChange={(e) => updateField(['plot', 'acts'], e.target.value)}
            placeholder="Outline your Act 1, Act 2, and Act 3 structures..."
            rows={5}
            className="px-3 py-2.5 rounded-lg border border-[var(--color-notion-border)] bg-transparent text-xs focus:ring-1 focus:ring-indigo-500/25 outline-none resize-y font-mono"
          />
        </div>
      </div>
    </div>
  )
}
PlotTab.propTypes = {
  editedBible: PropTypes.object,
  handleAddTag: PropTypes.func,
  handleRemoveTag: PropTypes.func,
  updateField: PropTypes.func
}

// ── 📜 Changelog Tab ──
const ChangelogTab = ({ changeLog = [] }) => {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <div>
        <h2 className="text-base font-bold mb-1">Changelog History</h2>
        <p className="text-xs text-[var(--color-notion-text-dim)]">
          Audit trail of changes made to the Story Bible.
        </p>
      </div>

      <div className="relative border-l-2 border-stone-200 dark:border-stone-850 ml-3 pl-6 space-y-6 py-2">
        {changeLog.map((entry, idx) => {
          // Changelog entries from server are shaped: { patch: { adding, modifying, removing }, applied_at }
          const patch = entry.patch || {}
          const adding = patch.adding || []
          const modifying = patch.modifying || []
          const removing = patch.removing || []
          const addingCount = adding.length
          const modifyingCount = modifying.length
          const removingCount = removing.length
          const dateStr = entry.applied_at
            ? new Date(entry.applied_at).toLocaleString()
            : entry.timestamp
              ? new Date(entry.timestamp).toLocaleString()
              : 'Recent'
          return (
            <div key={idx} className="relative">
              {/* Dot */}
              <div className="absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full border-2 border-indigo-600 bg-[var(--color-notion-bg)] flex items-center justify-center" />

              <div className="bg-stone-50 dark:bg-stone-900/40 border border-[var(--color-notion-border)] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {entry.label || 'Story Bible Patch'}
                  </span>
                  <span className="text-[10px] text-stone-400 dark:text-stone-600 font-medium">
                    {dateStr}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2.5 text-[10px] font-semibold">
                  {addingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400">
                      +{addingCount} added
                    </span>
                  )}
                  {modifyingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400">
                      ~{modifyingCount} modified
                    </span>
                  )}
                  {removingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400">
                      -{removingCount} removed
                    </span>
                  )}
                  {addingCount === 0 && modifyingCount === 0 && removingCount === 0 && (
                    <span className="text-stone-400 dark:text-stone-600 italic">
                      No structural changes
                    </span>
                  )}
                </div>

                {/* Details breakdown */}
                {(addingCount > 0 || modifyingCount > 0 || removingCount > 0) && (
                  <div className="text-[10px] text-stone-500 dark:text-stone-400 pt-1 space-y-1">
                    {adding.map((item, i) => (
                      <div key={i} className="flex gap-1 items-start">
                        <span className="text-emerald-500 font-bold shrink-0">+</span>
                        <span className="italic shrink-0">{item.field}</span>
                        <span>: {String(item.value)}</span>
                      </div>
                    ))}
                    {modifying.map((item, i) => (
                      <div key={i} className="flex gap-1 items-start">
                        <span className="text-blue-500 font-bold shrink-0">~</span>
                        <span className="italic shrink-0">{item.field}</span>
                        <span>
                          :{' '}
                          <span className="line-through text-stone-400">
                            {String(item.previous)}
                          </span>{' '}
                          ➔ {String(item.updated)}
                        </span>
                      </div>
                    ))}
                    {removing.map((item, i) => (
                      <div key={i} className="flex gap-1 items-start">
                        <span className="text-rose-500 font-bold shrink-0">-</span>
                        <span className="italic shrink-0">{item.field}</span>
                        {item.reason && <span className="text-stone-400">({item.reason})</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })}

        {changeLog.length === 0 && (
          <div className="text-xs text-stone-400 dark:text-stone-600 italic text-center py-6">
            No changes recorded in the log yet.
          </div>
        )}
      </div>
    </div>
  )
}
ChangelogTab.propTypes = {
  changeLog: PropTypes.array
}

// ── Chapter Summaries & Outline Tab ──
const SummariesTab = ({ projectPath }) => {
  const [summaries, setSummaries] = useState({
    consolidated_arcs: [],
    recent_chapters: [],
    all_chapters: []
  })
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isConsolidating, setIsConsolidating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [isDirty, setIsDirty] = useState(false)

  // Load summaries from disk / SQLite
  const loadSummaries = useCallback(async () => {
    if (!projectPath || !window.api?.consistency?.readSummaries) return
    setIsLoading(true)
    try {
      const data = await window.api.consistency.readSummaries(projectPath)
      if (data) {
        setSummaries({
          consolidated_arcs: Array.isArray(data.consolidated_arcs) ? data.consolidated_arcs : [],
          recent_chapters: Array.isArray(data.recent_chapters) ? data.recent_chapters : [],
          all_chapters: Array.isArray(data.all_chapters) ? data.all_chapters : []
        })
      }
    } catch (err) {
      console.error('[SummariesTab] Failed to read summaries:', err)
    } finally {
      setIsLoading(false)
    }
  }, [projectPath])
  useEffect(() => {
    loadSummaries()
  }, [loadSummaries])

  // Save changes to disk / SQLite
  const handleSave = async () => {
    if (!projectPath || !window.api?.consistency?.writeSummaries) return
    setIsSaving(true)
    try {
      await window.api.consistency.writeSummaries(projectPath, summaries)
      setIsDirty(false)
      useStore.getState().addNotification('success', 'Chapter summaries saved successfully')
    } catch (err) {
      console.error('[SummariesTab] Failed to save summaries:', err)
      useStore.getState().addNotification('error', 'Failed to save summaries')
    } finally {
      setIsSaving(false)
    }
  }

  // Update arc field
  const updateArc = (idx, field, value) => {
    const updatedArcs = [...summaries.consolidated_arcs]
    updatedArcs[idx] = {
      ...updatedArcs[idx],
      [field]: value
    }
    setSummaries({
      ...summaries,
      consolidated_arcs: updatedArcs
    })
    setIsDirty(true)
  }

  // Update chapter field
  const updateChapter = (idx, field, value) => {
    const updatedChs = [...summaries.all_chapters]
    updatedChs[idx] = {
      ...updatedChs[idx],
      [field]: value
    }
    const chIdx = updatedChs[idx].chapter_index
    const arcs = summaries.consolidated_arcs.filter((arc) => arc.end_chapter <= chIdx)
    const covered = Math.max(0, ...arcs.map((arc) => arc.end_chapter))
    setSummaries({
      ...summaries,
      all_chapters: updatedChs,
      consolidated_arcs: arcs,
      recent_chapters: updatedChs.filter(
        (chapter) => !chapter.stale && chapter.chapter_index + 1 > covered
      )
    })
    setIsDirty(true)
  }

  // Manual Trigger: Consolidate Arcs
  const handleConsolidate = async () => {
    if (!projectPath) return
    setIsConsolidating(true)
    try {
      const token = useStore.getState().token
      const headers = {
        'Content-Type': 'application/json',
        'X-Client-Secret': import.meta.env.VITE_APP_SECRET || ''
      }
      if (token) headers['Authorization'] = `Bearer ${token}`
      import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
      const res = await aiRequest('/consistency/consolidate', {
        token,
        method: 'POST',
        headers,
        body: JSON.stringify({
          chapterSummaries: summaries,
          force: true
        })
      })
      if (res.ok) {
        const data = await res.json()
        if (data.chapterSummaries) {
          setSummaries(data.chapterSummaries)
          if (window.api?.consistency?.writeSummaries) {
            await window.api.consistency.writeSummaries(projectPath, data.chapterSummaries)
          }
          setIsDirty(false)
          useStore
            .getState()
            .addNotification('success', 'Macro-arc synthesized and consolidated successfully!')
        }
      } else {
        useStore
          .getState()
          .addNotification(
            'error',
            'Consolidation requires eight current chapters, leaving three recent chapters.'
          )
      }
    } catch (err) {
      console.error('[SummariesTab] Consolidation error:', err)
      useStore.getState().addNotification('error', 'Consolidation error: ' + err.message)
    } finally {
      setIsConsolidating(false)
    }
  }

  // Copy full outline to clipboard
  const handleCopyOutline = () => {
    const parts = ['# Story Outline & Narrative Synopsis\n']
    if (summaries.consolidated_arcs.length > 0) {
      parts.push('## Consolidated Story Arcs\n')
      summaries.consolidated_arcs.forEach((arc) => {
        parts.push(`### ${arc.range}: ${arc.title || 'Untitled Arc'}`)
        parts.push(`${arc.summary}\n`)
      })
    }
    if (summaries.all_chapters.length > 0) {
      parts.push('## Chapter Summaries\n')
      summaries.all_chapters.forEach((ch) => {
        parts.push(`### ${ch.chapter_name || `Chapter ${ch.chapter_index + 1}`}: ${ch.title || ''}`)
        parts.push(`${ch.summary}`)
        if (Array.isArray(ch.key_events) && ch.key_events.length > 0) {
          parts.push(`\n**Key Events:**\n${ch.key_events.map((e) => `- ${e}`).join('\n')}`)
        }
        parts.push('')
      })
    }
    navigator.clipboard.writeText(parts.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    useStore.getState().addNotification('success', 'Full outline copied to clipboard!')
  }
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-stone-400 dark:text-stone-600 gap-3">
        <RefreshCw className="animate-spin text-indigo-500" size={24} />
        <p className="text-xs">Loading chapter summaries & outline...</p>
      </div>
    )
  }
  const unconsolidatedCount = (() => {
    const lastConsolidated = (summaries.consolidated_arcs || []).reduce(
      (max, a) => Math.max(max, a.end_chapter || 0),
      0
    )
    return (summaries.all_chapters || []).filter((c) => c.chapter_index + 1 > lastConsolidated)
      .length
  })()
  return (
    <div className="flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--color-notion-border)]">
        <div>
          <h2 className="text-lg font-bold text-[var(--color-notion-text)]">
            Story Outline & Chapter Summaries
          </h2>
          <p className="text-xs text-[var(--color-notion-text-dim)] mt-1">
            Hierarchical narrative memory: completed chapters roll into macro-arcs while recent
            chapters remain in high-definition focus.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleCopyOutline}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-notion-border)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-xs text-[var(--color-notion-text)] transition-colors cursor-pointer"
            title="Copy full outline to clipboard"
          >
            {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
            {copied ? 'Copied!' : 'Copy Outline'}
          </button>

          <button
            onClick={handleConsolidate}
            disabled={
              isConsolidating ||
              unconsolidatedCount < 8 ||
              summaries.all_chapters.some((chapter) => chapter.stale)
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200/50 dark:border-indigo-800/40 bg-indigo-50/60 dark:bg-indigo-950/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40 text-xs font-medium text-indigo-600 dark:text-indigo-400 transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
            title={
              unconsolidatedCount < 8
                ? `Need at least 8 unconsolidated chapters (currently ${unconsolidatedCount})`
                : 'Combine the oldest five chapters while keeping at least three recent chapters'
            }
          >
            <Sparkles size={13} className={isConsolidating ? 'animate-spin' : ''} />
            {isConsolidating ? 'Consolidating...' : `Consolidate Arcs (${unconsolidatedCount}/8)`}
          </button>

          {isDirty && (
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Save size={13} />
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>

      {/* ── Section 1: Consolidated Story Arcs ── */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
              Consolidated Story Arcs
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
              {summaries.consolidated_arcs.length}{' '}
              {summaries.consolidated_arcs.length === 1 ? 'Arc' : 'Arcs'}
            </span>
          </div>
          <span className="text-[11px] text-stone-400">
            Compressed narrative blocks for macro context
          </span>
        </div>

        {summaries.consolidated_arcs.length > 0 ? (
          <div className="grid gap-3">
            {summaries.consolidated_arcs.map((arc, idx) => (
              <div
                key={arc.id || idx}
                className="p-4 rounded-xl border border-[var(--color-notion-border)] bg-[var(--surface-1)] shadow-xs flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                      {arc.range}
                    </span>
                    <input
                      type="text"
                      value={arc.title || ''}
                      onChange={(e) => updateArc(idx, 'title', e.target.value)}
                      placeholder="Arc Title (e.g. The Border Outbreak)"
                      className="font-bold text-sm text-[var(--color-notion-text)] bg-transparent border-b border-transparent hover:border-[var(--color-notion-border)] focus:border-indigo-500 outline-none flex-1 py-0.5"
                    />
                  </div>
                </div>

                <textarea
                  value={arc.summary || ''}
                  onChange={(e) => updateArc(idx, 'summary', e.target.value)}
                  rows={3}
                  className="w-full text-xs leading-relaxed text-[var(--color-notion-text)] bg-transparent resize-y rounded-md p-2 border border-transparent hover:border-[var(--color-notion-border)] focus:border-indigo-500 outline-none"
                  placeholder="Macro synopsis of this 5-chapter story sequence..."
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="p-5 rounded-xl border border-dashed border-[var(--color-notion-border)] bg-[var(--surface-1)]/40 text-center flex flex-col items-center justify-center gap-1.5 text-stone-400 dark:text-stone-500 text-xs">
            <Layers size={18} className="text-stone-300 dark:text-stone-600 mb-1" />
            <p className="font-medium text-stone-500 dark:text-stone-400">
              No consolidated arcs yet
            </p>
            <p className="text-[11px] max-w-md">
              When your story reaches 6+ chapters, older 5-chapter batches (Chapters 1–5, 6–10) are
              automatically synthesized here into high-level arcs, preserving token budget while
              keeping macro context alive.
            </p>
          </div>
        )}
      </div>

      {/* ── Section 2: Chapter-by-Chapter Synopses ── */}
      <div className="flex flex-col gap-3 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-notion-text-dim)]">
              Chapter Synopses
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              {summaries.all_chapters.length}{' '}
              {summaries.all_chapters.length === 1 ? 'Chapter' : 'Chapters'}
            </span>
          </div>
          <span className="text-[11px] text-stone-400">
            High-resolution synopses from manuscript audits
          </span>
        </div>

        {summaries.all_chapters.length > 0 ? (
          <div className="flex flex-col gap-3">
            {summaries.all_chapters.map((ch, idx) => (
              <div
                key={ch.chapter_index || idx}
                className="p-4 rounded-xl border border-[var(--color-notion-border)] bg-[var(--surface-1)] shadow-xs flex flex-col gap-2.5 transition-all"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      {ch.chapter_name || `Chapter ${ch.chapter_index + 1}`}
                      {ch.stale && (
                        <span className="ml-2 text-amber-600">Outdated — rebuild context</span>
                      )}
                    </span>
                    <input
                      type="text"
                      value={ch.title || ''}
                      onChange={(e) => updateChapter(idx, 'title', e.target.value)}
                      placeholder="Chapter title..."
                      className="font-semibold text-xs text-[var(--color-notion-text)] bg-transparent border-b border-transparent hover:border-[var(--color-notion-border)] focus:border-indigo-500 outline-none flex-1 py-0.5"
                    />
                  </div>
                  {ch.word_count > 0 && (
                    <span className="text-[10px] text-stone-400 font-mono">
                      ~{ch.word_count.toLocaleString()} words
                    </span>
                  )}
                </div>

                <textarea
                  value={ch.summary || ''}
                  onChange={(e) => updateChapter(idx, 'summary', e.target.value)}
                  rows={2}
                  className="w-full text-xs leading-relaxed text-[var(--color-notion-text)] bg-transparent resize-y rounded-md p-2 border border-transparent hover:border-[var(--color-notion-border)] focus:border-indigo-500 outline-none"
                  placeholder="100–200-word summary of events, choices and emotional changes..."
                />

                {Array.isArray(ch.key_events) && ch.key_events.length > 0 && (
                  <div className="pt-1 border-t border-[var(--color-notion-border)]/50 flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 mr-1">
                      Key Beats:
                    </span>
                    {ch.key_events.map((ev, eIdx) => (
                      <span
                        key={eIdx}
                        className="px-2 py-0.5 rounded-md text-[10.5px] bg-stone-100 dark:bg-stone-800/60 text-stone-600 dark:text-stone-400"
                      >
                        • {ev}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 rounded-xl border border-dashed border-[var(--color-notion-border)] bg-[var(--surface-1)]/40 text-center flex flex-col items-center justify-center gap-1.5 text-stone-400 dark:text-stone-500 text-xs">
            <FileText size={18} className="text-stone-300 dark:text-stone-600 mb-1" />
            <p className="font-medium text-stone-500 dark:text-stone-400">
              No chapter summaries found
            </p>
            <p className="text-[11px] max-w-md">
              Run a Consistency Check on your manuscript from the AI Chat tab to automatically
              extract chapter synopses and dramatic beats here.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
SummariesTab.propTypes = {
  projectPath: PropTypes.string
}
