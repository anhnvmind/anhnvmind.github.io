# VBPL Search: Tra cứu & trực quan hoá văn bản pháp luật về ATTT cho TCTD

Ứng dụng web tĩnh để tra cứu và trực quan hoá văn bản quy phạm pháp luật, tiêu chuẩn về an toàn thông tin (ATTT) áp dụng cho tổ chức tín dụng (TCTD). Không cần bước build, chạy được trên GitHub Pages.

Ứng dụng có 2 subtab:

1. **Nội dung điều khoản**: lọc văn bản ở Sidebar, tìm kiếm toàn văn, xem bảng điều khoản 3 cột có tô sáng từ khoá.
2. **Sơ đồ mối liên hệ**: biểu đồ Sankey 4 cấp văn bản (có thẻ KPI, tìm nhanh, modal chi tiết Upstream/Downstream).

## Cấu trúc thư mục

```text
index.html                  Trang duy nhất (Tailwind, ECharts qua CDN)
src/js/                     Mã JavaScript (ES module)
  config.js                 Hằng số, bảng cấp văn bản, khoá cache
  text-utils.js             removeAccents, highlightText, parseMarkdownTable
  query-parser.js           Phân tích cú pháp tìm kiếm
  storage-manager.js        Nạp catalog + .md, cache theo dataVersion
  articles-tab.js           Subtab "Nội dung điều khoản"
  sankey-tab.js             Subtab "Sơ đồ mối liên hệ"
  detail-modal.js           Modal chi tiết văn bản
  main.js                   Khởi động, router subtab, deep-link, phím tắt
src/data/catalog.json       Danh mục văn bản và quan hệ (có dataVersion)
src/data/vbpl/<slug>.md     Toàn văn điều khoản, bảng Markdown 3 cột
skills/                     4 Skill AI/CLI (mỗi thư mục có SKILL.md)
  validate-and-release/validate-data.ps1   Script kiểm chuẩn dữ liệu
tests/                      Test đơn vị (run.mjs chạy bằng Node, index.html chạy trên trình duyệt)
docs/                       BRD, kế hoạch triển khai, SOP OPS-DATA-STD-001
workspace/                  Vùng làm việc local (inbox/, archive/); bị .gitignore, không đưa lên Git
```

## Chạy ứng dụng ở local

> **Không mở `index.html` bằng `file://`.** Trình duyệt chặn `fetch` và ES module với giao thức này, ứng dụng sẽ không nạp được dữ liệu. Luôn chạy qua một server tĩnh, rồi mở `http://localhost:<cổng>/`.

Chạy ở thư mục gốc repo, chọn một cách:

| Cách | Lệnh | Địa chỉ |
| :--- | :--- | :--- |
| Node | `npx.cmd serve -l 8081` | http://localhost:8081 |
| Python | `python -m http.server 8080` | http://localhost:8080 |
| VS Code | Cài extension Live Server, chuột phải `index.html`, chọn *Open with Live Server* | Theo extension |
| PowerShell thuần | Xem bên dưới | http://localhost:8082 |

Ghi chú: trên Windows PowerShell hãy dùng `npx.cmd` thay cho `npx`, vì execution policy thường chặn `npx.ps1`.

Server PowerShell tối giản (không có tính năng nâng cao, chỉ phục vụ file tĩnh; dừng bằng Ctrl+C):

```powershell
$root = (Get-Location).Path
$mime = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.md'='text/markdown; charset=utf-8' }
$l = [Net.HttpListener]::new(); $l.Prefixes.Add('http://localhost:8082/'); $l.Start()
while ($l.IsListening) {
  $c = $l.GetContext()
  $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
  if (-not $p) { $p = 'index.html' }
  $f = [IO.Path]::GetFullPath((Join-Path $root $p))
  if ($f.StartsWith($root) -and (Test-Path $f -PathType Leaf)) {
    $b = [IO.File]::ReadAllBytes($f)
    $t = $mime[[IO.Path]::GetExtension($f)]; if ($t) { $c.Response.ContentType = $t }
    $c.Response.OutputStream.Write($b, 0, $b.Length)
  } else { $c.Response.StatusCode = 404 }
  $c.Response.Close()
}
```

## Sử dụng

