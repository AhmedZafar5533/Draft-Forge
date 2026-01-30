import React, { useState, useCallback, useRef } from 'react';
import { 
  Users, MapPin, ChevronDown, ChevronRight, PanelLeftClose, PanelLeft, 
  Folder, FileText, Book, Lightbulb, Box, Trash, Plus,
  FolderPlus, FilePlus, StickyNote, FolderOpen, FolderInput, NotebookPen
} from 'lucide-react';
import { 
  DndContext, 
  DragOverlay, 
  useDraggable, 
  useDroppable, 
  useSensor, 
  useSensors, 
  MouseSensor, 
  TouchSensor,
  closestCenter,
  rectIntersection 
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { createPortal } from 'react-dom';

import { useStore } from '../../store/store';
import CreateItemModal from '../ui/CreateItemModal';
import FileContextMenu from '../ui/FileContextMenu';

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
};

const CreationInput = ({ type, onSubmit, onCancel, initialValue = '' }) => {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef(null);

  React.useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
      if (initialValue) inputRef.current.select();
    }
  }, [initialValue]);

  const handleKeyDown = (e) => {
    e.stopPropagation(); 
    if (e.key === 'Enter') {
      onSubmit(value || 'Untitled');
    } else if (e.key === 'Escape') {
      onCancel();
    }
  };

  // Determine icon based on type
  const getIcon = () => {
    if (type === 'folder') return <Folder size={14} className="opacity-50" />;
    if (type === 'note') return <StickyNote size={14} className="opacity-50 text-purple-500" />;
    return <FileText size={14} className="opacity-50" />;
  };
  
  // Determine placeholder based on type
  const getPlaceholder = () => {
    if (type === 'folder') return "Folder Name";
    if (type === 'note') return "Note Name";
    return "File Name";
  };

  return (
    <div className="flex items-center gap-2 py-0.5" onClick={e => e.stopPropagation()}>
      {getIcon()}
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => onSubmit(value || initialValue || 'Untitled')}
        className="bg-white dark:bg-neutral-800 border border-blue-500 rounded px-1 py-0 text-sm w-32 outline-none text-gray-900 dark:text-gray-100 placeholder-gray-400 leading-none"
        placeholder={getPlaceholder()}
      />
    </div>
  );
};

// Pure presentation component for File Item - MEMOIZED
const FileItemContent = React.memo(({ item, isSelected, isOpen, hasChildren, onToggle, onClick, onAddNote, onAddFile, onAddFolder, style, className }) => {
  const Icon = ICON_MAP[item.icon] || Folder;
  const isFile = item.type === 'file';
  const isNote = item.type === 'note';
  const isFolder = item.type === 'folder';
  const canHaveChildren = !isNote; 

  const handleToggleClick = (e) => {
    e.stopPropagation();
    onToggle && onToggle(item.id);
  };

  const handleClick = (e) => {
     e.stopPropagation();
     onClick && onClick(item.id);
  };

  const handleAddFolder = (e) => { e.stopPropagation(); onAddFolder && onAddFolder(item.id); };
  const handleAddFile = (e) => { e.stopPropagation(); onAddFile && onAddFile(item.id); };
  const handleAddNote = (e) => { e.stopPropagation(); onAddNote && onAddNote(item.id); };

  return (
      <div 
        onClick={handleClick}
        onDoubleClick={handleToggleClick}
        style={style}
        className={`
          flex items-center py-1.5 pr-2 my-0.5 cursor-pointer text-sm transition-all duration-150 rounded-r-lg group relative select-none
          ${isSelected 
            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium border-l-[3px] border-blue-500' 
            : 'text-gray-600 dark:text-neutral-400 hover:text-gray-900 dark:hover:text-gray-100 border-l-[3px] border-transparent hover:bg-gray-100 dark:hover:bg-neutral-800'
          }
          ${className || ''}
        `}
      >
        {/* Toggle Arrow */}
        <span 
          className="mr-2 flex-shrink-0 w-3 flex justify-center opacity-60 hover:opacity-100 cursor-pointer" 
          onMouseDown={e => e.stopPropagation()}
          onClick={handleToggleClick}
        >
          {(canHaveChildren && (hasChildren || !isFile)) && (
            isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />
          )}
        </span>
        
        <Icon size={14} className={`mr-2.5 flex-shrink-0 ${isSelected ? 'opacity-100' : 'opacity-60'}`} />
        <span className="truncate flex-1">{item.name}</span>
        
        {/* Hover Actions */}
        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-all">
          {isFolder && (
            <>
              <button onClick={handleAddFolder} onMouseDown={e => e.stopPropagation()} className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 transition-all" title="New Folder"><FolderPlus size={12} /></button>
              <button onClick={handleAddFile} onMouseDown={e => e.stopPropagation()} className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-900/50 text-gray-400 hover:text-green-600 dark:hover:text-green-400 transition-all" title="New File"><FilePlus size={12} /></button>
              <button onClick={handleAddNote} onMouseDown={e => e.stopPropagation()} className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/50 text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-all" title="New Note"><StickyNote size={12} /></button>
            </>
          )}
          
          {isFile && onAddNote && (
            <button onClick={handleAddNote} onMouseDown={e => e.stopPropagation()} className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/50 text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-all" title="Add Note"><StickyNote size={12} /></button>
          )}
        </div>
      </div>
  );
});


