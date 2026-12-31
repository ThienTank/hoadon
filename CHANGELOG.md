# Changelog

## 2026-12-31 — Thống kê dashboard, Export CSV hóa đơn đã duyệt và seed 10 hóa đơn mẫu

### Added

- `src/lib/stats.ts`: hàm thuần `computeWorkspaceStats()` tính tổng chứng từ, số lượng theo từng trạng thái, tỷ lệ cần duyệt tay (`needs_review / tổng`), tỷ lệ trường bị người duyệt sửa (`editedApprovedCount / auditedApprovedCount` từ `AuditLog` action `approved`), số lần từng trường bị sửa và trường bị sửa nhiều nhất; `extractChangedFields()` chịu được `diffJson` thiếu/hỏng.
- `src/lib/csv.ts`: `escapeCsvCell()`, `buildApprovedInvoicesCsv()` xuất CSV đúng RFC 4180 (bọc ngoặc kép, nhân đôi `"`, CRLF), thêm UTF-8 BOM để mở đúng tiếng Việt trong Excel, chặn CSV formula injection (ô bắt đầu bằng `=`, `+`, `-`, `@`, tab, CR được thêm `'`).
- `GET /api/documents/export`: xuất CSV các `Invoice` đã duyệt trong workspace kèm tên file, nhà cung cấp, số hóa đơn, ngày phát hành, tiền tệ, tổng tiền, số dòng hàng, ngày duyệt và danh sách trường người dùng sửa; header `Content-Disposition: attachment; filename="invoices-YYYY-MM-DD.csv"`, `X-Total-Count`, `Cache-Control: no-store`.
- `src/components/document-stats.tsx`: 4 thẻ thống kê trên `/documents` (Tổng chứng từ, Cần duyệt tay, Tỷ lệ trường bị sửa, Trường bị sửa nhiều nhất).
- Nút **“Xuất CSV hóa đơn đã duyệt (N)”** trên `/documents` (disabled khi chưa có hóa đơn nào được duyệt).
- `prisma/seed.ts`: seed **10 hóa đơn mẫu** đủ 6 trạng thái (3 `approved` — 2 có chỉnh sửa so với AI, 3 `needs_review` — đủ các cờ `LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE`, `MISSING_DATE`, 1 `rejected`, 1 `failed`, 1 `queued`, 1 `processing`), tạo kèm `Extraction`, `Invoice`, `AuditLog`. Idempotent: chỉ xoá/tạo lại document có `fileHash` bắt đầu bằng `seed-`, chạy trong một transaction, không đụng document thật.
- `src/lib/stats.test.ts`, `src/lib/csv.test.ts`: 12 unit test mới.
- `src/tests/api-integration.test.ts`: thêm test export CSV (gated `RUN_DB_TESTS=1`).

### Changed

- Trang `/documents` query thêm cột `status` của document và `diffJson` của `AuditLog` approved để tính thống kê.
- `README.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md`, thêm ADR-012 trong `DECISIONS.md`.

### Verified

