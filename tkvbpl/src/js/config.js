// Cấu hình dùng chung (ES module). Không phụ thuộc DOM.
// Mọi class Tailwind phải viết đủ chuỗi để Tailwind CDN nhận diện.

/** Bảng 4 cấp, chỉ mục = depth (0..3). `level` khớp trường `level` trong catalog.json. */
export const LEVELS = Object.freeze([
  Object.freeze({
    depth: 0,
    level: 'Luật',
    fullLabel: 'Luật / Nghị quyết Quốc hội',
    columnTitle: 'CẤP 1: LUẬT',
    color: '#2563eb',
    textClass: 'text-blue-600',
    bgClass: 'bg-blue-600',
    borderClass: 'border-blue-600',
    badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
  }),
  Object.freeze({
    depth: 1,
    level: 'Nghị định',
    fullLabel: 'Nghị định Chính phủ',
    columnTitle: 'CẤP 2: NGHỊ ĐỊNH',
    color: '#7c3aed',
    textClass: 'text-violet-600',
    bgClass: 'bg-violet-600',
    borderClass: 'border-violet-600',
    badgeClass: 'bg-violet-50 text-violet-700 border border-violet-200',
  }),
  Object.freeze({
    depth: 2,
    level: 'Thông tư',
    fullLabel: 'Thông tư Bộ, ban, ngành',
    columnTitle: 'CẤP 3: THÔNG TƯ',
    color: '#059669',
    textClass: 'text-emerald-600',
    bgClass: 'bg-emerald-600',
    borderClass: 'border-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  }),
  Object.freeze({
    depth: 3,
    level: 'Tiêu chuẩn',
    fullLabel: 'Tiêu chuẩn kỹ thuật quốc gia',
    columnTitle: 'CẤP 4: TIÊU CHUẨN',
    color: '#d97706',
    textClass: 'text-amber-600',
    bgClass: 'bg-amber-600',
    borderClass: 'border-amber-600',
    badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
  }),
]);

/** Tra cứu cấp theo depth; trả undefined nếu ngoài 0..3. */
export function getLevelByDepth(depth) {
  return LEVELS[depth];
}

/** Nhãn tình trạng hiệu lực. */
export const STATUS_LABELS = Object.freeze({
  effective: 'Còn hiệu lực',
  amended: 'Đã sửa đổi, bổ sung',
  expired: 'Hết hiệu lực',
});

/** Class badge cho từng tình trạng. */
export const STATUS_BADGE_CLASSES = Object.freeze({
  effective: 'bg-green-50 text-green-700 border border-green-200',
  amended: 'bg-yellow-50 text-yellow-700 border border-yellow-200',
  expired: 'bg-slate-100 text-slate-500 border border-slate-200',
});

/** Bảng màu tô sáng đa term; term thứ i dùng HIGHLIGHT_CLASSES[i % length]. */
export const HIGHLIGHT_CLASSES = Object.freeze([
  'bg-yellow-200 text-slate-900 rounded-sm',
  'bg-green-200 text-slate-900 rounded-sm',
  'bg-sky-200 text-slate-900 rounded-sm',
  'bg-pink-200 text-slate-900 rounded-sm',
  'bg-orange-200 text-slate-900 rounded-sm',
  'bg-purple-200 text-slate-900 rounded-sm',
]);

/** Phân trang / tìm theo lô / phản hồi sao chép. */
export const PAGE_SIZE = 50;
export const CHUNK_SIZE = 300;
export const COPY_FEEDBACK_MS = 1500;

/** Cache. Khóa cache dạng `${CACHE_KEY_PREFIX}${schemaVersion}|${dataVersion}`. */
export const LOCALSTORAGE_LIMIT_BYTES = 3.5 * 1024 * 1024;
export const CACHE_KEY_PREFIX = 'vbpl_attt_cache_';
export const LOCALSTORAGE_KEY_PREFIX = CACHE_KEY_PREFIX;
export const INDEXEDDB_NAME = 'vbpl_attt_cache_db';
export const INDEXEDDB_VERSION = 1;
export const INDEXEDDB_STORE = 'cache';

/** Tạo khóa cache từ phiên bản dữ liệu. */
export function buildCacheKey(schemaVersion, dataVersion) {
  return `${CACHE_KEY_PREFIX}${schemaVersion}|${dataVersion}`;
}

/** Đường dẫn tương đối (không dùng đường dẫn tuyệt đối để chạy được trên GitHub Pages). */
export const CATALOG_URL = './src/data/catalog.json';
export const VBPL_DIR = './src/data/vbpl/';
