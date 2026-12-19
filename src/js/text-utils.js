// Tiện ích văn bản dùng chung. ES module, không phụ thuộc DOM.

import { HIGHLIGHT_CLASSES } from './config.js';

const COMBINING_MARKS = /[\u0300-\u036f]/g;

/** Bỏ dấu một đoạn ngắn (đã NFD hoặc chưa): bỏ dấu tổ hợp, đ/Đ → d/D, lowercase. */
function foldFragment(fragment) {
  return fragment
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_MARKS, '');
}

/**
 * Chuẩn hoá không dấu: NFC → NFD, bỏ dấu tổ hợp, đ/Đ → d/D, lowercase.
 * @param {string} str
 * @returns {string}
 */
export function removeAccents(str) {
  if (str == null) return '';
  return foldFragment(String(str).normalize('NFC'));
}

/**
 * Chuẩn hoá không dấu kèm bảng ánh xạ ngược.
 * map[i] là chỉ số (UTF-16) trong chuỗi gốc của ký tự thứ i trong chuỗi chuẩn hoá.
 * Dấu tổ hợp rời trong chuỗi gốc bị bỏ nên không có phần tử map tương ứng.
 * @param {string} str
 * @returns {{ normalized: string, text: string, map: number[] }}
 *   `text` là bí danh của `normalized` (theo design.md).
 */
export function normalizeWithIndexMap(str) {
  const raw = str == null ? '' : String(str);
  let normalized = '';
  const map = [];
  let i = 0;
  while (i < raw.length) {
    const cp = raw.codePointAt(i);
    const len = cp > 0xffff ? 2 : 1;
    const folded = foldFragment(raw.slice(i, i + len));
    for (let k = 0; k < folded.length; k++) map.push(i);
    normalized += folded;
    i += len;
  }
  return { normalized, text: normalized, map };
}

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escape ký tự đặc biệt HTML.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  if (str == null) return '';
  return String(str).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** Tách một dòng bảng Markdown thành các ô, quét từng ký tự, `\|` → `|`. */
function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (ch === '|') {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  // Phần sau `|` cuối cùng (rỗng) không phải ô.
  if (cur.trim() !== '' || !line.trim().endsWith('|')) cells.push(cur);
  return cells;
}

function cleanCell(cell) {
  return cell.replace(/<br\s*\/?>/gi, '\n').normalize('NFC').trim();
}

/**
 * Phân tích bảng Markdown 3 cột (Số văn bản | Số điều | Nội dung).
 * Bỏ dòng tiêu đề và dòng phân cách; dòng hỏng hoặc có `Số văn bản` ≠ expectedCode
 * bị bỏ qua kèm console.warn.
 * @param {string} mdText
 * @param {string} [expectedCode]
 * @returns {Array<{code:string, article:string, content:string}>}
 */
export function parseMarkdownTable(mdText, expectedCode) {
  const rows = [];
  if (mdText == null) return rows;
  const expected = expectedCode == null ? null : String(expectedCode).normalize('NFC').trim();
  const lines = String(mdText).replace(/^\uFEFF/, '').split(/\r?\n/);
  let headerSeen = false;

  lines.forEach((line, n) => {
    const t = line.trim();
    if (!t.startsWith('|')) return;
    if (/^\|[\s:\-|]+$/.test(t) && t.includes('-')) return; // dòng phân cách
    if (!headerSeen) {
      headerSeen = true; // dòng tiêu đề
      return;
    }
    const cells = splitTableRow(line).map(cleanCell);
    if (cells.length < 3 || !cells[0] || !cells[1]) {
      console.warn(`parseMarkdownTable: bỏ qua dòng hỏng ${n + 1}`);
      return;
    }
    if (expected !== null && cells[0] !== expected) {
      console.warn(
        `parseMarkdownTable: dòng ${n + 1} có Số văn bản "${cells[0]}" ≠ "${expected}", bỏ qua`
      );
      return;
    }
    // Nếu nội dung chứa `|` không escape, nối các ô còn lại.
    rows.push({ code: cells[0], article: cells[1], content: cells.slice(2).join('|') });
  });
  return rows;
}

const COMBINING_MARK_CHAR = /[\u0300-\u036f]/;

/**
 * Tô sáng các term trong văn bản. Tìm không dấu, ánh xạ ngược về văn bản gốc,
 * gộp khoảng chồng lấn (khoảng gộp lấy class của khoảng bắt đầu sớm nhất),
 * bọc <mark class="..."> và escape HTML mọi phần còn lại.
 * @param {string} text
 * @param {Array<string|{text:string,index?:number}>} terms
 * @returns {string} HTML
 */
export function highlightText(text, terms) {
  const raw = text == null ? '' : String(text);
  if (!raw || !Array.isArray(terms) || terms.length === 0) return escapeHtml(raw);

  const { normalized, map } = normalizeWithIndexMap(raw);
  const classes = HIGHLIGHT_CLASSES;
  const ranges = [];

  terms.forEach((t, pos) => {
    const termText = typeof t === 'string' ? t : t && t.text;
    const index = t && typeof t === 'object' && Number.isInteger(t.index) ? t.index : pos;
    const needle = removeAccents(termText).trim();
    if (!needle) return;
    let from = 0;
    while (from <= normalized.length - needle.length) {
      const hit = normalized.indexOf(needle, from);
      if (hit === -1) break;
      const last = hit + needle.length - 1;
      const start = map[hit];
      const lastStart = map[last];
      let end = lastStart + (raw.codePointAt(lastStart) > 0xffff ? 2 : 1);
      while (end < raw.length && COMBINING_MARK_CHAR.test(raw[end])) end++;
      ranges.push({ start, end, index });
      from = hit + needle.length;
    }
  });

  if (ranges.length === 0) return escapeHtml(raw);

  ranges.sort((a, b) => a.start - b.start || a.index - b.index);
  const merged = [];
  for (const r of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && r.start < prev.end) prev.end = Math.max(prev.end, r.end);
    else merged.push({ ...r });
  }

  let html = '';
  let cursor = 0;
  for (const r of merged) {
    html += escapeHtml(raw.slice(cursor, r.start));
    const cls = classes[((r.index % classes.length) + classes.length) % classes.length];
    html += `<mark class="${cls}">${escapeHtml(raw.slice(r.start, r.end))}</mark>`;
    cursor = r.end;
  }
  return html + escapeHtml(raw.slice(cursor));
}
