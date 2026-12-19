// Subtab 2: Sơ đồ mối liên hệ. Import module không chạm DOM; DOM chỉ được dùng trong createSankeyTab.

import { removeAccents, escapeHtml } from './text-utils.js';
import { LEVELS, STATUS_LABELS } from './config.js';

const TOOLTIP_CSS = 'max-width:320px;white-space:normal;word-break:break-word;';

/** HTML tooltip node (hàm thuần). Mọi chuỗi dữ liệu đều qua escapeHtml. counts = {upstream, downstream}. */
export function formatNodeTooltip(doc, counts) {
  if (!doc) return '';
  const level = LEVELS[doc.depth]?.level ?? doc.level ?? '';
  const status = STATUS_LABELS[doc.status] ?? doc.status ?? '';
  const up = Number(counts?.upstream) || 0;
  const down = Number(counts?.downstream) || 0;
  const rows = [
    `<div style="font-weight:700">${escapeHtml(doc.code)}</div>`,
    `<div>${escapeHtml(doc.title)}</div>`,
    `<div>Cấp: ${escapeHtml(level)}</div>`,
    `<div>Cơ quan ban hành: ${escapeHtml(doc.issuer)}</div>`,
    `<div>Năm: ${escapeHtml(doc.year)}</div>`,
    `<div>Trạng thái: ${escapeHtml(status)}</div>`,
    `<div>${doc.contentFile ? 'Đã có toàn văn' : 'Chưa có toàn văn'}</div>`,
  ];
  if (doc.desc) rows.push(`<div>${escapeHtml(doc.desc)}</div>`);
  rows.push(`<div>Upstream: ${up} · Downstream: ${down}</div>`);
  return rows.join('');
}

/** HTML tooltip cạnh (hàm thuần): "source → target", type, desc, value. */
export function formatEdgeTooltip(rel) {
  if (!rel) return '';
  const rows = [
    `<div style="font-weight:700">${escapeHtml(rel.source)} → ${escapeHtml(rel.target)}</div>`,
  ];
  if (rel.type) rows.push(`<div>Loại: ${escapeHtml(rel.type)}</div>`);
  if (rel.desc) rows.push(`<div>${escapeHtml(rel.desc)}</div>`);
  if (rel.value != null) rows.push(`<div>Giá trị: ${escapeHtml(rel.value)}</div>`);
  return rows.join('');
}

/** Tooltip option cho ECharts (formatter tách theo params.dataType). */
export function buildSankeyTooltip(catalog) {
  const docs = Array.isArray(catalog?.documents) ? catalog.documents : [];
  const rels = Array.isArray(catalog?.relations) ? catalog.relations : [];
  const byCode = new Map(docs.map((d) => [d.code, d]));
  const counts = new Map();
  const bump = (code, key) => {
    const c = counts.get(code) || { upstream: 0, downstream: 0 };
    c[key]++;
    counts.set(code, c);
  };
  for (const r of rels) { bump(r.target, 'upstream'); bump(r.source, 'downstream'); }
  return {
    trigger: 'item',
    confine: true,
    extraCssText: TOOLTIP_CSS,
    formatter: (params) => {
      if (params?.dataType === 'edge') return formatEdgeTooltip(params.data);
      const code = params?.data?.name ?? params?.name;
      return formatNodeTooltip(byCode.get(code), counts.get(code));
    },
  };
}
/** Tính số liệu KPI từ catalog (hàm thuần). */
export function computeKpis(catalog) {
  const docs = Array.isArray(catalog?.documents) ? catalog.documents : [];
  const relations = Array.isArray(catalog?.relations) ? catalog.relations : [];
  const byDepth = [0, 0, 0, 0];
  const fullTextByDepth = [0, 0, 0, 0];
  for (const d of docs) {
    const k = d.depth;
    if (Number.isInteger(k) && k >= 0 && k <= 3) {
      byDepth[k]++;
      if (d.contentFile) fullTextByDepth[k]++;
    }
  }
  return {
    byDepth,
    fullTextByDepth,
    totalDocuments: docs.length,
    totalRelations: relations.length,
  };
}

