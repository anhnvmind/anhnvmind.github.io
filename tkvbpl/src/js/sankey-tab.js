// Subtab 2: Sơ đồ mối liên hệ. Import module không chạm DOM; DOM chỉ được dùng trong createSankeyTab.

import { removeAccents, escapeHtml } from './text-utils.js';
import { parseQuery } from './query-parser.js';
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
 * giữ cạnh có cả 2 đầu trong tập. Query dùng cùng cú pháp với tab điều khoản ("cụm từ", AND, OR, ( )).
 * Các từ cách nhau bằng khoảng trắng được hiểu là AND. Query rỗng: không lọc (toàn bộ node/cạnh).
 */
export function filterGraph(catalog, query, opts = {}) {
  const allDocs = Array.isArray(catalog?.documents) ? catalog.documents : [];
  const allRels = Array.isArray(catalog?.relations) ? catalog.relations : [];
  // Bộ lọc thuộc tính: loại văn bản hết hiệu lực / chưa có toàn văn trước khi áp dụng tìm kiếm.
  const scoped = !!(opts?.onlyEffective || opts?.onlyFullText);
  const docs = scoped
    ? allDocs.filter((d) => !(opts.onlyEffective && d.status === 'expired') && !(opts.onlyFullText && !d.contentFile))
    : allDocs;
  const visible = new Set(docs.map((d) => d.code));
  const rels = scoped ? allRels.filter((r) => visible.has(r.source) && visible.has(r.target)) : allRels;
  const parsed = parseQuery(String(query ?? ''));
  if (!parsed.ast) {
    return { matchedCodes: [], nodeCodes: docs.map((d) => d.code), relations: rels.slice(), filtered: false, scoped };
  }
  const matched = new Set();
  for (const d of docs) {
    const hay = removeAccents([d.code, d.title, d.issuer, d.desc].filter(Boolean).join(' '));
    if (parsed.evaluate(hay)) matched.add(d.code);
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
    scoped,
  };
}

/** Dòng tóm tắt lọc; rỗng khi không lọc. */
export function filterSummary(result) {
  if (result && !result.filtered && result.scoped) {
    return `Hiển thị ${result.nodeCodes.length} văn bản và ${result.relations.length} quan hệ (đã áp dụng bộ lọc)`;
  }
  if (!result || !result.filtered) return '';
  return `Khớp ${result.matchedCodes.length} văn bản, hiển thị ${result.nodeCodes.length} văn bản và ${result.relations.length} quan hệ (gồm láng giềng 1 bước)`;
}

const formatInt = (n) => String(n);

/** Giới hạn zoom vùng vẽ Sankey (1 = vừa khung). */
export const SANKEY_ZOOM = Object.freeze({ min: 1, max: 4, step: 0.25 });

