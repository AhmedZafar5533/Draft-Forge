import PropTypes from 'prop-types'
import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react'
import {
  Users,
  MapPin,
  ChevronRight,
  PanelLeftClose,
  PanelLeft,
  Folder,
  FileText,
  Book,
  Lightbulb,
  Box,
  Trash,
  FolderPlus,
  FilePlus,
  StickyNote,
  FolderOpen,
  Check,
  CloudOff,
  RefreshCw,
  AlertCircle,
  Database,
  X
} from 'lucide-react'
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  MouseSensor,
  TouchSensor,
  rectIntersection
} from '@dnd-kit/core'
import { useShallow } from 'zustand/react/shallow'

import { useStore } from '../../store/store'

import FileContextMenu from '../ui/FileContextMenu'
import Tooltip from '../ui/Tooltip'

/* ─── Icon mapping ─────────────────────────────────────────────── */
const ICON_MAP = {
  folder: Folder,
  'folder-open': FolderOpen,
  book: Book,
  users: Users,
  map: MapPin,
  idea: Lightbulb,
  box: Box,
  trash: Trash,
  file: FileText,
  'sticky-note': StickyNote
}

/* ─── Priority color mapping for note icons ────────────────────── */
const NOTE_PRIORITY_COLORS = {
  low: {
    icon: 'text-emerald-400 dark:text-emerald-500',
    dot: 'bg-emerald-400 dark:bg-emerald-500',
    bg: 'bg-emerald-50 dark:bg-emerald-900/20',
    dragIcon: 'text-emerald-400'
  },
  medium: {
    icon: 'text-amber-400 dark:text-amber-500',
    dot: 'bg-amber-400 dark:bg-amber-500',
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    dragIcon: 'text-amber-400'
  },
  high: {
    icon: 'text-rose-400 dark:text-rose-500',
    dot: 'bg-rose-400 dark:bg-rose-500',
    bg: 'bg-rose-50 dark:bg-rose-900/20',
    dragIcon: 'text-rose-400'
  },
  critical: {
    icon: 'text-violet-400 dark:text-violet-500',
    dot: 'bg-violet-400 dark:bg-violet-500',
    bg: 'bg-violet-50 dark:bg-violet-900/20',
    dragIcon: 'text-violet-400'
  }
}

const getNotePriorityColors = (priority) =>
  NOTE_PRIORITY_COLORS[priority] || NOTE_PRIORITY_COLORS.low

/* ─── Name Conflict Modal (Drag & Drop) ────────────────────────── */
const NameConflictModal = ({ conflict, onConfirm, onCancel }) => {
  const [name, setName] = useState(conflict?.suggestedName || '')
  const [error, setError] = useState('')

  if (!conflict) return null

  const targetName = conflict.targetItem?.name || 'Destination'
  const itemName = conflict.draggedItem?.name || 'Item'

  const handleSubmit = (e) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Name cannot be empty')
      return
    }

    // Check if new name still collides with children of target folder
    const targetChildren = conflict.targetItem?.children || []
    const collides = targetChildren.some((childId) => {
      if (childId === conflict.draggedItem?.id) return false
      const child = conflict.items?.[childId]
      return child && child.name && child.name.trim().toLowerCase() === trimmed.toLowerCase()
    })

    if (collides) {
      setError(`An item named "${trimmed}" already exists in this folder.`)
      return
    }

    onConfirm(trimmed)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div
        className="w-full max-w-md rounded-2xl shadow-2xl border overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        style={{
          background: 'var(--modal-bg, var(--surface-1, #1e1e1e))',
          borderColor: 'var(--modal-border, rgba(255,255,255,0.1))',
          color: 'var(--modal-text, #e2e8f0)'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b"
          style={{
            background: 'var(--modal-surface, var(--surface-2, #252525))',
            borderColor: 'var(--modal-border, rgba(255,255,255,0.1))'
          }}
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-amber-500" />
            <h3 className="text-base font-semibold" style={{ color: 'var(--modal-text, #fff)' }}>
              Name Conflict
            </h3>
          </div>
          <button
            onClick={onCancel}
            className="p-1 rounded-full text-stone-400 hover:text-stone-200 hover:bg-stone-700/40 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content & Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-stone-400 leading-relaxed">
            An item named{' '}
            <span className="font-semibold text-stone-200">&quot;{itemName}&quot;</span> already
            exists in <span className="font-semibold text-stone-200">&quot;{targetName}&quot;</span>
            . Please enter a new name to complete the move:
          </p>

          <div className="space-y-1.5">
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                if (error) setError('')
              }}
              className={`w-full px-3.5 py-2 rounded-xl text-sm border focus:outline-none focus:ring-2 ${
                error
                  ? 'border-rose-500 focus:ring-rose-500/40'
                  : 'border-stone-700 focus:ring-blue-500/40'
              }`}
              style={{
                background: 'var(--modal-surface, var(--surface-2, #252525))',
                color: 'var(--modal-text, #fff)'
              }}
              autoFocus
            />
            {error && <p className="text-xs text-rose-500 font-medium">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl text-xs font-medium text-stone-400 hover:text-stone-200 hover:bg-stone-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/20 transition-all"
            >
              Rename & Move
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
NameConflictModal.propTypes = {
  conflict: PropTypes.object,
  onConfirm: PropTypes.func,
  onCancel: PropTypes.func
}

/* ─── Inline Creation Input ────────────────────────────────────── */
const CreationInput = ({ type, onSubmit, onCancel, initialValue = '' }) => {
  const [value, setValue] = useState(initialValue)
  const inputRef = useRef(null)

  React.useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus()
      if (initialValue) inputRef.current.select()
    }
  }, [initialValue])

  const handleKeyDown = (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') {
      onSubmit(value || 'Untitled')
    } else if (e.key === 'Escape') {
      onCancel()
    }
  }

  const iconMap = {
    folder: <Folder size={13} className="text-stone-400 dark:text-stone-500" />,
    note: <StickyNote size={13} className="text-violet-400 dark:text-violet-500" />,
    file: <FileText size={13} className="text-stone-400 dark:text-stone-500" />
  }

  const placeholderMap = {
    folder: 'Folder name…',
    note: 'Note name…',
    file: 'File name…'
  }

  return (
    <div className="flex items-center gap-2 py-[3px]" onClick={(e) => e.stopPropagation()}>
      <span className="flex-shrink-0 flex items-center justify-center w-[18px] h-[18px]">
        {iconMap[type] || iconMap.file}
      </span>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => onSubmit(value || initialValue || 'Untitled')}
        className="
          flex-1 min-w-0
          border rounded-md px-2 py-1
          text-[13px] leading-tight
          outline-none
          transition-colors duration-150
          focus:ring-1 focus:ring-blue-400/40 dark:focus:ring-blue-500/30
        "
        style={{
          background: 'var(--color-notion-bg)',
          color: 'var(--color-notion-text)',
          borderColor: 'var(--color-notion-border)'
        }}
        placeholder={placeholderMap[type] || 'Name…'}
      />
    </div>
  )
}
CreationInput.propTypes = {
  initialValue: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.object]),
  onCancel: PropTypes.func,
  onSubmit: PropTypes.func,
  type: PropTypes.string
}

