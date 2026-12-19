// Điểm vào ứng dụng: đọc tham số URL, nạp dữ liệu, khởi tạo các controller, deep-link.
// Import trong Node chỉ nạp hàm thuần; boot chỉ chạy khi có `document`.

import { loadCatalog, loadArticles } from './storage-manager.js';
import { createArticlesTab } from './articles-tab.js';
import { createSankeyTab } from './sankey-tab.js';
import { createDetailModal } from './detail-modal.js';

export const VALID_TABS = Object.freeze(['sankey', 'articles']);

/** Phân tích query string → { tab, doc } (tab chỉ nhận 'sankey' | 'articles', còn lại null). */
export function parseBootParams(search) {
  let params;
  try {
    params = new URLSearchParams(typeof search === 'string' ? search : '');
  } catch {
    params = new URLSearchParams('');
  }
  const rawTab = (params.get('tab') || '').trim().toLowerCase();
  const rawDoc = (params.get('doc') || '').trim();
  return { tab: VALID_TABS.includes(rawTab) ? rawTab : null, doc: rawDoc || null };
}

/** Trạng thái boot dùng chung cho 8.2–8.4. */
export const bootState = {
  params: { tab: null, doc: null },
  docFound: null, // true/false khi có ?doc=, null nếu không có
  source: null, // 'cache' | 'network'
  failedCodes: [],
};

// ---- Hook cho các task sau (8.2–8.4) ----
export const DEFAULT_TAB = 'articles';

/** Hàm thuần: chọn subtab ban đầu từ { tab } (đối tượng), hoặc chuỗi query. Mặc định 'articles'. */
export function resolveInitialTab(params) {
  const p = typeof params === 'string' ? parseBootParams(params) : params;
  const tab = p && typeof p.tab === 'string' ? p.tab.trim().toLowerCase() : '';
  return VALID_TABS.includes(tab) ? tab : DEFAULT_TAB;
}

const TAB_ACTIVE_CLASSES = ['border-blue-600', 'text-blue-700'];
const TAB_INACTIVE_CLASSES = ['border-transparent', 'text-slate-600', 'hover:text-slate-900', 'hover:border-slate-300'];

const router = { root: null, sankeyTab: null, current: null, onSankeyError: null };

/** Gắn router vào DOM: role/aria, click, trạng thái ban đầu. Trả về tab hiện tại. */
export function initTabRouter({ root, sankeyTab = null, initialTab = DEFAULT_TAB, onSankeyError = null } = {}) {
  router.root = root || null;
  router.sankeyTab = sankeyTab;
  router.onSankeyError = onSankeyError;
  router.current = null;
  if (!root || typeof root.querySelectorAll !== 'function') return null;
  const nav = root.querySelector('[element-name="main-subtab-nav"]');
  if (nav) nav.setAttribute('role', 'tablist');
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.setAttribute('role', 'tab');
    btn.addEventListener('click', () => showTab(btn.getAttribute('data-tab')));
  });
  showTab(initialTab, { updateUrl: false });
  return router.current;
}

/** Hiển thị subtab `name` ('articles' | 'sankey'). Trả về tab đang hiển thị. */
export function showTab(name, { updateUrl = true } = {}) {
  const tab = VALID_TABS.includes(name) ? name : DEFAULT_TAB;
  const root = router.root;
  if (!root) return tab;
  router.current = tab;

  root.querySelectorAll('[data-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === tab;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('tabindex', active ? '0' : '-1');
    btn.classList.remove(...(active ? TAB_INACTIVE_CLASSES : TAB_ACTIVE_CLASSES));
    btn.classList.add(...(active ? TAB_ACTIVE_CLASSES : TAB_INACTIVE_CLASSES));
  });
  for (const t of VALID_TABS) {
    const panel = root.querySelector('#panel-' + t);
    if (panel) panel.classList.toggle('hidden', t !== tab);
  }

  if (updateUrl) {
    try {
      const loc = globalThis.location;
      if (loc && globalThis.history && typeof globalThis.history.replaceState === 'function') {
        const sp = new URLSearchParams(loc.search);
        sp.set('tab', tab); // giữ nguyên `doc` và các tham số khác
        globalThis.history.replaceState(null, '', loc.pathname + '?' + sp.toString() + (loc.hash || ''));
      }
    } catch { /* bỏ qua: không cập nhật được URL */ }
  }

  if (tab === 'sankey' && router.sankeyTab && typeof router.sankeyTab.onShow === 'function') {
    const res = router.sankeyTab.onShow();
    if (res && res.ok === false && typeof router.onSankeyError === 'function') router.onSankeyError(res.error);
  }
  return tab;
}

// ---- Badge phiên bản dữ liệu & xử lý lỗi (design mục 7) ----