/**
 * Lọc đồ thị (hàm thuần): node khớp (code/title/issuer/desc, không dấu) + láng giềng 1-hop,
 * giữ cạnh có cả 2 đầu trong tập. Query rỗng: không lọc (toàn bộ node/cạnh).
 */
export function filterGraph(catalog, query) {
  const docs = Array.isArray(catalog?.documents) ? catalog.documents : [];
  const rels = Array.isArray(catalog?.relations) ? catalog.relations : [];
  const q = removeAccents(String(query ?? '')).toLowerCase().trim();
  if (!q) {
    return { matchedCodes: [], nodeCodes: docs.map((d) => d.code), relations: rels.slice(), filtered: false };
  }
  const matched = new Set();
  for (const d of docs) {
    const hay = removeAccents([d.code, d.title, d.issuer, d.desc].filter(Boolean).join(' ')).toLowerCase();
    if (hay.includes(q)) matched.add(d.code);
  }
  const nodes = new Set(matched);
  for (const r of rels) {
    if (matched.has(r.source)) nodes.add(r.target);
    if (matched.has(r.target)) nodes.add(r.source);
  }
  const known = new Set(docs.map((d) => d.code));
  const nodeCodes = docs.filter((d) => nodes.has(d.code)).map((d) => d.code);
  const keep = new Set(nodeCodes.filter((c) => known.has(c)));
  return {
    matchedCodes: docs.filter((d) => matched.has(d.code)).map((d) => d.code),
    nodeCodes,
    relations: rels.filter((r) => keep.has(r.source) && keep.has(r.target)),
    filtered: true,
  };
}

/** Dòng tóm tắt lọc; rỗng khi không lọc. */
export function filterSummary(result) {
  if (!result || !result.filtered) return '';
  return `Khớp ${result.matchedCodes.length} văn bản, hiển thị ${result.nodeCodes.length} văn bản và ${result.relations.length} quan hệ (gồm láng giềng 1 bước)`;
}

const formatInt = (n) => String(n);

/** Hằng số bố cục Sankey (requirements 6.3). */
export const SANKEY_LAYOUT = Object.freeze({
  nodeAlign: 'left', layoutIterations: 64, nodeGap: 14, nodeWidth: 20,
  // 4 cột đều nhau; lề 12% xấp xỉ căn tâm node với tâm 4 ô grid-cols-4 của tiêu đề cột.
  left: '12%', right: '12%', top: 8, bottom: 8,
});

/**
 * Dựng option ECharts Sankey (hàm thuần).
 * `graph` = kết quả filterGraph ({nodeCodes, relations}); null/undefined → toàn bộ catalog.
 * Node: name = code, depth = doc.depth (cột cố định, kể cả cạnh vượt cấp).
 */
