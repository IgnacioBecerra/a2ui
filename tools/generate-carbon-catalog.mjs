/**
 * generate-carbon-catalog.mjs
 *
 * Generates an A2UI v0.9.1-compatible catalog JSON from three sources:
 *
 *   1. @carbon/web-components       — cds-* web components (custom-elements.json)
 *   2. @carbon/ibm-products-web-components — c4p-* web components (custom-elements.json)
 *   3. @carbon/charts (core)        — chart classes, auto-derived from GitHub source
 *
 * Usage:
 *   node tools/generate-carbon-catalog.mjs [--all] [--out <path>]
 *
 * Options:
 *   --all   Include every tag from both web-components manifests (large output).
 *           By default only the recipe-relevant subset of cds-* tags is included;
 *           all c4p-* and chart components are always included.
 *   --out   Output path (default: samples/agent/adk/carbon-recipes/catalog/carbon_catalog.json)
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------
const { values: args } = parseArgs({
  options: {
    all:  { type: 'boolean', default: false },
    out:  { type: 'string',  default: 'samples/agent/adk/carbon-recipes/catalog/carbon_catalog.json' },
  },
  strict: false,
});

// ---------------------------------------------------------------------------
// Recipe-relevant cds-* subset (used when --all is not set)
// ---------------------------------------------------------------------------
const RECIPE_CDS_COMPONENTS = new Set([
  'cds-button',
  'cds-combo-box',
  'cds-combo-box-item',
  'cds-contained-list',
  'cds-contained-list-item',
  'cds-dropdown',
  'cds-dropdown-item',
  'cds-grid',
  'cds-column',
  'cds-link',
  'cds-multi-select',
  'cds-multi-select-item',
  'cds-stack',
  'cds-structured-list',
  'cds-structured-list-body',
  'cds-structured-list-cell',
  'cds-structured-list-head',
  'cds-structured-list-header-cell',
  'cds-structured-list-header-row',
  'cds-structured-list-row',
  'cds-table',
  'cds-table-body',
  'cds-table-cell',
  'cds-table-head',
  'cds-table-header-cell',
  'cds-table-header-row',
  'cds-table-row',
  'cds-table-toolbar',
  'cds-table-toolbar-content',
  'cds-table-toolbar-search',
  'cds-tile',
]);

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const COMPONENT_COMMON_INLINE = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Unique identifier for this component instance.' },
  },
  required: ['id'],
};

/**
 * Convert a CEM attribute type string → JSON Schema snippet.
 */
function cemTypeToJsonSchema(cemType, attrName) {
  if (!cemType) {
    if (attrName === 'gap') return { type: ['number', 'string'] };
    return { type: 'string' };
  }
  const t = cemType.trim();
  if (t === 'boolean') return { type: 'boolean' };
  if (t === 'number')  return { type: 'number' };
  if (/ColumnSpec|ColSpan|ColumnSpecSimple/.test(t)) return { type: ['number', 'string'] };
  if (t.includes('|') && t.includes('"')) {
    const values = t
      .split('|')
      .map((s) => s.trim().replace(/^"(.*)"$/, '$1'))
      .filter((s) => !s.startsWith('undefined') && s !== '');
    if (values.length > 0) return { type: 'string', enum: values };
  }
  return { type: 'string' };
}

/**
 * Build an A2UI catalog component entry from a CEM tag object.
 * key is the PascalCase discriminator value (e.g. "Grid", "ContainedList").
 */
function cemTagToComponent(tag, key) {
  const properties = { component: { const: key } };
  const required   = ['component'];

  for (const attr of tag.attributes ?? []) {
    if (['class', 'id', 'slot', 'style'].includes(attr.name)) continue;
    const schema = cemTypeToJsonSchema(attr.type, attr.name);
    if (attr.description) schema.description = attr.description;
    if (attr.default !== undefined && attr.default !== '""' && attr.default !== "''") {
      const raw = attr.default.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
      if (schema.type === 'boolean') schema.default = raw === 'true';
      else if (schema.type === 'number') schema.default = Number(raw);
      else if (schema.type === 'string' && raw !== '') schema.default = raw;
    }
    properties[attr.name] = schema;
  }

  properties['children'] = { $ref: '#/$defs/ChildList' };
  properties['text'] = {
    type: 'string',
    description: 'Optional inline text content (use instead of children for leaf nodes).',
  };

  return {
    type: 'object',
    description: tag.description ?? '',
    cdsTag: tag.name,  // The actual cds-*/c4p-* element tag name for rendering
    allOf: [
      COMPONENT_COMMON_INLINE,
      { type: 'object', properties, required },
    ],
  };
}

