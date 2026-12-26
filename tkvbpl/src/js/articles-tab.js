// Controller Subtab 1 (Tra cứu điều khoản). ES module.
// Task 6.1: render Sidebar. Các task 6.2–6.9 mở rộng thêm trên controller này.
// Các hàm "thuần" (không DOM) được export riêng để test bằng Node.

import { LEVELS, CHUNK_SIZE, PAGE_SIZE, COPY_FEEDBACK_MS } from './config.js';
import { parseQuery } from './query-parser.js';
import { escapeHtml, removeAccents, highlightText } from './text-utils.js';

/**
 * Lấy một trang kết quả (thuần).
 * @param {Array} results
 * @param {number} pageIndex chỉ số trang, từ 0
 * @param {number} [size]
 * @returns {Array}
 */
export function getPage(results, pageIndex, size = PAGE_SIZE) {
  const list = Array.isArray(results) ? results : [];
  const n = size > 0 ? Math.floor(size) : PAGE_SIZE;
  const p = pageIndex > 0 ? Math.floor(pageIndex) : 0;
  return list.slice(p * n, p * n + n);
}

/**
 * Dựng HTML một hàng <tr> (3 cột + chỗ cho nút copy ở cột Nội dung).
 * `highlightText` đã escape HTML; `\n` được đổi thành <br> sau khi escape.
 * @param {{code:string, soDieu:string, noiDung:string}} article
 * @param {Array} terms
 * @returns {string}
 */
export function buildRowHtml(article, terms, index) {
  const a = article || {};
  const hasIndex = Number.isInteger(index) && index >= 0;
  const copyBtn = hasIndex
    ? `<button type="button" element-name="article-row-copy-btn-${index}" data-role="copy-btn" data-index="${index}" ` +
      `aria-label="Sao chép điều khoản" title="Sao chép" ` +
      `class="rounded p-1 text-slate-500 opacity-0 transition-opacity hover:bg-slate-200 focus:opacity-100 group-hover:opacity-100">${COPY_ICON_HTML}</button>`
    : '';
  const t = terms || [];
  const code = highlightText(String(a.code == null ? '' : a.code), t);
  const soDieu = highlightText(String(a.soDieu == null ? '' : a.soDieu), t);
  const noiDung = highlightText(String(a.noiDung == null ? '' : a.noiDung), t).replace(/\r?\n/g, '<br>');
  return (
    `<tr${hasIndex ? ` element-name="articles-row-${index}"` : ''} class="group align-top border-b border-slate-100">` +
    `<td data-col="code" class="pl-4 md:pl-6 pr-3 py-3 text-sm font-semibold text-ink-700 align-top whitespace-normal break-words [overflow-wrap:anywhere]">${code}</td>` +
    `<td data-col="soDieu" class="px-3 py-3 text-sm text-slate-600 align-top whitespace-normal break-words [overflow-wrap:anywhere]">${soDieu}</td>` +
    `<td data-col="noiDung" class="legal-text px-3 py-3 pr-4 md:pr-6 text-ink-900 align-top whitespace-normal break-words [overflow-wrap:anywhere]">` +
    `<div class="flex items-start gap-2"><div class="min-w-0 flex-1 whitespace-normal break-words [overflow-wrap:anywhere]">${noiDung}</div>` +
    `<span data-role="copy-slot" class="shrink-0">${copyBtn}</span></div></td></tr>`
  );
}

const SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4" aria-hidden="true">';
export const COPY_ICON_HTML = `${SVG_OPEN}<rect x="7" y="7" width="9" height="9" rx="1.5"/><path d="M4 13V5a1 1 0 0 1 1-1h8"/></svg>`;
export const COPY_DONE_ICON_HTML = `${SVG_OPEN.replace('currentColor', '#16a34a')}<path d="M4 10.5l4 4 8-9"/></svg>`;

/**
 * Văn bản thuần để sao chép: "Số văn bản — Số điều\nNội dung" (thuần, không HTML).
 * @param {{code:string, soDieu:string, noiDung:string}} article
 * @returns {string}
 */
export function formatArticleForCopy(article) {
  const a = article || {};
  const s = (v) => (v == null ? '' : String(v));
  return `${s(a.code)} — ${s(a.soDieu)}\n${s(a.noiDung)}`;
}

/**
 * Ghi văn bản vào clipboard: navigator.clipboard, dự phòng textarea + execCommand.
 * @returns {Promise<boolean>} true nếu thành công
 */
export async function copyTextToClipboard(text, doc = typeof document !== 'undefined' ? document : null) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    /* thử dự phòng */
  }
  if (!doc || !doc.body) return false;
  const ta = doc.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  doc.body.appendChild(ta);
  const prev = doc.activeElement;
  ta.select();
  let okCopy = false;
  try {
    okCopy = !!doc.execCommand('copy');
  } catch (_) {
    okCopy = false;
  }
  doc.body.removeChild(ta);
  if (prev && prev.focus) prev.focus();
  return okCopy;
}

