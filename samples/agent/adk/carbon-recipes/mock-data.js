/**
 * mock-data.js
 *
 * Random data generators keyed by recipe slug.
 * Each generator returns an object whose keys match the updateDataModel
 * produced by recipeConverter — so the server can splice them straight in.
 *
 * Call: getMockData(recipeName) → data object (or null if unknown)
 */

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const REGIONS = ['us-south', 'eu-de', 'ap-north', 'us-east', 'ca-tor'];
const HOSTS = Array.from({ length: 12 }, (_, i) => `node-${String(i + 1).padStart(3, '0')}`);
const SERVICES = ['auth-svc', 'payments-api', 'order-mgr', 'inventory-svc', 'notif-svc', 'search-api', 'checkout-svc', 'user-mgr'];
const HTTP_ERRORS = [500, 502, 503, 504, 422, 429, 408];
const SEVERITIES = ['P1', 'P2', 'P3'];
const INCIDENT_TYPES = ['degraded service', 'high latency', 'elevated error rate', 'disk usage > 90%', 'memory pressure', 'network partition', 'certificate expiry', 'pod crash-looping'];
const ACTIONS = ['Scale up replicas', 'Failover to secondary', 'Restart pod', 'Clear message queue', 'Update config map', 'Rollback deployment', 'Force GC run', 'Rotate credentials'];
const USERS = ['ops-bot', 'alice@ibm.com', 'bob@ibm.com', 'deploy-pipeline', 'sre-on-call'];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function rand(min, max) { return Math.round(Math.random() * (max - min) + min); }
function randF(min, max, dp = 1) { return parseFloat((Math.random() * (max - min) + min).toFixed(dp)); }
function sample(arr, n) { return [...arr].sort(() => 0.5 - Math.random()).slice(0, n); }