/**
 * Derive a PascalCase catalog key from a tag name, stripping a given prefix.
 */
function tagNameToKey(tagName, prefix) {
  return tagName
    .replace(new RegExp(`^${prefix}`), '')
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
}

// ---------------------------------------------------------------------------
// Source 1: @carbon/web-components  (cds-*)
// ---------------------------------------------------------------------------
function loadCdsComponents(all) {
  const cemPath = resolve(ROOT, 'node_modules/@carbon/web-components/custom-elements.json');
  let cem;
  try {
    cem = JSON.parse(readFileSync(cemPath, 'utf-8'));
  } catch {
    console.warn('⚠️  @carbon/web-components not installed — skipping cds-* components.');
    return {};
  }

  const allTags = cem.tags ?? [];
  const tags    = all ? allTags : allTags.filter((t) => RECIPE_CDS_COMPONENTS.has(t.name));
  const result  = {};

  for (const tag of tags) {
    const key = tagNameToKey(tag.name, 'cds-');
    result[key] = cemTagToComponent(tag, key);
  }

  console.log(`   cds-* components loaded: ${Object.keys(result).length} (of ${allTags.length} available)`);
  return result;
}

// ---------------------------------------------------------------------------
// Source 2: @carbon/ibm-products-web-components  (c4p-*)
// Includes all 64 tags — always included regardless of --all flag.
// The hand-written BigNumber entry is replaced by c4p-big-number.
// ---------------------------------------------------------------------------
function loadC4pComponents() {
  const cemPath = resolve(ROOT, 'node_modules/@carbon/ibm-products-web-components/custom-elements.json');
  let cem;
  try {
    cem = JSON.parse(readFileSync(cemPath, 'utf-8'));
  } catch {
    console.warn('⚠️  @carbon/ibm-products-web-components not installed — skipping c4p-* components.');
    return {};
  }

  const tags   = cem.tags ?? [];
  const result = {};

  for (const tag of tags) {
    // Skip demo/preview stubs that have no real tag name
    if (!tag.name || !tag.name.startsWith('c4p-')) continue;
    const key = tagNameToKey(tag.name, 'c4p-');
    result[key] = cemTagToComponent(tag, key);
  }

  console.log(`   c4p-* components loaded: ${Object.keys(result).length} (of ${tags.length} available)`);
  return result;
}

// ---------------------------------------------------------------------------
// Source 3: @carbon/charts (core) — auto-derived from GitHub source
//
// Strategy:
//   a) Fetch packages/core/src/charts/*.ts — one file per chart class.
//      Each file has exactly one class: `export class XxxChart extends YyyChart`.
//      The constructor signature is: `ChartConfig<XxxChartOptions>`.
//   b) Fetch packages/core/src/interfaces/charts.ts and extract, per interface,
//      the top-level optional keys it declares directly (not inherited).
//   c) Build a catalog entry per chart with:
//        - data: ChartTabularData (array of records)
//        - options: object with the specific top-level keys for that chart type
//          plus the shared BaseChartOptions fields (title, height, width, theme, etc.)
//
// This is fully automated — no chart name is hardcoded.
// ---------------------------------------------------------------------------

const CHARTS_GITHUB_RAW = 'https://raw.githubusercontent.com/carbon-design-system/carbon-charts/main/packages/core/src';
const CHARTS_GITHUB_API = 'https://api.github.com/repos/carbon-design-system/carbon-charts/contents/packages/core/src/charts';

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.text();
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.json();
}

/**
 * Parse the interfaces/charts.ts source and return a map of:
 *   interfaceName → string[] of top-level property keys declared directly on that interface
 *   (not inherited — we only capture what's new in each interface)
 */