- **Deep-link**: `?tab=sankey` mở subtab sơ đồ; `?tab=articles&doc=<code>` mở subtab điều khoản và chọn đúng văn bản có `code` đó (ví dụ `?tab=articles&doc=09%2F2020%2FTT-NHNN`). Mặc định mở "Nội dung điều khoản".
- **Phím tắt**: `Ctrl + Shift + F` đưa con trỏ vào ô tìm kiếm điều khoản.
- **Cú pháp tìm kiếm** (kích hoạt bằng `Enter` hoặc nút "Tìm kiếm"):
  - `"cụm từ"`: khớp nguyên cụm.
  - `AND`, `OR`: toán tử; hai từ đặt cạnh nhau hiểu là `AND`. Thứ tự ưu tiên: `( )` > `AND` > `OR`.
  - `( )`: nhóm điều kiện.
  - Tìm không phân biệt dấu tiếng Việt (`ma hoa` khớp `mã hóa`).
  - Ví dụ: `"an toàn thông tin" AND (mã hóa OR xác thực)`.
- **Cache**: dữ liệu được lưu trên trình duyệt (localStorage, dự phòng IndexedDB, rồi RAM) theo khoá `schemaVersion|dataVersion`. Khi tăng `dataVersion` trong `catalog.json`, cache cũ bị xoá và dữ liệu mới được nạp. Badge phiên bản trên Header cho biết dữ liệu lấy từ Cache hay Mạng.

## Kiểm thử

```powershell
node tests/run.mjs
```

Hoặc chạy server tĩnh rồi mở `http://localhost:8080/tests/index.html` (test đơn vị trên trình duyệt).

## Kiểm chuẩn dữ liệu

```powershell
powershell -ExecutionPolicy Bypass -File skills/validate-and-release/validate-data.ps1
powershell -ExecutionPolicy Bypass -File skills/validate-and-release/validate-data.ps1 -BumpVersion
```

Script áp dụng các quy tắc VAL-01..VAL-10 (JSON, trùng khoá, cấp↔độ sâu, tham chiếu và DAG quan hệ, file toàn văn, bảng 3 cột; VAL-10 chỉ cảnh báo). Kết quả PASS khi 0 ERROR. `-BumpVersion` tăng `dataVersion` (dạng `YYYY.MM.DD.NN`), cập nhật `updatedAt` và in lệnh Git để bạn tự chạy; script không tự commit hay push.

## Quy trình vận hành dữ liệu (SOP OPS-DATA-STD-001)

Chi tiết trong [docs/OPS-DATA-STD-001 SOP.md](docs/OPS-DATA-STD-001%20SOP.md) (mục 5).

| SOP | Việc | Nội dung chính |
| :--- | :--- | :--- |
| SOP-01 | Thêm văn bản mới | Khai báo metadata trong `documents[]`, thêm quan hệ vào `relations[]` |
| SOP-02 | Bóc tách & nạp toàn văn | Chuyển file thô trong `workspace/inbox/` thành `src/data/vbpl/<slug>.md` (bảng 3 cột) |
| SOP-03 | Văn bản sửa đổi / hết hiệu lực | Cập nhật `status`, `desc` và quan hệ liên quan |
| SOP-04 | Kiểm chuẩn, thử local, phát hành | Chạy `validate-data.ps1`, thử trên server local, tăng `dataVersion`, commit và push lên GitHub Pages |

## Bốn Skill AI/CLI

Mỗi Skill nằm trong `skills/<tên>/SKILL.md` và chạy bởi AI/CLI agent tại máy local. Thứ tự dùng:

| Bước | Skill | Dùng khi |
| :--- | :--- | :--- |
| 1 | `ingest-vbpl-raw` | Có file thô (PDF/DOCX/TXT) trong `workspace/inbox/` cần nạp toàn văn thành `src/data/vbpl/<slug>.md`. Văn bản phải có sẵn trong catalog. |
| 2 | `enrich-catalog-metadata` | Thêm văn bản mới vào `documents[]` (cấp `id`, `slug`, `level`/`depth`, `desc`) hoặc cập nhật `status`. Nếu văn bản chưa có trong catalog, chạy bước này trước bước 1. |
| 3 | `infer-legal-relations` | Văn bản đã có trong catalog, cần đề xuất cạnh `relations[]` từ phần "Căn cứ...". Agent trình bảng đề xuất để bạn duyệt trước khi ghi. |
| 4 | `validate-and-release` | Sau mọi thay đổi dữ liệu: chạy kiểm chuẩn, tăng `dataVersion` khi PASS, in lệnh Git để bạn tự chạy. |

Luồng thường gặp: `enrich-catalog-metadata` → `ingest-vbpl-raw` → `infer-legal-relations` → `validate-and-release`.

## Triển khai lên GitHub Pages

1. Push repo lên GitHub.
2. Vào *Settings → Pages*, chọn nhánh và thư mục gốc (`/`).
3. Truy cập: `https://<user>.github.io/<repo>/` (thay `<user>`, `<repo>` bằng giá trị của bạn).

Ứng dụng dùng đường dẫn tương đối nên chạy được ở subpath `/<repo>/`.