/** Hàm thuần: nội dung badge `v<dataVersion>`, nhãn nguồn và tooltip (có updatedAt). */
export function formatDataVersionBadge(catalog, source) {
  const version = catalog && catalog.dataVersion ? String(catalog.dataVersion) : '';
  const updatedAt = catalog && catalog.updatedAt ? String(catalog.updatedAt) : '';
  const sourceLabel = source === 'cache' ? 'Cache' : source === 'network' ? 'Mạng' : '';
  const parts = [];
  parts.push(version ? `Phiên bản dữ liệu: ${version}` : 'Chưa rõ phiên bản dữ liệu');
  if (updatedAt) parts.push(`Cập nhật: ${updatedAt}`);
  if (sourceLabel) parts.push(`Nguồn: ${sourceLabel}`);
  return { text: version ? `v${version}` : '—', sourceLabel, title: parts.join(' · ') };
}

/** Hàm thuần: mô tả lỗi boot → { title, message, hint }. `hint` gợi ý chạy HTTP server khi mở bằng file://. */
export function describeBootError(err, protocol) {
  const detail = err && err.message ? String(err.message) : err ? String(err) : 'Lỗi không xác định';
  const isFile = protocol === 'file:';
  return {
    title: 'Không tải được dữ liệu văn bản pháp luật',
    message: detail,
    hint: isFile
      ? 'Ứng dụng đang mở trực tiếp từ file:// nên trình duyệt chặn đọc dữ liệu. Hãy chạy qua HTTP server, ví dụ: python -m http.server 8080 rồi mở http://localhost:8080.'
      : 'Kiểm tra kết nối mạng, đường dẫn src/data/catalog.json và định dạng JSON, rồi tải lại trang.',
  };
}

/** Hàm thuần: thông báo khi `?doc=` không khớp văn bản nào. */
export function describeDocNotFound(code) {
  return `Không tìm thấy văn bản ${String(code == null ? '' : code)}. Hiển thị trạng thái mặc định.`;
}

/** Hàm thuần: cảnh báo khi một số file toàn văn lỗi (null nếu không có lỗi). */
export function describeFailedCodes(codes) {
  const list = Array.isArray(codes) ? codes.filter(Boolean) : [];
  if (!list.length) return null;
  return `Lỗi nạp toàn văn: ${list.join(', ')}. Các văn bản khác vẫn dùng được.`;
}

const NOTICE_STYLES = {
  error: 'border-red-200 bg-red-50 text-red-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
};

/** Thêm một thông báo vào vùng nổi `#app-notices` (tạo nếu chưa có). Dùng textContent, không innerHTML. */
export function showNotice({ id, level = 'warning', title = '', message = '', hint = '' } = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.body) return null;
  let host = doc.getElementById('app-notices');
  if (!host) {
    host = doc.createElement('div');
    host.id = 'app-notices';
    host.setAttribute('element-name', 'app-notices');
    host.className = 'fixed inset-x-0 top-2 z-[60] mx-auto flex w-full max-w-2xl flex-col gap-2 px-3 pointer-events-none';
    doc.body.appendChild(host);
  }
  if (id) { const old = doc.getElementById(id); if (old) old.remove(); }
  const box = doc.createElement('div');
  if (id) box.id = id;
  box.setAttribute('role', 'alert');
  box.setAttribute('data-state', level === 'error' ? 'ERROR' : 'WARNING');
  box.className = `pointer-events-auto rounded-md border px-4 py-3 text-sm shadow ${NOTICE_STYLES[level] || NOTICE_STYLES.warning}`;
  const addLine = (text, cls) => {
    if (!text) return;
    const p = doc.createElement('p');
    p.className = cls;
    p.textContent = text;
    box.appendChild(p);
  };
  addLine(title, 'font-semibold');
  addLine(message, 'mt-0.5');
  addLine(hint, 'mt-1 text-xs');
  const close = doc.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Đóng thông báo');
  close.className = 'absolute right-2 top-1 text-slate-500 hover:text-slate-800';
  close.textContent = '✕';
  close.addEventListener('click', () => box.remove());
  box.classList.add('relative');
  box.appendChild(close);
  host.appendChild(box);
  return box;
}

/** Ghi badge phiên bản và nhãn nguồn dữ liệu vào header. */
export function setDataVersionBadge(catalog, source, doc = typeof document !== 'undefined' ? document : null) {
  const f = formatDataVersionBadge(catalog, source);
  if (!doc || typeof doc.getElementById !== 'function') return f;
  const badge = doc.getElementById('data-version-badge');
  if (badge) { badge.textContent = f.text; badge.title = f.title; }
  const label = doc.getElementById('data-source-label');
  if (label) { label.textContent = f.sourceLabel; label.title = f.title; }
  return f;
}

