import PropTypes from 'prop-types'
import { useState, useRef, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'

const Dropdown = ({
  value,
  options,
  onChange,
  renderOption,
  renderValue,
  width = 'w-32',
  tooltip
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = (option) => {
    onChange(option.value)
    setIsOpen(false)
  }

  const selectedOption = options.find((opt) => opt.value === value)

  return (
    <div ref={dropdownRef} className={`relative ${width}`}>
      <button
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setIsOpen(!isOpen)}
        className={`
          w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm
          text-gray-600 dark:text-neutral-300 
          hover:bg-gray-100 dark:hover:bg-neutral-700
          transition-colors duration-150
          ${isOpen ? 'bg-gray-100 dark:bg-neutral-700' : ''}
        `}
        title={tooltip}
      >
        <span className="truncate font-medium">
          {renderValue ? renderValue(selectedOption) : selectedOption?.label}
        </span>
        <ChevronDown
          size={14}
          className={`transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown Menu */}
      <div
        className={`
        absolute top-full left-0 mt-1 w-full z-50
        bg-white dark:bg-neutral-800 
        border border-gray-200 dark:border-neutral-700 
        rounded-xl shadow-lg
        overflow-hidden
        transform origin-top transition-all duration-200 ease-out
        ${
          isOpen
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-95 -translate-y-2 pointer-events-none'
        }
      `}
      >
        <div className="max-h-64 overflow-y-auto py-1 custom-scrollbar">
          {options.map((option) => (
            <button
              key={option.value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(option)}
              className={`
                w-full px-3 py-2 text-left text-sm
                transition-colors duration-100
                ${
                  option.value === value
                    ? 'bg-gray-100 dark:bg-neutral-700 text-gray-900 dark:text-white font-medium'
                    : 'text-gray-600 dark:text-neutral-300 hover:bg-gray-50 dark:hover:bg-neutral-700/50'
                }
              `}
            >
              {renderOption ? renderOption(option) : option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
Dropdown.propTypes = {
  onChange: PropTypes.func,
  options: PropTypes.array,
  renderOption: PropTypes.func,
  renderValue: PropTypes.func,
  tooltip: PropTypes.string,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.object]),
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
}

export default Dropdown