// Draggable Item
const DraggableFileItem = ({ 
    item, level, selectedId, openFolders, onSelect, onToggle, 
    onContextMenu, children, handleCreateClick, isRenaming, renameAction, cancelRename, onAddNote, onAddFile, onAddFolder 
}) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { type: item.type, item }
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: item.id,
    data: { type: item.type, item },
    disabled: item.type === 'note' // Notes can't have children, but files can accept notes
  });

  const isSelected = selectedId === item.id;
  const isOpen = openFolders[item.id];
  const hasChildren = item.children && item.children.length > 0;
  const isFile = item.type === 'file';

  // Merge refs?
  const setRef = (node) => {
    setNodeRef(node);
    setDropRef(node);
  };

  const style = {
    paddingLeft: `${level * 16 + 20}px`,
    opacity: isDragging ? 0.3 : 1,
  };

  return (
    <div ref={setRef} >
      {isRenaming ? (
         <div style={{ paddingLeft: `${level * 16 + 23}px` }} className="pr-4 py-1.5 my-0.5">
           <CreationInput 
             type={item.type}
             initialValue={item.name}
             onSubmit={renameAction}
             onCancel={cancelRename}
           />
         </div>
      ) : (
        <div {...listeners} {...attributes} onContextMenu={(e) => onContextMenu(e, item.id)}>
          <FileItemContent
            item={item}
            isSelected={isSelected}
            isOpen={isOpen}
            hasChildren={hasChildren}
            onToggle={onToggle}
            onClick={onSelect}
            onAddNote={onAddNote}
            onAddFile={onAddFile}
            onAddFolder={onAddFolder}
            style={style}
            className={isOver ? 'bg-blue-100 dark:bg-blue-900/50 ring-1 ring-blue-400 z-10' : ''}
          />
        </div>
      )}

      {/* Hover Buttons (Separate from drag handle) */}
      {!isFile && !isDragging && !isRenaming && (
          // Hacky positioning: absolute over the row? No, simpler to just put it in content 
          // But 'listeners' on parent makes buttons draggable. 
          // Solution: e.stopPropagation on buttons (handled in Binder main logic mostly)
          null 
      )}

      {/* Children (folders and files with notes) */}
      {isOpen && children}
    </div>
  );
};

// Non-draggable Project Root (VS Code style)
const ProjectRootItem = ({ 
  item, openFolders, onToggle, onAddNote, onAddFile, onAddFolder, children 
}) => {
  const isOpen = openFolders[item.id] ?? true; // Default to open
  const hasChildren = item.children && item.children.length > 0;
  const Icon = ICON_MAP[item.icon] || FolderOpen;

  // Make root droppable
  const { setNodeRef, isOver } = useDroppable({
    id: item.id,
    data: { type: item.type, item }
  });

  return (
    <div ref={setNodeRef} className="select-none">
      {/* Root folder header */}
      <div 
        onClick={() => onToggle(item.id)}
        className={`flex items-center py-2 px-3 cursor-pointer text-sm font-medium transition-colors group ${
          isOver 
            ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-900 dark:text-blue-100 ring-1 ring-blue-400 z-10' 
            : 'text-gray-700 dark:text-neutral-200 hover:bg-gray-100 dark:hover:bg-neutral-800'
        }`}
      >
        {/* Toggle Arrow */}
        <span className="mr-2 flex-shrink-0 w-4 flex justify-center opacity-70">
          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
        
        <Icon size={16} className="mr-2 flex-shrink-0 text-gray-500 dark:text-neutral-400" />
        <span className="truncate flex-1 uppercase tracking-wide text-xs">{item.name}</span>
        
        {/* Hover actions */}
        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-all">
          <button
            onClick={(e) => { e.stopPropagation(); onAddFolder && onAddFolder(item.id); }}
            className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 transition-all"
            title="New Folder"
          >
            <FolderPlus size={13} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onAddFile && onAddFile(item.id); }}
            className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-900/50 text-gray-400 hover:text-green-600 dark:hover:text-green-400 transition-all"
            title="New File"
          >
            <FilePlus size={13} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onAddNote && onAddNote(item.id); }}
            className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/50 text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-all"
            title="New Note"
          >
            <StickyNote size={13} />
          </button>
        </div>
      </div>
      
      {/* Children */}
      {isOpen && (
        <div className="border-l border-gray-200 dark:border-neutral-700 ml-4">
          {children}
        </div>
      )}
    </div>
  );
};