export function buildSankeyOption(graph, catalog) {
  const docs = Array.isArray(catalog?.documents) ? catalog.documents : [];
  const rels = Array.isArray(graph?.relations) ? graph.relations : (Array.isArray(catalog?.relations) ? catalog.relations : []);
  const allow = Array.isArray(graph?.nodeCodes) ? new Set(graph.nodeCodes) : null;
  const picked = docs.filter((d) => Number.isInteger(d.depth) && d.depth >= 0 && d.depth <= 3 && (!allow || allow.has(d.code)));
  const known = new Set(picked.map((d) => d.code));
  const links = rels
    .filter((r) => known.has(r.source) && known.has(r.target))
    .map((r) => ({ source: r.source, target: r.target, value: Number(r.value) > 0 ? Number(r.value) : 1, type: r.type, desc: r.desc }));
  const linked = new Set();
  for (const l of links) { linked.add(l.source); linked.add(l.target); }
  const esc = (s) => String(s).replace(/[{}|]/g, '');
  const data = picked.map((d) => {
    const color = LEVELS[d.depth].color;
    const hasFullText = !!d.contentFile;
    const node = { name: d.code, depth: d.depth, hasFullText };
    if (hasFullText) {
      node.itemStyle = { color, opacity: 1 };
      node.label = { fontWeight: 'bold', color: '#0f172a', formatter: `● ${esc(d.code)}` };
    } else {
      node.itemStyle = { color, opacity: 0.58, borderType: 'dashed', borderColor: color, borderWidth: 1.5 };
      node.label = {
        fontWeight: 'normal',
        color: '#64748b',
        formatter: `${esc(d.code)}\n{sub|(chưa có toàn văn)}`,
        rich: { sub: { color: '#64748b', fontSize: 10, fontWeight: 'normal' } },
      };
    }
    if (!linked.has(d.code)) node.value = 1; // node mồ côi vẫn được ECharts vẽ
    return node;
  });
  return {
    animation: false,
    tooltip: buildSankeyTooltip(catalog),
    series: [{
      type: 'sankey',
      ...SANKEY_LAYOUT,
      draggable: false,
      emphasis: { focus: 'adjacency' },
      lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.4 },
      data,
      links,
    }],
  };
}

/**
 * Controller Subtab 2. `root` cần có getElementById (mặc định document).
 * 7.2–7.9 sẽ mở rộng đối tượng trả về.
 */