function ordinal(n) {
  const s = { 1: 'st', 2: 'nd', 3: 'rd' };
  return n + (s[(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
}

function basedOnSpan(windowMinutes = 30) {
  const end = new Date();
  const start = new Date(end - windowMinutes * 60 * 1000);
  const day = ordinal(start.getUTCDate());
  const month = start.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const year = start.getUTCFullYear();
  const fmt = (d) => d.toISOString().slice(11, 19);
  return `Based on ${day} ${month}, ${year} ${fmt(start)} - ${fmt(end)}`;
}

function errorItems(n) {
  return Array.from({ length: n }, () => ({
    label: `${pick(SERVICES)} — HTTP ${pick(HTTP_ERRORS)} (${rand(1, 29)}m ago)`,
  }));
}

function incidentItems(n) {
  return Array.from({ length: n }, () => ({
    label: `[${pick(SEVERITIES)}] ${pick(REGIONS)} — ${pick(INCIDENT_TYPES)} (${rand(2, 120)}m ago)`,
  }));
}

function actionLogItems(n) {
  return Array.from({ length: n }, () => ({
    label: `${pick(ACTIONS)} by ${pick(USERS)} (${rand(1, 60)}m ago)`,
  }));
}

function hostRows(n) {
  const statuses = ['Running', 'Running', 'Running', 'Degraded', 'Stopped'];
  return Array.from({ length: n }, (_, i) => {
    const region = pick(REGIONS);
    return {
      host: `node-${String(i + 1).padStart(3, '0')}.${region}.example.com`,
      region,
      status: pick(statuses),
      cpu_pct: randF(5, 95),
      mem_pct: randF(20, 90),
    };
  });
}

function metricRows() {
  const metrics = ['CPU Usage', 'Memory Usage', 'Disk I/O'];
  return sample(HOSTS, 5).flatMap((host) =>
    metrics.map((metric) => ({
      host,
      metric,
      value: randF(1, 100),
      unit: metric === 'Disk I/O' ? 'MB/s' : '%',
    }))
  );
}

function timeSeriesPoints(hours = 12) {
  const base = randF(20, 60);
  const now = Date.now();
  return Array.from({ length: hours }, (_, i) => {
    const ts = new Date(now - (hours - i) * 3600 * 1000);
    return {
      date: ts.toISOString().slice(0, 13) + ':00:00Z',
      value: Math.max(0, randF(base - 15, base + 15)),
    };
  });
}

// ---------------------------------------------------------------------------
// Generators — one per recipe slug
// ---------------------------------------------------------------------------

function latestTransactions() {
  const total = rand(8, 30);
  const failures = rand(0, Math.floor(total / 3));
  const successful = total - failures;
  return {
    time_range: basedOnSpan(30),
    Successful: { value: successful, total },
    Failures: { value: failures, total },
    'Most recent errors': errorItems(Math.min(failures, 5)),
  };
}

function chartsView() {
  const barData = (groups, keys) =>
    groups.flatMap((g) => keys.map((k) => ({ group: g, key: k, value: rand(10, 200) })));

  return {
    areaChart: timeSeriesPoints(12),
    barChart: barData(['Dataset 1'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']),
    comboChart: {
      bars: barData(['Revenue'], ['Q1', 'Q2', 'Q3', 'Q4']),
      line: ['Q1', 'Q2', 'Q3', 'Q4'].map((k) => ({ group: 'Target', key: k, value: rand(80, 160) })),
    },
    stackedAreaChart: ['Group A', 'Group B', 'Group C'].flatMap((g) =>
      timeSeriesPoints(12).map((p) => ({ group: g, ...p, value: rand(10, 80) }))
    ),
    alluvialChart: {
      nodes: ['Source A', 'Source B', 'Mid 1', 'Mid 2', 'Target X', 'Target Y'].map((name) => ({ name })),
      links: [
        { source: 0, target: 2, value: rand(20, 80) },
        { source: 1, target: 2, value: rand(10, 60) },
        { source: 1, target: 3, value: rand(15, 50) },
        { source: 2, target: 4, value: rand(30, 90) },
        { source: 3, target: 5, value: rand(20, 70) },
      ],
    },
    boxplotChart: ['Q1', 'Q2', 'Q3', 'Q4'].map((group) => ({
      group,
      min: rand(5, 20), q1: rand(20, 40), median: rand(40, 60), q3: rand(60, 80), max: rand(80, 100),
    })),
    bulletChart: [{ title: 'Revenue', ranges: [50, 75, 100], measures: [rand(40, 95)], markers: [80] }],
    circlePackChart: {
      name: 'root',
      children: ['Auth', 'Payments', 'Orders', 'Inventory', 'Notifications'].map((name) => ({
        name, value: rand(20, 200),
      })),
    },
    gaugeChart: { value: randF(10, 90), total: 100 },
    heatmapChart: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].flatMap((day) =>
      Array.from({ length: 9 }, (_, i) => ({ day, hour: 9 + i, value: rand(0, 100) }))
    ),
    histogramChart: Array.from({ length: 200 }, () => randF(50 - 15 * Math.random() * 2, 50 + 15)),
    pieChart: ['Chrome', 'Firefox', 'Safari', 'Edge', 'Other'].map((group) => ({
      group, value: rand(10, 60),
    })),
    radarChart: [
      ...['Speed', 'Reliability', 'Security', 'Scalability', 'Cost'].map((key) => ({ group: 'Team A', key, value: rand(30, 100) })),
      ...['Speed', 'Reliability', 'Security', 'Scalability', 'Cost'].map((key) => ({ group: 'Team B', key, value: rand(30, 100) })),
    ],
    treemapChart: {
      name: 'root',
      children: SERVICES.map((name) => ({ name, value: rand(50, 500) })),
    },
    meterChart: ['Used', 'Free', 'Reserved'].map((group) => ({ group, value: randF(10, 40) })),
    lollipopChart: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((group) => ({
      group, value: randF(10, 90),
    })),
  };
}

function editorDemo() {
  const totalServers = rand(12, 30);
  return {
    'CPU Usage': { value: randF(10, 90), total: 100 },
    'Memory usage': { value: randF(20, 85), total: 100 },
    'Active servers': { value: rand(Math.floor(totalServers / 2), totalServers), total: totalServers },
    Incidents: incidentItems(rand(3, 5)),
  };
}

function selectorsGrid() {
  const hosts = sample(HOSTS, 8).map((h) => `${h}.${pick(REGIONS)}.example.com`);
  return {
    Region: {
      items: REGIONS.map((r) => ({ id: r, text: r })),
      selectedItem: null,
    },
    Host: {
      items: hosts.map((h) => ({ id: h, text: h })),
      selectedItem: null,
    },
    'Filter metric labels': {
      items: [
        { id: 'CPU Usage', text: 'CPU Usage' },
        { id: 'Memory Usage', text: 'Memory Usage' },
        { id: 'Disk I/O', text: 'Disk I/O' },
      ],
      selectedItems: [],
    },
    table: {
      headers: ['Host', 'Metric', 'Value', 'Unit'],
      rows: metricRows().map((r) => [r.host, r.metric, String(r.value), r.unit]),
    },
  };
}

function conditionalInsights() {
  return {
    CPU: { value: randF(5, 95), total: 100 },
    Memory: { value: randF(10, 90), total: 100 },
    Errors: { value: rand(0, 40), total: 100 },
    Latency: { value: randF(10, 500), total: 1000 },
    Requests: { value: rand(1000, 50000), total: 60000 },
    Uptime: { value: randF(100, 8760), total: 8760 },
    Disk: { value: randF(10, 95), total: 100 },
  };
}

function linksView() {
  return {
    table: {
      headers: ['Host', 'Region', 'Status', 'CPU %', 'Mem %'],
      rows: hostRows(rand(5, 10)).map((r) => [r.host, r.region, r.status, String(r.cpu_pct), String(r.mem_pct)]),
    },
    Incidents: incidentItems(rand(3, 5)),
    'Action log': actionLogItems(rand(3, 5)),
  };
}

function latestTransaction() {
  const total = rand(4, 12);
  const failures = rand(0, Math.max(1, Math.floor(total / 3)));
  const successful = total - failures;
  return {
    time_range: basedOnSpan(60),
    Successful: { value: successful, total },
    Failures: { value: failures, total },
    'Most recent errors': errorItems(Math.min(failures, 5)),
  };
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const GENERATORS = {
  'latest-transactions': latestTransactions,
  chartsview: chartsView,
  'editor-demo': editorDemo,
  'selectors-grid': selectorsGrid,
  'conditional-insights': conditionalInsights,
  'links-view': linksView,
  'latest-transaction': latestTransaction,
};

/**
 * @param {string} recipeName  Human name or slug, e.g. "Latest transactions" or "latest-transactions"
 * @returns {{ data: object } | null}
 */
export function getMockData(recipeName) {
  const key = slug(recipeName);
  const gen = GENERATORS[key];
  if (!gen) return null;
  return { recipe: key, data: gen() };
}

export const knownRecipes = Object.keys(GENERATORS);
