import React, { useState, useRef } from 'react'

const Tooltip = ({ children, content, title, description, position = 'bottom' }) => {
  const [isVisible, setIsVisible] = useState(false)
  const timeoutRef = useRef(null)

  const showTooltip = () => {
    timeoutRef.current = setTimeout(() => setIsVisible(true), 400)
  }

  const hideTooltip = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setIsVisible(false)
  }

  // Position classes based on prop
  const positionClasses = {
    bottom: 'left-1/2 -translate-x-1/2 top-full mt-2',
    top: 'left-1/2 -translate-x-1/2 bottom-full mb-2',
    right: 'left-full ml-2 top-1/2 -translate-y-1/2',
    left: 'right-full mr-2 top-1/2 -translate-y-1/2'
  }

  // Render content: supports either simple content or title+description
  const renderContent = () => {
    if (content) return content

    return (
      <div className="text-center">
        {title && <div className="font-bold">{title}</div>}
        {description && <div className="font-normal opacity-80 text-[10px]">{description}</div>}
      </div>
    )
  }

  return (
    <div onMouseEnter={showTooltip} onMouseLeave={hideTooltip} className="relative inline-flex">
      {children}
      <div
        className={`
        absolute ${positionClasses[position] || positionClasses.bottom} z-[100]
        px-2.5 py-1.5 text-xs whitespace-nowrap
        rounded-lg shadow-lg pointer-events-none
        border
        transition-opacity duration-150
        ${isVisible ? 'opacity-100' : 'opacity-0'}
      `}
        style={{
          background: 'var(--modal-surface)',
          color: 'var(--modal-text)',
          borderColor: 'var(--modal-border)'
        }}
      >
        {renderContent()}
      </div>
    </div>
  )
}

export default Tooltip
