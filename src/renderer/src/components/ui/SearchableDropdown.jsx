import PropTypes from 'prop-types'
import React, { useState, useRef, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check } from 'lucide-react'

const SearchableDropdown = ({
  value,
  options,
  onChange,
  renderOption,
  renderValue,
  width = 'w-32',
  placeholder = 'Search...',
  allowCustom = false,
  usePortal = false
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const dropdownRef = useRef(null)
  const menuRef = useRef(null)
  const inputRef = useRef(null)
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 })

  // Calculate position for portal
  useLayoutEffect(() => {
    if (isOpen && usePortal && dropdownRef.current) {
      const updatePosition = () => {
        const rect = dropdownRef.current.getBoundingClientRect()
        setCoords({
          top: rect.bottom + window.scrollY + 4,
          left: rect.left + window.scrollX,
          width: rect.width
        })
      }
      updatePosition()
      window.addEventListener('resize', updatePosition)
      window.addEventListener('scroll', updatePosition, true)
      return () => {
        window.removeEventListener('resize', updatePosition)
        window.removeEventListener('scroll', updatePosition, true)
      }
    }
  }, [isOpen, usePortal])

  // Filter options
  const filteredOptions = React.useMemo(() => {
    if (!searchQuery.trim()) return options
    const query = searchQuery.toLowerCase()
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(query) || String(opt.value).toLowerCase().includes(query)
    )
  }, [options, searchQuery])

  // Close on outside click
  React.useEffect(() => {
    const handleClickOutside = (event) => {
      // Check if click is inside trigger (dropdownRef) or menu (menuRef)
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target) &&
        (!menuRef.current || !menuRef.current.contains(event.target))
      ) {
        setIsOpen(false)
        setSearchQuery('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Focus input when open - DISABLED to prevent stealing focus from editor
  // User must click input to search
  // React.useEffect(() => {
  //   if (isOpen && inputRef.current) inputRef.current.focus();
  // }, [isOpen]);

  const handleSelect = (option) => {
    onChange(option.value)
    setIsOpen(false)
    setSearchQuery('')
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && allowCustom && searchQuery) {
      const customValue = Number(searchQuery.trim())
      if (Number.isFinite(customValue) && customValue > 0) {
        onChange(customValue)
        setIsOpen(false)
        setSearchQuery('')
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false)
      setSearchQuery('')
    }
  }

  const selectedOption = options.find((opt) => opt.value === value)

  const highlightMatch = (text, query) => {
    if (!query.trim()) return text
    const regex = new RegExp(`(${query})`, 'gi')
    const parts = String(text).split(regex)
    return parts.map((part, i) =>
      regex.test(part) ? (
        <span key={i} className="bg-yellow-200 dark:bg-yellow-700 rounded">
          {part}
        </span>
      ) : (
        part
      )
    )
  }

  return (
    <div ref={dropdownRef} className={`relative ${width}`}>
      <div
        onMouseDown={(e) => {
          // Prevent losing focus from editor when opening dropdown
          if (document.activeElement?.className?.includes('ProseMirror')) {
            e.preventDefault()
          }
        }}
        onClick={() => setIsOpen(true)}
        className={`
          w-full flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg text-sm
          text-gray-600 dark:text-neutral-300 
          bg-transparent hover:bg-gray-100 dark:hover:bg-neutral-700
          transition-colors duration-150 cursor-pointer
          ${isOpen ? 'bg-gray-100 dark:bg-neutral-700' : ''}
        `}
      >
        {isOpen ? (
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full bg-transparent outline-none text-sm"
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="truncate text-sm">
            {renderValue ? renderValue(selectedOption) : selectedOption?.label || placeholder}
          </span>
        )}
        <ChevronDown
          size={12}
          className={`transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
        />
      </div>

      {/* Menu Content Logic */}
      {(() => {
        const menuContent = (
          <div
            ref={menuRef}
            style={
              usePortal
                ? {
                    position: 'fixed',
                    top: coords.top,
                    left: coords.left,
                    width: width.includes('w-') ? 'auto' : coords.width,
                    minWidth: width.includes('w-') ? undefined : coords.width
                  }
                : undefined
            }
            className={`
                    ${usePortal ? 'z-[9999]' : 'absolute top-full left-0 mt-1 w-full z-[100]'}
                    min-w-[120px]
                    bg-white dark:bg-neutral-800 
                    border border-gray-200 dark:border-neutral-700 
                    rounded-xl shadow-lg overflow-hidden
                    transform origin-top transition-[opacity,transform] duration-200 ease-out
                    ${isOpen ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 -translate-y-1 pointer-events-none'}
                `}
          >
            <div className="max-h-48 overflow-y-auto py-1 custom-scrollbar">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2 text-sm text-gray-400 text-center">
                  {allowCustom ? `Press Enter for "${searchQuery}"` : 'No results'}
                </div>
              ) : (
                filteredOptions.map((option) => (
                  <button
                    key={option.value}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(option)}
                    className={`
                        w-full px-3 py-1.5 text-left text-sm flex items-center justify-between
                        transition-colors duration-100
                        ${
                          option.value === value
                            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                            : 'text-gray-600 dark:text-neutral-300 hover:bg-gray-50 dark:hover:bg-neutral-700/50'
                        }
                        `}
                  >
                    <span>
                      {renderOption
                        ? renderOption(option, searchQuery)
                        : highlightMatch(option.label, searchQuery)}
                    </span>
                    {option.value === value && <Check size={12} className="text-blue-500" />}
                  </button>
                ))
              )}
            </div>
          </div>
        )

        if (usePortal) {
          return createPortal(menuContent, document.body)
        }
        return menuContent
      })()}
    </div>
  )
}
SearchableDropdown.propTypes = {
  allowCustom: PropTypes.bool,
  onChange: PropTypes.func,
  options: PropTypes.array,
  placeholder: PropTypes.string,
  renderOption: PropTypes.func,
  renderValue: PropTypes.func,
  usePortal: PropTypes.bool,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.object]),
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
}

export default SearchableDropdown
