/**
 * renderCarbonSurface — imperative DOM renderer for A2UI Carbon surfaces.
 *
 * No Lit, no custom elements, no wrappers. Given a SurfaceModel and a target
 * DOM container, this function builds the Carbon DOM directly:
 *
 *   renderCarbonSurface(surface, container);
 *
 * The catalog JSON is used as a lookup for component tags and prop schemas.
 *
 * Prop application strategy:
 *   - kebab-case props  → setAttribute (and .prop = value for custom elements)
 *   - camelCase props   → JS property assignment only (cannot be set as attributes)
 *   - boolean attrs     → setAttribute('', '') when true, removeAttribute when false
 *   - object/array props → JS property assignment only, never setAttribute
 *
 * Complex structural components (cds-table, cds-structured-list, etc.) are
 * built imperatively from surface data-model bindings.
 *
 * Chart types are instantiated via @carbon/charts imperative constructors.
 * Recipe camelCase type names (areaChart, barChart, etc.) are normalised to
 * their catalog PascalCase keys via TYPE_ALIASES before lookup.
 */

import type {SurfaceModel, ComponentModel} from '@a2ui/web_core/v0_9';
import * as CarbonCharts from '@carbon/charts';
import catalogJson from '../../../catalog/carbon_catalog.json';

// ---------------------------------------------------------------------------
// Catalog lookup helpers
// ---------------------------------------------------------------------------

const COMPONENT_DEFS = (catalogJson as any).components as Record<string, {
  cdsTag?: string;
  allOf?: Array<{properties?: Record<string, {type?: string}>}>;
}>;

/** PascalCase catalog key → cds- or c4p- tag name */
const TAG_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(COMPONENT_DEFS)
    .filter(([, def]) => !!def.cdsTag)
    .map(([name, def]) => [name, def.cdsTag!]),
);

// ---------------------------------------------------------------------------
// Chart class map: PascalCase catalog key → @carbon/charts constructor
// ---------------------------------------------------------------------------

const CHART_CLASSES: Record<string, new (holder: HTMLElement, config: {data: unknown; options: unknown}) => unknown> = {
  AlluvialChart:    (CarbonCharts as any).AlluvialChart,
  AreaChart:        (CarbonCharts as any).AreaChart,
  BoxplotChart:     (CarbonCharts as any).BoxplotChart,
  BubbleChart:      (CarbonCharts as any).BubbleChart,
  BulletChart:      (CarbonCharts as any).BulletChart,
  CirclePackChart:  (CarbonCharts as any).CirclePackChart,
  ComboChart:       (CarbonCharts as any).ComboChart,
  DonutChart:       (CarbonCharts as any).DonutChart,
  GaugeChart:       (CarbonCharts as any).GaugeChart,
  GroupedBarChart:  (CarbonCharts as any).GroupedBarChart,
  HeatmapChart:     (CarbonCharts as any).HeatmapChart,
  HistogramChart:   (CarbonCharts as any).HistogramChart,
  LineChart:        (CarbonCharts as any).LineChart,
  LollipopChart:    (CarbonCharts as any).LollipopChart,
  MeterChart:       (CarbonCharts as any).MeterChart,
  PieChart:         (CarbonCharts as any).PieChart,
  RadarChart:       (CarbonCharts as any).RadarChart,
  ScatterChart:     (CarbonCharts as any).ScatterChart,
  SimpleBarChart:   (CarbonCharts as any).SimpleBarChart,
  StackedAreaChart: (CarbonCharts as any).StackedAreaChart,
  StackedBarChart:  (CarbonCharts as any).StackedBarChart,
  TreeChart:        (CarbonCharts as any).TreeChart,
  TreemapChart:     (CarbonCharts as any).TreemapChart,
  WordCloudChart:   (CarbonCharts as any).WordCloudChart,
};

// ---------------------------------------------------------------------------
// Type normalisation — fully catalog-driven, zero manual upkeep
// ---------------------------------------------------------------------------

/**
 * Build a camelCase → PascalCase alias map at module load time by reading
 * every key in the catalog. For any PascalCase key "FooBar", we register
 * "fooBar" as an alias pointing back to "FooBar". This covers every
 * component added in any future catalog regeneration automatically.
 *
 * Two permanent overrides that cannot be auto-derived are added afterward:
 *   dataTable → Table   (recipe type differs from catalog key entirely)
 *   combobox  → ComboBox (case mismatch: "combobox" vs "ComboBox")
 *
 * The barChart → SimpleBarChart default is also added here; resolveChartClass
 * overrides it at render time when chartType:"grouped"/"stacked" is present.
 */
