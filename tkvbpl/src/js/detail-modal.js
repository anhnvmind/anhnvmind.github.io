// Modal chi tiết văn bản (ES module). Import không chạm DOM; DOM chỉ được dùng qua `root` truyền vào.
// Mọi dữ liệu đưa lên giao diện đều qua textContent (không innerHTML).
import { LEVELS, STATUS_LABELS } from './config.js';

const BADGE_BASE = 'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium';
const ITEM_CLASS = 'flex w-full flex-col items-start gap-0.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50 hover:border-blue-300 transition-colors';

/** Quan hệ có target === code (văn bản cấp trên làm căn cứ). */
export function getUpstream(catalog, code) {
  return ((catalog && catalog.relations) || []).filter((r) => r.target === code);
}

/** Quan hệ có source === code (văn bản hướng dẫn / áp dụng). */
export function getDownstream(catalog, code) {
  return ((catalog && catalog.relations) || []).filter((r) => r.source === code);
}

/** Ngăn xếp lịch sử điều hướng cho nút "Quay lại". Mỗi mục: { code, edge }. */
export function createHistory() {
  const stack = [];
  return {
    push(entry) { stack.push(entry); },
    pop() { return stack.pop(); },
    clear() { stack.length = 0; },
    get size() { return stack.length; },
    toArray() { return stack.slice(); },
  };
}

/** Văn bản đích (hoặc nguồn nếu thiếu đích) của một cạnh. */
export function resolveEdgeCode(catalog, rel) {
  if (!rel) return null;
  const docs = (catalog && catalog.documents) || [];
  const has = (c) => docs.some((d) => d.code === c);
  if (has(rel.target)) return rel.target;
  if (has(rel.source)) return rel.source;
  return null;
}

/** URL mở tab Nội dung điều khoản cho một văn bản; giữ pathname hiện tại (hoạt động ở subpath). */
export function buildArticlesUrl(code, basePath) {
  let base = basePath;
  if (base == null) base = (typeof location !== 'undefined' && location && location.pathname) || './';
  return `${base}?tab=articles&doc=${encodeURIComponent(code)}`;
}

/**
 * @param {{catalog:object, root:object, onRender?:Function, onClose?:Function}} opts
 *  root: document (hoặc đối tượng có getElementById/createElement).
 *  onRender(doc, ctx) gọi sau mỗi lần dựng; onClose() gọi sau khi đóng (hook cho 7.8).
 */
