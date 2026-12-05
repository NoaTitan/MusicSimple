# Repository Guidelines

## Project Structure

- `src/` contains the Vue 3 interface, Vue Router setup, Pinia store, page cache, and shared CSS. Start at `src/main.ts` and `src/App.vue`.
- `server/` contains the loopback API, NetEase community adapter, Windows session storage, and mpv controls. `vite.config.ts` mounts the API in development and preview.
- `shared/` holds TypeScript contracts. `public/images/` holds interface artwork. Tests live in `tests/`.

## Build, Test, and Development

Use Node.js 22.18 or newer and run commands from the repository root.

- `npm ci` installs the locked dependencies.
- `npm run dev` starts the app and API at `http://127.0.0.1:5173/`. Reading music needs a NetEase account and playback needs mpv.
- `npm run check` runs the Vue and TypeScript checks.
- `npm test` runs the Node test suite.
- `npm run build` type-checks and builds the frontend into `dist/`. `npm run preview` serves that build with the local API. Stop the dev instance before switching to preview.

## Coding Style

Use two-space indentation, single quotes in TypeScript, and omit optional statement semicolons. Use PascalCase for Vue components such as `PlayerBar.vue`, kebab-case for utility files such as `page-cache.ts`, and camelCase for functions and variables. Prefer Vue `<script setup lang="ts">`, strict types, and existing CSS variables. Keep API response contracts in `shared/music.ts`.

Comments are mandatory for code changes. Add concise comments for non-obvious logic, public APIs, state transitions, concurrency or race handling, CSS layout workarounds, and any code whose intent is not immediately clear. Explain why the code exists rather than merely restating what it does, and update comments whenever the related behavior changes.

## Testing Guidelines

Use `node:test` and `node:assert/strict` with descriptive tests in `tests/*.test.ts`. Prefer synthetic responses and mocked time for repeatable regression tests. For layout or playback changes, also verify the affected flow in a browser.

## Commits and Pull Requests

Use short, imperative subjects, such as `Preserve cached playlists on refresh`. Explain the behavior change and verification in the PR, link any related issue, and attach screenshots for visible layout changes.

## Local Configuration

Live playback uses mpv from `.local/mpv/` or `PATH`. Keep credentials, session data, local binaries, and build output out of Git. Keep the API bound to loopback.
