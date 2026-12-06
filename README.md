# ZUGZWANG

ZUGZWANG is a chess-inspired horror survival game. The player commands a small white court against an advancing dark horde, chooses upgrades between levels, and works through a campaign presented as eight chessboards with 64 level squares each.

## Features

- Browser game built with React, TypeScript, and Vite.
- Responsive controls for desktop and touch screens.
- Procedurally animated chessboard, atmospheric lighting, sound, and effects.
- Campaign level selection with unlocks and locally saved progress.
- Enemy compositions, reinforcements, and Black King encounters that increase in difficulty.
- Optional Windows desktop build using Electron.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

```bash
npm install
npm run dev
```

## Production builds

```bash
npm run build:web
```

For a Windows desktop installer:

```bash
npm run desktop:pack
```

The installer is written to `release/`. Build output, installers, and dependencies are intentionally excluded from Git.

## Project structure

- `src/game/` — chess rules, game loop, campaign generation, rendering, audio, and local storage.
- `src/App.tsx` and `src/index.css` — interface and responsive styling.
- `electron/` — desktop wrapper.
- `public/` — icons and static assets.

## Current status

This is an actively developed solo project. Campaign content and balance are still being iterated on; the first board has curated enemy compositions, while later boards build on the campaign progression system.

## Development retrospective

This retrospective records milestones discussed and implemented before the repository was published. The original working folder had no Git history, so it is not a substitute for dated commits. The available conversation history covers December 5–6, 2026; earlier development dates are not independently recorded here.

- **Campaign and platform foundation:** prepared the browser game for desktop and mobile play, with a Windows Electron build and a mobile-friendly web app.
- **Level selection and progression:** organized the campaign into eight boards of 64 squares, with sequential unlocks and saved progress.
- **Gradual onboarding:** introduced enemy chess pieces in a deliberate order, then increased formations and reinforcements through later challenges.
- **Curated first board:** replaced repeated early formations with explicit enemy compositions for the first 64 levels and previews in the selector.
- **Clarity and rules:** refined the board selector and added the requested draw rule for a lone player king facing an enemy queen or bishop.

These are retrospective summaries, not claims that the work was committed on earlier dates.