/** Hằng số bố cục Sankey (requirements 6.3). */
export const SANKEY_LAYOUT = Object.freeze({
  nodeAlign: 'left', layoutIterations: 64, nodeGap: 14, nodeWidth: 20,
  // 4 cột đều nhau; chừa top cho nút zoom, bottom cho ghi chú màu / tóm tắt lọc (đặt đè lên khung).
  left: '12%', right: '12%', top: 40, bottom: 36,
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
  const state = { catalog: catalog || null, filter: { query: '', result: null }, chart: null, chartError: null, zoom: 1, onlyEffective: false, onlyFullText: false };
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
    const result = filterGraph(state.catalog, q, { onlyEffective: state.onlyEffective, onlyFullText: state.onlyFullText });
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
    state.onlyEffective = false;
    state.onlyFullText = false;
    const a = doc?.getElementById?.('sankey-only-effective');
    const b = doc?.getElementById?.('sankey-only-fulltext');
    if (a) a.checked = false;
    if (b) b.checked = false;
    applyFilter(state.filter.query);
    setZoom(1);
    const sc = doc?.getElementById?.('sankey-scroll');
    if (sc) { sc.scrollLeft = 0; sc.scrollTop = 0; }
  }
  const BAR_HIDE_MS = 900;
  let barTimer = null;
  let drag = null;
  let suppressClick = false;
  const getScroll = () => doc?.getElementById?.('sankey-scroll') || null;
  /** Thanh cuộn tự vẽ (overlay): chỉ hiện ngắn khi zoom/pan rồi ẩn, không chiếm chỗ. */
  function updateBars(show) {
    const sc = getScroll();
    const bx = doc?.getElementById?.('sankey-bar-x');
    const by = doc?.getElementById?.('sankey-bar-y');
    if (!sc || !bx?.style || !by?.style) return;
    const { clientWidth: cw, clientHeight: ch, scrollWidth: sw, scrollHeight: sh, scrollLeft: sl, scrollTop: st } = sc;
    const showX = sw > cw + 1;
    const showY = sh > ch + 1;
    if (showX) { bx.style.width = `${(cw / sw) * 100}%`; bx.style.left = `${(sl / sw) * 100}%`; }
    if (showY) { by.style.height = `${(ch / sh) * 100}%`; by.style.top = `${(st / sh) * 100}%`; }
    bx.style.opacity = show && showX ? '1' : '0';
    by.style.opacity = show && showY ? '1' : '0';
    clearTimeout(barTimer);
    if (show) barTimer = setTimeout(() => updateBars(false), BAR_HIDE_MS);
  }
  /** Zoom: phóng to/thu nhỏ vùng vẽ quanh điểm neo anchor {x,y} (px trong khung; mặc định giữa khung). */
  function setZoom(z, anchor) {
    const prev = state.zoom;
    const next = Math.min(SANKEY_ZOOM.max, Math.max(SANKEY_ZOOM.min, Math.round(z * 100) / 100));
    const sc = getScroll();
    const ax = anchor?.x ?? (sc ? sc.clientWidth / 2 : 0);
    const ay = anchor?.y ?? (sc ? sc.clientHeight / 2 : 0);
    const px = sc ? (sc.scrollLeft + ax) / prev : 0;
    const py = sc ? (sc.scrollTop + ay) / prev : 0;
    state.zoom = next;
    const canvas = doc?.getElementById?.('sankey-zoom-canvas');
    if (canvas?.style) {
      canvas.style.width = `${next * 100}%`;
      canvas.style.height = `${next * 100}%`;
    }
    if (sc && next !== prev) {
      sc.scrollLeft = px * next - ax;
      sc.scrollTop = py * next - ay;
    }
    if (sc?.style) sc.style.cursor = next > 1 ? 'grab' : '';
    setText('sankey-zoom-label', `${Math.round(next * 100)}%`);
    const out = doc?.getElementById?.('sankey-zoom-out-btn');
    const inn = doc?.getElementById?.('sankey-zoom-in-btn');
    if (out) out.disabled = next <= SANKEY_ZOOM.min;
    if (inn) inn.disabled = next >= SANKEY_ZOOM.max;
    if (state.chart) scheduleResize();
    updateBars(next !== prev);
    return next;
  }
  const zoomIn = () => setZoom(state.zoom + SANKEY_ZOOM.step);
  const zoomOut = () => setZoom(state.zoom - SANKEY_ZOOM.step);
  function onWheel(e) {
    const sc = getScroll();
    if (!sc) return;
    e.preventDefault();
    const r = sc.getBoundingClientRect();
    const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom(state.zoom * f, { x: e.clientX - r.left, y: e.clientY - r.top });
  }
  /** Panning: kéo chuột khi đã zoom; kéo xong thì chặn click để không mở nhầm modal. */
  function onPointerDown(e) {
    const sc = getScroll();
    if (!sc || e.button !== 0 || state.zoom <= 1) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: sc.scrollLeft, t: sc.scrollTop, moved: false };
  }
  function onPointerMove(e) {
    const sc = getScroll();
    if (!drag || !sc || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      sc.setPointerCapture?.(e.pointerId);
      if (sc.style) sc.style.cursor = 'grabbing';
    }
    sc.scrollLeft = drag.l - dx;
    sc.scrollTop = drag.t - dy;
    updateBars(true);
  }
  function endDrag() {
    if (!drag) return;
    const sc = getScroll();
    if (drag.moved) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 50);
      if (sc?.style) sc.style.cursor = state.zoom > 1 ? 'grab' : '';
    }
    drag = null;
  }
  function onClickCapture(e) {
    if (!suppressClick) return;
    e.stopPropagation();
    e.preventDefault();
    suppressClick = false;
  }
  function onToggleFilters() {
    state.onlyEffective = !!doc?.getElementById?.('sankey-only-effective')?.checked;
    state.onlyFullText = !!doc?.getElementById?.('sankey-only-fulltext')?.checked;
    applyFilter(state.filter.query);
  }
  function bindEvents() {
    doc?.getElementById?.('sankey-search-input')?.addEventListener?.('input', onInput);
    doc?.getElementById?.('sankey-search-clear-btn')?.addEventListener?.('click', clearSearch);
    doc?.getElementById?.('sankey-reset-btn')?.addEventListener?.('click', reset);
    doc?.getElementById?.('sankey-only-effective')?.addEventListener?.('change', onToggleFilters);
    doc?.getElementById?.('sankey-only-fulltext')?.addEventListener?.('change', onToggleFilters);
    doc?.getElementById?.('sankey-zoom-in-btn')?.addEventListener?.('click', zoomIn);
    doc?.getElementById?.('sankey-zoom-out-btn')?.addEventListener?.('click', zoomOut);
    doc?.getElementById?.('sankey-zoom-fit-btn')?.addEventListener?.('click', () => setZoom(1));
    const sc = getScroll();
    sc?.addEventListener?.('wheel', onWheel, { passive: false });
    sc?.addEventListener?.('pointerdown', onPointerDown);
    sc?.addEventListener?.('pointermove', onPointerMove);
    sc?.addEventListener?.('pointerup', endDrag);
    sc?.addEventListener?.('pointercancel', endDrag);
    sc?.addEventListener?.('click', onClickCapture, true);
  }
  bindEvents();

  const setText = (id, text) => {
    const el = doc?.getElementById?.(id);
    if (el) el.textContent = text;
  };

  function renderKpis() {
    const k = computeKpis(state.catalog);
    for (let i = 0; i < 4; i++) setText(`sankey-kpi-level-${i}`, formatInt(k.byDepth[i]));
    return k;
  }

  function setCatalog(next) {
    state.catalog = next;
    return renderKpis();
  }

  return {
    state, computeKpis: () => computeKpis(state.catalog), renderKpis, setCatalog,
    ensureChart, onShow, resize, dispose, renderChart,
    applyFilter, clearSearch, reset, setZoom, zoomIn, zoomOut, filterGraph: (q) => filterGraph(state.catalog, q),
  };
}
