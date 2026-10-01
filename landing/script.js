const tabs = [...document.querySelectorAll('[role="tab"][data-view]')]
function selectTab(tab) {
  for (const candidate of tabs) {
    const selected = candidate === tab
    candidate.setAttribute('aria-selected', String(selected))
    candidate.tabIndex = selected ? 0 : -1
    document.getElementById(candidate.getAttribute('aria-controls')).hidden = !selected
  }
}
for (const tab of tabs) {
  tab.addEventListener('click', () => selectTab(tab))
  tab.addEventListener('keydown', (event) => {
    let next
    const index = tabs.indexOf(tab)
    if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length]
    if (event.key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length]
    if (event.key === 'Home') next = tabs[0]
    if (event.key === 'End') next = tabs.at(-1)
    if (!next) return
    event.preventDefault()
    selectTab(next)
    next.focus()
  })
}
const themeToggle = document.querySelector('.theme-toggle')
const workspace = document.querySelector('.app-window')
themeToggle.addEventListener('click', () => {
  const dark = workspace.dataset.theme !== 'dark'
  workspace.dataset.theme = dark ? 'dark' : 'paper'
  themeToggle.setAttribute('aria-label', `Switch preview to ${dark ? 'light' : 'dark'} theme`)
})
document.getElementById('year').textContent = new Date().getFullYear()
