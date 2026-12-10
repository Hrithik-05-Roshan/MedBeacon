# Accessibility Architecture (`docs/ACCESSIBILITY.md`)

MedBeacon targets **WCAG 2.2 Level AA** across all landing, error, and operational workspace routes (`/`, `/404`, `/app/*`).

## 1. Semantic Landmarks, Headings & Navigation

- **Landmarks & Skip Link ([public/index.html](../public/index.html), [public/app.html](../public/app.html), [public/404.html](../public/404.html))**: Every entry document includes a visible-on-focus `.skip-link`, `<header>`, `<main id="main" tabindex="-1">`, and workspace navigation landmarks (`<nav id="sidebar">`, `<nav id="breadcrumb">`).
- **Single Heading Hierarchy**: Each rendered `/app/*` route renders strictly one visible `<h1>` and updates document/focus cleanly via `focusRouteHeading`.

## 2. Keyboard Interaction, Focus Management & Search

- **Keyboard Shortcuts & Popovers ([public/js/app/sidebar.js](../public/js/app/sidebar.js))**:
  - `Ctrl/Cmd+K` focuses `#search` (opening the responsive mobile drawer when triggered on small viewports).
  - `Escape` dismisses the `#quick-settings` popover (restoring focus to `#brand-btn`), closes an active mobile drawer, or clears `#search`.
  - Mobile drawer sets `inert` on `#main` and `#mobilebar` while active and traps `Tab`/`Shift+Tab` focus cleanly within the drawer.
- **Non-Stealing Live Filtering**: Typing into `#search` filters active data views debounced without recreating the search input or stealing DOM focus.

## 3. Unique Action Names, Live Regions & Chart Disclosure Semantics

- **Contextual Action Labels (WCAG 2.4.4 / 2.5.3)**: Repeated action controls in data tables and feeds pair concise visible labels with descriptive `aria-label` attributes beginning with the exact visible label:
  - Forecast inspection ([forecasts.js](../public/js/app/views/forecasts.js)): `Inspect <facilityId> <medicineId>`
  - Priority decision links ([dashboard.js](../public/js/render/dashboard.js)): `Inspect <title>`
  - Redistribution actions ([workspaces.js](../public/js/render/workspaces.js)): `Propose Transfer <medicineId> from <source> to <destination> lot <lotNumber>` and `<action> transfer <id>`
  - Procurement actions ([procurement.js](../public/js/render/procurement.js)): `Create Simulated PO for <medicineId> at <facilityId>` and `<action> simulated PO <id>`
- **Polite Live Regions (WCAG 4.1.3)**: Dynamic response containers in [advisor.js](../public/js/app/views/advisor.js) (`aria-label="Advisor response"`) and [simulate.js](../public/js/app/views/simulate.js) (`aria-label="Simulation results"`) declare `role="region"` and `aria-live="polite"`, complementing notification status alerts.
- **Accessible SVG Charts & Tables (WCAG 1.1.1 / 1.3.1 / 4.1.2, [chartBase.js](../public/js/render/chartBase.js))**:
  - Charts render pure inline `<svg>` with `role="img"`, `aria-labelledby`, `<title>`, `<desc>`, and zero inline `style` attributes.
  - Each chart card binds a disclosure button (`aria-pressed`, `aria-expanded`, `aria-controls="chart-table-<n>"`) to a keyboard-scrollable (`tabindex="0"`) data table containing `<caption class="sr-only">` and `<th scope="col">`.

## 4. Visual Contrast & Color Independence (WCAG 1.4.1 / 1.4.3 / 1.4.11)

- **Color-Blind Safe Badges ([labels.js](../public/js/render/labels.js), [icons.js](../public/js/render/icons.js))**: Every urgency/workflow badge pairs an inline SVG glyph + explicit text label + semantic surface tone.
- **Verified Text & UI Control Contrast ([base.css](../public/css/base.css), [app-shell.css](../public/css/app-shell.css), [landing.css](../public/css/landing.css), [landing-sections.css](../public/css/landing-sections.css))**:
  - All foreground/background text token pairs satisfy `>= 4.5:1`.
  - UI input and interactive border/focus tokens (`--border-input`, `--line-strong` `#8a8a85` across both `--surface` and `--surface-2`, `--focus`, `.hero-secondary-btn`, `.pause-tabs-btn`, `.feature-tab`) satisfy `>= 3.0:1`.

## 5. Automated Accessibility Testing & Boundaries

- [tests/frontend/a11y.test.ts](../tests/frontend/a11y.test.ts): Executes `axe-core` across `public/index.html`, `public/404.html`, and all 11 `/app/*` routes (asserting zero violations).
- [tests/frontend/a11yAndSearch.test.ts](../tests/frontend/a11yAndSearch.test.ts): Enforces unique `<label for>` bindings, table `<caption>` completeness, unique `aria-label` prefixes across action buttons/links, `aria-live="polite"` response regions, `Escape` focus restoration, and non-stealing search focus.
- [tests/frontend/charts.test.ts](../tests/frontend/charts.test.ts): Verifies chart `aria-controls` / `aria-expanded` / `aria-pressed` synchronization, `tabindex="0"` table scroll wrappers, and zero inline `style` attributes.
- [tests/frontend/contrast.test.ts](../tests/frontend/contrast.test.ts): Computes exact WCAG contrast ratios across CSS custom properties (`>= 4.5:1` text, `>= 3.0:1` borders and focus rings).
- **Verification Scope Boundary**: All automated UI checks execute in headless JSDOM; live Chromium rendering and real assistive-technology screen-reader passes (NVDA/JAWS/VoiceOver) remain outside headless CI automation.
