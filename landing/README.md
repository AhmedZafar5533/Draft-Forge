# Zen Writer landing page

A standalone responsive product page with interactive workspace tabs, keyboard navigation, a light/dark editor preview, and expandable FAQs. Preview content is illustrative. Release information reflects the current project; add verified public download links when releases are available.

From the repository root:

```bash
npm run dev:landing
```

Open the local URL printed by Vite. Build static hosting files with:

```bash
npm run build:landing
```

Publish the contents of `dist/landing` to a static host. This is separate from the Electron app and backend; it needs no credentials. Google Fonts is optional: local system and Georgia fallbacks work when it is unavailable.

Page content lives in `index.html`, styling in `styles.css`, and preview interactions in `script.js`. The mark is a local SVG asset. The primary navigation leads to working page sections; no account collection or placeholder download actions are included.
