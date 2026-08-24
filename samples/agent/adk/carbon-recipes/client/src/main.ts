/**
 * Entry point for the Carbon Recipes A2UI demo client.
 *
 * As a developer integrating a Carbon A2UI catalog, this is all you need:
 *   1. Carbon global styles (design tokens + IBM Plex Sans).
 *   2. The catalog package — registers all cds-*, c4p-*, and a2ui-carbon-* elements.
 *   3. Your app element.
 *
 * No individual component imports. No per-element wiring.
 */

// ── 1. Carbon global styles ──────────────────────────────────────────────────
import '@carbon/styles/css/styles.css';
import '@carbon/charts/styles.css';

// ── 2. Carbon A2UI catalog (registers everything) ────────────────────────────
import './catalog/index.js';

// ── 3. App element ───────────────────────────────────────────────────────────
// Also registers cds-tag and cds-textarea used by the chat UI itself.
import '@carbon/web-components/es/components/tag/index.js';
import '@carbon/web-components/es/components/textarea/index.js';
import './carbon-recipes-app.js';
