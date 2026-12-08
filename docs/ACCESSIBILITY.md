# Accessibility Architecture (`docs/ACCESSIBILITY.md`)

MedBeacon targets **WCAG 2.2 Level AA** across all landing, error, and workspace views:

1. **Landmarks & Single Heading**: Semantic `<header>`, `<nav id="sidebar">`, `<main id="main" tabindex="-1">`, `<nav id="breadcrumb">`, `.skip-link`, and strictly one visible `<h1>` per active route (`focusRouteHeading`).
2. **Keyboard & Drawer Focus Trap (`public/js/app/sidebar.js`)**: `Ctrl/Cmd+K` focuses `#search` (opening the mobile drawer on small viewports); `Escape` dismisses popovers (restoring focus to `#brand-btn`), mobile drawer, or search query; mobile drawer sets `inert` on `#main` and `#mobilebar` and traps `Tab`/`Shift+Tab`.
3. **Color-Blind Safe Badges & Contrast (`tests/frontend/contrast.test.ts`)**: Every status badge pairs SVG icon + explicit text label + semantic tone; all CSS token pairs satisfy `>= 4.5:1` text contrast and `>= 3:1` UI border/focus contrast.
4. **Accessible SVG Charts & Tables (`public/js/render/charts.js`, `public/js/render/views.js`)**: Every SVG chart includes `role="img"`, `aria-labelledby`, `<title>`, `<desc>`, zero inline `style`, and a `"View as data table"` toggle rendering exact figures in `<table>` markup; data tables include screen-reader `<caption class="sr-only">` labels and unique `<label for>` bindings.
5. **Automated Enforcement (`tests/frontend/a11y.test.ts`, `tests/frontend/a11yAndSearch.test.ts`)**: Runs `axe-core` across `public/index.html`, `public/404.html`, and all 11 `/app/*` views asserting zero violations, plus verifies unique label associations, table captions, Escape focus restoration, and non-stealing live `#search` filtering.
