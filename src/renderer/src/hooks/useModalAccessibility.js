import { useEffect, useRef } from 'react'
import { installModalFocus } from '../utils/modalFocus'

export function useModalAccessibility(open, close, label) {
  const ref = useRef(null),
    closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  }, [close])
  useEffect(() => {
    if (open && ref.current) return installModalFocus(ref.current, () => closeRef.current?.())
  }, [open])
  return { ref, role: 'dialog', 'aria-modal': true, 'aria-label': label, tabIndex: -1 }
}