const TYPE_ALIASES: Record<string, string> = (() => {
  const map: Record<string, string> = {};

  for (const key of Object.keys(COMPONENT_DEFS)) {
    // camelCase alias: lower-case the first character
    const camel = key.charAt(0).toLowerCase() + key.slice(1);
    if (camel !== key) map[camel] = key;
  }

  // Permanent overrides — cannot be derived from catalog keys alone
  map['dataTable']  = 'Table';   // recipe uses "dataTable", catalog key is "Table"
  map['DataTable']  = 'Table';   // PascalCase variant of the same override
  map['combobox']   = 'ComboBox'; // recipe lowercase vs catalog "ComboBox"

  // barChart default: simple bar; resolveChartClass overrides per chartType prop
  map['barChart']   = 'SimpleBarChart';
  map['BarChart']   = 'SimpleBarChart';

  return map;
})();

/**
 * Resolve the correct chart PascalCase key when a `chartType` sub-discriminator
 * is present on the component props (e.g. barChart + chartType:"grouped").
 * Handles both the raw camelCase recipe types and converter-generated PascalCase.
 */
function resolveChartClass(rawType: string, props: Record<string, unknown>): string {
  const base = TYPE_ALIASES[rawType] ?? toPascalCase(rawType);
  if (rawType === 'barChart' || rawType === 'BarChart') {
    const sub = String(props['chartType'] ?? '').toLowerCase();
    if (sub === 'grouped') return 'GroupedBarChart';
    if (sub === 'stacked' || sub === 'normalized') return 'StackedBarChart';
    return 'SimpleBarChart';
  }
  return base;
}

/** Convert any string to PascalCase as a last-resort normalisation. */
function toPascalCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// Prop application
// ---------------------------------------------------------------------------

/**
 * Props that are consumed structurally by the renderer and must never be
 * forwarded to the DOM element as an attribute or property.
 */
const SKIP_ATTRS = new Set([
  'children', 'text', 'component', 'id', 'typeToken',
  // Chart sub-discriminators — handled at the class-resolution level
  'chartType', 'gaugeType',
]);

/**
 * Props whose values are always objects or arrays and must never be passed to
 * setAttribute — they can only be set as JS properties.
 * Chart-specific: data/options are always objects. All other complex props are
 * handled in their dedicated rendering branches above.
 */
const OBJECT_PROPS = new Set(['data', 'options']);

/** Carbon type token → inline CSS for native <span>. */
const TOKEN_STYLES: Record<string, string> = {
  'heading-01':        'font-size:0.875rem;font-weight:600;line-height:1.29',
  'heading-02':        'font-size:1rem;font-weight:600;line-height:1.375',
  'heading-03':        'font-size:1.25rem;font-weight:400;line-height:1.4',
  'heading-04':        'font-size:1.75rem;font-weight:400;line-height:1.36',
  'body-01':           'font-size:0.875rem;font-weight:400;line-height:1.43',
  'body-compact-01':   'font-size:0.875rem;font-weight:400;line-height:1.29',
  'body-02':           'font-size:1rem;font-weight:400;line-height:1.5',
  'body-compact-02':   'font-size:1rem;font-weight:400;line-height:1.375',
  'label-01':          'font-size:0.75rem;font-weight:400;line-height:1.33',
  'label-02':          'font-size:0.875rem;font-weight:400;line-height:1.29',
  'caption-01':        'font-size:0.75rem;font-weight:400;line-height:1.33;color:var(--cds-text-secondary)',
  'caption-02':        'font-size:0.875rem;font-weight:400;line-height:1.29;color:var(--cds-text-secondary)',
  'helper-text-01':    'font-size:0.75rem;font-weight:400;line-height:1.33;font-style:italic',
  'code-01':           'font-size:0.75rem;font-weight:400;line-height:1.33;font-family:monospace',
  'productive-heading-01': 'font-size:0.875rem;font-weight:600;line-height:1.29',
  'productive-heading-02': 'font-size:1rem;font-weight:600;line-height:1.375',
  'expressive-heading-04': 'font-size:1.75rem;font-weight:400;line-height:1.36',
};

