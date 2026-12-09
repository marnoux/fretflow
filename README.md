# FretFlow — ADHD-Friendly Guitar Practice PWA

An installable, offline-first, mobile-friendly Progressive Web App built with **React 18**, **TypeScript** (strict mode), **Tailwind CSS**, **Vite**, and native **Web Audio API**, **MediaRecorder API**, **IndexedDB**, and **Screen Wake Lock API**.

Designed to lower activation energy, gamify repetition, prevent hyperfocus burnout, and externalize working memory — with **no login friction** and **no guilt-inducing streak counters**.

## Quick Start

```bash
npm install
npm run dev
```

## Production Build & Preview

```bash
npm run build
npm run preview
```

## Regenerating PWA Icons

Pre-generated icons (`192x192`, `512x512`, `maskable`, `apple-touch-icon`, `favicon.ico`) are included in `public/` from `public/icon.svg`. To regenerate them with `@vite-pwa/assets-generator`:

```bash
npm run generate-pwa-assets
```

## Desktop Keyboard Shortcuts

Disabled automatically while typing in form fields or when a modal/drawer is open:

- `Space` — Play / Pause metronome or drum groove
- `C` — Log a Clean rep on the BPM Ladder
- `M` — Log a Miss rep (steps down cleanly without guilt)
- `R` — Start / Stop instant Riff Capture recording
