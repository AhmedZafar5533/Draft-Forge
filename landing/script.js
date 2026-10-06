'use strict';

// 1. Tab switching with keyboard navigation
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

// 2. Interactive Chapter Selection in Mockup Binder
const binderChapters = document.querySelectorAll('.binder .chapter');
binderChapters.forEach(chap => {
  chap.addEventListener('click', () => {
    binderChapters.forEach(c => c.classList.remove('selected'));
    chap.classList.add('selected');
  });
});

// 3. Theme Toggle with LocalStorage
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

// 4. Sticky Header Dynamic Blur Elevation on Scroll
const siteHeader = document.querySelector('.site-header');
if (siteHeader) {
  const handleScroll = () => {
    if (window.scrollY > 20) {
      siteHeader.classList.add('scrolled');
    } else {
      siteHeader.classList.remove('scrolled');
    }
  };
  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();
}

// 4b. Responsive Mobile Navigation Drawer Toggle
const navToggle = document.querySelector('.nav-toggle');
const siteNav = document.getElementById('site-nav');
if (navToggle && siteNav) {
  navToggle.addEventListener('click', () => {
    const isExpanded = navToggle.getAttribute('aria-expanded') === 'true';
    navToggle.setAttribute('aria-expanded', String(!isExpanded));
    siteNav.classList.toggle('nav-open', !isExpanded);
  });

  siteNav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      navToggle.setAttribute('aria-expanded', 'false');
      siteNav.classList.remove('nav-open');
    });
  });
}

// 5. Progressive Scroll Reveal (IntersectionObserver)
if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const revealElements = document.querySelectorAll(
    '.feature-card, .story-inner > div, .detail-grid article, .faq-list details, .get-app, .pricing-card, .comparison-table-wrapper'
  );

  revealElements.forEach(el => el.classList.add('reveal-on-scroll'));

  // Stagger delays across card grids
  document.querySelectorAll('.feature-grid, .detail-grid, .pricing-grid').forEach(grid => {
    grid.querySelectorAll('.reveal-on-scroll').forEach((child, idx) => {
      child.classList.add(`reveal-delay-${(idx % 4) + 1}`);
    });
  });

  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

  revealElements.forEach(el => revealObserver.observe(el));
}

// 6. Accordion Mutex (Single Open Detail)
const answers = [...document.querySelectorAll('.faq-list details')];
for (const answer of answers) answer.addEventListener('toggle', () => {
  if (answer.open) answers.forEach(other => { if (other !== answer) other.open = false; });
});

// 7. Billing Frequency Toggle (Monthly vs Annual) on Pricing Page
const billingBtns = document.querySelectorAll('.billing-btn');
if (billingBtns.length > 0) {
  billingBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.billing;
      billingBtns.forEach(b => {
        const isCurrent = b === btn;
        b.classList.toggle('active', isCurrent);
        b.setAttribute('aria-checked', String(isCurrent));
      });

      document.querySelectorAll('.plan-amount').forEach(el => {
        if (el.dataset[mode]) {
          el.style.opacity = '0';
          el.style.transform = 'translateY(-4px)';
          setTimeout(() => {
            el.textContent = el.dataset[mode];
            el.style.opacity = '1';
            el.style.transform = 'translateY(0)';
          }, 120);
        }
      });

      document.querySelectorAll('.plan-billing-note').forEach(el => {
        if (el.dataset[mode]) {
          el.textContent = el.dataset[mode];
        }
      });
    });
  });
}

// 8. Footer Year
const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();
