/**
 * generate-carbon-catalog.mjs
 *
 * Reads @carbon/web-components custom-elements.json and emits an A2UI v0.9.1-compatible
 * catalog JSON for a curated subset of Carbon components used by the ai-recipe demos.
 *
 * Usage:
 *   node tools/generate-carbon-catalog.mjs [--all] [--out <path>]
 *
 * Options:
 *   --all   Include every tag in custom-elements.json (large output).
 *           By default only the recipe-relevant subset is emitted.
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
    all: { type: 'boolean', default: false },
    out: { type: 'string', default: 'samples/agent/adk/carbon-recipes/catalog/carbon_catalog.json' },
  },
  strict: false,
});

// ---------------------------------------------------------------------------
// Components selected for the ai-recipe demos
// ---------------------------------------------------------------------------
const RECIPE_COMPONENTS = new Set([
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
// Map CEM attribute types → JSON Schema types
// ---------------------------------------------------------------------------
function cemTypeToJsonSchema(cemType, attrName) {
  if (!cemType) {
    // gap is a spacing number; anything else without a type is a permissive string
    if (attrName === 'gap') return { type: ['number', 'string'] };
    return { type: 'string' };
  }
  const t = cemType.trim();
  if (t === 'boolean') return { type: 'boolean' };
  if (t === 'number') return { type: 'number' };
  // Grid breakpoint types (ColumnSpec, ColSpan, etc.) — accept number or string
  if (/ColumnSpec|ColSpan|ColumnSpecSimple/.test(t)) {
    return { type: ['number', 'string'] };
  }
  // enum — e.g. '"sm" | "md" | "lg"'
  if (t.includes('|') && t.includes('"')) {
    const values = t
      .split('|')
      .map((s) => s.trim().replace(/^"(.*)"$/, '$1'))
      .filter((s) => !s.startsWith('undefined') && s !== '');
    if (values.length > 0) return { type: 'string', enum: values };
  }
  return { type: 'string' };
}

// ---------------------------------------------------------------------------
// Inline schema for the ComponentCommon fields (replaces the external $ref to
// common_types.json so the jsonschema referencing registry can always resolve
// it regardless of network availability or catalog $id base URI).
// ---------------------------------------------------------------------------
const COMPONENT_COMMON_INLINE = {
  type: 'object',
  properties: {
    id: {
      type: 'string',
      description: 'Unique identifier for this component instance.',
    },
  },
  required: ['id'],
};

// ---------------------------------------------------------------------------
// Convert a CEM tag → A2UI catalog component schema
// key is the PascalCase catalog key (e.g. "Grid") used as the component
// discriminator value — must match what the LLM emits and the client reads.
// ---------------------------------------------------------------------------
function cemTagToComponent(tag, key) {
  const properties = {
    component: { const: key },
  };
  const required = ['component'];

  for (const attr of tag.attributes ?? []) {
    if (['class', 'id', 'slot', 'style'].includes(attr.name)) continue;
    const schema = cemTypeToJsonSchema(attr.type, attr.name);
    if (attr.description) schema.description = attr.description;
    if (attr.default !== undefined && attr.default !== '""' && attr.default !== "''") {
      const raw = attr.default.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
      // Only set default for simple scalars
      if (schema.type === 'boolean') schema.default = raw === 'true';
      else if (schema.type === 'number') schema.default = Number(raw);
      else if (schema.type === 'string' && raw !== '') schema.default = raw;
    }
    properties[attr.name] = schema;
  }

  // Use the local ChildList $ref so extract_ref_fields can discover topology edges
  properties['children'] = { $ref: '#/$defs/ChildList' };
  properties['text'] = {
    type: 'string',
    description: 'Optional inline text content (use instead of children for leaf nodes).',
  };

  return {
    type: 'object',
    description: tag.description ?? '',
    allOf: [
      COMPONENT_COMMON_INLINE,
      {
        type: 'object',
        properties,
        required,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
const cemPath = resolve(ROOT, 'node_modules/@carbon/web-components/custom-elements.json');
const cem = JSON.parse(readFileSync(cemPath, 'utf-8'));

const allTags = cem.tags ?? [];
const selectedTags = args.all
  ? allTags
  : allTags.filter((t) => RECIPE_COMPONENTS.has(t.name));

if (selectedTags.length === 0) {
  console.error('No matching tags found. Is @carbon/web-components installed?');
  process.exit(1);
}

const components = {};
for (const tag of selectedTags) {
  // Use PascalCase component key derived from cds- prefix strip + TitleCase
  const key = tag.name
    .replace(/^cds-/, '')
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
  components[key] = cemTagToComponent(tag, key);
}

// Also add a synthetic BigNumber component (Carbon pattern: number + label in a tile)
components['BigNumber'] = {
  type: 'object',
  description:
    'A large prominent metric display pairing a numeric value with a descriptive label. Renders using a cds-tile with Carbon typography tokens.',
  allOf: [
    COMPONENT_COMMON_INLINE,
    {
      type: 'object',
      properties: {
        component: { const: 'BigNumber' },
        value: { type: 'number', description: 'The main numeric value to display.' },
        total: { type: 'number', description: 'Optional denominator/total for fractional display.' },
        label: { type: 'string', description: 'Descriptive label shown below the number.' },
        size: { type: 'string', enum: ['default', 'lg'], default: 'default' },
        percentage: { type: 'boolean', default: false },
        trending: { type: 'boolean', default: false },
        loading: { type: 'boolean', default: false },
        fractionDigits: { type: 'number', default: 1 },
        locale: { type: 'string', default: 'en-US' },
      },
      required: ['component', 'value', 'label'],
    },
  ],
};

// Span (text with Carbon type token)
components['Span'] = {
  type: 'object',
  description: 'A text element rendered with a Carbon type token (e.g., heading-03, body-compact-01).',
  allOf: [
    COMPONENT_COMMON_INLINE,
    {
      type: 'object',
      properties: {
        component: { const: 'Span' },
        text: { type: 'string', description: 'The text to display.' },
        typeToken: {
          type: 'string',
          description: 'Carbon type token (e.g., heading-03, body-compact-01, label-01).',
          examples: ['heading-01', 'heading-02', 'heading-03', 'body-compact-01', 'body-01', 'label-01', 'caption-01'],
        },
      },
      required: ['component', 'text'],
    },
  ],
};

// DataTable (wrapper around cds-table with toolbar)
components['DataTable'] = {
  type: 'object',
  description: 'A data table for displaying structured tabular data with optional toolbar and filtering.',
  allOf: [
    COMPONENT_COMMON_INLINE,
    {
      type: 'object',
      properties: {
        component: { const: 'DataTable' },
        size: { type: 'string', enum: ['xs', 'sm', 'md', 'lg', 'xl'], default: 'md' },
        useZebraStyles: { type: 'boolean', default: false },
        stickyHeader: { type: 'boolean', default: false },
        title: { type: 'string', description: 'Optional table title.' },
        description: { type: 'string', description: 'Optional table description.' },
      },
      required: ['component'],
    },
  ],
};

// DonutChart — placeholder chart component used in recipe demos
components['DonutChart'] = {
  type: 'object',
  description: 'A donut/pie chart for visualising proportional data.',
  allOf: [
    COMPONENT_COMMON_INLINE,
    {
      type: 'object',
      properties: {
        component: { const: 'DonutChart' },
        title: { type: 'string', description: 'Chart title.' },
        height: { type: 'string', description: 'CSS height (e.g. "400px").' },
      },
      required: ['component'],
    },
  ],
};

// AreaChart — placeholder chart component used in recipe demos
components['AreaChart'] = {
  type: 'object',
  description: 'An area/time-series chart for visualising trends over time.',
  allOf: [
    COMPONENT_COMMON_INLINE,
    {
      type: 'object',
      properties: {
        component: { const: 'AreaChart' },
        title: { type: 'string', description: 'Chart title.' },
        height: { type: 'string', description: 'CSS height (e.g. "400px").' },
      },
      required: ['component'],
    },
  ],
};

const catalog = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://a2ui.org/samples/carbon-recipes/catalog.json',
  catalogId: 'https://a2ui.org/samples/carbon-recipes/catalog.json',
  title: 'A2UI Carbon Web Components Catalog',
  description:
    'Auto-generated A2UI catalog derived from @carbon/web-components custom-elements.json. ' +
    'Components render as cds-* Carbon Design System web components.',
  components,
  $defs: {
    CatalogComponentCommon: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Unique component identifier.' },
      },
      required: ['id'],
    },
    // ChildList is used by the children property of all container components.
    // The extract_ref_fields() function in the SDK detects $ref ending in /ChildList
    // to mark a field as a topology edge (list of child component IDs).
    ChildList: {
      type: 'array',
      description: 'IDs of child components rendered inside this element.',
      items: { type: 'string' },
    },
    // Required by server_to_client.json — components array items ref this
    anyComponent: {
      oneOf: Object.keys(components).map((key) => ({ $ref: `#/components/${key}` })),
      discriminator: { propertyName: 'component' },
    },
    // Required by server_to_client.json createSurface.theme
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

console.log(`✅  Carbon catalog written to ${outPath}`);
console.log(`   Components: ${Object.keys(components).length}`);
console.log(`   Tags processed: ${selectedTags.length}`);