/** Lỗi nghiêm trọng (catalog không tải/parse được): banner rõ ràng, không dùng alert. */
export function showFatalError(err) {
  const protocol = globalThis.location ? globalThis.location.protocol : '';
  const info = describeBootError(err, protocol);
  if (typeof console !== 'undefined') console.error('[VBPL] Lỗi nghiêm trọng:', err);
  showNotice({ id: 'app-fatal-error', level: 'error', title: info.title, message: info.message, hint: info.hint });
  return info;
}

/** ECharts không dựng được: thay khung chart bằng banner trong panel Sankey. */
export function showSankeyError(error, doc = typeof document !== 'undefined' ? document : null) {
  if (typeof console !== 'undefined') console.error('[VBPL] Không dựng được sơ đồ Sankey:', error);
  if (!doc || typeof doc.getElementById !== 'function') return null;
  const container = doc.getElementById('sankey-chart-container');
  const wrapper = doc.getElementById('sankey-chart-wrapper');
  if (!wrapper) return null;
  let banner = doc.getElementById('sankey-error-banner');
  if (!banner) {
    banner = doc.createElement('div');
    banner.id = 'sankey-error-banner';
    banner.setAttribute('element-name', 'sankey-error-banner');
    banner.setAttribute('role', 'alert');
    banner.setAttribute('data-state', 'ERROR');
    banner.className = 'rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800';
    wrapper.insertBefore(banner, container || wrapper.firstChild);
  }
  banner.textContent = 'Không hiển thị được sơ đồ Sankey: thư viện ECharts chưa tải (kiểm tra kết nối mạng/CDN) rồi tải lại trang. Tab Tra cứu điều khoản vẫn dùng được.';
  if (container) container.classList.add('hidden');
  return banner;
}

/** Hàm thuần: sự kiện keydown có phải Ctrl/Meta + Shift + F (không kèm Alt) không. */
export function isSearchShortcut(event) {
  if (!event || !event.shiftKey || event.altKey) return false;
  if (!event.ctrlKey && !event.metaKey) return false;
  const key = typeof event.key === 'string' ? event.key.toLowerCase() : '';
  return key === 'f' || event.code === 'KeyF';
}

/** Gắn phím tắt tìm kiếm một lần trên `doc`. Trả về hàm gỡ listener. */
export function bindSearchShortcut({ doc, articlesTab, detailModal = null }) {
  if (!doc || typeof doc.addEventListener !== 'function') return () => {};
  const handler = (e) => {
    if (!isSearchShortcut(e)) return;
    e.preventDefault();
    if (detailModal && typeof detailModal.isOpen === 'function' && detailModal.isOpen()) detailModal.close();
    if (router.current === 'sankey') showTab('articles');
    articlesTab.focusSearch();
  };
  doc.addEventListener('keydown', handler);
  return () => doc.removeEventListener('keydown', handler);
}

/** Khởi động ứng dụng. Trả về các controller. */
export async function boot({ search = '', root = document } = {}) {
  const params = parseBootParams(search);
  bootState.params = params;

  const catalog = await loadCatalog();
  setDataVersionBadge(catalog, null);

  const articlesTab = createArticlesTab({ catalog, root });
  articlesTab.renderSidebar();
  articlesTab.bindSidebarEvents();

  const detailModal = createDetailModal({ catalog, root });
  detailModal.bindEvents();

  const sankeyTab = createSankeyTab({ catalog, root, detailModal }); // tự bind sự kiện tìm nhanh
  sankeyTab.renderKpis();

  initTabRouter({ root, sankeyTab, initialTab: resolveInitialTab(params), onSankeyError: showSankeyError });

  bindSearchShortcut({ doc: root, articlesTab, detailModal });

  if (params.doc) {
    bootState.docFound = articlesTab.selectSingleDocumentByCode(params.doc);
    if (!bootState.docFound) {
      showNotice({ id: 'app-doc-not-found', level: 'warning', message: describeDocNotFound(params.doc) }, root.ownerDocument || root);
    }
  }

  const { articles, source, failedCodes } = await loadArticles(catalog);
  bootState.source = source;
  bootState.failedCodes = failedCodes || [];
  setDataVersionBadge(catalog, source, root.ownerDocument || root);
  const failMsg = describeFailedCodes(bootState.failedCodes);
  if (failMsg) showNotice({ id: 'app-failed-codes', level: 'warning', message: failMsg }, root.ownerDocument || root);
  articlesTab.setArticles(articles);
  articlesTab.runSearch();

  return { catalog, articlesTab, sankeyTab, detailModal };
}

if (typeof document !== 'undefined') {
  boot({ search: globalThis.location ? globalThis.location.search : '' })
    .then((ctrl) => {
      globalThis.__vbpl = ctrl;
    })
    .catch((err) => showFatalError(err));
}
