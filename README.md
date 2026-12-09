# FretFlow — ADHD-Friendly Guitar Practice PWA

An installable, offline-first, mobile-friendly Progressive Web App built with **React 18**, **TypeScript** (strict mode), **Tailwind CSS**, **Vite**, and native **Web Audio API**, **MediaRecorder API**, **IndexedDB**, and **Screen Wake Lock API**.

Designed to lower activation energy, gamify repetition, prevent hyperfocus burnout, and externalize working memory — with **PocketBase cloud sync + Google sign-in**, offline caching, and **no guilt-inducing streak counters**.

## Quick Start

```bash
pnpm install
pnpm run dev
```

## PocketBase & Google Sign-In

FretFlow syncs projects, practice logs, recorded riff audio, Scale Player settings/progressions, and Ear Trainer progress to the shared PocketBase instance (`https://marnoux.fly.dev`, overridable with `VITE_PB_URL`).

Copy `.env.example` to `.env` (gitignored) with your superuser credentials (`PB_URL`, `PB_EMAIL`, `PB_PASSWORD`) and optional `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, then apply or inspect the `fretflow_*` schema:

```bash
pnpm run pb:setup               # dry run
pnpm run pb:setup -- --commit   # apply collections, fields, rules, and indexes
```

In Google Cloud Console, the OAuth client's authorized redirect URI must include:

```text
https://marnoux.fly.dev/api/oauth2-redirect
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