/* ─── Hover action button ──────────────────────────────────────── */
const ActionButton = ({
  onClick,
  onMouseDown,
  tooltip,
  icon: Icon,
  size = 12,
  colorClass = ''
}) => (
  <Tooltip content={tooltip} side="top">
    <button
      onClick={onClick}
      onMouseDown={onMouseDown}
      className={`
        p-[3px] rounded-md cursor-pointer
        transition-all duration-150
        text-stone-300 dark:text-stone-600
        hover:text-stone-500 dark:hover:text-stone-400
        hover:bg-stone-100 dark:hover:bg-stone-800
        ${colorClass}
      `}
    >
      <Icon size={size} strokeWidth={2} />
    </button>
  </Tooltip>
)
ActionButton.propTypes = {
  colorClass: PropTypes.string,
  icon: PropTypes.elementType,
  onClick: PropTypes.func,
  onMouseDown: PropTypes.func,
  size: PropTypes.number,
  tooltip: PropTypes.string
}

/* ─── File Item (presentation only) ────────────────────────────── */
const FileItemContent = React.memo(
  ({
    item,
    isSelected,
    isOpen,
    hasChildren,
    onToggle,
    onClick,
    onAddNote,
    onAddFile,
    onAddFolder,
    style,
    className
  }) => {
    const Icon = ICON_MAP[item.icon] || Folder
    const isFile = item.type === 'file'
    const isNote = item.type === 'note'
    const isFolder = item.type === 'folder'
    const canHaveChildren = !isNote

    const wordCount = useStore(
      useCallback((state) => state.fileWordCounts?.[item.id] || 0, [item.id])
    )
    const sessionWords = useStore(
      useCallback((state) => state.fileSessionWords?.[item.id] || 0, [item.id])
    )

    const handleToggleClick = (e) => {
      e.stopPropagation()
      onToggle && onToggle(item.id)
    }

    const handleClick = (e) => {
      e.stopPropagation()
      onClick && onClick(item.id)
    }

    /* Priority-aware icon color for notes */
    const getIconColor = () => {
      if (isNote) {
        const pColors = getNotePriorityColors(item.priority)
        return pColors.icon
      }
      if (isFile) return 'text-stone-400 dark:text-stone-500'
      if (isFolder && isOpen) return 'text-amber-400 dark:text-amber-500'
      return 'text-stone-400 dark:text-stone-500'
    }

    const iconColor = getIconColor()

    /* Priority dot for notes */
    const notePriorityDot = isNote ? getNotePriorityColors(item.priority) : null

    return (
      <div
        onClick={handleClick}
        onDoubleClick={handleToggleClick}
        style={style}
        className={`
          relative flex items-center
          py-[5px] pr-2 mx-1.5 my-[1px]
          cursor-pointer text-[13px]
          transition-all duration-150 ease-out
          rounded-md group/item select-none
          ${
            isSelected
              ? 'bg-blue-50/80 dark:bg-blue-900/20 font-medium'
              : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
          }
          ${className || ''}
        `}
      >
        {/* Selection indicator */}
        {isSelected && (
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-[60%] rounded-r-full bg-blue-500 dark:bg-blue-400" />
        )}

        {/* Chevron */}
        <span
          className="
            mr-1 flex-shrink-0 w-[18px] h-[18px]
            flex items-center justify-center rounded
            cursor-pointer
            text-stone-300 dark:text-stone-600
            hover:text-stone-500 dark:hover:text-stone-400
            hover:bg-stone-100 dark:hover:bg-stone-800
            transition-colors duration-100
          "
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleToggleClick}
        >
          {canHaveChildren && (hasChildren || !isFile) && (
            <ChevronRight
              size={12}
              strokeWidth={2}
              className="transition-transform duration-150 ease-out"
              style={{ transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}
            />
          )}
        </span>

        {/* Icon with priority indicator */}
        <span className="relative mr-2 flex-shrink-0">
          <Icon
            size={14}
            strokeWidth={isSelected ? 2 : 1.5}
            className={`transition-colors duration-150 ${iconColor}`}
          />
          {/* Priority dot for notes */}
          {isNote && notePriorityDot && (
            <span
              className={`
                absolute -top-[2px] -right-[2px]
                w-[6px] h-[6px] rounded-full
                ${notePriorityDot.dot}
                ring-[1.5px]
                ring-[var(--color-notion-sidebar)]
                transition-colors duration-200
              `}
            />
          )}
        </span>

        {/* Name */}
        <span
          className="truncate flex-1"
          style={{
            color: isSelected ? 'var(--color-notion-text)' : 'var(--color-notion-text-dim)'
          }}
        >
          {item.name}
        </span>

        {/* Word count badge for files */}
        {isFile && (
          <span
            className={`
              text-[10px] font-mono mr-2 flex-shrink-0 transition-opacity duration-150 ml-auto
              ${isSelected ? 'opacity-85 font-medium' : 'opacity-40 group-hover/item:opacity-0'}
            `}
            style={{ color: 'var(--color-notion-text-dim)' }}
          >
            {wordCount > 0 ? wordCount.toLocaleString() : '0'}
            {sessionWords > 0 && (
              <span className="text-emerald-500 dark:text-emerald-400 font-semibold ml-1">
                +{sessionWords}
              </span>
            )}
          </span>
        )}

        {/* Note priority mini-label (visible on hover or selection) */}
        {isNote && item.priority && (
          <span
            className={`
              text-[9px] font-bold uppercase tracking-wider
              px-1.5 py-[1px] rounded-md mr-1
              transition-opacity duration-150
              ${isSelected ? 'opacity-60' : 'opacity-0 group-hover/item:opacity-40'}
              ${getNotePriorityColors(item.priority).icon}
            `}
          >
            {item.priority === 'critical' ? 'crit' : item.priority}
          </span>
        )}

        {/* Hover actions */}
        <div
          className="
          flex items-center gap-0.5
          opacity-0 group-hover/item:opacity-100
          transition-opacity duration-100
          ml-auto
        "
        >
          {isFolder && (
            <>
              <ActionButton
                onClick={(e) => {
                  e.stopPropagation()
                  onAddFolder?.(item.id)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                tooltip="New Folder"
                icon={FolderPlus}
                colorClass="hover:!text-amber-500 dark:hover:!text-amber-400 hover:!bg-amber-50 dark:hover:!bg-amber-900/30"
              />
              <ActionButton
                onClick={(e) => {
                  e.stopPropagation()
                  onAddFile?.(item.id)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                tooltip="New File"
                icon={FilePlus}
                colorClass="hover:!text-emerald-500 dark:hover:!text-emerald-400 hover:!bg-emerald-50 dark:hover:!bg-emerald-900/30"
              />
            </>
          )}

          {isFile && (
            <ActionButton
              onClick={(e) => {
                e.stopPropagation()
                onAddNote?.(item.id)
              }}
              onMouseDown={(e) => e.stopPropagation()}
              tooltip="Add Note"
              icon={StickyNote}
              colorClass="hover:!text-violet-500 dark:hover:!text-violet-400 hover:!bg-violet-50 dark:hover:!bg-violet-900/30"
            />
          )}
        </div>
      </div>
    )
  }
)
FileItemContent.displayName = 'FileItemContent'

FileItemContent.propTypes = {
  className: PropTypes.string,
  hasChildren: PropTypes.bool,
  isOpen: PropTypes.bool,
  isSelected: PropTypes.bool,
  item: PropTypes.object,
  onAddFile: PropTypes.func,
  onAddFolder: PropTypes.func,
  onAddNote: PropTypes.func,
  onClick: PropTypes.func,
  onToggle: PropTypes.func,
  style: PropTypes.object
}

/* ─── Connected Binder Item ────────────────────────────────────── */
const ConnectedBinderItem = ({
  id,
  level,
  openFolders,
  handleToggle,
  handleSelect,
  handleContextMenu,
  handleCreateClick,
  renamingId,
  renameItem,
  setRenamingId,
  moveItem,
  creationState,
  addItem,
  cancelCreation
}) => {
  const item = useStore(
    useShallow((state) => {
      const i = state.items[id]
      if (!i) return null
      return {
        id: i.id,
        name: i.name,
        type: i.type,
        parent: i.parent,
        children: i.children,
        icon: i.icon,
        priority: i.priority
      }
    })
  )

  const selectedItemId = useStore((state) => state.selectedItemId)

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: id,
    data: { type: item?.type, item }
  })

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: id,
    data: { type: item?.type, item },
    disabled: item?.type === 'note'
  })

  if (!item) return null

  const isSelected = selectedItemId === id
  const isOpen = openFolders[id]
  const hasChildren = item.children && item.children.length > 0
  const isRenaming = renamingId === id
  const isCreatingChild = creationState.parentId === id

  const setRef = (node) => {
    setNodeRef(node)
    setDropRef(node)
  }

  const style = {
    paddingLeft: `${level * 12 + 6}px`,
    opacity: isDragging ? 0.25 : 1,
    transition: isDragging ? 'opacity 200ms ease' : undefined
  }

  const onAddFolder = () => handleCreateClick(item.type === 'file' ? item.parent : id, 'folder')
  const onAddFile = () => handleCreateClick(item.type === 'file' ? item.parent : id, 'file')
  const onAddNote = () => handleCreateClick(id, 'note')

  return (
    <div ref={setRef}>
      {isRenaming ? (
        <div style={{ paddingLeft: `${level * 12 + 12}px` }} className="pr-3 py-[2px]">
          <CreationInput
            type={item.type}
            initialValue={item.name}
            onSubmit={(name) => renameItem(id, name)}
            onCancel={() => setRenamingId(null)}
          />
        </div>
      ) : (
        <div {...listeners} {...attributes} onContextMenu={(e) => handleContextMenu(e, id)}>
          <FileItemContent
            item={item}
            isSelected={isSelected}
            isOpen={isOpen}
            hasChildren={hasChildren}
            onToggle={handleToggle}
            onClick={handleSelect}
            onAddNote={onAddNote}
            onAddFile={onAddFile}
            onAddFolder={onAddFolder}
            style={style}
            className={
              isOver
                ? '!bg-blue-50 dark:!bg-blue-900/30 ring-1 ring-inset ring-blue-400/40 dark:ring-blue-500/30'
                : ''
            }
          />
        </div>
      )}

      <div>
        {isCreatingChild && (
          <div style={{ paddingLeft: `${(level + 1) * 12 + 12}px` }} className="pr-3 py-[2px]">
            <CreationInput
              type={creationState.type}
              onSubmit={(name) => addItem(id, creationState.type, name)}
              onCancel={cancelCreation}
            />
          </div>
        )}
        {isOpen &&
          item.children &&
          item.children.map((childId) => (
            <ConnectedBinderItem
              key={childId}
              id={childId}
              level={level + 1}
              openFolders={openFolders}
              handleToggle={handleToggle}
              handleSelect={handleSelect}
              handleContextMenu={handleContextMenu}
              handleCreateClick={handleCreateClick}
              renamingId={renamingId}
              renameItem={renameItem}
              setRenamingId={setRenamingId}
              moveItem={moveItem}
              creationState={creationState}
              addItem={addItem}
              cancelCreation={cancelCreation}
            />
          ))}
      </div>
    </div>
  )
}
ConnectedBinderItem.propTypes = {
  addItem: PropTypes.func,
  cancelCreation: PropTypes.func,
  creationState: PropTypes.object,
  handleContextMenu: PropTypes.func,
  handleCreateClick: PropTypes.func,
  handleSelect: PropTypes.func,
  handleToggle: PropTypes.func,
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  level: PropTypes.number,
  moveItem: PropTypes.func,
  openFolders: PropTypes.object,
  renameItem: PropTypes.func,
  renamingId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  setRenamingId: PropTypes.func
}