export function createSankeyTab({ catalog, root, echartsLib, ResizeObserverCtor, win, raf, detailModal, onNodeClick, onEdgeClick } = {}) {
  const doc = root || (typeof document !== 'undefined' ? document : null);
  const state = { catalog: catalog || null, filter: { query: '', result: null }, chart: null, chartError: null };
  let timer = null;
  let observer = null;
  let rafId = null;
  let winTarget = null;
  let clickHandler = null;
  const getEcharts = () => echartsLib || globalThis.echarts || null;
  const schedule = raf || (typeof requestAnimationFrame === 'function' ? (f) => requestAnimationFrame(f) : (f) => setTimeout(f, 16));
  const cancelSchedule = (id) => {
    if (raf) return;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id); else clearTimeout(id);
  };
  const getContainer = () => doc?.getElementById?.('sankey-chart-container') || null;

  /** Khởi tạo chart lười, chỉ một lần. Trả chart hoặc null (state.chartError mô tả lỗi). */
  function ensureChart() {
    if (state.chart) return state.chart;
    const lib = getEcharts();
    if (!lib || typeof lib.init !== 'function') {
      state.chartError = 'echarts-unavailable';
      return null;
    }
    const container = getContainer();
    if (!container) {
      state.chartError = 'container-missing';
      return null;
    }
    try {
      state.chart = lib.init(container);
    } catch (e) {
      state.chartError = 'init-failed: ' + (e?.message || e);
      return null;
    }
    state.chartError = null;
    if (typeof state.chart.on === 'function') {
      clickHandler = handleChartClick;
      state.chart.on('click', clickHandler);
    }
    attachResizeHandlers(container);
    return state.chart;
  }
  /** Click node → openDocument(code); click cạnh → openEdge(relation đầy đủ từ catalog). */
  function handleChartClick(params) {
    if (params?.dataType === 'node') {
      const code = params.data?.name ?? params.name;
      if (!code) return;
      if (typeof onNodeClick === 'function') onNodeClick(code);
      else detailModal?.openDocument?.(code);
    } else if (params?.dataType === 'edge') {
      const d = params.data || {};
      const rels = Array.isArray(state.catalog?.relations) ? state.catalog.relations : [];
      const rel = rels.find((r) => r.source === d.source && r.target === d.target && (d.type == null || r.type === d.type))
        || rels.find((r) => r.source === d.source && r.target === d.target);
      if (!rel) return;
      if (typeof onEdgeClick === 'function') onEdgeClick(rel);
      else detailModal?.openEdge?.(rel);
    }
  }

  /** Gọi bởi main.js khi chuyển sang subtab 2. */
  function onShow() {
    const chart = ensureChart();
    if (!chart) return { ok: false, error: state.chartError };
    resize();
    renderChart();
    return { ok: true, error: null };
  }

  function resize() {
    const chart = state.chart;
    if (!chart || typeof chart.resize !== 'function') return false;
    const c = getContainer();
    if (c && c.clientWidth === 0 && c.clientHeight === 0) return false;
    chart.resize();
    return true;
  }

  function scheduleResize() {
    if (rafId != null) return;
    let ran = false;
    const id = schedule(() => { ran = true; rafId = null; resize(); });
    if (!ran) rafId = id;
  }

  function attachResizeHandlers(container) {
    const RO = ResizeObserverCtor || globalThis.ResizeObserver;
    if (RO && !observer) {
      observer = new RO(scheduleResize);
      observer.observe(container);
    }
    winTarget = win || (typeof window !== 'undefined' ? window : null);
    winTarget?.addEventListener?.('resize', scheduleResize);
  }

  function dispose() {
    observer?.disconnect?.();
    observer = null;
    winTarget?.removeEventListener?.('resize', scheduleResize);
    winTarget = null;
    if (rafId != null) { cancelSchedule(rafId); rafId = null; }
    clearTimeout(timer);
    if (state.chart) {
      if (clickHandler) state.chart.off?.('click', clickHandler);
      clickHandler = null;
      state.chart.dispose?.();
      state.chart = null;
    }
  }
  /** Vẽ lại biểu đồ từ kết quả lọc (hoặc toàn bộ). Bỏ qua nếu chưa có chart. */
  function renderChart() {
    const chart = state.chart;
    if (!chart || typeof chart.setOption !== 'function') return null;
    const option = buildSankeyOption(state.filter.result, state.catalog);
    chart.setOption(option, true);
    return option;
  }
  function applyFilter(query) {
    const q = String(query ?? '');
    const result = filterGraph(state.catalog, q);
    state.filter = { query: q, result };
    setText('sankey-filter-summary', filterSummary(result));
    const clearBtn = doc?.getElementById?.('sankey-search-clear-btn');
    if (clearBtn?.classList) clearBtn.classList.toggle('hidden', !q);
    renderChart();
    return result;
  }
  function onInput() {
    const input = doc?.getElementById?.('sankey-search-input');
    clearTimeout(timer);
    timer = setTimeout(() => applyFilter(input?.value ?? ''), 150);
  }
  function clearSearch() {
    const input = doc?.getElementById?.('sankey-search-input');
    if (input) input.value = '';
    clearTimeout(timer);
    return applyFilter('');
  }
  function reset() {
    clearSearch();
    // Reset view (zoom/pan) sẽ được bổ sung cùng biểu đồ ở 7.3/7.4.
    state.view = null;
    renderChart();
  }
  function bindEvents() {
    doc?.getElementById?.('sankey-search-input')?.addEventListener?.('input', onInput);
    doc?.getElementById?.('sankey-search-clear-btn')?.addEventListener?.('click', clearSearch);
    doc?.getElementById?.('sankey-reset-btn')?.addEventListener?.('click', reset);
  }
  bindEvents();

  const setText = (id, text) => {
    const el = doc?.getElementById?.(id);
    if (el) el.textContent = text;
  };

  function renderKpis() {
    const k = computeKpis(state.catalog);
    for (let i = 0; i < 4; i++) setText(`sankey-kpi-level-${i}`, formatInt(k.byDepth[i]));
    setText('sankey-kpi-relations', formatInt(k.totalRelations));
    return k;
  }

  function setCatalog(next) {
    state.catalog = next;
    return renderKpis();
  }

  return {
    state, computeKpis: () => computeKpis(state.catalog), renderKpis, setCatalog,
    ensureChart, onShow, resize, dispose, renderChart,
    applyFilter, clearSearch, reset, filterGraph: (q) => filterGraph(state.catalog, q),
  };
}
