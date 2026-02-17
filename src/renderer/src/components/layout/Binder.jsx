import React, { useState, useCallback, useRef, useMemo } from 'react'
import {
  Users,
  MapPin,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeft,
  Folder,
  FileText,
  Book,
  Lightbulb,
  Box,
  Trash,
  Plus,
  FolderPlus,
  FilePlus,
  StickyNote,
  FolderOpen,
  FolderInput,
  NotebookPen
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
import CreateItemModal from '../ui/CreateItemModal'
import FileContextMenu from '../ui/FileContextMenu'
import Tooltip from '../ui/Tooltip'

// Icon mapping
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

  const getIcon = () => {
    if (type === 'folder') return <Folder size={14} className="opacity-50" />
    if (type === 'note') return <StickyNote size={14} className="opacity-50 text-purple-500" />
    return <FileText size={14} className="opacity-50" />
  }

  const getPlaceholder = () => {
    if (type === 'folder') return 'Folder Name'
    if (type === 'note') return 'Note Name'
    return 'File Name'
  }

  return (
    <div className="flex items-center gap-2 py-0.5" onClick={(e) => e.stopPropagation()}>
      {getIcon()}
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => onSubmit(value || initialValue || 'Untitled')}
        className="border rounded px-1 py-0 text-sm w-32 outline-none leading-none"
        style={{
          background: 'var(--color-notion-bg)',
          color: 'var(--color-notion-text)',
          borderColor: 'var(--color-notion-border)'
        }}
        placeholder={getPlaceholder()}
      />
    </div>
  )
}

// Pure presentation component for File Item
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

    const handleToggleClick = (e) => {
      e.stopPropagation()
      onToggle && onToggle(item.id)
    }

    const handleClick = (e) => {
      e.stopPropagation()
      onClick && onClick(item.id)
    }

    const handleAddFolder = (e) => {
      e.stopPropagation()
      onAddFolder && onAddFolder(item.id)
    }
    const handleAddFile = (e) => {
      e.stopPropagation()
      onAddFile && onAddFile(item.id)
    }
    const handleAddNote = (e) => {
      e.stopPropagation()
      onAddNote && onAddNote(item.id)
    }

    return (
      <div
        onClick={handleClick}
        onDoubleClick={handleToggleClick}
        style={{
          ...style,
          color: isSelected ? 'var(--color-notion-item-selected-text)' : undefined
        }}
        className={`
          flex items-center py-1.5 pr-2 my-0.5 cursor-pointer text-sm transition-all duration-150 rounded-r-lg group relative select-none
          ${isSelected
            ? 'bg-blue-50 dark:bg-blue-900/30 font-medium border-l-[3px] border-blue-500'
            : 'border-l-[3px] border-transparent text-[var(--color-notion-text-dim)] hover:bg-[var(--color-notion-hover)] hover:text-[var(--color-notion-text)]'
          }
          ${className || ''}
        `}
      >
        <span
          className="mr-2 flex-shrink-0 w-3 flex justify-center opacity-60 hover:opacity-100 cursor-pointer"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleToggleClick}
        >
          {canHaveChildren &&
            (hasChildren || !isFile) &&
            (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
        </span>

        <Icon
          size={14}
          className={`mr-2.5 flex-shrink-0 ${isSelected ? 'opacity-100' : 'opacity-60'}`}
        />
        <span className="truncate flex-1">{item.name}</span>

        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-all">
          {(isFolder || isFile) && (
            <>
              <Tooltip content="New Folder" side="top">
                <button
                  onClick={handleAddFolder}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 transition-all"
                >
                  <FolderPlus size={12} />
                </button>
              </Tooltip>
              <Tooltip content="New File" side="top">
                <button
                  onClick={handleAddFile}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-900/50 text-gray-400 hover:text-green-600 dark:hover:text-green-400 transition-all"
                >
                  <FilePlus size={12} />
                </button>
              </Tooltip>
            </>
          )}

          {(isFolder || isFile) && (
            <Tooltip content="Add Note" side="top">
              <button
                onClick={handleAddNote}
                onMouseDown={(e) => e.stopPropagation()}
                className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/50 text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-all"
              >
                <StickyNote size={12} />
              </button>
            </Tooltip>
          )}
        </div>
      </div>
    )
  }
)