function parseChartOptionsInterfaces(src) {
  const result = {};
  // Match each interface block: "export interface FooOptions ... { ... }"
  // We use a simple brace-counting parser — TypeScript AST would be overkill here.
  const ifaceRegex = /export interface (\w+)\s+extends[^{]*\{/g;
  let match;
  while ((match = ifaceRegex.exec(src)) !== null) {
    const name  = match[1];
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    const body = src.slice(start, i - 1);
    // Extract direct property names: lines starting with an identifier followed by ?:
    const propRegex = /^\s{1,2}(\w+)\??:/gm;
    const props = [];
    let pm;
    while ((pm = propRegex.exec(body)) !== null) {
      props.push(pm[1]);
    }
    result[name] = props;
  }
  return result;
}

/**
 * Given a chart source file, extract:
 *   - className  e.g. "AreaChart"
 *   - optionsType e.g. "AreaChartOptions"  (from constructor generic)
 *   - description from leading JSDoc if present
 */
function parseChartFile(src) {
  const classMatch = src.match(/export class (\w+Chart)\s+extends/);
  if (!classMatch) return null;
  const className = classMatch[1];

  // Constructor: ChartConfig<XxxChartOptions>
  const ctorMatch = src.match(/ChartConfig<(\w+)>/);
  const optionsType = ctorMatch ? ctorMatch[1] : 'BaseChartOptions';

  // JSDoc above class declaration
  const docMatch = src.match(/\/\*\*([\s\S]*?)\*\/\s*export class/);
  const description = docMatch
    ? docMatch[1].replace(/\s*\*\s?/g, ' ').trim()
    : `${className} from @carbon/charts.`;

  return { className, optionsType, description };
}

/**
 * Build the options JSON Schema for a chart, merging base fields with
 * the chart-specific top-level keys.
 */
function buildChartOptionsSchema(specificKeys) {
  // Shared base props that every chart supports — derived from BaseChartOptions
  const baseProps = {
    title:     { type: 'string',  description: 'Chart title displayed above the chart.' },
    height:    { type: 'string',  description: 'CSS height string, e.g. "400px" or "100%".' },
    width:     { type: 'string',  description: 'CSS width string, e.g. "100%" (default).' },
    theme:     { type: 'string',  enum: ['g100', 'g90', 'g10', 'white'], description: 'Carbon chart theme.' },
    animations:{ type: 'boolean', default: true, description: 'Enable/disable entry animations.' },
    resizable: { type: 'boolean', default: true, description: 'Allow chart to resize with container.' },
    legend:    { type: 'object',  description: 'Legend configuration.', additionalProperties: true },
    tooltip:   { type: 'object',  description: 'Tooltip configuration.', additionalProperties: true },
    toolbar:   { type: 'object',  description: 'Toolbar configuration.', additionalProperties: true },
    color:     { type: 'object',  description: 'Color scale and pairing options.', additionalProperties: true },
  };

  // Axis chart additions — present when the options type extends AxisChartOptions
  const axisProps = {
    axes:      { type: 'object', description: 'Axes configuration (bottom, left, right, top).', additionalProperties: true },
    grid:      { type: 'object', description: 'Grid line configuration.', additionalProperties: true },
    zoomBar:   { type: 'object', description: 'Zoom bar configuration.', additionalProperties: true },
  };

  // Per-chart specific keys — represented as permissive objects since their
  // inner shape varies and the LLM / recipe author will use the Carbon docs.
  const specificProps = {};
  for (const key of specificKeys ?? []) {
    if (key in baseProps || key in axisProps) continue; // already covered
    specificProps[key] = {
      type: 'object',
      description: `${key} options specific to this chart type. See @carbon/charts docs.`,
      additionalProperties: true,
    };
  }

  return {
    type: 'object',
    description: 'Chart options. See @carbon/charts BaseChartOptions for the full schema.',
    properties: { ...baseProps, ...axisProps, ...specificProps },
    additionalProperties: true,
  };
}

async function loadChartsComponents() {
  console.log('   Fetching @carbon/charts component list from GitHub...');
  let files;
  try {
    files = await fetchJson(CHARTS_GITHUB_API);
  } catch (e) {
    console.warn(`⚠️  Could not fetch chart file list: ${e.message} — skipping charts.`);
    return {};
  }

  // Fetch interfaces/charts.ts to extract per-interface property keys
  let interfaceMap = {};
  try {
    const ifaceSrc = await fetchText(`${CHARTS_GITHUB_RAW}/interfaces/charts.ts`);
    interfaceMap = parseChartOptionsInterfaces(ifaceSrc);
  } catch (e) {
    console.warn(`⚠️  Could not fetch charts interface file: ${e.message}`);
  }

  const tsFiles = files.filter((f) => f.name.endsWith('.ts') && f.name !== 'index.ts');
  const result  = {};

  await Promise.all(
    tsFiles.map(async (file) => {
      try {
        const src  = await fetchText(`${CHARTS_GITHUB_RAW}/charts/${file.name}`);
        const info = parseChartFile(src);
        if (!info) return;

        const { className, optionsType, description } = info;
        const specificKeys = interfaceMap[optionsType] ?? [];
        const optionsSchema = buildChartOptionsSchema(specificKeys);

        result[className] = {
          type: 'object',
          description,
          allOf: [
            COMPONENT_COMMON_INLINE,
            {
              type: 'object',
              properties: {
                component: { const: className },
                data: {
                  type: 'array',
                  description:
                    'ChartTabularData: array of records. Each record is an object whose keys depend ' +
                    'on the chart type — typically includes "group" (string) and "value" (number). ' +
                    'Axis charts also use "date" or a key mapped by options.axes.',
                  items: { type: 'object', additionalProperties: true },
                },
                options: optionsSchema,
              },
              required: ['component', 'data'],
            },
          ],
        };
      } catch (e) {
        console.warn(`   ⚠️  Skipping ${file.name}: ${e.message}`);
      }
    })
  );

  console.log(`   @carbon/charts components derived: ${Object.keys(result).length}`);
  return result;
}

// ---------------------------------------------------------------------------
// Span — hand-written (no web component equivalent, used in recipes as a
// typography primitive)
// ---------------------------------------------------------------------------
function spanComponent() {
  return {
    type: 'object',
    description: 'A text element rendered with a Carbon type token (e.g. heading-03, body-compact-01).',
    cdsTag: 'span',  // Rendered as a native <span> with Carbon type token styling
    allOf: [
      COMPONENT_COMMON_INLINE,
      {
        type: 'object',
        properties: {
          component: { const: 'Span' },
          text: { type: 'string', description: 'The text to display.' },
          typeToken: {
            type: 'string',
            description: 'Carbon type token.',
            examples: ['heading-01','heading-02','heading-03','body-compact-01','body-01','label-01','caption-01'],
          },
        },
        required: ['component', 'text'],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
(async () => {
  console.log('🔧  Generating Carbon A2UI catalog...\n');

  // 1. cds-* web components
  const cdsComponents = loadCdsComponents(args.all);

  // 2. c4p-* IBM Products web components (replaces hand-written BigNumber)
  const c4pComponents = loadC4pComponents();

  // 3. @carbon/charts — auto-derived from GitHub source
  const chartComponents = await loadChartsComponents();

  // 4. Span — hand-written typography primitive used in recipes
  const span = { Span: spanComponent() };

  // Merge: cds wins over nothing, c4p wins over cds for same logical key,
  // charts and span are always additive (no key collisions expected).
  const components = {
    ...cdsComponents,
    ...c4pComponents,
    ...chartComponents,
    ...span,
  };

  console.log(`\n   Total components in catalog: ${Object.keys(components).length}`);

  const catalog = {
    $schema:   'https://json-schema.org/draft/2020-12/schema',
    $id:       'https://a2ui.org/samples/carbon-recipes/catalog.json',
    catalogId: 'https://a2ui.org/samples/carbon-recipes/catalog.json',
    title:     'A2UI Carbon Catalog',
    description:
      'Auto-generated A2UI catalog combining @carbon/web-components (cds-*), ' +
      '@carbon/ibm-products-web-components (c4p-*), and @carbon/charts core chart classes. ' +
      'Chart entries are derived from the @carbon/charts GitHub source — no hand-writing required.',
    generatedAt: new Date().toISOString(),
    sources: {
      'cds-*':    '@carbon/web-components custom-elements.json',
      'c4p-*':    '@carbon/ibm-products-web-components custom-elements.json',
      'charts':   'https://github.com/carbon-design-system/carbon-charts (auto-derived)',
    },
    components,
    $defs: {
      CatalogComponentCommon: {
        type: 'object',
        properties: { id: { type: 'string', description: 'Unique component identifier.' } },
        required: ['id'],
      },
      ChildList: {
        type: 'array',
        description: 'IDs of child components rendered inside this element.',
        items: { type: 'string' },
      },
      anyComponent: {
        oneOf: Object.keys(components).map((key) => ({ $ref: `#/components/${key}` })),
        discriminator: { propertyName: 'component' },
      },
      theme: {
        type: 'object',
        description: 'Optional theme parameters for the surface.',
        properties: {
          colorScheme: { type: 'string', enum: ['light', 'dark', 'system'], default: 'system' },
        },
        additionalProperties: true,
      },
    },
  };

  const outPath = resolve(ROOT, args.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(catalog, null, 2), 'utf-8');

  console.log(`\n✅  Catalog written to ${outPath}`);
  console.log(`   cds-* : ${Object.keys(cdsComponents).length}`);
  console.log(`   c4p-* : ${Object.keys(c4pComponents).length}`);
  console.log(`   charts: ${Object.keys(chartComponents).length}`);
  console.log(`   other : ${Object.keys(span).length} (Span)`);
  console.log(`   total : ${Object.keys(components).length}`);
})();
