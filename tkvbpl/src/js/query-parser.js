// query-parser.js - Tokenizer + Recursive Descent cho truy vấn tìm kiếm.
// Ưu tiên: ( ) > AND > OR. AND ngầm giữa hai toán hạng liền kề.
// AND/OR chỉ là toán tử khi viết hoa. Chịu lỗi cú pháp, không throw.
import { removeAccents } from './text-utils.js';

function normTerm(s) {
  return removeAccents(s).replace(/\s+/g, ' ').trim();
}

/** Tách token: {t:'term'|'and'|'or'|'lp'|'rp', v?} */
function tokenize(input) {
  const tokens = [];
  const s = String(input ?? '');
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(') { tokens.push({ t: 'lp' }); i++; continue; }
    if (c === ')') { tokens.push({ t: 'rp' }); i++; continue; }
    if (c === '"') {
      let j = s.indexOf('"', i + 1);
      const raw = j === -1 ? s.slice(i + 1) : s.slice(i + 1, j); // nháy chưa đóng: lấy đến hết chuỗi
      const v = normTerm(raw);
      if (v) tokens.push({ t: 'term', v });
      i = j === -1 ? s.length : j + 1;
      continue;
    }
    let j = i;
    while (j < s.length && !/[\s()"]/.test(s[j])) j++;
    const word = s.slice(i, j);
    i = j;
    if (word === 'AND') tokens.push({ t: 'and' });
    else if (word === 'OR') tokens.push({ t: 'or' });
    else {
      const v = normTerm(word);
      if (v) tokens.push({ t: 'term', v });
    }
  }
  return tokens;
}

function parseTokens(tokens) {
  let pos = 0;
  const peek = () => (pos < tokens.length ? tokens[pos].t : null);

  function parsePrimary() {
    const tk = tokens[pos];
    if (tk.t === 'term') { pos++; return { type: 'term', value: tk.v }; }
    // '(' ... ')': thiếu ')' thì tự đóng ở cuối
    pos++;
    const inner = parseOr();
    if (peek() === 'rp') pos++;
    return inner; // có thể null nếu ngoặc rỗng
  }

  function parseAnd() {
    const items = [];
    for (;;) {
      while (peek() === 'and') pos++; // AND thừa / AND ở đầu
      const p = peek();
      if (p === 'term' || p === 'lp') {
        const n = parsePrimary();
        if (n) items.push(n);
      } else break; // or, rp, hết chuỗi
    }
    if (items.length === 0) return null;
    return items.length === 1 ? items[0] : { type: 'and', children: items };
  }

  function parseOr() {
    const parts = [];
    for (;;) {
      const a = parseAnd();
      if (a) parts.push(a);
      if (peek() === 'or') { pos++; continue; }
      break;
    }
    if (parts.length === 0) return null;
    return parts.length === 1 ? parts[0] : { type: 'or', children: parts };
  }

  // Cấp cao nhất: ')' thừa bị bỏ qua, phần còn lại ghép bằng AND ngầm
  const tops = [];
  while (pos < tokens.length) {
    const n = parseOr();
    if (n) tops.push(n);
    if (peek() === 'rp') pos++;
  }
  if (tops.length === 0) return null;
  return tops.length === 1 ? tops[0] : { type: 'and', children: tops };
}

function evalNode(node, text) {
  switch (node.type) {
    case 'term': return text.includes(node.value);
    case 'and': return node.children.every((c) => evalNode(c, text));
    case 'or': return node.children.some((c) => evalNode(c, text));
    default: return false;
  }
}

function collectTerms(node, out) {
  if (!node) return;
  if (node.type === 'term') { if (!out.includes(node.value)) out.push(node.value); return; }
  node.children.forEach((c) => collectTerms(c, out));
}

/**
 * @param {string} input
 * @returns {{ast: object|null, evaluate: (normalizedText: string) => boolean, highlightTerms: string[]}}
 * Chuỗi rỗng / không có term: ast = null, evaluate luôn trả true.
 */
export function parseQuery(input) {
  let ast = null;
  try {
    ast = parseTokens(tokenize(input));
  } catch {
    ast = null;
  }
  const highlightTerms = [];
  collectTerms(ast, highlightTerms);
  return {
    ast,
    evaluate(normalizedText) {
      if (!ast) return true;
      return evalNode(ast, String(normalizedText ?? ''));
    },
    highlightTerms,
  };
}