// Connected Item Component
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
  // Use useShallow hook for V5 to prevent infinite loop.
  // Note: We need a stable selector function first.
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
        icon: i.icon
      }
    })
  )

  const selectedItemId = useStore((state) => state.selectedItemId)

  // If item doesn't exist (deleted), return null
  if (!item) return null

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: id,
    data: { type: item.type, item }
  })

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: id,
    data: { type: item.type, item },
    disabled: item.type === 'note'
  })

  const isSelected = selectedItemId === id
  const isOpen = openFolders[id]
  const hasChildren = item.children && item.children.length > 0
  const isFile = item.type === 'file'
  const isRenaming = renamingId === id
  const isCreatingChild = creationState.parentId === id

  const setRef = (node) => {
    setNodeRef(node)
    setDropRef(node)
  }

  const style = {
    paddingLeft: `${level * 16 + 20}px`,
    opacity: isDragging ? 0.3 : 1
  }

  // Actions wrapper
  const onAddFolder = () => handleCreateClick(item.type === 'file' ? item.parent : id, 'folder')
  const onAddFile = () => handleCreateClick(item.type === 'file' ? item.parent : id, 'file')
  const onAddNote = () => handleCreateClick(id, 'note') // Note always attaches to the item itself (for files) or child (for folders)

  return (
    <div ref={setRef}>
      {isRenaming ? (
        <div style={{ paddingLeft: `${level * 16 + 23}px` }} className="pr-4 py-1.5 my-0.5">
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
            className={isOver ? 'bg-blue-100 dark:bg-blue-900/50 ring-1 ring-blue-400 z-10' : ''}
          />
        </div>
      )}

      <div className="border-l border-gray-100 dark:border-neutral-800 ml-[23px]">
        {isCreatingChild && (
          <div style={{ paddingLeft: `${(level + 1) * 16}px` }} className="py-1">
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

// Root Item Wrapper
const ConnectedProjectRoot = ({
  id,
  openFolders,
  handleToggle,
  handleCreateClick,
  creationState,
  addItem,
  cancelCreation,
  // Pass specific props to recurse
  ...recurseProps
}) => {
  // Atomic select for root
  const item = useStore(
    useShallow((state) => {
      const i = state.items[id]
      if (!i) return null
      return { id: i.id, name: i.name, type: i.type, children: i.children, icon: i.icon }
    })
  )

  // If root doesn't exist, we probably shouldn't render, but better safe
  if (!item) return null

  const { setNodeRef, isOver } = useDroppable({
    id: id,
    data: { type: item.type, item }
  })

  const isOpen = openFolders[id] ?? true
  const Icon = ICON_MAP[item.icon] || FolderOpen
  const isCreatingChild = creationState.parentId === id

  return (
    <div ref={setNodeRef} className="select-none">
      <div
        onClick={() => handleToggle(id)}
        className={`flex items-center py-2 px-3 cursor-pointer text-sm font-medium transition-colors group ${isOver
          ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-900 dark:text-blue-100 ring-1 ring-blue-400 z-10'
          : 'hover:bg-[var(--color-notion-hover)]'
          }`}
        style={!isOver ? { color: 'var(--color-notion-text)' } : {}}
      >
        <span className="mr-2 flex-shrink-0 w-4 flex justify-center opacity-70">
          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>

        <Icon size={16} className="mr-2 flex-shrink-0" style={{ color: 'var(--color-notion-text-dim)' }} />
        <span className="truncate flex-1 uppercase tracking-wide text-xs">{item.name}</span>

        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-all">
          <Tooltip content="New Folder" side="top">
            <button
              onClick={(e) => {
                e.stopPropagation()
                handleCreateClick(id, 'folder')
              }}
              className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 transition-all"
            >
              <FolderPlus size={13} />
            </button>
          </Tooltip>
          <Tooltip content="New File" side="top">
            <button
              onClick={(e) => {
                e.stopPropagation()
                handleCreateClick(id, 'file')
              }}
              className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-900/50 text-gray-400 hover:text-green-600 dark:hover:text-green-400 transition-all"
            >
              <FilePlus size={13} />
            </button>
          </Tooltip>
          <Tooltip content="Add Note" side="top">
            <button
              onClick={(e) => {
                e.stopPropagation()
                handleCreateClick(id, 'note')
              }}
              className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/50 text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-all"
            >
              <StickyNote size={13} />
            </button>
          </Tooltip>
        </div>
      </div>

      {isOpen && (
        <div className="border-l border-gray-200 dark:border-neutral-700 ml-4">
          {isCreatingChild && (
            <div className="py-1 px-2">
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
      )}
    </div>
  )
}

const Binder = () => {
  // Select specific actions and global UI state
  // Do NOT select 'items' here to avoid full tree re-render on leaf content change
  const isBinderOpen = useStore((state) => state.isBinderOpen)
  const toggleBinder = useStore((state) => state.toggleBinder)
  const binderWidth = useStore((state) => state.binderWidth)
  const setBinderWidth = useStore((state) => state.setBinderWidth)
  const windowWidth = useStore((state) => state.windowWidth)

  // Actions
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

  // We only need ROOT item existence to start rendering
  const hasRoot = useStore((state) => !!state.items['root'])

  // Ref pattern for callbacks: Access current items without subscribing
  const itemsRef = useRef({})
  React.useEffect(() => {
    const unsub = useStore.subscribe((state) => {
      itemsRef.current = state.items
    })
    return unsub
  }, [])

  const [isResizing, setIsResizing] = useState(false)

  // USE STORE STATE
  const openFolders = useStore((state) => state.expandedFolders || { root: true })
  const toggleFolder = useStore((state) => state.toggleFolder)
  const setOpenFolders = (newState) => {
    // Compatibility shim if needed, but we should use toggleFolder
    // Since this is used in handleToggle just for ID
    // We'll update handlers
  }

  const [contextMenu, setContextMenu] = useState(null)
  const [activeDragId, setActiveDragId] = useState(null)

  const sidebarRef = useRef(null)
  const isCompactView = windowWidth < 900

  // External Updates Listener
  React.useEffect(() => {
    const handleProjectUpdate = (event, tree) => {
      // console.log('[Binder] External update received', tree)
      loadItemsFromManifest({ tree })
    }

    if (window.electron && window.electron.ipcRenderer) {
      const removeListener = window.electron.ipcRenderer.on('project:updated', handleProjectUpdate)
      return () => {
        if (removeListener) removeListener()
      }
    }
  }, [loadItemsFromManifest])

  // Auto-Expand Logic: Subscribe to activeTabId changes
  // Auto-Expand Logic: Subscribe to activeTabId changes
  React.useEffect(() => {
    // We subscribe to store changes directly since subscribeWithSelector middleware might not be present
    const unsub = useStore.subscribe((state, prevState) => {
      const activeId = state.activeTabId
      const prevActiveId = prevState ? prevState.activeTabId : null

      if (!activeId || activeId === prevActiveId) return

      const items = state.items

      // Find path to root
      let currentId = activeId
      const parentsToOpen = {}
      let hasChanges = false

      // Safety: max depth 100 to prevent infinite loops if tree corrupt
      let depth = 0
      while (currentId && items[currentId] && depth < 100) {
        // Find parent of currentId
        const parentId = Object.keys(items).find((key) =>
          items[key].children && items[key].children.includes(currentId)
        )

        if (parentId) {
          // Use ref to check current state without closure staleness
          if (!state.expandedFolders[parentId]) { // Use state.expandedFolders directly
            state.toggleFolder(parentId) // Directly toggle via store action
            hasChanges = true // Indicate a change occurred
          }
          currentId = parentId
        } else {
          break // Reached root or detached
        }
        depth++
      }
    })
    return unsub
  }, []) // Stable subscription 
  // Actually, standard ref pattern is better to avoid effect re-running.
  // But wait, accessing `openFolders` inside subscribe callback via closure 
  // might be stale if we don't include it. 
  // Better approach: use functional state update for `setOpenFolders` which doesn't need read access.
  // But we want to avoid calling setOpenFolders if already open.
  // Let's use a ref for openFolders too? Or just blindly update (React handles no-op state updates efficiently-ish).
  // Optimization: use a ref for openFolders so we can check inside the subscriber without re-subscribing.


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

  const handleToggle = useCallback((id) => {
    toggleFolder(id)
  }, [toggleFolder])

  const handleCreateClick = useCallback(
    (parentId, type) => {
      // Ensure folder is open when creating inside it
      // if (!openFolders[parentId]) toggleFolder(parentId) -> better: setExpanded
      // But toggleFolder is fine if we check first?
      // Use useStore.getState() to check? Or just assume we want it open.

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
      const items = itemsRef.current // Use ref to avoid dependency
      const item = items[id]
      if (item?.type === 'note') {
        addOpenNote(id)
        selectItem(id)
      } else if (item?.type === 'file') {
        openTab(id)
      } else {
        selectItem(id)
      }
    },
    [addOpenNote, openTab, selectItem]
  )

  const handleContextMenu = (e, itemId) => {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({ x: e.clientX, y: e.clientY, itemId })
  }
  const closeContextMenu = () => setContextMenu(null)

  // Keyboard shortcuts: Delete and F2 for selected binder items
  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isBinderOpen) return
      // Don't handle if user is typing in an input/textarea
      const tag = document.activeElement?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return
      // Don't handle if renaming or creating
      if (renamingId || creationState.parentId) return
      // Need a selected item that isn't root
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
  }, [isBinderOpen, selectedItemId, renamingId, creationState.parentId, setItemToDelete, setRenamingId])

  const handleDragStart = (event) => {
    setActiveDragId(event.active.id)
  }

  const handleDragEnd = (event) => {
    const { active, over } = event
    setActiveDragId(null)
    if (!over || active.id === over.id) return

    const items = itemsRef.current // Use ref
    const draggedItem = items[active.id]
    const targetId = over.id === 'root' || over.id === 'root-header' ? 'root' : over.id
    const targetItem = items[targetId]

    if (!draggedItem || !targetItem) return

    // Constraints
    if (targetItem.type === 'file' && draggedItem.type !== 'note') return
    if (targetItem.type === 'note') return

    moveItem(active.id, targetId)

    if (['folder', 'file', 'project-root'].includes(targetItem.type)) {
      const state = useStore.getState()
      // Open folder on drag hover drop
      if (!state.expandedFolders[targetId]) {
        state.setFolderExpanded(targetId, true)
      }
    }
  }

  // Resizing logic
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

  // Drag Image
  const DragPreview = ({ id }) => {
    const item = useStore((state) => state.items[id])
    if (!item) return null
    return (
      <div className="opacity-80 shadow-md rounded-md px-1.5 py-0.5 border border-blue-500/30 inline-flex items-center pointer-events-none transform scale-80 translate-x-6 origin-left" style={{ background: 'var(--color-notion-bg)', color: 'var(--color-notion-text)' }}>
        <FileItemContent
          item={item}
          isSelected={false}
          isOpen={false}
          className="bg-transparent border-0 p-0 text-[10px]"
        />
      </div>
    )
  }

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

      {!isBinderOpen && (
        <button
          onClick={toggleBinder}
          className="fixed left-0 top-1/2 -translate-y-1/2 z-50 border p-2.5 rounded-r-xl shadow-lg transition-all"
          style={{ background: 'var(--color-notion-sidebar)', borderColor: 'var(--color-notion-border)', color: 'var(--color-notion-text-dim)' }}
        >
          <PanelLeft size={20} />
        </button>
      )}

      <aside
        ref={sidebarRef}
        style={{
          width: isBinderOpen ? (isCompactView ? 280 : binderWidth) : 0,
          ...(isOverlayMode ? { position: 'fixed', zIndex: 40, height: '100vh' } : {}),
          background: 'var(--color-notion-sidebar)',
          borderColor: 'var(--color-notion-border)'
        }}
        className={`flex-shrink-0 flex flex-col relative border-r pt-8 pb-4 transition-all duration-300 ease-out select-none ${!isBinderOpen ? 'opacity-0 overflow-hidden px-0' : ''}`}
      >
        <div
          ref={setHeaderRef}
          className={`mb-4 px-3 py-2 transition-colors rounded-lg mx-2 ${isHeaderOver ? 'bg-blue-50 dark:bg-blue-900/40 ring-1 ring-blue-400' : ''}`}
        >
          <div className="flex items-center justify-between mb-3">
            <h2
              className={`text-xs font-bold tracking-widest uppercase ${isHeaderOver ? 'text-blue-600 dark:text-blue-400' : ''}`}
              style={!isHeaderOver ? { color: 'var(--color-notion-text-dim)' } : {}}
            >
              {isHeaderOver ? 'Move to Root' : 'Binder'}
            </h2>

            <Tooltip content="Collapse Sidebar" side="right">
              <button
                onClick={toggleBinder}
                className="p-1 rounded transition-colors hover:bg-[var(--color-notion-hover)]"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <PanelLeftClose size={16} />
              </button>
            </Tooltip>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            <Tooltip content="New File" side="bottom">
              <button
                onClick={() => handleCreateClick('root', 'file')}
                className="flex items-center gap-1.5 px-2 py-1.5 text-xs rounded transition-colors hover:bg-[var(--color-notion-hover)]"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <FilePlus size={14} />
              </button>
            </Tooltip>
            <Tooltip content="New Folder" side="bottom">
              <button
                onClick={() => handleCreateClick('root', 'folder')}
                className="flex items-center gap-1.5 px-2 py-1.5 text-xs rounded transition-colors hover:bg-[var(--color-notion-hover)]"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <FolderPlus size={14} />
              </button>
            </Tooltip>
            <Tooltip content="New Note" side="bottom">
              <button
                onClick={() => handleCreateClick('root', 'note')}
                className="flex items-center gap-1.5 px-2 py-1.5 text-xs rounded transition-colors hover:bg-[var(--color-notion-hover)]"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                <StickyNote size={14} />
              </button>
            </Tooltip>
          </div>
        </div>

        <div
          ref={setRootRef}
          className={`flex-1 overflow-y-auto custom-scrollbar transition-colors relative h-full ${isRootOver ? 'bg-blue-50/30 dark:bg-blue-900/20' : ''}`}
        >
          {isRootOver && (
            <div className="absolute inset-0 pointer-events-none border-2 border-dashed border-blue-400/30 rounded-lg m-2 z-0" />
          )}
          <div className="relative z-10 min-h-[50px] pb-8">
            {hasRoot && (
              <ConnectedProjectRoot
                id="root"
                openFolders={openFolders}
                handleToggle={handleToggle}
                handleCreateClick={handleCreateClick}
                creationState={creationState}
                addItem={addItem}
                cancelCreation={cancelCreation}
                // Pass specific props to recurse
                handleSelect={handleSelect}
                handleContextMenu={handleContextMenu}
                renamingId={renamingId}
                renameItem={renameItem}
                setRenamingId={setRenamingId}
                moveItem={moveItem}
              />
            )}
          </div>
        </div>
        {!isCompactView && (
          <div
            onMouseDown={startResizing}
            className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-blue-500/50 transition-colors ${isResizing ? 'bg-blue-500' : 'bg-transparent'}`}
          />
        )}
      </aside>

      <DragOverlay dropAnimation={null}>
        {activeDragId ? <DragPreview id={activeDragId} /> : null}
      </DragOverlay>
    </DndContext >
  )
}

export default Binder
