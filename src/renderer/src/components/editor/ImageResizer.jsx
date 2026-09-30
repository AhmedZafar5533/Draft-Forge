import PropTypes from 'prop-types'
import { useRef, useState, useEffect } from 'react'
import { NodeViewWrapper } from '@tiptap/react'

const ImageResizer = ({ node, updateAttributes, selected }) => {
  const [resizedWidth, setWidth] = useState(null)
  const [isResizing, setIsResizing] = useState(false)
  const imageRef = useRef(null)
  const resizeStartRef = useRef({ x: 0, w: 0, dir: '' })
  const cleanupDrag = useRef(null)
  useEffect(() => () => cleanupDrag.current?.(), [])

  const width = isResizing ? resizedWidth || node.attrs.width || '100%' : node.attrs.width || '100%'

  const handleMouseDown = (e, direction) => {
    e.preventDefault()
    e.stopPropagation()
    cleanupDrag.current?.()
    setIsResizing(true)

    // Set global cursor to match operation
    const cursorMap = {
      nw: 'nw-resize',
      ne: 'ne-resize',
      sw: 'sw-resize',
      se: 'se-resize'
    }
    const previousCursor = document.body.style.cursor
    document.body.style.setProperty('cursor', cursorMap[direction])

    const startX = e.clientX
    const startWidth = imageRef.current ? imageRef.current.offsetWidth : 0

    resizeStartRef.current = { x: startX, w: startWidth, dir: direction }

    const handleMouseMove = (moveEvent) => {
      moveEvent.preventDefault()
      const currentX = moveEvent.clientX
      const diffX = currentX - resizeStartRef.current.x

      const multiplier = direction === 'ne' || direction === 'se' ? 1 : -1
      const newWidth = Math.max(100, resizeStartRef.current.w + diffX * multiplier)

      setWidth(`${newWidth}px`)
    }

    const handleMouseUp = () => {
      setIsResizing(false)

      if (imageRef.current) {
        updateAttributes({ width: `${imageRef.current.offsetWidth}px` })
      }

      cleanupDrag.current?.()
    }
    cleanupDrag.current = () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = previousCursor
      cleanupDrag.current = null
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }

  const handles = [
    { dir: 'nw', cursorClass: 'cursor-nw-resize', pos: 'top-2 left-2' },
    { dir: 'ne', cursorClass: 'cursor-ne-resize', pos: 'top-2 right-2' },
    { dir: 'sw', cursorClass: 'cursor-sw-resize', pos: 'bottom-2 left-2' },
    { dir: 'se', cursorClass: 'cursor-se-resize', pos: 'bottom-2 right-2' }
  ]

  return (
    <NodeViewWrapper className="image-resizer-wrapper relative flex justify-center my-4 leading-none">
      <div className="relative group block">
        <img
          ref={imageRef}
          src={node.attrs.src}
          alt={node.attrs.alt}
          style={{ width: width, height: 'auto', maxWidth: '100%' }}
          className={`
            rounded-lg transition-shadow duration-200
            ${selected || isResizing ? 'shadow-[0_0_0_2px_#3b82f6] ' : 'hover:shadow-[0_0_0_2px_#e5e7eb]'}
          `}
        />

        {/* Resize Handles */}
        {(selected || isResizing) &&
          handles.map(({ dir, cursorClass, pos }) => (
            <div
              key={dir}
              onMouseDown={(e) => handleMouseDown(e, dir)}
              className={`
              absolute ${pos} w-3 h-3 bg-blue-500 border border-white rounded-full z-10
              shadow-md transition-opacity duration-200 ${cursorClass}
              ${isResizing ? 'opacity-100' : 'group-hover:opacity-100'}
            `}
            />
          ))}
      </div>
    </NodeViewWrapper>
  )
}
ImageResizer.propTypes = {
  node: PropTypes.object,
  selected: PropTypes.bool,
  updateAttributes: PropTypes.func
}

export default ImageResizer