- `npm test`: 6 test files, **40 unit test** pass (integration skipped).
- `RUN_DB_TESTS=1 npm test`: 7 test files, **47 test** pass.
- `npm run lint`, `npm run build` pass; build có route mới `/api/documents/export`.
- `npm run db:seed` chạy 2 lần liên tiếp: lần đầu tạo 10 document, lần sau xoá 10 seed cũ và tạo lại 10 (idempotent), không đụng document thật.
- `GET /documents`: HTTP 200, hiển thị đủ 4 thẻ thống kê + nút xuất CSV.
- `GET /api/documents/export`: HTTP 200, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="invoices-2026-12-31.csv"`, UTF-8 BOM `EF BB BF`, `X-Total-Count: 4` (3 hóa đơn seed đã duyệt + 1 hóa đơn thật đã duyệt), dòng seed-002 có `vendorName; totalCents; lineItems`, dòng seed-003 có `issuedDate`.
- Trang `/documents/[id]` của document seed `seed-005` (lệch tổng tiền): HTTP 200, hiển thị cảnh báo `LINE_ITEMS_MISMATCH`. Lưu ý: document seed không có file thật trong bucket nên khung xem trước file báo lỗi; form dữ liệu/audit/thống kê vẫn hoạt động.

## 2026-12-26 — Xử lý Gemini quá tải (503): đổi model mặc định và tự fallback

### Fixed

- `toFriendlyGeminiError()` map thêm lỗi `503 UNAVAILABLE / high demand` → thông báo tiếng Việt gợi ý thử lại hoặc đổi `GEMINI_MODEL`; map `404 NOT_FOUND / no longer available` → gợi ý đổi model (ví dụ `gemini-3.1-flash-lite`).
- `extractWithGemini()` tự thử model dự phòng khi model chính gặp lỗi tạm thời (`503`, `429`, `404`, timeout, `ECONNRESET`); lỗi `403`/key/billing vẫn dừng ngay không fallback.
- Model mặc định đổi từ `gemini-3.8-flash` (đang quá tải/timeout khi test thật) sang **`gemini-3.1-flash-lite`**; thêm biến `GEMINI_FALLBACK_MODELS` (mặc định `gemini-flash-lite-latest`).

### Changed

- `.env.local` và `.env.example`: `GEMINI_MODEL="gemini-3.1-flash-lite"`, `GEMINI_FALLBACK_MODELS="gemini-flash-lite-latest"`.
- `src/lib/extractor.test.ts`: thêm test `getGeminiModels` (mặc định, override, dedupe), fallback khi model chính 503 và thông báo lỗi khi mọi model đều quá tải → tổng **28 unit test**.
- Cập nhật `README.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md` và thêm ADR-011 trong `DECISIONS.md`.

### Verified

- Probe Gemini thật với key hiện tại: `gemini-3.8-flash` timeout >30s; `gemini-flash-latest` trả 503; `gemini-2.5-flash` / `gemini-2.5-flash-lite` trả 404 (không còn cho user mới); `gemini-3.1-flash-lite` và `gemini-flash-lite-latest` trả 200 (~0.8–1.2s cho prompt ngắn).
- `POST /api/documents/[id]/extract` thật trên document `cmy2oerea0001vej8gblorioc`: **HTTP 201** sau ~4s, `attempt = 11`, `status = needs_review`, `flags = []`; dữ liệu trích từ đúng file: `invoiceNumber = "83"`, `issuedDate = "2010-07-22"`, `totalCents = 1532000`, `lineItems` = Bia 333 (20.000) + Áo sơ mi giặt ủi (12.000) + Tiền phòng (1.500.000), `vendorName = null`, `confidence = 0.95`.
- Temp document test đã xoá sạch; `npm test` 28 unit pass (6 integration skipped), `RUN_DB_TESTS=1 npm test` 34 pass, `npm run lint` và `npm run build` pass.

## 2026-12-26 — Tích hợp Gemini AI Vision thay mock (khi tắt MOCK_AI)

### Added

- Cài `@google/genai` (SDK chính thức của Gemini).
- `src/lib/extractor.ts`: nhánh Gemini đọc file qua callback `loadFile`, gửi `inlineData` (base64 + MIME type) + prompt tiếng Việt + `responseSchema` cố định (`temperature = 0`, timeout 60 giây), parse JSON và validate lại bằng Zod `invoiceExtractionSchema`.
- Biến môi trường `GEMINI_API_KEY` (server-only, trong `.env.local`) và `GEMINI_MODEL` (tuỳ chọn, mặc định `gemini-3.8-flash`); `isGeminiConfigured()`, `getGeminiModel()`.
- `src/lib/storage.ts`: `downloadDocument(key)` đọc bytes từ bucket private ở server để gửi AI.
- `toFriendlyGeminiError()`: map lỗi billing/free tier, key sai, quota, permission, timeout thành thông báo tiếng Việt ngắn gọn.
- UI `/documents/[id]`: badge “Gemini AI — đọc từ file” khi dùng Gemini; hiển thị `Extraction.errorMessage` khi lần trích xuất gần nhất thất bại; nút “Chạy trích xuất / Trích xuất lại” bỏ chữ “(mock)”; `ExtractButton` hiển thị thêm `detail` lỗi từ API.
- `.env.example`: mẫu biến môi trường (không chứa secret).

### Changed

- `POST /api/documents/[id]/extract`: đọc thêm `mimeType`, truyền `loadFile: downloadDocument`; HTTP 500 trả thêm `detail`.
- `.env` và `.env.local`: đặt `MOCK_AI="false"`; thêm `GEMINI_MODEL="gemini-3.8-flash"` vào `.env.local`.
- `vitest.config.mts`: stub `server-only` cho môi trường test; thêm test Gemini trong `src/lib/extractor.test.ts` (mock SDK), tổng 26 unit test.
- Cập nhật `README.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md` và thêm ADR-010 trong `DECISIONS.md`.

### Verified

- `npm test`: 26 unit test pass, 6 integration test skipped.
- `RUN_DB_TESTS=1 npm test`: 32 test pass.
- `npm run lint`, `npm run build`: pass.
- Gọi thử Gemini API thật với key hiện tại: `models.list` thành công nhưng `generateContent` trả **403 PERMISSION_DENIED — free tier is not available for this project** (project chưa bật billing). UI/API đã hiển thị đúng thông báo gợi ý bật billing hoặc dùng key khác; temp document test đã được xoá.

### Pending

- Bật billing cho project của API key hoặc dùng API key khác có quyền dùng Gemini để verify trích xuất thật trên hóa đơn.

## 2026-12-26 — Test tự động (Vitest): unit và integration API/DB

### Added

- `vitest` (devDependency) và script `npm test` (`vitest run`).
- `vitest.config.mts`: alias `@` → `src/`, nạp `.env`/`.env.local` vào `process.env` cho test cần DB.
- Unit test domain logic:
  - `src/lib/invoice-schema.test.ts`: validate Zod (giá trị hợp lệ, nullable, mặc định `currency = VND`, các trường sai).
  - `src/lib/rule-engine.test.ts`: các nhánh `LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE` (biên 0,8), `MISSING_DATE`, gộp nhiều cờ.
  - `src/lib/invoice-diff.test.ts`: không đổi, đổi trường nguyên thuỷ, đổi ngày + `lineItems`.
  - `src/lib/extractor.test.ts`: `isMockAiEnabled`, mock ổn định theo `storageKey`, bao phủ 3 nhánh cờ, lỗi khi `MOCK_AI=false`.
- `src/tests/api-integration.test.ts`: integration test gọi trực tiếp route handler (`extract`, `approve`, `reject`) kết hợp DB thật; mặc định bị skip, bật bằng `RUN_DB_TESTS=1 npm test`. Bao phủ 404/400, extract → approve (Invoice + AuditLog diff + 409 khi chốt lại), extract → reject (không Invoice + AuditLog reason/flags + 409), 409 trên document `queued`, và race approve/reject đồng thời (chỉ một request 201, còn lại 409).

### Changed

- Cập nhật `README.md`, `PROJECT_STATUS.md`, `ARCHITECTURE.md` và thêm ADR-009 trong `DECISIONS.md`.

### Verified

- `npm test`: 19 unit test pass, 6 integration test skipped.
- `RUN_DB_TESTS=1 npm test`: 25 test pass; document test đã được dọn sạch khỏi DB.
- `npm run lint` và `npm run build` pass.

## 2026-12-26 — Approve/reject transaction, audit log và cảnh báo dữ liệu mock

### Added

- `POST /api/documents/[id]/approve`: validate `{ extraction }` bằng Zod; chỉ document `needs_review`; transaction cập nhật `Document.status = approved`, tạo `Invoice` (`totalCents` BigInt, `issuedDate` Date, `normalizedJson` kèm flags) và ghi `AuditLog` action `approved` với diff so với bản AI gốc.
- `POST /api/documents/[id]/reject`: nhận `{ reason? }`; chỉ document `needs_review`; transaction cập nhật `Document.status = rejected` và ghi `AuditLog` action `rejected`, không tạo `Invoice`.
- `src/lib/invoice-diff.ts`: `diffExtraction()` so sánh bản AI (`Extraction.rawJson`) với bản người dùng sửa.
- Chống 2 request quyết định đồng thời bằng `updateMany` có điều kiện `status = needs_review` trong transaction → 409.
- Nút “Duyệt hóa đơn” / “Từ chối” trên form review gọi API, hiển thị lỗi và quay về `/documents` sau khi thành công.
- Badge “Mock AI — không đọc từ file” và “Dữ liệu mock” trên UI khi `MOCK_AI=true` để tránh nhầm với kết quả trích xuất thật.

### Changed

- Cập nhật `PROJECT_STATUS.md`, `ARCHITECTURE.md` và thêm ADR-008 trong `DECISIONS.md`.

### Pending

- Test tự động.
- Trích xuất AI Vision thật (thay mock; cần chọn nhà cung cấp + API key).

## 2026-12-25 — Màn hình review split-view

### Added

- Trang `/documents/[id]` (Server Component): tải document + `Extraction` mới nhất, parse `rawJson` bằng `invoiceExtractionSchema.safeParse`.
- `DocumentPreview`: xem ảnh/PDF gốc qua presigned URL inline (`GET /api/documents/[id]/download?disposition=inline`), có zoom, mở tab mới, tải file (attachment) và làm mới link.
- `ReviewForm`: form điền sẵn dữ liệu trích xuất, highlight cảnh báo theo `flags` (`LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE`, `MISSING_DATE`); `evaluateExtraction()` chạy lại phía client khi sửa.
- `ExtractButton`: chạy / trích xuất lại mock qua `POST /api/documents/[id]/extract` rồi `router.refresh()`.
- Link từ `/documents` sang `/documents/[id]` (tên file và cột “Xem / duyệt”).
- `getDownloadUrl()` hỗ trợ `disposition: "attachment" | "inline"`; `GET /api/documents/[id]/download?disposition=inline` dùng cho xem trước.

### Changed

- Cập nhật `PROJECT_STATUS.md`, `ARCHITECTURE.md` và thêm ADR-007 trong `DECISIONS.md`.

### Pending

- Test tự động.
- GitHub repository.

## 2026-12-25 — Gắn rule engine vào extraction flow

### Added

- `POST /api/documents/[id]/extract` chạy `evaluateExtraction()` sau khi Zod parse; trả `flags`, `status` trong response.
- Lưu `flags` vào `Extraction.normalizedJson`.
- Chuyển `Document.status` theo luồng `processing` → `needs_review` (thành công) hoặc `failed` (extractor lỗi); ghi lại `Extraction` thất bại kèm `errorMessage`.
- Trả 409 khi trích xuất lại document đã `approved` / `rejected`.

### Changed

- Cập nhật `PROJECT_STATUS.md`, `ARCHITECTURE.md` và thêm ADR-006 trong `DECISIONS.md`.

### Pending

- Approve/reject transaction và audit log.
- Test tự động.
- GitHub repository.

## 2026-12-25 — Download presigned URL và mock AI extraction

### Added

- Hoàn thiện `GET /api/documents/[id]/download`: tìm document theo id + workspace, trả presigned URL từ bucket `uploads` (hết hạn 300 giây), trả 404 nếu không tìm thấy.
- Thêm `src/lib/extractor.ts` với mock AI extraction khi `MOCK_AI=true`; kết quả đi qua Zod `invoiceExtractionSchema`.
- Thêm `POST /api/documents/[id]/extract`: lưu kết quả trích xuất vào bảng `extractions` và tăng `attempt` khi chạy lại.
- Thêm `MOCK_AI="true"` vào `.env.local` và `.env` local để bật mock.

### Changed

- Cập nhật `PROJECT_STATUS.md` và `ARCHITECTURE.md` theo trạng thái mới.

### Pending

- Màn hình Human-in-the-loop.
- Approve/reject transaction và audit log.
- Test tự động.
- GitHub repository.

## 2026-12-23 — Upload và documents MVP

### Added

- Khởi tạo Next.js App Router + TypeScript.
- Thêm Prisma schema và migration cho workspace, document, extraction, invoice, audit log.
- Liên kết Neon project và cấu hình bucket `uploads` private.
- Thêm Zod invoice schema và rule engine.
- Thêm `POST /api/documents` với giới hạn loại/kích thước.
- Thêm SHA-256 duplicate detection.
- Thêm storage adapter server-only dùng `files-sdk/neon`.
- Chuyển bytes upload sang Neon Object Storage.
- Thêm `GET /api/documents` với filter status.
- Thêm trang `/documents` và link từ trang upload.
- Thêm tài liệu `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `DECISIONS.md`.

### Pending

- Rule engine integration.
- Màn hình Human-in-the-loop.
- Approve/reject transaction và audit log.
- Test tự động.
- GitHub repository.
