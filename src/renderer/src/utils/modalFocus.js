const stack = []
export function installModalFocus(element, close, document = element.ownerDocument) {
  const previous = document.activeElement,
    token = {}
  stack.push(token)
  const candidates = () =>
    [...element.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')].filter(
      (node) =>
        !node.disabled &&
        node.tabIndex >= 0 &&
        !node.closest('[hidden], [inert]') &&
        document.defaultView.getComputedStyle(node).display !== 'none'
    )
  const focusFirst = () => (candidates()[0] || element).focus()
  focusFirst()
  const keydown = (event) => {
    if (stack.at(-1) !== token) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      close()
      return
    }
    if (event.key !== 'Tab') return
    const nodes = candidates(),
      first = nodes[0] || element,
      last = nodes.at(-1) || element
    if (
      !element.contains(document.activeElement) ||
      (event.shiftKey ? document.activeElement === first : document.activeElement === last)
    ) {
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus()
    }
  }
  document.addEventListener('keydown', keydown)
  return () => {
    document.removeEventListener('keydown', keydown)
    const wasTop = stack.at(-1) === token
    stack.splice(stack.indexOf(token), 1)
    if (wasTop && previous?.isConnected) previous.focus()
  }
}