/* ─── Project Root Section ─────────────────────────────────────── */
const ConnectedProjectRoot = ({
  id,
  openFolders,
  handleToggle,
  handleCreateClick,
  creationState,
  addItem,
  cancelCreation,
  ...recurseProps
}) => {
  const item = useStore(
    useShallow((state) => {
      const i = state.items[id]
      if (!i) return null
      return { id: i.id, name: i.name, type: i.type, children: i.children, icon: i.icon }
    })
  )

  const { setNodeRef, isOver } = useDroppable({
    id: id,
    data: { type: item?.type, item }
  })

  if (!item) return null

  const isOpen = openFolders[id] ?? true
  const Icon = ICON_MAP[item.icon] || FolderOpen
  const isCreatingChild = creationState.parentId === id

  return (
    <div ref={setNodeRef} className="select-none">
      {/* Section header */}
      <div
        onClick={() => handleToggle(id)}
        className={`
          flex items-center py-[7px] px-3 mx-1.5 my-[1px]
          cursor-pointer rounded-md
          transition-all duration-150
          group/root
          ${
            isOver
              ? 'bg-blue-50 dark:bg-blue-900/30 ring-1 ring-inset ring-blue-400/40'
              : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
          }
        `}
      >
        <ChevronRight
          size={12}
          strokeWidth={2}
          className="
            mr-1.5 flex-shrink-0
            text-stone-300 dark:text-stone-600
            transition-transform duration-150 ease-out
          "
          style={{ transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}
        />

        <Icon
          size={14}
          strokeWidth={1.5}
          className="mr-2 flex-shrink-0 text-stone-400 dark:text-stone-500"
        />

        <span
          className="
            truncate flex-1
            text-[11px] font-semibold uppercase tracking-[0.06em]
          "
          style={{ color: 'var(--color-notion-text-dim)' }}
        >
          {item.name}
        </span>

        <div
          className="
          flex items-center gap-0.5
          opacity-0 group-hover/root:opacity-100
          transition-opacity duration-100
          ml-auto
        "
        >
          <ActionButton
            onClick={(e) => {
              e.stopPropagation()
              handleCreateClick(id, 'folder')
            }}
            tooltip="New Folder"
            icon={FolderPlus}
            size={13}
            colorClass="hover:!text-amber-500 dark:hover:!text-amber-400 hover:!bg-amber-50 dark:hover:!bg-amber-900/30"
          />
          <ActionButton
            onClick={(e) => {
              e.stopPropagation()
              handleCreateClick(id, 'file')
            }}
            tooltip="New File"
            icon={FilePlus}
            size={13}
            colorClass="hover:!text-emerald-500 dark:hover:!text-emerald-400 hover:!bg-emerald-50 dark:hover:!bg-emerald-900/30"
          />
        </div>
      </div>

      {/* Children */}
      <div
        className="overflow-hidden transition-all duration-200 ease-out"
        style={{
          maxHeight: isOpen ? '9999px' : '0px',
          opacity: isOpen ? 1 : 0
        }}
      >
        {isCreatingChild && (
          <div className="py-[2px] px-3 ml-3">
            <CreationInput
              type={creationState.type}
              onSubmit={(name) => addItem(id, creationState.type, name)}
              onCancel={cancelCreation}
            />
          </div>
        )}
        {item.children &&
          item.children.map((childId) => (
            <ConnectedBinderItem
              key={childId}
              id={childId}
              level={0}
              openFolders={openFolders}
              handleToggle={handleToggle}
              handleCreateClick={handleCreateClick}
              creationState={creationState}
              addItem={addItem}
              cancelCreation={cancelCreation}
              {...recurseProps}
            />
          ))}
      </div>
    </div>
  )
}
ConnectedProjectRoot.propTypes = {
  addItem: PropTypes.func,
  cancelCreation: PropTypes.func,
  creationState: PropTypes.object,
  handleCreateClick: PropTypes.func,
  handleToggle: PropTypes.func,
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  openFolders: PropTypes.object
}

/* ─── Drag Preview ─────────────────────────────────────────────── */
const DragPreview = ({ id }) => {
  const item = useStore((state) => state.items[id])
  if (!item) return null
  const Icon = ICON_MAP[item.icon] || FileText
  const isNote = item.type === 'note'

  /* Use priority color in drag preview for notes */
  const iconColorClass = isNote ? getNotePriorityColors(item.priority).dragIcon : 'text-stone-400'

  const noteDot = isNote ? getNotePriorityColors(item.priority) : null

  return (
    <div
      className="
        inline-flex items-center gap-2
        px-2.5 py-1.5
        rounded-lg
        text-[12px] font-medium
        shadow-xl shadow-black/10 dark:shadow-black/30
        border
        pointer-events-none
        origin-left scale-[0.92]
        translate-x-4
      "
      style={{
        background: 'var(--color-notion-bg)',
        color: 'var(--color-notion-text)',
        borderColor: 'var(--color-notion-border)'
      }}
    >
      <span className="relative flex-shrink-0">
        <Icon size={13} strokeWidth={2} className={iconColorClass} />
        {isNote && noteDot && (
          <span
            className={`
              absolute -top-[2px] -right-[2px]
              w-[5px] h-[5px] rounded-full
              ${noteDot.dot}
              ring-[1.5px] ring-white dark:ring-stone-800
            `}
          />
        )}
      </span>
      <span className="truncate max-w-[140px]">{item.name}</span>

      {/* Priority badge in drag preview */}
      {isNote && item.priority && (
        <span
          className={`
            text-[8px] font-bold uppercase tracking-wider
            px-1 py-[1px] rounded
            ${getNotePriorityColors(item.priority).bg}
            ${getNotePriorityColors(item.priority).icon}
          `}
        >
          {item.priority === 'critical' ? 'crit' : item.priority}
        </span>
      )}
    </div>
  )
}
DragPreview.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number])
}