/** Read all props declared across all allOf blocks for a catalog component. */
function getComponentProps(type: string): Record<string, {type?: string}> {
  const props: Record<string, {type?: string}> = {};
  for (const block of COMPONENT_DEFS[type]?.allOf ?? []) {
    Object.assign(props, block.properties ?? {});
  }
  return props;
}

/**
 * Determine whether a prop key is camelCase (i.e. contains an uppercase
 * letter after the first character). camelCase props on web components can
 * only be set reliably via JS property assignment, not setAttribute.
 */
function isCamelCase(key: string): boolean {
  return /[A-Z]/.test(key);
}

/**
 * Convert a camelCase key to its kebab-case equivalent.
 * Used to mirror a camelCase JS property as an HTML attribute where the
 * component reflects it (e.g. isExpressive → is-expressive).
 */
function camelToKebab(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Apply a single prop to a DOM element.
 *
 * Rules (in priority order):
 *   1. Object/array values → JS property only, never setAttribute.
 *   2. kebab-case key      → setAttribute (with boolean toggle).
 *   3. camelCase key       → JS property + optionally setAttribute(kebab, '') for boolean reflection.
 */
function applyProp(
  el: HTMLElement,
  key: string,
  value: unknown,
  schema?: {type?: string},
): void {
  if (value == null || value === '') return;

  const schemaType = schema?.type;
  const isBoolean = schemaType === 'boolean';
  const isObj = typeof value === 'object';

  // Object/array props: JS property only
  if (isObj || OBJECT_PROPS.has(key)) {
    (el as any)[key] = value;
    return;
  }

  // camelCase key: must use JS property; also set kebab attribute for boolean reflection
  if (isCamelCase(key)) {
    if (isBoolean) {
      if (value) {
        (el as any)[key] = true;
        el.setAttribute(camelToKebab(key), '');
      } else {
        (el as any)[key] = false;
        el.removeAttribute(camelToKebab(key));
      }
    } else {
      (el as any)[key] = value;
    }
    return;
  }

  // kebab-case key: use setAttribute
  if (isBoolean) {
    if (value) el.setAttribute(key, '');
    else el.removeAttribute(key);
    return;
  }

  el.setAttribute(key, String(value));

  // Also set as JS property on custom elements so Lit/FAST-based components
  // pick up the value regardless of whether they reflect the attribute.
  if (el.tagName.includes('-')) {
    (el as any)[key] = value;
  }
}

// ---------------------------------------------------------------------------
// Surface data-model helpers
// ---------------------------------------------------------------------------

/** Read the flat data object stored at '/' in the surface data model. */
function getSurfaceData(surface: SurfaceModel): Record<string, unknown> {
  const raw = (surface as any).dataModel?.get('/');
  return (raw && typeof raw === 'object' && !Array.isArray(raw))
    ? (raw as Record<string, unknown>)
    : {};
}

/** Strip spaces, hyphens, underscores and lowercase — for fuzzy key matching. */
function normalizeKey(k: string): string {
  return k.toLowerCase().replace(/[\s\-_]/g, '');
}

/**
 * Look up a key in surfaceData with three levels of fallback:
 *   1. Exact match
 *   2. Case-insensitive + punctuation-normalised match
 *   3. If key is empty/missing, return the first array value in surfaceData
 */
function resolveDataValue(surfaceData: Record<string, unknown>, key: string): unknown {
  if (key && Object.prototype.hasOwnProperty.call(surfaceData, key)) {
    return surfaceData[key];
  }
  if (key) {
    const nk = normalizeKey(key);
    for (const [k, v] of Object.entries(surfaceData)) {
      if (normalizeKey(k) === nk) return v;
    }
  }
  if (!key) {
    for (const v of Object.values(surfaceData)) {
      if (Array.isArray(v) && v.length > 0) return v;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Structural component builders
// ---------------------------------------------------------------------------

/**
 * Build a complete `cds-table` subtree from a { headers, rows } data object.
 * This mirrors the required slot/child structure cds-table expects.
 */
function buildTable(data: {headers: string[]; rows: string[][]}, size: string): HTMLElement {
  const table = document.createElement('cds-table') as HTMLElement;
  table.setAttribute('size', size || 'md');

  const head = document.createElement('cds-table-head') as HTMLElement;
  const headerRow = document.createElement('cds-table-header-row') as HTMLElement;
  for (const h of data.headers) {
    const cell = document.createElement('cds-table-header-cell') as HTMLElement;
    cell.textContent = h;
    headerRow.appendChild(cell);
  }
  head.appendChild(headerRow);
  table.appendChild(head);

  const body = document.createElement('cds-table-body') as HTMLElement;
  for (const row of data.rows) {
    const tr = document.createElement('cds-table-row') as HTMLElement;
    for (const cell of row) {
      const td = document.createElement('cds-table-cell') as HTMLElement;
      td.textContent = cell;
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
  table.appendChild(body);

  return table;
}

/**
 * Build a `cds-structured-list` subtree from an array of row-arrays or label objects.
 *
 * Carbon MCP confirms the required structure (structured-list Default example):
 *   cds-structured-list
 *     cds-structured-list-head
 *       cds-structured-list-header-row
 *         cds-structured-list-header-cell (one per column)
 *     cds-structured-list-body
 *       cds-structured-list-row
 *         cds-structured-list-cell (one per column)
 *
 * Selection uses the `selection-name` attribute, not a boolean `selection` attr.
 * `flush` and `condensed` are boolean attributes.
 *
 * Supported item shapes:
 *   - ['cell1', 'cell2', ...]     — array of cell values (first item = headers)
 *   - {label, columns?: string[]} — object with a label and optional extra cols
 *   - {text}                      — simple text object
 *   - string                      — plain string
 */
function buildStructuredList(items: unknown[], attrs: Record<string, unknown>): HTMLElement {
  const list = document.createElement('cds-structured-list') as HTMLElement;

  // selection-name enables the selectable variant (not a bare boolean attribute)
  const selectionName = attrs['selection-name'] ?? attrs['selectionName'];
  if (selectionName) list.setAttribute('selection-name', String(selectionName));
  if (attrs['flush']) list.setAttribute('flush', '');
  if (attrs['condensed']) list.setAttribute('condensed', '');

  // Determine column count from first item to build a matching header row
  const firstItem = items[0];
  const colCount = Array.isArray(firstItem) ? firstItem.length : 1;

  // Head section
  const head = document.createElement('cds-structured-list-head') as HTMLElement;
  const headerRow = document.createElement('cds-structured-list-header-row') as HTMLElement;
  for (let i = 0; i < colCount; i++) {
    const hCell = document.createElement('cds-structured-list-header-cell') as HTMLElement;
    // Use explicit headers prop if provided, otherwise leave blank
    const headers = attrs['headers'] as string[] | undefined;
    if (headers?.[i]) hCell.textContent = headers[i];
    headerRow.appendChild(hCell);
  }
  head.appendChild(headerRow);
  list.appendChild(head);

  // Body section
  const body = document.createElement('cds-structured-list-body') as HTMLElement;
  for (const item of items) {
    const row = document.createElement('cds-structured-list-row') as HTMLElement;
    const cells: string[] = Array.isArray(item)
      ? item.map(String)
      : typeof item === 'object' && item !== null
        ? [String((item as any).label ?? (item as any).text ?? JSON.stringify(item))]
        : [String(item)];
    for (const text of cells) {
      const cell = document.createElement('cds-structured-list-cell') as HTMLElement;
      cell.textContent = text;
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
  list.appendChild(body);
  return list;
}

// ---------------------------------------------------------------------------
// Core renderer
// ---------------------------------------------------------------------------

function renderComponent(
  componentId: string,
  surface: SurfaceModel,
  surfaceData: Record<string, unknown>,
): HTMLElement | null {
  const model = surface.componentsModel.get(componentId);
  if (!model) return null;

  const props = model.properties as Record<string, unknown>;
  const children: string[] = Array.isArray(props['children']) ? (props['children'] as string[]) : [];

  // ── Type resolution ────────────────────────────────────────────────────────
  // Charts may use a secondary chartType/gaugeType discriminator
  const resolvedType = resolveChartClass(
    TYPE_ALIASES[model.type] ?? model.type,
    props,
  );
  const cdsTag = TAG_MAP[resolvedType];

  // ── @carbon/charts — imperative instantiation ─────────────────────────────
  if (!cdsTag) {
    // Try exact chart class match first, then alias-resolved
    const ChartClass = CHART_CLASSES[resolvedType] ?? CHART_CLASSES[model.type];
    if (ChartClass) {
      const holder = document.createElement('div');
      holder.style.width = '100%';
      // options can carry title/height/width from props directly
      const chartOptions: Record<string, unknown> = {
        ...(typeof props['options'] === 'object' && props['options'] !== null ? (props['options'] as object) : {}),
      };
      if (props['title']) chartOptions['title'] = props['title'];
      if (props['height']) chartOptions['height'] = props['height'];
      if (props['width']) chartOptions['width'] = props['width'];
      if (props['theme']) chartOptions['theme'] = props['theme'];
      new ChartClass(holder, {
        data:    (props['data'] ?? []) as unknown,
        options: chartOptions,
      });
      return holder;
    }

    console.warn(`[a2ui-carbon] Unknown component type: "${model.type}" (resolved: "${resolvedType}")`);
    // Generic passthrough — render children in a plain div so the tree is not lost
    const el = document.createElement('div');
    for (const cid of children) {
      const child = renderComponent(cid, surface, surfaceData);
      if (child) el.appendChild(child);
    }
    return el;
  }

  // ── Grid — special slot wiring ─────────────────────────────────────────────
  if (cdsTag === 'cds-grid') {
    const grid = document.createElement('cds-grid') as HTMLElement;
    const gridCatalogProps = getComponentProps(resolvedType);

    for (const [key, value] of Object.entries(props)) {
      if (SKIP_ATTRS.has(key)) continue;
      // fullWidth is camelCase in recipes, full-width in catalog — handle both
      const catalogKey = key === 'fullWidth' ? 'full-width' : key;
      applyProp(grid, catalogKey, value, gridCatalogProps[catalogKey] ?? gridCatalogProps[key]);
    }

    for (const colId of children) {
      const colModel = surface.componentsModel.get(colId);
      const colRawType = colModel?.type ?? '';
      const colResolvedType = TYPE_ALIASES[colRawType] ?? colRawType;
      const colTag = TAG_MAP[colResolvedType];

      if (colModel && colTag === 'cds-column') {
        const cp = colModel.properties as Record<string, unknown>;
        const col = document.createElement('cds-column') as HTMLElement;
        const colCatalogProps = getComponentProps(colResolvedType);
        for (const [k, v] of Object.entries(cp)) {
          if (SKIP_ATTRS.has(k)) continue;
          applyProp(col, k, v, colCatalogProps[k]);
        }
        const colChildren = Array.isArray(cp['children']) ? (cp['children'] as string[]) : [];
        for (const gcId of colChildren) {
          const gc = renderComponent(gcId, surface, surfaceData);
          if (gc) col.appendChild(gc);
        }
        grid.appendChild(col);
      } else {
        // Non-column child (fallback)
        const child = renderComponent(colId, surface, surfaceData);
        if (child) grid.appendChild(child);
      }
    }
    return grid;
  }

  // ── cds-table — structural build from data model ───────────────────────────
  if (cdsTag === 'cds-table') {
    const tableData = resolveDataValue(surfaceData, 'table') as {headers: string[]; rows: string[][]} | undefined;
    if (tableData?.headers?.length) {
      return buildTable(tableData, String(props['size'] ?? 'md'));
    }
    // No data yet — empty shell with props applied
    const shell = document.createElement('cds-table') as HTMLElement;
    const tableProps = getComponentProps(resolvedType);
    for (const [key, value] of Object.entries(props)) {
      if (SKIP_ATTRS.has(key)) continue;
      applyProp(shell, key, value, tableProps[key]);
    }
    return shell;
  }

  // ── cds-structured-list — structural build from data model ────────────────
  if (cdsTag === 'cds-structured-list') {
    const label = String(props['label'] ?? '');
    const items = resolveDataValue(surfaceData, label) as unknown[] | undefined;
    if (Array.isArray(items) && items.length) {
      return buildStructuredList(items, props);
    }
    // No data yet — empty shell with correct attribute mapping
    const shell = document.createElement('cds-structured-list') as HTMLElement;
    const selectionName = props['selection-name'] ?? props['selectionName'];
    if (selectionName) shell.setAttribute('selection-name', String(selectionName));
    if (props['flush']) shell.setAttribute('flush', '');
    if (props['condensed']) shell.setAttribute('condensed', '');
    return shell;
  }

  // ── c4p-big-number — data-model binding ───────────────────────────────────
  if (cdsTag === 'c4p-big-number') {
    const label = String(props['label'] ?? '');
    const bound = resolveDataValue(surfaceData, label) as {value?: unknown; total?: unknown} | undefined;
    const el = document.createElement('c4p-big-number') as HTMLElement;
    const bigNumCatalogProps = getComponentProps(resolvedType);

    // Merge data-model values on top of static props
    const mergedProps: Record<string, unknown> = {...props};
    if (bound && typeof bound === 'object') {
      if (bound.value != null) mergedProps['value'] = bound.value;
      if (bound.total != null) mergedProps['total'] = bound.total;
    }

    for (const [key, value] of Object.entries(mergedProps)) {
      if (SKIP_ATTRS.has(key)) continue;
      // value and total are numeric in recipes but catalog types them as "string" —
      // c4p-big-number accepts both; set via JS property to be safe.
      if (key === 'value' || key === 'total') {
        (el as any)[key] = value;
        continue;
      }
      applyProp(el, key, value, bigNumCatalogProps[key]);
    }
    return el;
  }

  // ── cds-contained-list — data-model binding ───────────────────────────────
  if (cdsTag === 'cds-contained-list') {
    const label = String(props['label'] ?? '');
    const items = resolveDataValue(surfaceData, label) as Array<{label?: string; text?: string}> | undefined;
    const el = document.createElement('cds-contained-list') as HTMLElement;
    const clProps = getComponentProps(resolvedType);
    for (const [key, value] of Object.entries(props)) {
      if (SKIP_ATTRS.has(key)) continue;
      applyProp(el, key, value, clProps[key]);
    }
    if (Array.isArray(items)) {
      for (const item of items) {
        const li = document.createElement('cds-contained-list-item') as HTMLElement;
        li.textContent = typeof item === 'object' && item !== null
          ? (item.label ?? item.text ?? String(item))
          : String(item);
        el.appendChild(li);
      }
    }
    return el;
  }

  // ── cds-dropdown / cds-combo-box / cds-multi-select — items as child elements
  //
  // Carbon MCP confirms these components do NOT have an `.items` JS property.
  // Items must be rendered as child custom elements:
  //   cds-dropdown    → <cds-dropdown-item value="x">Label</cds-dropdown-item>
  //   cds-combo-box   → <cds-combo-box-item value="x">Label</cds-combo-box-item>
  //   cds-multi-select → <cds-multi-select-item value="x">Label</cds-multi-select-item>
  //
  // The `value` attribute on cds-dropdown controls the currently selected item.
  // For multi-select, individual items carry a `selected` boolean attribute.
  if (
    cdsTag === 'cds-dropdown' ||
    cdsTag === 'cds-combo-box' ||
    cdsTag === 'cds-multi-select'
  ) {
    const titleText = String(props['title-text'] ?? props['titleText'] ?? '');
    const bound = resolveDataValue(surfaceData, titleText) as
      | {items?: unknown[]; selectedItem?: unknown; selectedItems?: unknown[]}
      | undefined;

    const el = document.createElement(cdsTag) as HTMLElement;
    const dropProps = getComponentProps(resolvedType);

    for (const [key, value] of Object.entries(props)) {
      if (SKIP_ATTRS.has(key)) continue;
      // titleText (camelCase) → title-text (kebab) for attribute mirroring
      const attrKey = key === 'titleText' ? 'title-text' : key;
      applyProp(el, attrKey, value, dropProps[attrKey] ?? dropProps[key]);
    }

    // Render items from the data model as proper child elements
    const itemTag =
      cdsTag === 'cds-dropdown'     ? 'cds-dropdown-item' :
      cdsTag === 'cds-combo-box'    ? 'cds-combo-box-item' :
                                      'cds-multi-select-item';

    const boundItems = bound?.items ?? [];
    const selectedItems = new Set(
      cdsTag === 'cds-multi-select'
        ? (Array.isArray(bound?.selectedItems) ? bound!.selectedItems!.map(String) : [])
        : bound?.selectedItem != null ? [String(bound.selectedItem)] : [],
    );

    for (const item of boundItems) {
      const li = document.createElement(itemTag) as HTMLElement;
      // Items can be: {id, text}, {value, text}, {value, label}, or a plain string
      const itemValue = typeof item === 'object' && item !== null
        ? String((item as any).id ?? (item as any).value ?? '')
        : String(item);
      const itemLabel = typeof item === 'object' && item !== null
        ? String((item as any).text ?? (item as any).label ?? itemValue)
        : String(item);

      if (itemValue) li.setAttribute('value', itemValue);
      if ((item as any)?.disabled) li.setAttribute('disabled', '');
      if (selectedItems.has(itemValue)) {
        if (cdsTag === 'cds-multi-select') li.setAttribute('selected', '');
        else el.setAttribute('value', itemValue);  // marks selected on the parent
      }
      li.textContent = itemLabel;
      el.appendChild(li);
    }

    // If the recipe already declared static child items in the a2ui tree, render those too
    for (const cid of children) {
      const child = renderComponent(cid, surface, surfaceData);
      if (child) el.appendChild(child);
    }

    return el;
  }

  // ── Generic element ────────────────────────────────────────────────────────
  const el = document.createElement(cdsTag) as HTMLElement;

  // Leaf text content
  if (props['text'] != null) el.textContent = String(props['text']);

  // Carbon type-token styling on native <span>
  if (cdsTag === 'span' && props['typeToken']) {
    el.style.cssText = TOKEN_STYLES[props['typeToken'] as string] ?? '';
    el.style.display = 'block';
  }

  const componentCatalogProps = getComponentProps(resolvedType);

  for (const [key, value] of Object.entries(props)) {
    if (SKIP_ATTRS.has(key)) continue;
    applyProp(el, key, value, componentCatalogProps[key]);
  }

  // Append children recursively
  for (const cid of children) {
    const child = renderComponent(cid, surface, surfaceData);
    if (child) el.appendChild(child);
  }

  return el;
}

// ---------------------------------------------------------------------------
// Root component resolution
// ---------------------------------------------------------------------------

/**
 * Find the root component — the one not referenced as a child by any other.
 * Falls back to the first component in insertion order.
 */
function findRootComponentId(surface: SurfaceModel): string | null {
  const allIds = new Set<string>();
  const referencedAsChild = new Set<string>();

  for (const [id, model] of surface.componentsModel.entries) {
    allIds.add(id);
    const ch = (model.properties as Record<string, unknown>)['children'];
    if (Array.isArray(ch)) {
      for (const childId of ch as string[]) referencedAsChild.add(childId);
    }
  }

  for (const id of allIds) {
    if (!referencedAsChild.has(id)) return id;
  }

  const first = allIds.values().next();
  return first.done ? null : first.value;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Render a SurfaceModel into a DOM container.
 * Clears the container and rebuilds from the root component.
 */
export function renderCarbonSurface(surface: SurfaceModel, container: HTMLElement): void {
  const rootId = findRootComponentId(surface);
  if (!rootId) return;
  const surfaceData = getSurfaceData(surface);
  container.innerHTML = '';
  const root = renderComponent(rootId, surface, surfaceData);
  if (root) container.appendChild(root);
}

/**
 * Subscribe to a surface and re-render whenever any component is added,
 * updated, or when the data model changes.
 * Returns an unsubscribe function.
 */
export function watchCarbonSurface(
  surface: SurfaceModel,
  container: HTMLElement,
): () => void {
  // Render immediately in case components are already in the model
  renderCarbonSurface(surface, container);

  const componentSubs: Array<{unsubscribe: () => void}> = [];

  const onComponentAdded = (model: ComponentModel) => {
    const updateSub = model.onUpdated.subscribe(() => {
      renderCarbonSurface(surface, container);
    });
    componentSubs.push(updateSub);
    renderCarbonSurface(surface, container);
  };

  const createdSub = surface.componentsModel.onCreated.subscribe(onComponentAdded);

  // Subscribe to updates on already-existing components
  for (const [, model] of surface.componentsModel.entries) {
    const updateSub = model.onUpdated.subscribe(() => {
      renderCarbonSurface(surface, container);
    });
    componentSubs.push(updateSub);
  }

  // Re-render when the data model changes (updateDataModel arrives after updateComponents)
  const dataSub = (surface as any).dataModel?.subscribe('/', () => {
    renderCarbonSurface(surface, container);
  });

  return () => {
    createdSub.unsubscribe();
    for (const sub of componentSubs) sub.unsubscribe();
    dataSub?.unsubscribe?.();
  };
}
