/**
 * Carbon A2UI catalog — single entry point.
 *
 * Importing this module:
 *   1. Registers all Carbon web components (cds-*, c4p-*) needed by the catalog.
 *   2. Registers the single `a2ui-carbon-element` custom element that renders any
 *      Carbon component generically — no per-component wrappers needed.
 *   3. Exports `carbonCatalog` and `CARBON_CATALOG_ID` for use with MessageProcessor.
 *
 * A developer integrating this catalog only needs:
 *
 *   import '@carbon/styles/css/styles.css';
 *   import { carbonCatalog } from './catalog/index.js';
 *   // pass carbonCatalog to new MessageProcessor([carbonCatalog], ...)
 *
 * Adding new Carbon components requires only regenerating carbon_catalog.json.
 * No code changes needed here.
 */

// ── Carbon web component registrations ───────────────────────────────────────
import '@carbon/web-components/es/components/button/index.js';
import '@carbon/web-components/es/components/grid/index.js';
import '@carbon/web-components/es/components/stack/index.js';
import '@carbon/web-components/es/components/tile/index.js';
import '@carbon/web-components/es/components/link/index.js';
import '@carbon/web-components/es/components/contained-list/index.js';
import '@carbon/web-components/es/components/structured-list/index.js';
import '@carbon/web-components/es/components/data-table/index.js';
import '@carbon/web-components/es/components/dropdown/index.js';
import '@carbon/web-components/es/components/combo-box/index.js';
import '@carbon/web-components/es/components/multi-select/index.js';

// ── IBM Products web component registrations ─────────────────────────────────
import '@carbon/ibm-products-web-components/es/components/big-number/index.js';

// ── Public API ────────────────────────────────────────────────────────────────
export {carbonCatalog, CARBON_CATALOG_ID} from './carbon-catalog.js';
