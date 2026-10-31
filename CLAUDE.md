# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Marketing site for devcat, a suite of small quality-of-life desktop apps for Mac and Windows. Built with Astro 7 as a fully static site (no integrations, no framework islands, default `astro.config.mjs`). First and currently only app in the catalog: openspace, a window manager.

## Commands

```
npm run dev       # dev server with HMR
npm run build     # static build to dist/
npm run preview   # serve dist/ locally
```

There is no lint, test, or type-check script. `@astrojs/check` is not installed, so `astro check` will not run without adding it. Verify changes by running `npm run build` (which fails on template errors) and viewing in the browser.

## Architecture

### Data-driven app catalog

`src/data/apps.ts` is the single source of truth for every app. Adding an entry there automatically produces:

- a row on the home page (`AppRow.astro`, rendered in `src/pages/index.astro`)
- a link in the footer
- a page at `/apps/<slug>` via `getStaticPaths()` in `src/pages/apps/[slug].astro`
- the install panel on that page, with per-platform download buttons that switch from "Not released yet" to live links once `downloads.<platform>` and `version` are set

Each app has an `accent` hex color (chosen from Catppuccin Mocha, listed in the comment in `apps.ts`). The `[slug].astro` page passes it to `Base.astro`, which sets `--accent` on `<main>`; `AppRow.astro` sets it inline on the row. Everything else re-tints from that one variable (see below).

The only app-specific markup is the `WindowDemo` section, gated by `app.slug === 'openspace'` in `[slug].astro`, and the optional `preview` field in `apps.ts`, which picks a moving thumbnail for the home page row (`TileGlyph.astro`, CSS only).

`src/data/site.ts` holds site-wide links. The Discord URL is still a placeholder.

### Theming through CSS custom properties

`src/styles/global.css` defines the whole look from a handful of root variables: `--bg`, `--ink`, `--accent`, `--eye`. Derived tones (`--raised`, `--window`, `--muted`, `--line`, `--line-strong`) are computed with `color-mix()` from those, so overriding `--accent` on any element re-colors its subtree. Do not hard-code colors in components; derive from these variables.

Global utility classes defined there and used across pages: `.grid` (the four columns drawn by `body::before` as a real layout grid, two on mobile; lay new sections out on it so content lands on the lines), `.fit-title` (sizes a headline to its container from a `--len` character count), `.wrap`, `.section`, `.section-head`, `.display`, `.label`, `.lede`, `.key` / `.key--accent` / `.key--off` (keycap buttons), `.lamp` / `.lamp--on` (status dot), `.plate` (bordered panel with crosshair corners), `.reveal` (CSS-only load-in, staggered by `--i`). Fonts are self-hosted via `@fontsource-variable` imports in `Base.astro`.

### The cat

One SVG cat shape is drawn in three places and must stay visually identical: `Cat.astro` (static, with `mood` and `tone` props), `HeroCat.astro` (home page, pupils track the cursor), and `public/favicon.svg`. `Logo.astro` is a simplified silhouette of the same shape. If you change the geometry in one, change the others.

### Client-side JS

Only three components ship scripts, all plain `<script>` tags in `.astro` files (no framework): `HeroCat` (pupil tracking and the cursor readout in the hero's top row), `InstallPanel` (detects the visitor's OS and moves that platform to the top), `WindowDemo` (layout switcher, keys 1 to 4). Everything else, including animations and the load-in reveal, is CSS so content never depends on JS.

### Conventions

- Styles are scoped per component in `<style>` blocks; only shared primitives go in `global.css`.
- Breakpoints in use: `767px` (mobile) and `899px` (install panel stack). `prefers-reduced-motion` and `(hover: hover)` are respected globally and should be in new interactive work.
- Comments in the source explain intent (for example the footer cat's font-metric math). Keep that style when adding non-obvious positioning.