const Binder = () => {
  const { 
    isBinderOpen, toggleBinder, binderWidth, setBinderWidth, windowWidth,
    items, selectedItemId, openTab, openCreateModal,
    creationState, setCreationState, addItem, cancelCreation,
    renamingId, renameItem, setRenamingId, moveItem,
    isSplitView, addOpenNote, toggleBible, isBibleOpen,
    selectItem, loadItemsFromManifest
  } = useStore();
  
  const [isResizing, setIsResizing] = useState(false);
  const [openFolders, setOpenFolders] = useState({ 'root': true });
  const [contextMenu, setContextMenu] = useState(null); 
  const [activeDragId, setActiveDragId] = useState(null);
  
  // Ref for items to access in callbacks without dependency
  const itemsRef = useRef(items);
  React.useEffect(() => { itemsRef.current = items; }, [items]);

  const sidebarRef = useRef(null);
  const isCompactView = windowWidth < 900;

  // Listen for external project updates
  React.useEffect(() => {
    const handleProjectUpdate = (event, tree) => {
      console.log('[Binder] External update received', tree);
      loadItemsFromManifest({ tree });
    };

    if (window.electron && window.electron.ipcRenderer) {
      const removeListener = window.electron.ipcRenderer.on('project:updated', handleProjectUpdate);
      return () => {
        if (removeListener) removeListener();
      };
    }
  }, [loadItemsFromManifest]);

  // Root Droppable for background and header
  const { setNodeRef: setRootRef, isOver: isRootOver } = useDroppable({
    id: 'root',
    data: { type: 'folder', id: 'root' }
  });

  const { setNodeRef: setHeaderRef, isOver: isHeaderOver } = useDroppable({
    id: 'root-header',
    data: { type: 'folder', id: 'root' }
  });

  // Sensors
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 5,
      },
    })
  );

  const handleToggle = useCallback((id) => {
    setOpenFolders(prev => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleCreateClick = useCallback((parentId, type) => {
    if (!openFolders[parentId]) {
      setOpenFolders(prev => ({ ...prev, [parentId]: true }));
    }
    if (type === 'file' || type === 'note') {
      setCreationState(parentId, type);
    } else {
      openCreateModal(parentId);
    }
  }, [openFolders, setCreationState, openCreateModal]);
  
  const handleSelect = useCallback((id) => {
    const item = itemsRef.current[id];
    if (item?.type === 'note') {
      // Notes open in Story Bible, not as tabs
      addOpenNote(id);
      // We can't access isBibleOpen from state here without breaking memo or adding dependency
      // But we can check window width or just toggle if needed. 
      // Safest is to rely on store action or just select it.
      // Ideally toggleBible() should be called if closed.
      // Let's grab the current state from the store hook if possible, or just dispatch.
      // Since specific store slices aren't refs, we might need a ref for isBibleOpen too if we want to be pure.
      // For now, let's just select it and maybe toggle via window event or trusting the store.
      // Actually, we have 'toggleBible' and 'isBibleOpen' from the hook. 
      // Adding them to dependency array [addOpenNote, toggleBible, isBibleOpen] is fine for Binder.
      // Binder doesn't re-render on *typing*, only on structural changes or selection changes.
      // Wait, isBibleOpen changes might trigger re-render? Yes.
      // That's fine. We just don't want re-render on *content* change.
      // But `items` changes on content change! That's why we use itemsRef.
      selectItem(id);
    } else if (item?.type === 'file') {
      openTab(id);
    } else {
      selectItem(id);
    }
  }, [addOpenNote, openTab, selectItem]); // Removed isBibleOpen/toggleBible to keep it stable-ish, or just include them. 
  // If we assume Binder re-renders when layout changes (isBibleOpen), then using them here is fine.
  // The critical PART to avoid is `items`.

  const handleCreateFolder = useCallback((id) => handleCreateClick(id, 'folder'), [handleCreateClick]);
  const handleCreateFile = useCallback((id) => handleCreateClick(id, 'file'), [handleCreateClick]);
  const handleCreateNote = useCallback((id) => handleCreateClick(id, 'note'), [handleCreateClick]);

  const handleContextMenu = (e, itemId) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, itemId });
  };
  const closeContextMenu = () => setContextMenu(null);

  // DnD Handlers
  const handleDragStart = (event) => {
    setActiveDragId(event.active.id);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDragId(null);
    
    if (!over) return;
    if (active.id === over.id) return;

    const draggedItem = items[active.id];
    
    // If dropped on header or background, target is 'root'
    const targetId = (over.id === 'root' || over.id === 'root-header') ? 'root' : over.id;
    const targetItem = items[targetId];
    
    if (!draggedItem || !targetItem) return;

    // Validate drop constraints:
    // - Notes can be dropped onto: files, folders, project-root
    // - Files can be dropped onto: folders, project-root (NOT onto files)
    // - Folders can be dropped onto: folders, project-root (NOT onto files)
    
    const dragType = draggedItem.type;
    const targetType = targetItem.type;
    
    // Only notes can be dropped onto files
    if (targetType === 'file' && dragType !== 'note') {
      console.log('[Binder] Invalid drop: only notes can be dropped onto files');
      return;
    }
    
    // Nothing can be dropped onto notes (they can't have children)
    if (targetType === 'note') {
      console.log('[Binder] Invalid drop: notes cannot have children');
      return;
    }
    
    // Valid drop - proceed with move
    moveItem(active.id, targetId);
    
    // Auto-expand target if it's a folder or file
    if ((targetType === 'folder' || targetType === 'file' || targetType === 'project-root') && !openFolders[targetId]) {
      setOpenFolders(prev => ({ ...prev, [targetId]: true }));
    }
  };

  // Render Helper
  const renderTree = (itemIds, level = 0) => {
    if (!itemIds) return null;
    return itemIds.map(id => {
      const item = items[id];
      if (!item) return null;
  
      const isCreatingChild = creationState.parentId === id;

      // Special handling for project-root type (non-draggable, VS Code style)
      if (item.type === 'project-root') {
        return (
          <ProjectRootItem
            key={id}
            item={item}
            openFolders={openFolders}
            onToggle={handleToggle}
            onAddNote={handleCreateNote}
            onAddFile={handleCreateFile}
            onAddFolder={handleCreateFolder}
          >
            {/* Creation input for root */}
            {isCreatingChild && (
              <div className="py-1 px-2">
                <CreationInput 
                  type={creationState.type}
                  onSubmit={(name) => addItem(id, creationState.type, name)}
                  onCancel={cancelCreation}
                />
              </div>
            )}
            {/* Render children */}
            {item.children && renderTree(item.children, level)}
          </ProjectRootItem>
        );
      }

      // Regular draggable items (folders, files, notes)
      return (
        <DraggableFileItem
          key={id}
          item={item}
          level={level}
          selectedId={selectedItemId}
          openFolders={openFolders}
          onSelect={handleSelect}
          onToggle={handleToggle}
          onContextMenu={handleContextMenu}
          handleCreateClick={handleCreateClick}
          isRenaming={renamingId === id}
          renameAction={(name) => renameItem(id, name)}
          cancelRename={() => setRenamingId(null)}
          onAddNote={handleCreateNote}
          onAddFile={handleCreateFile}
          onAddFolder={handleCreateFolder}
        >
           {/* Render Children Area */}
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
              {item.children && renderTree(item.children, level + 1)}
           </div>
        </DraggableFileItem>
      );
    });
  };

  // Resizing logic
  const startResizing = useCallback((e) => { e.preventDefault(); setIsResizing(true); }, []);
  const stopResizing = useCallback(() => { setIsResizing(false); }, []);
  const resize = useCallback((e) => {
    if (isResizing && sidebarRef.current) {
      const newWidth = e.clientX - sidebarRef.current.getBoundingClientRect().left;
      if (newWidth >= 180 && newWidth <= 400) setBinderWidth(newWidth);
    }
  }, [isResizing, setBinderWidth]);

  React.useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize);
      window.addEventListener('mouseup', stopResizing);
    }
    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
    };
  }, [isResizing, resize, stopResizing]);

  // In split view or compact, sidebars are overlays
  const isOverlayMode = isCompactView || isSplitView;
  const overlayStyles = isOverlayMode ? { position: 'fixed', left: 0, top: 0, height: '100vh', zIndex: 40 } : {};

  return (
    <DndContext 
      sensors={sensors} 
      collisionDetection={rectIntersection} 
      onDragStart={handleDragStart} 
      onDragEnd={handleDragEnd}
    >
      {/* Context Menu */}
      {contextMenu && (
        <FileContextMenu 
          position={contextMenu} 
          itemId={contextMenu.itemId} 
          onClose={closeContextMenu} 
        />
      )}

      {/* Render Toggle Button */}
      {!isBinderOpen && (
        <button
          onClick={toggleBinder}
          className="fixed left-0 top-1/2 -translate-y-1/2 z-50 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 p-2.5 rounded-r-xl shadow-lg text-gray-500 hover:pr-3.5 transition-all"
        >
          <PanelLeft size={20} />
        </button>
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        style={{ width: isBinderOpen ? (isCompactView ? 280 : binderWidth) : 0, ...overlayStyles }}
        className={`flex-shrink-0 flex flex-col relative border-r border-gray-200/40 dark:border-neutral-700/50 bg-[#F9F9F9] dark:bg-neutral-900 pt-8 pb-4 transition-all duration-300 ease-out select-none ${!isBinderOpen ? 'opacity-0 overflow-hidden px-0' : ''}`}
      >
        {/* Header with Binder Actions */}
        <div 
          ref={setHeaderRef}
          className={`mb-4 px-3 py-2 transition-colors rounded-lg mx-2 ${isHeaderOver ? 'bg-blue-50 dark:bg-blue-900/40 ring-1 ring-blue-400' : ''}`}
        >
          {/* Title Row */}
          <div className="flex items-center justify-between mb-3">
            <h2 className={`text-xs font-bold tracking-widest uppercase ${isHeaderOver ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400 dark:text-neutral-500'}`}>
              {isHeaderOver ? 'Move to Root' : 'Binder'}
            </h2>
            <button onClick={toggleBinder} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1 rounded hover:bg-gray-200 dark:hover:bg-neutral-700 transition-colors">
              <PanelLeftClose size={16} />
            </button>
          </div>
          
          {/* Action Buttons Row */}
          <div className="flex items-center gap-1 flex-wrap">
            {/* New File */}
            <button 
              onClick={() => handleCreateClick('root', 'file')} 
              className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-gray-500 dark:text-neutral-400 hover:text-green-600 dark:hover:text-green-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded transition-colors"
              title="New File"
            >
              <FilePlus size={14} />
            </button>
            
            {/* New Folder */}
            <button 
              onClick={() => handleCreateClick('root', 'folder')} 
              className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-gray-500 dark:text-neutral-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded transition-colors"
              title="New Folder"
            >
              <FolderPlus size={14} />
            </button>
            
            {/* New Note */}
            <button 
              onClick={() => handleCreateClick('root', 'note')} 
              className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-gray-500 dark:text-neutral-400 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded transition-colors"
              title="New Note"
            >
              <StickyNote size={14} />
            </button>
          </div>
        </div>

        {/* Content with Background Droppable */}
        <div 
          ref={setRootRef} 
          className={`flex-1 overflow-y-auto custom-scrollbar transition-colors relative h-full ${isRootOver ? 'bg-blue-50/30 dark:bg-blue-900/20' : ''}`}
        >
           {isRootOver && (
             <div className="absolute inset-0 pointer-events-none border-2 border-dashed border-blue-400/30 rounded-lg m-2 z-0" />
           )}
           
           <div className="relative z-10 min-h-[50px] pb-8"> {/* Min height and padding to ensure drop zone exists */}
              {/* Render the root item itself (project folder) */}
              {items['root'] && renderTree(['root'])}
           </div>
        </div>

        {/* Resizer */}
        {!isCompactView && (
          <div onMouseDown={startResizing} className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-blue-500/50 transition-colors ${isResizing ? 'bg-blue-500' : 'bg-transparent'}`} />
        )}
      </aside>

      {/* Drag Overlay */}
      <DragOverlay dropAnimation={null}>
        {activeDragId ? (
           <div className="opacity-80 shadow-md rounded-md bg-white dark:bg-neutral-800 px-1.5 py-0.5 border border-blue-500/30 inline-flex items-center pointer-events-none transform scale-80 translate-x-6 origin-left">
              <FileItemContent 
                 item={items[activeDragId]} 
                 isSelected={false} 
                 isOpen={false} 
                 className="bg-transparent border-0 p-0 text-[10px]"
              />
           </div>
        ) : null}
      </DragOverlay>

    </DndContext>
  );
};

export default Binder;