export function createDetailModal({ catalog, root, onRender, onClose } = {}) {
  const history = createHistory();
  let current = null; // { code, edge }
  let open = false;
  let bound = false;
  let lastFocus = null;
  const $ = (id) => (root && root.getElementById ? root.getElementById(id) : null);
  const findDoc = (code) => ((catalog && catalog.documents) || []).find((d) => d.code === code) || null;
  const setText = (id, v) => { const el = $(id); if (el) el.textContent = v == null || v === '' ? '—' : String(v); };
  const setHidden = (el, hidden) => {
    if (!el || !el.classList) return;
    if (hidden) el.classList.add('hidden'); else el.classList.remove('hidden');
  };

  function renderBanner(edge) {
    const el = $('modal-edge-banner');
    if (!el) return;
    if (!edge) { el.textContent = ''; setHidden(el, true); return; }
    const parts = [`${edge.source} → ${edge.target}`];
    if (edge.type) parts.push(edge.type);
    if (edge.desc) parts.push(edge.desc);
    if (edge.value != null) parts.push(`Giá trị: ${edge.value}`);
    el.textContent = parts.join(' · ');
    setHidden(el, false);
  }

  function renderList(id, rels, otherKey) {
    const ul = $(id);
    if (!ul) return;
    ul.textContent = '';
    if (!rels.length) {
      const li = root.createElement('li');
      li.className = 'text-xs italic text-slate-400';
      li.textContent = 'Không có';
      ul.appendChild(li);
      return;
    }
    for (const rel of rels) {
      const otherCode = rel[otherKey];
      const other = findDoc(otherCode);
      const li = root.createElement('li');
      const btn = root.createElement('button');
      btn.type = 'button';
      btn.className = ITEM_CLASS;
      btn.setAttribute('data-doc-code', otherCode);
      const a = root.createElement('span');
      a.className = 'text-sm font-semibold text-blue-700';
      a.textContent = otherCode;
      const b = root.createElement('span');
      b.className = 'text-sm text-slate-800';
      b.textContent = other ? other.title : '';
      const c = root.createElement('span');
      c.className = 'text-xs text-slate-500';
      c.textContent = rel.type || '';
      btn.appendChild(a); btn.appendChild(b); btn.appendChild(c);
      btn.addEventListener('click', () => navigate(otherCode, rel));
      li.appendChild(btn);
      ul.appendChild(li);
    }
  }

  function renderOpenLink(doc) {
    const a = $('modal-open-articles-btn');
    const note = $('modal-no-fulltext-note');
    const has = !!doc.contentFile;
    if (a) {
      if (has) {
        a.setAttribute('href', buildArticlesUrl(doc.code));
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      }
      setHidden(a, !has);
    }
    setHidden(note, has);
  }

  function focusIn() {
    const active = root && root.activeElement;
    lastFocus = active && active.focus ? active : null;
    const btn = $('modal-close-btn') || $('doc-detail-modal');
    if (btn && btn.focus) btn.focus();
  }

  function render() {
    const doc = findDoc(current.code);
    setText('modal-doc-code', doc.code);
    setText('modal-doc-title', doc.title);
    setText('modal-doc-issuer', doc.issuer);
    setText('modal-doc-year', doc.year);
    setText('modal-doc-status', STATUS_LABELS[doc.status] || doc.status);
    setText('modal-doc-desc', doc.desc);
    const badge = $('modal-doc-level-badge');
    if (badge) {
      const lv = LEVELS[doc.depth];
      badge.textContent = lv ? lv.level : (doc.level || '—');
      badge.className = `${BADGE_BASE} ${lv ? lv.badgeClass : 'bg-slate-100 text-slate-700 border border-slate-200'}`;
    }
    renderBanner(current.edge);
    renderList('modal-upstream-list', getUpstream(catalog, doc.code), 'source');
    renderList('modal-downstream-list', getDownstream(catalog, doc.code), 'target');
    setHidden($('modal-back-btn'), history.size === 0);
    renderOpenLink(doc);
    const body = $('modal-body');
    if (body) body.scrollTop = 0;
    const wasOpen = open;
    setHidden($('doc-detail-modal-root'), false);
    open = true;
    if (!wasOpen) focusIn();
    if (typeof onRender === 'function') onRender(doc, { edge: current.edge, historySize: history.size });
  }

  function navigate(code, edge) {
    if (!findDoc(code)) return false;
    if (current) history.push(current);
    current = { code, edge: edge || null };
    render();
    return true;
  }

  /** Mở mới (xoá lịch sử). edge: quan hệ gây ra việc mở, hiển thị banner. */
  function openDocument(code, { edge } = {}) {
    if (!findDoc(code)) return false;
    history.clear();
    current = { code, edge: edge || null };
    render();
    return true;
  }

  /** Mở văn bản đích của cạnh (dự phòng nguồn) kèm banner cạnh. */
  function openEdge(rel) {
    const code = resolveEdgeCode(catalog, rel);
    return code ? openDocument(code, { edge: rel }) : false;
  }

  function close() {
    history.clear();
    current = null;
    open = false;
    setHidden($('doc-detail-modal-root'), true);
    const prev = lastFocus;
    lastFocus = null;
    if (prev && prev.focus) prev.focus();
    if (typeof onClose === 'function') onClose();
  }

  function back() {
    if (!history.size) return false;
    current = history.pop();
    render();
    return true;
  }

  /** Gắn sự kiện đúng một lần. */
  function bindEvents() {
    if (bound) return;
    bound = true;
    const on = (el, type, fn) => { if (el && el.addEventListener) el.addEventListener(type, fn); };
    on($('modal-back-btn'), 'click', () => back());
    on($('modal-close-btn'), 'click', () => close());
    on($('modal-close-x-btn'), 'click', () => close());
    on($('doc-detail-modal-backdrop'), 'click', () => close());
    on(root, 'keydown', (e) => { if (open && e && e.key === 'Escape') close(); });
  }
  bindEvents();

  return {
    openDocument, openEdge, close, back, bindEvents,
    isOpen: () => open,
    getCurrentCode: () => (current ? current.code : null),
    getHistorySize: () => history.size,
  };
}