/* ─── Binder Footer ────────────────────────────────────────────── */
const BinderFooter = React.memo(() => {
  const sessionDeletedWords = useStore((state) => state.sessionDeletedWords)
  const syncStatus = useStore((state) => state.syncStatus)
  const syncDetails = useStore((state) => state.syncDetails)
  const isAuth = useStore((state) => state.isAuth)
  const selectedItemId = useStore((state) => state.selectedItemId)
  const items = useStore((state) => state.items || {})
  const activeTabId = useStore((state) => state.activeTabId)
  const fileWordCounts = useStore((state) => state.fileWordCounts || {})
  const fileSessionWords = useStore((state) => state.fileSessionWords || {})

  const selectedItem = items[selectedItemId]
  const isSelectedFile = selectedItem?.type === 'file'
  const targetFileId = isSelectedFile ? selectedItemId : activeTabId
  const targetFile = items[targetFileId]
  const displayWords = targetFileId ? fileWordCounts[targetFileId] || 0 : 0
  const displaySessionWords = targetFileId ? fileSessionWords[targetFileId] || 0 : 0

  const [isOnline, setIsOnline] = useState(navigator.onLine)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return (
    <div
      className="shrink-0 px-4 py-3 border-t overflow-hidden"
      style={{
        background: 'var(--color-notion-sidebar)',
        borderTopColor: 'var(--color-notion-border)'
      }}
    >
      {/* Word Counts */}
      <div className="flex flex-col gap-0.5 mb-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500 truncate max-w-[70%]">
            {targetFile ? `Words (${targetFile.name})` : 'Total Words'}
          </span>
          <span
            className="text-[13px] font-mono font-medium"
            style={{ color: 'var(--color-notion-text)' }}
          >
            {displayWords.toLocaleString()}
          </span>
        </div>
        {displaySessionWords > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500/80">
              Session
            </span>
            <span className="text-[12px] font-mono font-medium text-emerald-600 dark:text-emerald-500">
              +{displaySessionWords.toLocaleString()}
            </span>
          </div>
        )}
        {sessionDeletedWords > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500/80 dark:text-rose-400/80">
              Deleted
            </span>
            <span className="text-[12px] font-mono font-medium text-rose-600 dark:text-rose-400">
              -{sessionDeletedWords.toLocaleString()}
            </span>
          </div>
        )}
      </div>

      {/* Sync Status */}
      <div
        className="flex items-center justify-between pt-2.5 border-t border-stone-100 dark:border-stone-800/50"
        title={
          syncDetails?.message ||
          (syncDetails?.lastSuccessAt
            ? `Last cloud backup: ${new Date(syncDetails.lastSuccessAt).toLocaleString()}`
            : 'No successful cloud backup recorded')
        }
      >
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <>
              <CloudOff size={12} className="text-rose-500" />
              <span className="text-[11px] font-medium text-rose-500">Offline</span>
            </>
          ) : isAuth ? (
            <>
              {syncStatus === 'syncing' && (
                <RefreshCw size={12} className="animate-spin text-blue-500" />
              )}
              {syncStatus === 'success' && <Check size={12} className="text-emerald-500" />}
              {syncStatus === 'error' && <AlertCircle size={12} className="text-rose-500" />}
              {syncStatus === 'idle' && <Check size={12} className="text-stone-400 opacity-50" />}
              {syncStatus === 'pending' && <CloudOff size={12} className="text-amber-500" />}
              <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                {syncStatus === 'syncing'
                  ? 'Syncing...'
                  : syncStatus === 'success'
                    ? 'Synced'
                    : syncStatus === 'error'
                      ? 'Backup failed · changes pending'
                      : syncStatus === 'pending'
                        ? 'Backup pending'
                        : 'Local save'}
              </span>
            </>
          ) : (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700" />
              <span className="text-[11px] font-medium text-stone-400 dark:text-stone-600">
                Local Only
              </span>
            </>
          )}
        </div>

        {/* Development Database Explorer Trigger */}
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('toggle-db-explorer'))}
          title="Open Database Explorer (Ctrl+Alt+D)"
          className="p-1 rounded text-stone-400 hover:text-[var(--accent)] hover:bg-[var(--surface-3)] transition-all cursor-pointer flex items-center justify-center"
        >
          <Database size={11} />
        </button>
      </div>
    </div>
  )
})
BinderFooter.displayName = 'BinderFooter'