/** Nhãn badge số điều khi chưa nạp toàn văn. */
export const ARTICLE_COUNT_PLACEHOLDER = '…';
export const NO_CONTENT_LABEL = 'Chưa có toàn văn';

/**
 * Nhóm văn bản theo depth, chỉ giữ nhóm có văn bản, sắp theo depth tăng dần.
 * Giữ thứ tự gốc trong catalog trong từng nhóm.
 * @param {Array<{depth:number}>} documents
 * @returns {Array<{depth:number, level:object, documents:Array}>}
 */
export function groupDocumentsByDepth(documents) {
  const buckets = new Map();
  for (const doc of Array.isArray(documents) ? documents : []) {
    if (!doc || !LEVELS[doc.depth]) continue;
    if (!buckets.has(doc.depth)) buckets.set(doc.depth, []);
    buckets.get(doc.depth).push(doc);
  }
  return [...buckets.keys()]
    .sort((a, b) => a - b)
    .map((depth) => ({ depth, level: LEVELS[depth], documents: buckets.get(depth) }));
}

/**
 * Văn bản badge số điều: số article đã nạp, hoặc "…" khi chưa nạp / chưa biết.
 * Văn bản không có toàn văn không có badge (trả null).
 * @param {{code:string, contentFile:?string}} doc
 * @param {Map<string, Array>|null} articlesByCode
 * @returns {string|null}
 */
export function getArticleCountLabel(doc, articlesByCode) {
  if (!doc || doc.contentFile == null) return null;
  const list = articlesByCode && articlesByCode.get(doc.code);
  return Array.isArray(list) ? String(list.length) : ARTICLE_COUNT_PLACEHOLDER;
}

/**
 * Trạng thái checkbox cha từ danh sách mã con.
 * @param {string[]} codes các mã con (đang xét)
 * @param {Set<string>} selectedCodes
 * @returns {{checked:boolean, indeterminate:boolean}}
 */
export function computeCheckState(codes, selectedCodes) {
  const list = Array.isArray(codes) ? codes : [];
  const sel = selectedCodes || new Set();
  let n = 0;
  for (const c of list) if (sel.has(c)) n++;
  return { checked: list.length > 0 && n === list.length, indeterminate: n > 0 && n < list.length };
}

/**
 * Trạng thái checkbox "tất cả" và từng nhóm depth.
 * @param {Array} documents
 * @param {Set<string>} selectedCodes
 * @param {Set<string>|null} [visibleCodes] chỉ tính các mã đang hiển thị (lọc sidebar); null = tất cả
 * @returns {{all:{checked:boolean,indeterminate:boolean}, groups:Object<number,{checked:boolean,indeterminate:boolean}>}}
 */
export function computeSidebarCheckStates(documents, selectedCodes, visibleCodes = null) {
  const groups = {};
  const allCodes = [];
  for (const g of groupDocumentsByDepth(documents)) {
    const codes = g.documents.map((d) => d.code).filter((c) => !visibleCodes || visibleCodes.has(c));
    groups[g.depth] = computeCheckState(codes, selectedCodes);
    allCodes.push(...codes);
  }
  return { all: computeCheckState(allCodes, selectedCodes), groups };
}

/**
 * Chọn/bỏ chọn một tập mã, trả Set mới (không đổi Set gốc).
 * @param {Set<string>} selectedCodes
 * @param {string[]} codes
 * @param {boolean} checked
 * @returns {Set<string>}
 */
export function applySelection(selectedCodes, codes, checked) {
  const next = new Set(selectedCodes || []);
  for (const c of codes || []) checked ? next.add(c) : next.delete(c);
  return next;
}

/**
 * Lọc văn bản theo `code`/`title` không dấu, không phân biệt hoa thường.
 * Query rỗng (sau trim) trả toàn bộ. Giữ thứ tự gốc.
 * @param {Array<{code:string,title:string}>} documents
 * @param {string} query
 * @returns {Array}
 */
