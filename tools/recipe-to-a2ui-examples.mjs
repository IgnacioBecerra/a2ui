/**
 * recipe-to-a2ui-examples.mjs
 *
 * Transforms ai-recipe JSON objects (schema-version 2.0.0) into A2UI v0.9.1
 * few-shot example JSON files that the carbon-recipes agent can load as
 * `examples_path` files.
 *
 * Each recipe becomes ONE A2UI example: a JSON array of A2UI messages
 * (createSurface + updateComponents + updateDataModel).
 *
 * Usage:
 *   node tools/recipe-to-a2ui-examples.mjs \
 *     --recipes <path-to-recipes.json> \
 *     --out     samples/agent/adk/carbon-recipes/examples/0.9.1
 *
 * The recipe component tree uses a flat array + childIds; this script walks
 * that tree and converts each node to an A2UI component definition.
 *
 * Component type mapping (recipe type → A2UI component name):
 *   grid            → Grid         (renders as cds-grid)
 *   column          → Column       (renders as cds-column)
 *   stack           → Stack        (renders as cds-stack)
 *   tile            → Tile         (renders as cds-tile)
 *   span            → Span         (renders as <span> with Carbon type token)
 *   bigNumber       → BigNumber    (custom compound component)
 *   link            → Link         (renders as cds-link)
 *   structuredList  → StructuredList
 *   containedList   → ContainedList
 *   dataTable       → DataTable
 *   dropdown        → Dropdown
 *   combobox        → ComboBox
 *   multiSelect     → MultiSelect
 *   areaChart       → AreaChart    (placeholder)
 *   barChart        → BarChart     (placeholder)
 *   donutChart      → DonutChart   (placeholder)
 *   ... (other chart types passed through as-is)
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------
const { values: args } = parseArgs({
  options: {
    recipes: { type: 'string', default: 'samples/agent/adk/carbon-recipes/recipes.json' },
    out: { type: 'string', default: 'samples/agent/adk/carbon-recipes/examples/0.9.1' },
  },
  strict: false,
});

// ---------------------------------------------------------------------------
// Recipe component type → A2UI component name
// ---------------------------------------------------------------------------
const TYPE_MAP = {
  grid: 'Grid',
  column: 'Column',
  stack: 'Stack',
  tile: 'Tile',
  span: 'Span',
  bigNumber: 'BigNumber',
  link: 'Link',
  structuredList: 'StructuredList',
  containedList: 'ContainedList',
  dataTable: 'DataTable',
  dropdown: 'Dropdown',
  combobox: 'ComboBox',
  multiSelect: 'MultiSelect',
  // Charts — direct passthrough
  areaChart: 'AreaChart',
  barChart: 'BarChart',
  comboChart: 'ComboChart',
  stackedAreaChart: 'StackedAreaChart',
  alluvialChart: 'AlluvialChart',
  boxplotChart: 'BoxplotChart',
  bulletChart: 'BulletChart',
  circlePackChart: 'CirclePackChart',
  gaugeChart: 'GaugeChart',
  heatmapChart: 'HeatmapChart',
  histogramChart: 'HistogramChart',
  pieChart: 'PieChart',
  radarChart: 'RadarChart',
  treemapChart: 'TreemapChart',
  meterChart: 'MeterChart',
  lollipopChart: 'LollipopChart',
  donutChart: 'DonutChart',
};

// ---------------------------------------------------------------------------
// Map a recipe component node → A2UI component object
// ---------------------------------------------------------------------------
function mapComponent(node) {
  const { id, type, props = {}, childIds = [] } = node;
  const component = TYPE_MAP[type] || type;

  const a2uiNode = { id, component };

  // Transfer props
  if (component === 'Span') {
    if (props.children != null) a2uiNode.text = props.children;
    if (props.typeToken) a2uiNode.typeToken = props.typeToken;
  } else if (component === 'Link') {
    if (props.children != null) a2uiNode.text = props.children;
    if (props.href) a2uiNode.href = props.href;
    if (props.disabled) a2uiNode.disabled = props.disabled;
  } else if (component === 'BigNumber') {
    Object.assign(a2uiNode, props);
    delete a2uiNode.children; // not a child ref in BigNumber
  } else if (component === 'Stack') {
    if (props.gap != null) a2uiNode.gap = props.gap;
    if (props.orientation) a2uiNode.orientation = props.orientation;
  } else if (component === 'Grid') {
    if (props.condensed) a2uiNode.condensed = props.condensed;
    if (props.fullWidth) a2uiNode['full-width'] = props.fullWidth;
    if (props.narrow) a2uiNode.narrow = props.narrow;
  } else if (component === 'Column') {
    if (props.sm != null) a2uiNode.sm = props.sm;
    if (props.md != null) a2uiNode.md = props.md;
    if (props.lg != null) a2uiNode.lg = props.lg;
  } else if (component === 'Tile') {
    // no special props; children handle layout
  } else if (component === 'ContainedList') {
    if (props.label) a2uiNode.label = props.label;
    if (props.kind) a2uiNode.kind = props.kind;
    if (props.size) a2uiNode.size = props.size;
  } else if (component === 'StructuredList') {
    if (props.selection != null) a2uiNode['selection-name'] = props.selection ? 'selection' : '';
    if (props.flush != null) a2uiNode.flush = props.flush;
  } else if (component === 'DataTable') {
    if (props.size) a2uiNode.size = props.size;
    if (props.useZebraStyles) a2uiNode['use-zebra-styles'] = props.useZebraStyles;
    if (props.stickyHeader) a2uiNode['sticky-header'] = props.stickyHeader;
  } else if (component === 'Dropdown') {
    if (props.titleText) a2uiNode['title-text'] = props.titleText;
    if (props.label) a2uiNode.label = props.label;
    if (props.size) a2uiNode.size = props.size;
    if (props.disabled) a2uiNode.disabled = props.disabled;
  } else if (component === 'ComboBox') {
    if (props.titleText) a2uiNode['title-text'] = props.titleText;
    if (props.placeholder) a2uiNode.placeholder = props.placeholder;
    if (props.size) a2uiNode.size = props.size;
  } else if (component === 'MultiSelect') {
    if (props.titleText) a2uiNode['title-text'] = props.titleText;
    if (props.label) a2uiNode.label = props.label;
    if (props.size) a2uiNode.size = props.size;
  } else {
    // Charts and unknowns — pass through all props
    Object.assign(a2uiNode, props);
  }

  // Map childIds → children array
  if (childIds.length > 0) {
    a2uiNode.children = childIds;
  }

  return a2uiNode;
}

// ---------------------------------------------------------------------------
// Find the root component (the one whose id is not referenced by any childId)
// ---------------------------------------------------------------------------
function findRoot(components) {
  const allChildIds = new Set(components.flatMap((c) => c.childIds ?? []));
  const roots = components.filter((c) => !allChildIds.has(c.id));
  return roots[0] ?? components[0];
}

// ---------------------------------------------------------------------------
// Convert one recipe → A2UI message array
// ---------------------------------------------------------------------------
function recipeToA2ui(recipe) {
  const surfaceId = recipe.name
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');

  const catalogId = 'https://a2ui.org/samples/carbon-recipes/catalog.json';

  const createSurface = {
    version: 'v0.9.1',
    createSurface: {
      surfaceId,
      catalogId,
    },
  };

  // Build A2UI component list
  const a2uiComponents = recipe.components.map(mapComponent);

  // Ensure root is first (A2UI rule: parent before children, root first)
  const root = findRoot(recipe.components);
  const rootA2ui = a2uiComponents.find((c) => c.id === root.id);
  const rest = a2uiComponents.filter((c) => c.id !== root.id);

  // BFS-ordered component list so parents precede children
  const ordered = [];
  const queue = [rootA2ui];
  const visited = new Set();

  while (queue.length > 0) {
    const node = queue.shift();
    if (visited.has(node.id)) continue;
    visited.add(node.id);
    ordered.push(node);
    for (const childId of node.children ?? []) {
      const child = a2uiComponents.find((c) => c.id === childId);
      if (child && !visited.has(child.id)) queue.push(child);
    }
  }

  // Add any unvisited nodes (orphaned subtrees)
  for (const c of a2uiComponents) {
    if (!visited.has(c.id)) ordered.push(c);
  }

  const updateComponents = {
    version: 'v0.9.1',
    updateComponents: {
      surfaceId,
      components: ordered,
    },
  };

  // Seed updateDataModel with placeholder data for key components
  const dataModel = buildSeedData(recipe);

  const messages = [createSurface, updateComponents];

  if (Object.keys(dataModel).length > 0) {
    messages.push({
      version: 'v0.9.1',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: dataModel,
      },
    });
  }

  return messages;
}

// ---------------------------------------------------------------------------
// Build seed data model from recipe component props
// ---------------------------------------------------------------------------
function buildSeedData(recipe) {
  const data = {};
  for (const c of recipe.components) {
    if (c.type === 'bigNumber' && c.props.label != null) {
      data[c.props.label] = {
        value: c.props.value,
        total: c.props.total,
      };
    }
    if (c.type === 'containedList') {
      const key = c.props.label || 'list';
      data[key] = [];
    }
    if (c.type === 'structuredList') {
      const key = c.props.label || 'list';
      data[key] = [];
    }
    if (c.type === 'dropdown' && c.props.titleText) {
      data[c.props.titleText] = { items: [], selectedItem: null };
    }
    if (c.type === 'combobox' && c.props.titleText) {
      data[c.props.titleText] = { items: [], selectedItem: null };
    }
    if (c.type === 'multiSelect' && c.props.titleText) {
      data[c.props.titleText] = { items: [], selectedItems: [] };
    }
    if (c.type === 'dataTable' || c.type === 'table') {
      data['table'] = { headers: [], rows: [] };
    }
  }
  return data;
}

// ---------------------------------------------------------------------------
// Slug to filename
// ---------------------------------------------------------------------------
function toFilename(name) {
  return name
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
const recipesPath = resolve(ROOT, args.recipes);
const outDir = resolve(ROOT, args.out);

let recipes;
try {
  recipes = JSON.parse(readFileSync(recipesPath, 'utf-8'));
} catch (e) {
  console.error(`Failed to read recipes from ${recipesPath}: ${e.message}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

let count = 0;
for (const recipe of recipes) {
  const a2uiMessages = recipeToA2ui(recipe);
  const filename = resolve(outDir, `${toFilename(recipe.name)}.json`);
  writeFileSync(filename, JSON.stringify(a2uiMessages, null, 2), 'utf-8');
  console.log(`✅  ${recipe.name} → ${basename(filename)} (${a2uiMessages.length} messages)`);
  count++;
}

console.log(`\n✅  Generated ${count} example files in ${outDir}`);
