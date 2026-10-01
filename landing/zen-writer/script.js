'use strict';
// Each tab group owns its panels and keyboard navigation.
for (const group of document.querySelectorAll('[role="tablist"]')) {
  const tabs = [...group.querySelectorAll('[role="tab"][data-view]')];
  function selectTab(tab, focus = false) {
    for (const candidate of tabs) {
      const selected = candidate === tab;
      candidate.setAttribute('aria-selected', String(selected));
      candidate.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(candidate.getAttribute('aria-controls'));
      if (panel) panel.hidden = !selected;
    }
    if (focus) tab.focus();
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const index = tabs.indexOf(tab);
      let next;
      if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
      if (event.key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length];
      if (event.key === 'Home') next = tabs[0];
      if (event.key === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      event.preventDefault();
      selectTab(next, true);
    });
  }
}
const themeToggle = document.querySelector('.theme-toggle');
const workspace = document.querySelector('.app-window');
if (themeToggle && workspace) {
  const setTheme = theme => {
    workspace.dataset.theme = theme;
    const dark = theme === 'dark';
    themeToggle.setAttribute('aria-label', `Switch preview to ${dark ? 'light' : 'dark'} theme`);
    themeToggle.setAttribute('aria-pressed', String(dark));
    themeToggle.querySelector('.theme-label').textContent = dark ? 'Light preview' : 'Dark preview';
  };
  let saved;
  try { saved = localStorage.getItem('zen-preview-theme'); } catch {}
  setTheme(saved === 'dark' ? 'dark' : 'paper');
  themeToggle.addEventListener('click', () => {
    const theme = workspace.dataset.theme === 'dark' ? 'paper' : 'dark';
    setTheme(theme);
    try { localStorage.setItem('zen-preview-theme', theme); } catch {}
  });
}
// Keep answers compact while retaining native keyboard and screen reader behavior.
const answers = [...document.querySelectorAll('.faq-list details')];
for (const answer of answers) answer.addEventListener('toggle', () => {
  if (answer.open) answers.forEach(other => { if (other !== answer) other.open = false; });
});
const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();
