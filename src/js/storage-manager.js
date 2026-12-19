// Nạp catalog + toàn văn, cache theo phiên bản. ES module, truy cập API trình duyệt qua globalThis.

import {
  CATALOG_URL,
  CACHE_KEY_PREFIX,
  LOCALSTORAGE_LIMIT_BYTES,
  INDEXEDDB_NAME,
  INDEXEDDB_VERSION,
  INDEXEDDB_STORE,
  buildCacheKey,
} from './config.js';
import { parseMarkdownTable, removeAccents } from './text-utils.js';

/** Tải catalog.json, luôn xác thực lại với server. */
export async function loadCatalog() {
  const res = await fetch(CATALOG_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Không tải được catalog: HTTP ${res.status}`);
  return res.json();
}

// ---------- localStorage ----------
function getLocalStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function lsRead(key) {
  try {
    const ls = getLocalStorage();
    const s = ls && ls.getItem(key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

/** Trả true nếu ghi thành công. Vượt hạn mức hoặc lỗi → false. */
function lsWrite(key, json) {
  try {
    const ls = getLocalStorage();
    if (!ls) return false;
    if (json.length * 2 > LOCALSTORAGE_LIMIT_BYTES) return false; // UTF-16: 2 byte/ký tự
    ls.setItem(key, json);
    return true;
  } catch {
    return false;
  }
}

function lsClearOld(currentKey) {
  try {
    const ls = getLocalStorage();
    if (!ls) return;
    const stale = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith(CACHE_KEY_PREFIX) && k !== currentKey) stale.push(k);
    }
    stale.forEach((k) => ls.removeItem(k));
  } catch {
    /* bỏ qua */
  }
}

// ---------- IndexedDB ----------
function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDb() {
  return new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) return reject(new Error('IndexedDB không khả dụng'));
    const req = idb.open(INDEXEDDB_NAME, INDEXEDDB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(INDEXEDDB_STORE)) {
        req.result.createObjectStore(INDEXEDDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bị chặn'));
  });
}

async function idbRead(key) {
  let db;
  try {
    db = await openDb();
    const store = db.transaction(INDEXEDDB_STORE, 'readonly').objectStore(INDEXEDDB_STORE);
    return (await reqToPromise(store.get(key))) || null;
  } catch {
    return null;
  } finally {
    if (db) db.close();
  }
}

async function idbWrite(key, value) {
  let db;
  try {
    db = await openDb();
    const tx = db.transaction(INDEXEDDB_STORE, 'readwrite');
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    tx.objectStore(INDEXEDDB_STORE).put(value, key);
    await done;
    return true;
  } catch {
    return false;
  } finally {
    if (db) db.close();
  }
}

async function idbClearOld(currentKey) {
  let db;
  try {
    db = await openDb();
    const tx = db.transaction(INDEXEDDB_STORE, 'readwrite');
    const store = tx.objectStore(INDEXEDDB_STORE);
    const keys = await reqToPromise(store.getAllKeys());
    keys.forEach((k) => {
      if (typeof k === 'string' && k.startsWith(CACHE_KEY_PREFIX) && k !== currentKey) {
        store.delete(k);
      }
    });
  } catch {
    /* bỏ qua */
  } finally {
    if (db) db.close();
  }
}

// ---------- Dựng chỉ mục ----------
function buildArticle(code, row) {
  const soDieu = row.soDieu;
  const noiDung = row.noiDung;
  const sSoDieu = removeAccents(soDieu);
  const sNoiDung = removeAccents(noiDung);
  return { code, soDieu, noiDung, sSoDieu, sNoiDung, sAll: `${sSoDieu} ${sNoiDung}` };
}

/** raw: { [code]: [{soDieu, noiDung}] } → Map<code, Article[]> kèm chỉ mục không dấu. */
function buildIndex(raw) {
  const map = new Map();
  for (const code of Object.keys(raw)) {
    map.set(code, raw[code].map((r) => buildArticle(code, r)));
  }
  return map;
}

function isValidRaw(raw, docs) {
  if (!raw || typeof raw !== 'object') return false;
  return docs.every(
    (d) =>
      Array.isArray(raw[d.code]) &&
      raw[d.code].every((r) => r && typeof r.soDieu === 'string' && typeof r.noiDung === 'string')
  );
}

async function fetchRaw(docs) {
  const results = await Promise.allSettled(
    docs.map(async (d) => {
      const res = await fetch(d.contentFile);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const md = await res.text();
      return parseMarkdownTable(md, d.code).map((r) => ({
        soDieu: r.article,
        noiDung: r.content,
      }));
    })
  );
  const raw = {};
  const failedCodes = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') raw[docs[i].code] = r.value;
    else {
      failedCodes.push(docs[i].code);
      console.warn(`Lỗi nạp toàn văn ${docs[i].code}: ${r.reason && r.reason.message}`);
    }
  });
  return { raw, failedCodes };
}

/**
 * Nạp toàn văn các điều khoản, ưu tiên cache theo `schemaVersion|dataVersion`.
 * @returns {Promise<{articles: Map<string, object[]>, source: 'cache'|'network', failedCodes: string[]}>}
 */
export async function loadArticles(catalog) {
  const key = buildCacheKey(catalog.schemaVersion, catalog.dataVersion);
  const docs = (catalog.documents || []).filter((d) => d.contentFile != null);

  // 1. Cache
  let cached = lsRead(key);
  let where = 'localStorage';
  if (!isValidRaw(cached, docs)) {
    cached = await idbRead(key);
    where = 'IndexedDB';
  }
  if (isValidRaw(cached, docs)) {
    console.log(`[VBPL] Nguồn dữ liệu: Cache (${where}), phiên bản ${catalog.dataVersion}`);
    return { articles: buildIndex(cached), source: 'cache', failedCodes: [] };
  }

  // 2. Mạng; xóa cache phiên bản cũ
  lsClearOld(key);
  await idbClearOld(key);
  const { raw, failedCodes } = await fetchRaw(docs);
  console.log(`[VBPL] Nguồn dữ liệu: Mạng, phiên bản ${catalog.dataVersion}`);

  // 3. Ghi cache chỉ khi nạp đủ, để tránh lưu bộ thiếu
  if (failedCodes.length === 0) {
    const json = JSON.stringify(raw);
    if (lsWrite(key, json)) {
      console.log('[VBPL] Đã lưu cache vào localStorage');
    } else if (await idbWrite(key, raw)) {
      console.log('[VBPL] Đã lưu cache vào IndexedDB');
    } else {
      console.warn('[VBPL] Không ghi được cache, chỉ giữ trong RAM');
    }
  }
  return { articles: buildIndex(raw), source: 'network', failedCodes };
}