export function filterDocuments(documents, query) {
  const list = Array.isArray(documents) ? documents : [];
  const q = removeAccents(String(query == null ? '' : query)).toLowerCase().trim();
  if (!q) return list.slice();
  return list.filter((d) => {
    if (!d) return false;
    const hay = removeAccents(`${d.code || ''} ${d.title || ''}`).toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Lấy các article thuộc phạm vi (giao scope với articlesByCode).
 * @param {Map<string, Array>|null} articlesByCode
 * @param {Set<string>|Iterable<string>} scope
 * @returns {Array}
 */
export function collectScopedArticles(articlesByCode, scope) {
  if (!(articlesByCode instanceof Map) || !scope) return [];
  const sel = scope instanceof Set ? scope : new Set(scope);
  const out = [];
  for (const [code, list] of articlesByCode) {
    if (sel.has(code) && Array.isArray(list)) for (const a of list) out.push(a);
  }
  return out;
}

/**
 * Tìm văn bản theo `code` khớp chính xác (sau trim). Trả null nếu không có.
 * @param {{documents:Array}} catalog
 * @param {string} code
 * @returns {object|null}
 */
export function findDocumentByCode(catalog, code) {
  const c = code == null ? '' : String(code).trim();
  if (!c) return null;
  const docs = catalog && Array.isArray(catalog.documents) ? catalog.documents : [];
  return docs.find((d) => d && d.code === c) || null;
}

function countDocs(results) {
  return new Set(results.map((a) => a.code)).size;
}

/**
 * Tìm đồng bộ (dùng cho test). Query rỗng/không có term: giữ tất cả.
 * @param {Array<{code:string, sAll:string}>} articles
 * @param {string} query
 * @returns {{results:Array, highlightTerms:string[], docCount:number}}
 */
export function searchArticles(articles, query) {
  const parsed = parseQuery(query);
  const results = [];
  for (const a of Array.isArray(articles) ? articles : []) {
    if (a && parsed.evaluate(a.sAll)) results.push(a);
  }
  return { results, highlightTerms: parsed.highlightTerms.slice(), docCount: countDocs(results) };
}

const defaultYield = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Tìm theo lô, nhường luồng giữa các lô. Trả null nếu isCancelled() trả true.
 * @param {Array} articles
 * @param {string} query
 * @param {{chunkSize?:number, isCancelled?:()=>boolean, yieldFn?:()=>Promise<void>}} [opts]
 * @returns {Promise<{results:Array, highlightTerms:string[], docCount:number}|null>}
 */
export async function searchArticlesChunked(articles, query, opts = {}) {
  const { chunkSize = CHUNK_SIZE, isCancelled = () => false, yieldFn = defaultYield } = opts;
  const list = Array.isArray(articles) ? articles : [];
  const size = chunkSize > 0 ? chunkSize : CHUNK_SIZE;
  const parsed = parseQuery(query);
  const results = [];
  for (let i = 0; i < list.length; i += size) {
    if (isCancelled()) return null;
    const end = Math.min(i + size, list.length);
    for (let j = i; j < end; j++) {
      const a = list[j];
      if (a && parsed.evaluate(a.sAll)) results.push(a);
    }
    if (end < list.length) {
      await yieldFn();
      if (isCancelled()) return null;
    }
  }
  if (isCancelled()) return null;
  return { results, highlightTerms: parsed.highlightTerms.slice(), docCount: countDocs(results) };
}

/** Các trạng thái hiển thị của Subtab 1 (giá trị `data-state` của #articles-state-banner). */
export const VIEW_STATES = Object.freeze({
  NO_SCOPE: 'NO_SCOPE',
  HINT: 'HINT',
  ALL_ARTICLES: 'ALL_ARTICLES',
  RESULTS: 'RESULTS',
  NO_MATCH: 'NO_MATCH',
});

export const VIEW_MESSAGES = Object.freeze({
  NO_SCOPE: 'Vui lòng chọn ít nhất một văn bản ở thanh bên để tra cứu.',
  HINT: 'Nhập từ khoá vào ô tìm kiếm (ví dụ: mã hoá AND "khoá bí mật") rồi nhấn Enter, hoặc chọn một văn bản cụ thể để xem toàn bộ điều khoản.',
  NO_MATCH: 'Không tìm thấy kết quả nào phù hợp.',
});

/**
 * Quyết định trạng thái hiển thị (thứ tự ưu tiên theo design):
 * không chọn → NO_SCOPE; query rỗng + chọn tất cả → HINT;
 * query rỗng + chọn cụ thể → ALL_ARTICLES (xem toàn bộ điều khoản);
 * có query: 0 kết quả → NO_MATCH, ngược lại RESULTS.
 * "Chọn tất cả" = scopeSize >= totalDocs (totalDocs > 0).
 * @param {{scopeSize:number, totalDocs?:number, query?:string, resultCount?:number}} p
 * @returns {'NO_SCOPE'|'HINT'|'ALL_ARTICLES'|'RESULTS'|'NO_MATCH'}
 */
export function computeViewState({ scopeSize = 0, totalDocs = 0, query = '', resultCount = 0 } = {}) {
  if (!(scopeSize > 0)) return VIEW_STATES.NO_SCOPE;
  const emptyQuery = String(query == null ? '' : query).trim() === '';
  if (emptyQuery) {
    return totalDocs > 0 && scopeSize >= totalDocs ? VIEW_STATES.HINT : VIEW_STATES.ALL_ARTICLES;
  }
  return resultCount > 0 ? VIEW_STATES.RESULTS : VIEW_STATES.NO_MATCH;
}

export const SEARCHING_LABEL = 'Đang tìm kiếm…';
export function formatResultStatus(resultCount, docCount) {
  return `${resultCount} kết quả trong ${docCount} văn bản`;
}

const GROUP_CHEVRON_HTML =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4 transition-transform" data-role="group-chevron" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg>';

function renderDocItem(doc, level, articlesByCode, selectedCodes) {
  const hasContent = doc.contentFile != null;
  const count = getArticleCountLabel(doc, articlesByCode);
  const checked = selectedCodes && selectedCodes.has(doc.code) ? ' checked' : '';
  const slug = escapeHtml(doc.slug);
  const code = escapeHtml(doc.code);
  const badge = hasContent
    ? `<span element-name="sidebar-doc-count-${slug}" data-role="article-count" class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${level.badgeClass}" title="Số điều">${escapeHtml(count)}</span>`
    : `<span element-name="sidebar-doc-nocontent-${slug}" class="shrink-0 text-xs italic text-slate-400">${NO_CONTENT_LABEL}</span>`;
  return (
    `<label element-name="sidebar-doc-item-${slug}" data-code="${code}" data-depth="${level.depth}" ` +
    `class="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-ink-50 cursor-pointer${hasContent ? '' : ' opacity-70'}">` +
    `<input type="checkbox" data-role="doc-checkbox" data-code="${code}"${checked} class="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 ${level.textClass}">` +
    `<span class="min-w-0 flex-1">` +
    `<span class="block truncate text-sm font-semibold ${level.textClass}">${code}</span>` +
    `<span class="block text-xs leading-snug text-slate-600">${escapeHtml(doc.title)}</span>` +
    `</span>${badge}</label>`
  );
}

/**
 * Dựng HTML Sidebar (chuỗi). Mọi dữ liệu đều được escape.
 * @param {Array} documents
 * @param {{articlesByCode?:Map, selectedCodes?:Set}} [opts]
 * @returns {string}
 */
export function buildSidebarGroupsHtml(documents, opts = {}) {
  const { articlesByCode = null, selectedCodes = null } = opts;
  const groups = groupDocumentsByDepth(documents);
  if (groups.length === 0) {
    return '<p element-name="sidebar-empty" class="px-2 py-4 text-sm text-slate-500">Chưa có văn bản.</p>';
  }
  const all =
    `<label class="flex items-center gap-2 px-2 pb-2 mb-2 border-b border-slate-200 text-sm font-medium text-slate-700 cursor-pointer">` +
    `<input type="checkbox" element-name="sidebar-checkbox-all" data-role="all-checkbox" class="h-4 w-4 rounded border-slate-300 text-ink-700">` +
    `<span>Tất cả văn bản</span></label>`;
  const body = groups
    .map(({ depth, level, documents: docs }) => {
      const items = docs.map((d) => renderDocItem(d, level, articlesByCode, selectedCodes)).join('');
      return (
        `<section element-name="sidebar-group-depth-${depth}" data-depth="${depth}" class="mb-3 border-l-4 ${level.borderClass} pl-2">` +
        `<div class="flex items-center gap-1">` +
        `<label class="flex min-w-0 flex-1 items-center gap-2 px-2 py-1 cursor-pointer">` +
        `<input type="checkbox" data-role="group-checkbox" data-depth="${depth}" class="h-4 w-4 rounded border-slate-300 ${level.textClass}">` +
        `<span class="text-sm font-semibold ${level.textClass}">${escapeHtml(level.columnTitle)}</span>` +
        `<span class="text-xs text-slate-400">(${docs.length})</span></label>` +
        `<button type="button" element-name="sidebar-group-toggle-${depth}" data-role="group-toggle" data-depth="${depth}" ` +
        `aria-expanded="true" aria-controls="sidebar-group-items-${depth}" aria-label="Thu gọn nhóm ${escapeHtml(level.columnTitle)}" title="Thu gọn nhóm" ` +
        `class="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">${GROUP_CHEVRON_HTML}</button></div>` +
        `<div element-name="sidebar-group-items-${depth}" id="sidebar-group-items-${depth}" data-role="group-items" class="mt-1 space-y-0.5">${items}</div></section>`
      );
    })
    .join('');
  return all + body;
}

/**
 * Tạo controller Subtab 1.
 * @param {{catalog:object, root?:Document|HTMLElement, container?:HTMLElement}} options
 *   `container` mặc định là `#sidebar-groups-container`.
 */
export function createArticlesTab({ catalog, root = typeof document !== 'undefined' ? document : null, container = null, performSearch: performSearchOption = null, renderResults: renderResultsOption = null, yieldFn = undefined, chunkSize = undefined } = {}) {
  const state = {
    catalog: catalog || { documents: [], relations: [] },
    articlesByCode: null, // Map<string, Article[]> sau khi nạp xong
    selectedCodes: new Set(),
    committedQuery: '', // query đã commit (Enter / nút Tìm kiếm / xoá trắng)
    query: '',
    results: [],
    highlightTerms: [],
    docCount: 0,
    searchRunId: 0,
    searching: false,
  };

  const byId = (id) => (root && root.getElementById ? root.getElementById(id) : null);

  function currentViewState() {
    return computeViewState({
      scopeSize: state.selectedCodes.size,
      totalDocs: (state.catalog.documents || []).length,
      query: state.query,
      resultCount: state.results.length,
    });
  }

  /** Hook render hàng bảng (task 6.7 cài qua options.renderRows / setRenderRows). Gọi khi có hàng để hiển thị. */
  let observer = null;

  function disconnectObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  /** Render mặc định: bảng 3 cột, Infinite Scroll PAGE_SIZE dòng/lô. */
  function defaultRenderRows(results, terms) {
    const tbody = byId('articles-results-tbody');
    const sentinel = byId('articles-load-more-sentinel');
    const scroller = byId('articles-results-scroll');
    disconnectObserver();
    if (!tbody) return;
    tbody.innerHTML = '';
    if (scroller) scroller.scrollTop = 0;
    const list = Array.isArray(results) ? results : [];
    let page = 0;
    const doc = tbody.ownerDocument || document;

    const hasMore = () => page * PAGE_SIZE < list.length;
    const loadNext = () => {
      const rows = getPage(list, page, PAGE_SIZE);
      if (rows.length === 0) return;
      const tpl = doc.createElement('template');
      tpl.innerHTML = rows.map((a, i) => buildRowHtml(a, terms, page * PAGE_SIZE + i)).join('');
      const frag = doc.createDocumentFragment();
      frag.appendChild(tpl.content);
      tbody.appendChild(frag);
      page++;
      if (sentinel) sentinel.classList.toggle('hidden', !hasMore());
      if (!hasMore()) disconnectObserver();
    };

    loadNext();
    if (!sentinel) return;
    sentinel.classList.toggle('hidden', !hasMore());
    if (hasMore() && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && hasMore()) loadNext();
        },
        { root: scroller || null, rootMargin: '200px' },
      );
      observer.observe(sentinel);
    }
  }

  let renderRows = defaultRenderRows;

  /** Cập nhật banner `data-state` và ẩn/hiện bảng theo trạng thái; gọi hook renderRows khi cần. */
  function renderViewState() {
    const viewState = currentViewState();
    state.viewState = viewState;
    const banner = byId('articles-state-banner');
    const table = byId('articles-results-table');
    const tbody = byId('articles-results-tbody');
    const message = VIEW_MESSAGES[viewState] || '';
    if (banner) {
      banner.setAttribute('data-state', message ? viewState : '');
      banner.textContent = message;
      banner.classList.toggle('hidden', !message);
    }
    const showTable = viewState === VIEW_STATES.RESULTS || viewState === VIEW_STATES.ALL_ARTICLES;
    if (table) table.classList.toggle('hidden', !showTable);
    if (!showTable) {
      disconnectObserver();
      if (tbody) tbody.innerHTML = '';
      const sentinel = byId('articles-load-more-sentinel');
      if (sentinel) sentinel.classList.add('hidden');
    }
    if (showTable) renderRows(state.results, state.highlightTerms, viewState);
    return viewState;
  }

  /** Hook render kết quả; có thể cài đè qua options.renderResults / setRenderResults. */
  let renderResults = typeof renderResultsOption === 'function' ? renderResultsOption : renderViewState;

  function getContainer() {
    return container || (root && root.getElementById ? root.getElementById('sidebar-groups-container') : null);
  }

  function renderSidebar() {
    const el = getContainer();
    if (!el) return;
    el.innerHTML = buildSidebarGroupsHtml(state.catalog.documents, {
      articlesByCode: state.articlesByCode,
      selectedCodes: state.selectedCodes,
    });
  }

  /** Cập nhật badge số điều tại chỗ (không dựng lại toàn bộ Sidebar). */
  function setArticles(articlesByCode) {
    state.articlesByCode = articlesByCode instanceof Map ? articlesByCode : null;
    const el = getContainer();
    if (!el) return;
    for (const doc of state.catalog.documents || []) {
      const label = getArticleCountLabel(doc, state.articlesByCode);
      if (label == null) continue;
      const badge = el.querySelector(`[data-role="article-count"][element-name="sidebar-doc-count-${CSS.escape(doc.slug)}"]`);
      if (badge) badge.textContent = label;
    }
  }

  const listeners = [];

  /** Mã đang hiển thị trong Sidebar (bỏ qua mục bị ẩn bởi lọc: class `hidden` hoặc thuộc tính hidden). */
  function getVisibleCodes(scopeEl) {
    const el = scopeEl || getContainer();
    const out = [];
    if (!el) return out;
    for (const item of el.querySelectorAll('label[data-code]')) {
      if (item.hidden || item.classList.contains('hidden')) continue;
      out.push(item.getAttribute('data-code'));
    }
    return out;
  }

  /** Đồng bộ trạng thái checked/indeterminate của mọi checkbox và bộ đếm từ selectedCodes. */
  function syncCheckboxes() {
    const el = getContainer();
    const count = state.selectedCodes.size;
    const toggleCount = byId('sidebar-toggle-count');
    const selectedCount = byId('sidebar-selected-count');
    if (toggleCount) toggleCount.textContent = String(count);
    if (selectedCount) selectedCount.textContent = `Đã chọn ${count}`;
    if (!el) return;
    const visible = new Set(getVisibleCodes(el));
    const states = computeSidebarCheckStates(state.catalog.documents, state.selectedCodes, visible);
    for (const cb of el.querySelectorAll('input[data-role="doc-checkbox"]')) {
      cb.checked = state.selectedCodes.has(cb.getAttribute('data-code'));
    }
    for (const cb of el.querySelectorAll('input[data-role="group-checkbox"]')) {
      const s = states.groups[cb.getAttribute('data-depth')] || { checked: false, indeterminate: false };
      cb.checked = s.checked;
      cb.indeterminate = s.indeterminate;
    }
    const allCb = el.querySelector('input[data-role="all-checkbox"]');
    if (allCb) {
      allCb.checked = states.all.checked;
      allCb.indeterminate = states.all.indeterminate;
    }
  }

  function emitSelectionChange() {
    const codes = new Set(state.selectedCodes);
    for (const fn of listeners) fn(codes);
  }

  /** Đặt selectedCodes (dùng cho deep-link, nút chọn/bỏ chọn...), đồng bộ UI và phát sự kiện. */
  function setSelectedCodes(codes, { silent = false } = {}) {
    state.selectedCodes = new Set(codes || []);
    syncCheckboxes();
    if (!silent) emitSelectionChange();
  }

  function onContainerChange(ev) {
    const t = ev.target;
    if (!t || !t.getAttribute) return;
    const role = t.getAttribute('data-role');
    const el = getContainer();
    if (!el) return;
    let codes;
    if (role === 'doc-checkbox') {
      codes = [t.getAttribute('data-code')];
    } else if (role === 'group-checkbox') {
      const depth = t.getAttribute('data-depth');
      const section = el.querySelector(`section[data-depth="${CSS.escape(depth)}"]`);
      codes = getVisibleCodes(section);
    } else if (role === 'all-checkbox') {
      codes = getVisibleCodes(el);
    } else {
      return;
    }
    setSelectedCodes(applySelection(state.selectedCodes, codes, t.checked));
  }

  /** Lọc Sidebar theo từ khóa: ẩn/hiện item + nhóm, thông báo khi rỗng, rồi đồng bộ checkbox. */
  function applySidebarFilter(query) {
    const el = getContainer();
    if (!el) return;
    const matched = new Set(filterDocuments(state.catalog.documents, query).map((d) => d.code));
    for (const item of el.querySelectorAll('label[data-code]')) {
      item.classList.toggle('hidden', !matched.has(item.getAttribute('data-code')));
    }
    let anyVisible = false;
    for (const section of el.querySelectorAll('section[data-depth]')) {
      const has = getVisibleCodes(section).length > 0;
      section.classList.toggle('hidden', !has);
      if (has) anyVisible = true;
    }
    const hasGroups = el.querySelector('section[data-depth]') != null;
    let msg = el.querySelector('[data-role="sidebar-no-result"]');
    const showMsg = hasGroups && !anyVisible;
    if (showMsg && !msg) {
      msg = (el.ownerDocument || document).createElement('p');
      msg.setAttribute('data-role', 'sidebar-no-result');
      msg.setAttribute('element-name', 'sidebar-no-result');
      msg.className = 'px-2 py-4 text-sm text-slate-500';
      msg.textContent = 'Không tìm thấy văn bản phù hợp.';
      el.appendChild(msg);
    }
    if (msg) msg.classList.toggle('hidden', !showMsg);
    syncCheckboxes();
  }

  function bindSidebarSearch() {
    const input = byId('sidebar-search-input');
    const clearBtn = byId('sidebar-search-clear-btn');
    const run = () => {
      if (clearBtn) clearBtn.classList.toggle('hidden', !(input && input.value));
      applySidebarFilter(input ? input.value : '');
    };
    if (input) input.addEventListener('input', run);
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (input) {
          input.value = '';
          input.focus();
        }
        run();
      });
    }
  }

  /** Thu gọn/mở rộng danh sách văn bản của một nhóm. Chỉ đổi hiển thị, không đổi lựa chọn. */
  function toggleGroup(btn) {
    const el = getContainer();
    if (!el || !btn) return;
    const depth = btn.getAttribute('data-depth');
    const section = el.querySelector(`section[data-depth="${CSS.escape(depth)}"]`);
    const items = section ? section.querySelector('[data-role="group-items"]') : null;
    if (!items) return;
    const collapsed = !items.classList.contains('hidden');
    items.classList.toggle('hidden', collapsed);
    btn.setAttribute('aria-expanded', String(!collapsed));
    const title = section.querySelector('label span.font-semibold');
    const name = title ? title.textContent : '';
    const label = `${collapsed ? 'Mở rộng' : 'Thu gọn'} nhóm ${name}`.trim();
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', collapsed ? 'Mở rộng nhóm' : 'Thu gọn nhóm');
    const chev = btn.querySelector('[data-role="group-chevron"]');
    if (chev && chev.classList) chev.classList.toggle('-rotate-90', collapsed);
  }

  function onContainerClick(ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('[data-role="group-toggle"]') : null;
    if (btn) toggleGroup(btn);
  }

  function setStatus(text) {
    const el = byId('articles-status-bar');
    if (el) el.textContent = text;
  }

  /**
   * Tìm kiếm theo lô: phạm vi ∩ biểu thức. Mỗi lần gọi tăng searchRunId để huỷ lần chạy cũ.
   * Trả Promise (resolve true nếu hoàn tất, false nếu bị huỷ bởi lần chạy mới).
   * @param {Set<string>} scope mã văn bản đang chọn
   * @param {string} query chuỗi query đã commit
   */
  async function defaultPerformSearch(scope, query) {
    const runId = ++state.searchRunId;
    state.query = query == null ? '' : String(query);
    // NO_SCOPE / HINT: không cần tìm, chỉ cập nhật giao diện.
    const pre = computeViewState({
      scopeSize: scope ? scope.size : 0,
      totalDocs: (state.catalog.documents || []).length,
      query: state.query,
    });
    if (pre === VIEW_STATES.NO_SCOPE || pre === VIEW_STATES.HINT) {
      state.searching = false;
      state.results = [];
      state.highlightTerms = [];
      state.docCount = 0;
      setStatus(formatResultStatus(0, 0));
      renderResults();
      return true;
    }
    const articles = collectScopedArticles(state.articlesByCode, scope);
    state.searching = true;
    setStatus(SEARCHING_LABEL);
    const out = await searchArticlesChunked(articles, state.query, {
      chunkSize,
      yieldFn,
      isCancelled: () => runId !== state.searchRunId,
    });
    if (!out || runId !== state.searchRunId) return false;
    state.searching = false;
    state.results = out.results;
    state.highlightTerms = out.highlightTerms;
    state.docCount = out.docCount;
    setStatus(formatResultStatus(out.results.length, out.docCount));
    renderResults();
    return true;
  }

  /** Có thể ghi đè qua options.performSearch / setPerformSearch. */
  let performSearch = typeof performSearchOption === 'function' ? performSearchOption : defaultPerformSearch;

  /** Chạy tìm kiếm với query đã commit và phạm vi Sidebar hiện tại. */
  function runSearch() {
    return performSearch(new Set(state.selectedCodes), state.committedQuery);
  }

  /** Commit query từ ô nhập rồi chạy tìm kiếm. */
  function commitAndSearch() {
    const input = byId('articles-search-input');
    state.committedQuery = input ? input.value : '';
    runSearch();
  }

  function bindSearchEvents() {
    const input = byId('articles-search-input');
    const btn = byId('articles-search-btn');
    const clearBtn = byId('articles-search-clear-btn');
    const syncClear = () => {
      if (clearBtn) clearBtn.classList.toggle('hidden', !(input && input.value));
    };
    if (input) {
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          commitAndSearch();
        }
      });
      input.addEventListener('input', () => {
        syncClear();
        // Xoá trắng ô: cập nhật ngay với query rỗng. Gõ chữ thì không chạy.
        if (input.value === '' && state.committedQuery !== '') commitAndSearch();
      });
    }
    if (btn) btn.addEventListener('click', commitAndSearch);
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (input) {
          input.value = '';
          input.focus();
        }
        syncClear();
        commitAndSearch();
      });
    }
    // Bộ lọc Sidebar đổi: chạy lại với query đã commit gần nhất.
    listeners.push(() => runSearch());
  }

  /** Delegation trên tbody: nút copy mang data-index (chỉ số trong state.results). */
  function bindCopyEvents() {
    const tbody = byId('articles-results-tbody');
    if (!tbody) return;
    tbody.addEventListener('click', async (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-role="copy-btn"]') : null;
      if (!btn || !tbody.contains(btn)) return;
      const article = state.results[Number(btn.getAttribute('data-index'))];
      if (!article) return;
      const success = await copyTextToClipboard(formatArticleForCopy(article), tbody.ownerDocument);
      if (!success) return;
      clearTimeout(btn._copyTimer);
      btn.innerHTML = COPY_DONE_ICON_HTML;
      btn.classList.add('opacity-100');
      btn._copyTimer = setTimeout(() => {
        btn.innerHTML = COPY_ICON_HTML;
        btn.classList.remove('opacity-100');
      }, COPY_FEEDBACK_MS);
    });
  }

  /** Thu/mở Sidebar: wrapper luôn hiện (nút toggle đứng yên ở góc trên-trái), chỉ ẩn/hiện phần nội dung. */
  function setSidebarCollapsed(collapsed) {
    const sidebar = byId('filter-sidebar');
    if (!sidebar) return;
    sidebar.setAttribute('data-collapsed', String(collapsed));
    sidebar.classList.toggle('w-80', !collapsed);
    sidebar.classList.toggle('w-12', collapsed);
    for (const id of ['sidebar-content', 'sidebar-header-body']) {
      const part = byId(id);
      if (part) part.classList.toggle('hidden', collapsed);
    }
    const btn = byId('sidebar-toggle-btn');
    if (btn) {
      const label = collapsed ? 'Mở bộ lọc' : 'Thu gọn bộ lọc';
      btn.setAttribute('aria-expanded', String(!collapsed));
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    }
    const icon = byId('sidebar-toggle-icon');
    if (icon) icon.textContent = collapsed ? '»' : '«';
  }

  let wired = false;
  /** Gắn event delegation cho container và nút toggle Sidebar (gọi một lần). */
  function bindSidebarEvents() {
    if (wired) return;
    const el = getContainer();
    if (el) {
      el.addEventListener('change', onContainerChange);
      el.addEventListener('click', onContainerClick);
    }
    const btn = byId('sidebar-toggle-btn');
    const sidebar = byId('filter-sidebar');
    if (btn && sidebar) {
      btn.addEventListener('click', () => setSidebarCollapsed(sidebar.getAttribute('data-collapsed') !== 'true'));
    }
    bindSidebarSearch();
    bindSearchEvents();
    bindCopyEvents();
    wired = true;
    renderViewState();
    syncCheckboxes();
  }

  return {
    state,
    renderSidebar: () => {
      renderSidebar();
      syncCheckboxes();
    },
    setArticles,
    bindSidebarEvents,
    syncCheckboxes,
    applySidebarFilter,
    setSelectedCodes,
    runSearch,
    /**
     * Deep-link `?doc=<code>`: chỉ chọn đúng một văn bản khớp chính xác `code`,
     * xoá query + lọc Sidebar, đồng bộ checkbox và chạy tìm kiếm.
     * @returns {boolean} true nếu tìm thấy văn bản, false nếu không (không đổi trạng thái).
     */
    selectSingleDocumentByCode(code) {
      const doc = findDocumentByCode(state.catalog, code);
      if (!doc) return false;
      const input = byId('articles-search-input');
      if (input) input.value = '';
      const clearBtn = byId('articles-search-clear-btn');
      if (clearBtn) clearBtn.classList.add('hidden');
      state.committedQuery = '';
      const sbInput = byId('sidebar-search-input');
      if (sbInput) sbInput.value = '';
      const sbClear = byId('sidebar-search-clear-btn');
      if (sbClear) sbClear.classList.add('hidden');
      state.selectedCodes = new Set([doc.code]);
      applySidebarFilter('');
      const sidebar = byId('filter-sidebar');
      if (sidebar && sidebar.getAttribute('data-collapsed') === 'true') setSidebarCollapsed(false);
      const el = getContainer();
      if (el) {
        const item = el.querySelector(`label[data-code="${CSS.escape(doc.code)}"]`);
        if (item && typeof item.scrollIntoView === 'function') item.scrollIntoView({ block: 'nearest' });
      }
      emitSelectionChange(); // listener đã đăng ký sẽ chạy tìm kiếm
      if (!wired) runSearch();
      return true;
    },
    /** Focus và chọn toàn bộ nội dung ô tìm kiếm điều khoản. */
    focusSearch() {
      const input = byId('articles-search-input');
      if (!input) return false;
      input.focus();
      if (typeof input.select === 'function') input.select();
      return true;
    },
    setPerformSearch(fn) {
      if (typeof fn === 'function') performSearch = fn;
    },
    renderViewState,
    setRenderRows(fn) {
      if (typeof fn === 'function') renderRows = fn;
    },
    setRenderResults(fn) {
      if (typeof fn === 'function') renderResults = fn;
    },
    /** Đăng ký callback onSelectionChange(selectedCodes:Set). Trả hàm hủy đăng ký. */
    onSelectionChange(fn) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    getSelectedCodes: () => new Set(state.selectedCodes),
  };
}