/* ─── Binder Sidebar ───────────────────────────────────────────── */
const Binder = () => {
  const isBinderOpen = useStore((state) => state.isBinderOpen)
  const toggleBinder = useStore((state) => state.toggleBinder)
  const binderWidth = useStore((state) => state.binderWidth)
  const setBinderWidth = useStore((state) => state.setBinderWidth)
  const windowWidth = useStore((state) => state.windowWidth)

  const openTab = useStore((state) => state.openTab)
  const openCreateModal = useStore((state) => state.openCreateModal)
  const creationState = useStore((state) => state.creationState)
  const setCreationState = useStore((state) => state.setCreationState)
  const addItem = useStore((state) => state.addItem)
  const cancelCreation = useStore((state) => state.cancelCreation)
  const renamingId = useStore((state) => state.renamingId)
  const renameItem = useStore((state) => state.renameItem)
  const setRenamingId = useStore((state) => state.setRenamingId)
  const moveItem = useStore((state) => state.moveItem)
  const addOpenNote = useStore((state) => state.addOpenNote)
  const selectItem = useStore((state) => state.selectItem)
  const loadItemsFromManifest = useStore((state) => state.loadItemsFromManifest)
  const setItemToDelete = useStore((state) => state.setItemToDelete)
  const selectedItemId = useStore((state) => state.selectedItemId)
  const activeTabId = useStore((state) => state.activeTabId)
  const isChatActive = activeTabId === 'ai-chat'

  const hasRoot = useStore((state) => !!state.items['root'])

  const items = useStore((state) => state.items)
  const setFileWordCounts = useStore((state) => state.setFileWordCounts)

  const fileIds = useMemo(() => {
    return Object.values(items)
      .filter((item) => item?.type === 'file')
      .map((item) => item.id)
  }, [items])

  useEffect(() => {
    if (window.api?.file?.getStats && fileIds.length > 0) {
      window.api.file
        .getStats(fileIds)
        .then((result) => {
          const stats = Array.isArray(result) ? result : result?.stats || []
          if (Array.isArray(stats)) {
            const counts = {}
            stats.forEach((s) => {
              counts[s.id] = s.wordCount || 0
            })
            setFileWordCounts(counts)
          }
        })
        .catch((err) => console.error('[Binder] Error fetching stats:', err))
    }
  }, [fileIds, setFileWordCounts])

  const itemsRef = useRef({})
  React.useEffect(() => {
    const unsub = useStore.subscribe((state) => {
      itemsRef.current = state.items
    })
    return unsub
  }, [])

  const [isResizing, setIsResizing] = useState(false)

  const openFolders = useStore((state) => state.expandedFolders || { root: true })
  const toggleFolder = useStore((state) => state.toggleFolder)

  const [contextMenu, setContextMenu] = useState(null)
  const [activeDragId, setActiveDragId] = useState(null)
  const [conflictState, setConflictState] = useState(null)

  const sidebarRef = useRef(null)
  const isCompactView = windowWidth < 900

  React.useEffect(() => {
    const handleProjectUpdate = (event, tree) => {
      loadItemsFromManifest({ tree })
    }
    if (window.electron && window.electron.ipcRenderer) {
      const removeListener = window.electron.ipcRenderer.on('project:updated', handleProjectUpdate)
      return () => {
        if (removeListener) removeListener()
      }
    }
  }, [loadItemsFromManifest])

  React.useEffect(() => {
    const unsub = useStore.subscribe((state, prevState) => {
      const activeId = state.activeTabId
      const prevActiveId = prevState ? prevState.activeTabId : null
      if (!activeId || activeId === prevActiveId) return
      const items = state.items
      let currentId = activeId
      let depth = 0
      while (currentId && items[currentId] && depth < 100) {
        const parentId = Object.keys(items).find(
          (key) => items[key].children && items[key].children.includes(currentId)
        )
        if (parentId) {
          if (!state.expandedFolders[parentId]) {
            state.toggleFolder(parentId)
          }
          currentId = parentId
        } else {
          break
        }
        depth++
      }
    })
    return unsub
  }, [])

  const { setNodeRef: setRootRef, isOver: isRootOver } = useDroppable({
    id: 'root',
    data: { type: 'folder', id: 'root' }
  })
  const { setNodeRef: setHeaderRef, isOver: isHeaderOver } = useDroppable({
    id: 'root-header',
    data: { type: 'folder', id: 'root' }
  })

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  )

  const handleToggle = useCallback(
    (id) => {
      toggleFolder(id)
    },
    [toggleFolder]
  )

  const handleCreateClick = useCallback(
    (parentId, type) => {
      const state = useStore.getState()
      if (!state.expandedFolders[parentId]) {
        state.toggleFolder(parentId)
      }
      if (type === 'file' || type === 'note') {
        setCreationState(parentId, type)
      } else {
        openCreateModal(parentId)
      }
    },
    [setCreationState, openCreateModal]
  )

  const handleSelect = useCallback(
    (id) => {
      const items = itemsRef.current
      const item = items[id]
      if (item?.type === 'note') {
        const parentId = Object.keys(items).find((key) => items[key]?.children?.includes(id))
        const parent = items[parentId]
        if (parent && parent.type === 'file') {
          openTab(parentId)
        }
        addOpenNote(id)
        selectItem(id)
        if (isChatActive && isBinderOpen) toggleBinder()
      } else if (item?.type === 'file') {
        openTab(id)
        if (isChatActive && isBinderOpen) toggleBinder()
      } else {
        selectItem(id)
      }
    },
    [addOpenNote, openTab, selectItem, isChatActive, isBinderOpen, toggleBinder]
  )

  const handleContextMenu = (e, itemId) => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({ x: e.clientX, y: e.clientY, itemId })
  }
  const closeContextMenu = () => setContextMenu(null)

  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isBinderOpen) return
      const tag = document.activeElement?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return
      if (renamingId || creationState.parentId) return
      if (!selectedItemId || selectedItemId === 'root') return
      if (e.key === 'Delete') {
        e.preventDefault()
        setItemToDelete(selectedItemId)
      } else if (e.key === 'F2') {
        e.preventDefault()
        setRenamingId(selectedItemId)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    isBinderOpen,
    selectedItemId,
    renamingId,
    creationState.parentId,
    setItemToDelete,
    setRenamingId
  ])

  const handleDragStart = (event) => {
    setActiveDragId(event.active.id)
  }

  const handleDragEnd = (event) => {
    const { active, over } = event
    setActiveDragId(null)
    if (!over || active.id === over.id) return
    const items = itemsRef.current
    const draggedItem = items[active.id]
    const targetId = over.id === 'root' || over.id === 'root-header' ? 'root' : over.id
    const targetItem = items[targetId]
    if (!draggedItem || !targetItem) return
    if (targetItem.type === 'file' && draggedItem.type !== 'note') return
    if (targetItem.type === 'note') return
    if (draggedItem.type === 'note' && targetItem.type !== 'file') return

    // Check if dragged item name collides with an existing child in the target folder
    const targetChildren = targetItem.children || []
    const draggedName = (draggedItem.name || '').trim().toLowerCase()
    const hasCollision = targetChildren.some((childId) => {
      if (childId === active.id) return false
      const child = items[childId]
      return child && child.name && child.name.trim().toLowerCase() === draggedName
    })

    if (hasCollision) {
      // Find a non-colliding suggested name
      let counter = 1
      let suggestedName = `${draggedItem.name} (${counter})`
      while (
        targetChildren.some((childId) => {
          if (childId === active.id) return false
          const child = items[childId]
          return (
            child && child.name && child.name.trim().toLowerCase() === suggestedName.toLowerCase()
          )
        })
      ) {
        counter++
        suggestedName = `${draggedItem.name} (${counter})`
      }

      setConflictState({
        draggedItem,
        targetId,
        targetItem,
        items,
        suggestedName
      })
      return
    }

    moveItem(active.id, targetId)
    if (['folder', 'file', 'project-root'].includes(targetItem.type)) {
      const state = useStore.getState()
      if (!state.expandedFolders[targetId]) {
        state.setFolderExpanded(targetId, true)
      }
    }
  }

  const handleConflictResolve = async (newName) => {
    if (!conflictState) return
    const { draggedItem, targetId } = conflictState
    setConflictState(null)

    // Rename first, then move
    const renameRes = await renameItem(draggedItem.id, newName)
    if (renameRes && !renameRes.success) return

    await moveItem(draggedItem.id, targetId)
    const state = useStore.getState()
    if (!state.expandedFolders[targetId]) {
      state.setFolderExpanded(targetId, true)
    }
  }

  const handleConflictCancel = () => {
    setConflictState(null)
  }

  const startResizing = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])
  const stopResizing = useCallback(() => {
    setIsResizing(false)
  }, [])
  const resize = useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        const newWidth = e.clientX - sidebarRef.current.getBoundingClientRect().left
        if (newWidth >= 180 && newWidth <= 400) setBinderWidth(newWidth)
      }
    },
    [isResizing, setBinderWidth]
  )

  React.useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize)
      window.addEventListener('mouseup', stopResizing)
    }
    return () => {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
  }, [isResizing, resize, stopResizing])

  const isSplitView = useStore((state) => state.isSplitView)
  const isOverlayMode = isCompactView || !isBinderOpen || isSplitView

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={rectIntersection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      {contextMenu && (
        <FileContextMenu
          position={contextMenu}
          itemId={contextMenu.itemId}
          onClose={closeContextMenu}
        />
      )}

      {/* ── Toggle (closed state) ── */}
      {!isBinderOpen && (
        <button
          onClick={toggleBinder}
          className={`
            fixed left-0 top-1/2 -translate-y-1/2 z-50
            flex items-center gap-1
            pr-2 pl-1.5 py-2.5
            rounded-r-lg
            border border-l-0
            shadow-sm
            hover:pr-3 hover:shadow-md
            transition-all duration-200 ease-out
          `}
          style={{
            background: 'var(--color-notion-bg)',
            borderColor: 'var(--color-notion-border)',
            color: 'var(--color-notion-text-dim)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--color-notion-text)'
            e.currentTarget.style.background = 'var(--color-notion-hover)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--color-notion-text-dim)'
            e.currentTarget.style.background = 'var(--color-notion-bg)'
          }}
          aria-label="Open Binder"
        >
          <PanelLeft size={15} />
        </button>
      )}

      {/* ── Overlay backdrop ── */}
      {isBinderOpen && ((isOverlayMode && isCompactView) || isChatActive) && (
        <div
          onClick={toggleBinder}
          className="fixed inset-0 z-40 bg-black/20 dark:bg-black/40 backdrop-blur-[2px] transition-opacity duration-300"
        />
      )}

      {/* ── Sidebar ── */}
      <aside
        ref={sidebarRef}
        style={{
          width: isBinderOpen ? (isCompactView ? 280 : binderWidth) : 0,
          ...(isOverlayMode || isChatActive
            ? { position: 'fixed', zIndex: 50, top: '32px', height: 'calc(100vh - 32px)', left: 0 }
            : {}),
          background: 'var(--color-notion-sidebar)',
          borderRightColor: 'var(--color-notion-border)'
        }}
        className={`
          flex-shrink-0 flex flex-col relative border-r
          transition-all duration-300 ease-[cubic-bezier(0.25,0.46,0.45,0.94)]
          ${!isBinderOpen ? 'opacity-0 overflow-hidden' : ''}
          ${isOverlayMode || isChatActive ? 'shadow-2xl' : ''}
          select-none
        `}
      >
        {/* ── Resize handle ── */}
        {!isCompactView && (
          <div
            onMouseDown={startResizing}
            className={`
              absolute top-0 right-0 w-[5px] h-full cursor-col-resize z-10
              flex items-center justify-center
              group/resize transition-colors duration-150
              ${isResizing ? 'bg-blue-500/40' : 'hover:bg-blue-500/20'}
            `}
            role="separator"
            aria-orientation="vertical"
          >
            <div
              className={`
                w-[3px] h-8 rounded-full transition-all duration-200
                ${
                  isResizing
                    ? 'bg-blue-500/60 scale-y-100'
                    : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'
                }
              `}
            />
          </div>
        )}

        {/* ── Header ── */}
        <div
          ref={setHeaderRef}
          className={`
            shrink-0
            flex items-center justify-between
            px-4 pt-5 pb-3
            transition-colors duration-150
            ${isHeaderOver ? 'bg-blue-50/50 dark:bg-blue-900/20' : ''}
          `}
          style={{ borderBottom: '1px solid var(--color-notion-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="
              w-6 h-6 rounded-md flex items-center justify-center
              bg-stone-100 dark:bg-stone-800
            "
            >
              <FolderOpen size={13} className="text-stone-500 dark:text-stone-400" />
            </div>
            <h2
              className="text-[13px] font-semibold leading-tight"
              style={{
                color: isHeaderOver
                  ? 'var(--color-notion-accent, #3b82f6)'
                  : 'var(--color-notion-text)'
              }}
            >
              {isHeaderOver ? 'Drop to root' : 'Binder'}
            </h2>
          </div>

          <div className="flex items-center gap-0.5">
            <ActionButton
              onClick={() => handleCreateClick('root', 'file')}
              tooltip="New File"
              icon={FilePlus}
              size={14}
              colorClass="hover:!text-emerald-500 dark:hover:!text-emerald-400 hover:!bg-emerald-50 dark:hover:!bg-emerald-900/30"
            />
            <ActionButton
              onClick={() => handleCreateClick('root', 'folder')}
              tooltip="New Folder"
              icon={FolderPlus}
              size={14}
              colorClass="hover:!text-amber-500 dark:hover:!text-amber-400 hover:!bg-amber-50 dark:hover:!bg-amber-900/30"
            />
            <ActionButton
              onClick={() => openTab('ai-story-bible')}
              tooltip="Open Story Bible"
              icon={Book}
              size={14}
              colorClass="hover:!text-indigo-500 dark:hover:!text-indigo-400 hover:!bg-indigo-50 dark:hover:!bg-indigo-900/30"
            />

            <div className="w-px h-3.5 mx-1" style={{ background: 'var(--color-notion-border)' }} />

            <button
              onClick={toggleBinder}
              className="
                p-1.5 rounded-md cursor-pointer
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
              aria-label="Close Binder"
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
        </div>

        {/* ── Tree content ── */}
        <div
          ref={setRootRef}
          className={`
            flex-1 overflow-y-auto overflow-x-hidden
            py-2
            transition-colors duration-150 relative
          `}
          style={{
            scrollbarWidth: 'thin',
            scrollbarColor:
              'color-mix(in srgb, var(--color-notion-text-dim) 15%, transparent) transparent'
          }}
        >
          {isRootOver && (
            <div
              className="
              absolute inset-x-2 inset-y-1
              pointer-events-none
              border-2 border-dashed rounded-lg
              border-blue-300/40 dark:border-blue-500/25
              bg-blue-50/20 dark:bg-blue-900/10
              z-0
            "
            />
          )}

          <div className="relative z-10 min-h-[50px] pb-8">
            {hasRoot ? (
              <ConnectedProjectRoot
                id="root"
                openFolders={openFolders}
                handleToggle={handleToggle}
                handleCreateClick={handleCreateClick}
                creationState={creationState}
                addItem={addItem}
                cancelCreation={cancelCreation}
                handleSelect={handleSelect}
                handleContextMenu={handleContextMenu}
                renamingId={renamingId}
                renameItem={renameItem}
                setRenamingId={setRenamingId}
                moveItem={moveItem}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full pt-16 pb-8 opacity-50">
                <div
                  className="
                  w-12 h-12 rounded-xl mb-3
                  flex items-center justify-center
                  bg-stone-100/80 dark:bg-stone-800/50
                  border border-stone-200/50 dark:border-stone-700/30
                "
                >
                  <FolderOpen
                    size={20}
                    strokeWidth={1.5}
                    className="text-stone-300 dark:text-stone-600"
                  />
                </div>
                <p
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--color-notion-text-dim)' }}
                >
                  No project loaded
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ── Binder Footer ── */}
        <BinderFooter />
      </aside>

      {/* ── Drag overlay ── */}
      <DragOverlay dropAnimation={null}>
        {activeDragId ? <DragPreview id={activeDragId} /> : null}
      </DragOverlay>

      {/* ── Drag & Drop Name Conflict Modal ── */}
      <NameConflictModal
        conflict={conflictState}
        onConfirm={handleConflictResolve}
        onCancel={handleConflictCancel}
      />
    </DndContext>
  )
}

export default Binder
