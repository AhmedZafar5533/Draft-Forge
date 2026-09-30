import PropTypes from 'prop-types'
import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'

const Tooltip = ({ children, content, title, description, text, position = 'bottom' }) => {
  const [isVisible, setIsVisible] = useState(false)
  const [coords, setCoords] = useState({ top: 0, left: 0 })
  const triggerRef = useRef(null)
  const timeoutRef = useRef(null)

  const updateCoords = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      setCoords({
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
        height: rect.height
      })
    }
  }

  const showTooltip = () => {
    updateCoords()
    timeoutRef.current = setTimeout(() => {
      updateCoords()
      setIsVisible(true)
    }, 250)
  }

  const hideTooltip = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setIsVisible(false)
  }

  // Recalculate on scroll/resize if visible
  useEffect(() => {
    if (isVisible) {
      window.addEventListener('scroll', updateCoords, true)
      window.addEventListener('resize', updateCoords)
      return () => {
        window.removeEventListener('scroll', updateCoords, true)
        window.removeEventListener('resize', updateCoords)
      }
    }
  }, [isVisible])

  const renderContent = () => {
    if (content) return content
    const displayTitle = title || text
    return (
      <div className="text-center">
        {displayTitle && (
          <div className="font-semibold text-[11px] leading-tight">{displayTitle}</div>
        )}
        {description && (
          <div className="font-normal opacity-75 text-[10px] mt-0.5">{description}</div>
        )}
      </div>
    )
  }

  // Calculate portal position
  const getPortalStyle = () => {
    if (!coords.width) return {}

    const space = 8
    let top = 0
    let left = 0
    let transform = ''

    if (position === 'bottom') {
      top = coords.top + coords.height + space
      left = coords.left + coords.width / 2
      transform = 'translate(-50%, 0)'
    } else if (position === 'top') {
      top = coords.top - space
      left = coords.left + coords.width / 2
      transform = 'translate(-50%, -100%)'
    } else if (position === 'right') {
      top = coords.top + coords.height / 2
      left = coords.left + coords.width + space
      transform = 'translate(0, -50%)'
    } else if (position === 'left') {
      top = coords.top + coords.height / 2
      left = coords.left - space
      transform = 'translate(-100%, -50%)'
    }

    return {
      position: 'fixed',
      top: `${top}px`,
      left: `${left}px`,
      transform,
      zIndex: 9999
    }
  }

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={showTooltip}
        onMouseLeave={hideTooltip}
        onMouseDown={hideTooltip}
        className="inline-flex"
      >
        {children}
      </div>

      {isVisible &&
        createPortal(
          <div
            className="
            px-2.5 py-1.5 text-[11px] whitespace-nowrap
            rounded-md shadow-xl pointer-events-none
            border border-[var(--modal-border)]
            transition-all duration-200 animate-in fade-in zoom-in-95
          "
            style={{
              ...getPortalStyle(),
              background: 'var(--modal-surface)',
              color: 'var(--modal-text)'
            }}
          >
            {renderContent()}

            {/* Subtle Glow */}
            <div className="absolute inset-0 rounded-md bg-[var(--color-notion-active)]/5 -z-10" />
          </div>,
          document.body
        )}
    </>
  )
}
Tooltip.propTypes = {
  children: PropTypes.node,
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.object]),
  description: PropTypes.string,
  position: PropTypes.string,
  text: PropTypes.string,
  title: PropTypes.string
}

export default Tooltip
