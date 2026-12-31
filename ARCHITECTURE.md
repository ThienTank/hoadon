# Architecture

## Tổng quan

Đây là ứng dụng full-stack trong một repository. Frontend và backend dùng chung Next.js nhưng tách rõ theo ranh giới server/client.

```text
Browser
  ↓ multipart/form-data
Next.js UI (src/app, src/components)
  ↓
Route Handler (src/app/api)
  ├─ kiểm tra file + SHA-256
  ├─ Zod/rule engine
  ├─ Neon Object Storage
  ├─ Gemini API (AI Vision, chỉ khi MOCK_AI=false)
  └─ Prisma Client → Neon PostgreSQL
```

## Ranh giới code

```text
src/app/                  # Pages và route của Next.js
src/components/           # UI component chạy ở browser
src/app/api/              # Backend API chạy ở server
src/lib/db.ts             # Prisma singleton, server-only
src/lib/storage.ts        # Neon Object Storage client, server-only
src/lib/invoice-schema.ts # Schema và business rules
src/lib/invoice-diff.ts   # So sánh bản AI gốc với bản người dùng sửa
src/lib/extractor.ts      # Mock AI + Gemini AI Vision extraction
src/lib/stats.ts          # Hàm thuần tính thống kê vận hành từ status + AuditLog
src/lib/csv.ts            # Sinh CSV hóa đơn đã duyệt (escape + chống formula injection)
src/lib/file-hash.ts      # SHA-256 utility
src/tests/                # Integration test API/DB (cần RUN_DB_TESTS=1)
prisma/schema.prisma      # Database schema
prisma/seed.ts            # Seed workspace + 10 hóa đơn mẫu (idempotent theo tiền tố seed-)
neon.ts                   # Neon infrastructure configuration
vitest.config.mts         # Cấu hình Vitest (alias @, nạp env cho test)
```

## Kiểm thử

- Unit test đặt cạnh module (`src/lib/*.test.ts`), chạy mặc định bằng `npm test` — không cần DB hay mạng.
- Integration test ở `src/tests/api-integration.test.ts`: import trực tiếp route handler `POST` (`extract` / `approve` / `reject`) và `GET /api/documents/export`, thao tác DB thật bằng Prisma và tự xoá document test (cascade) ở `afterAll`.
- Integration test bị skip mặc định vì môi trường hiện tại trỏ vào branch `production` của Neon; bật có chủ đích bằng `RUN_DB_TESTS=1 npm test` (PowerShell: `$env:RUN_DB_TESTS='1'; npm test; Remove-Item Env:RUN_DB_TESTS`).
- Chưa đưa `npm test` vào CI; khi có Neon branch riêng cho test/CI mới nên bỏ cơ chế skip.

## Luồng upload

1. User chọn PDF/JPG/PNG trên `UploadForm`.
2. Browser gửi `multipart/form-data` đến `POST /api/documents`.
3. API kiểm tra loại file và giới hạn 10MB.
4. API tính SHA-256 và tìm document trùng trong workspace.
5. Nếu trùng, trả HTTP 409.
6. Nếu mới, upload bytes vào bucket private `uploads` của Neon.
7. PostgreSQL chỉ lưu `storageKey`, không lưu binary file.
8. Document được tạo với status `queued`.

## Luồng xem danh sách

1. Trang `/documents` là Server Component.
2. Server query Neon trực tiếp bằng Prisma theo 3 truy vấn song song: danh sách document, cột `status` toàn workspace (tính thống kê), `diffJson` của các `AuditLog` action `approved` (tính tỷ lệ trường bị sửa).
3. `computeWorkspaceStats()` (`src/lib/stats.ts`) là hàm thuần, tính thống kê từ dữ liệu trên; `DocumentStats` hiển thị 4 thẻ (Tổng chứng từ, Cần duyệt tay, Tỷ lệ trường bị sửa, Trường bị sửa nhiều nhất).
4. Browser chỉ nhận các field cần hiển thị.
5. Nút **Xuất CSV hóa đơn đã duyệt (N)** là link tải trực tiếp tới `GET /api/documents/export`.
6. `GET /api/documents?status=queued` cung cấp dữ liệu cho UI client sau này.

## Luồng export CSV

1. `GET /api/documents/export` query các `Invoice` trong workspace (`document.workspaceId`), kèm `document.fileName` và `AuditLog` action `approved` mới nhất của từng document.
2. `buildApprovedInvoicesCsv()` (`src/lib/csv.ts`) dựng CSV: header tiếng Việt, escape theo RFC 4180, chặn formula injection (ô bắt đầu bằng `=`, `+`, `-`, `@`, tab, CR được thêm `'`), dòng kết thúc CRLF.
3. Route trả `text/csv; charset=utf-8` kèm UTF-8 BOM để Excel đọc đúng tiếng Việt, `Content-Disposition: attachment; filename="invoices-YYYY-MM-DD.csv"`, `X-Total-Count` và `Cache-Control: no-store`.
4. Dữ liệu lấy từ bảng `Invoice` (bản người dùng đã duyệt), không lấy từ `Extraction.rawJson`; cột “Trường người dùng sửa” lấy `changedFields` trong `AuditLog.diffJson`.

## Luồng download

1. Client gọi `GET /api/documents/[id]/download`.
2. API tìm document theo `id` + `workspaceId`, chỉ lấy `storageKey` và `fileName`.
3. Không tìm thấy → HTTP 404.
4. `getDownloadUrl()` tạo presigned URL từ bucket `uploads` (hết hạn 300 giây). Mặc định `Content-Disposition: attachment`; thêm `?disposition=inline` cho khung xem trước.
5. API trả JSON `{ url, expiresIn }` với `Cache-Control: no-store`; browser tải file trực tiếp từ storage.

## Luồng extraction (Gemini / mock + rule engine)

1. Client gọi `POST /api/documents/[id]/extract`.
2. API tìm document theo `id` + `workspaceId`; không tìm thấy → HTTP 404. Document đã `approved` / `rejected` → HTTP 409.
3. API chuyển `Document.status = processing` và tính `attempt` kế tiếp.
4. `src/lib/extractor.ts` chọn chế độ:
   - `MOCK_AI=true`: trả mẫu mock cố định chọn theo `storageKey`, không đọc file.
   - `MOCK_AI=false` + `GEMINI_API_KEY`: gọi `downloadDocument(storageKey)` đọc bytes từ bucket private (server-only), gửi `inlineData` (base64 + MIME type) kèm prompt tiếng Việt tới Gemini API với `responseMimeType = application/json`, `responseSchema` cố định, `temperature = 0`, timeout 60 giây. Model chính lấy từ `GEMINI_MODEL` (mặc định `gemini-3.1-flash-lite`); nếu gặp lỗi tạm thời (`503`, `429`, `404`, timeout) sẽ tự thử lần lượt các model trong `GEMINI_FALLBACK_MODELS` (mặc định `gemini-flash-lite-latest`). Lỗi `403`/key/billing dừng ngay.
   - `MOCK_AI=false` + thiếu key: ném lỗi cấu hình.
5. Kết quả (mock hoặc JSON từ Gemini) được parse bằng `invoiceExtractionSchema` (Zod).
6. `evaluateExtraction()` chạy rule engine để sinh `flags` (`LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE`, `MISSING_DATE`).
7. Transaction lưu `Extraction` (`rawJson`, `normalizedJson = { ...extraction, flags }`, `confidence`, `attempt`) và chuyển `Document.status = needs_review`.
8. Nếu extractor lỗi kỹ thuật (Gemini 403/503/429/timeout, JSON sai schema, đọc storage lỗi…): ghi `Extraction` thất bại kèm `errorMessage`, chuyển `Document.status = failed`, trả HTTP 500 kèm `detail`; lỗi billing/permission/key/quota/quá tải/model không khả dụng của Gemini được rút gọn thành thông báo tiếng Việt dễ hiểu. Document `failed` có thể gọi lại endpoint để chạy lại.

## Luồng review UI

1. `/documents` link sang `/documents/[id]`.
2. Server Component query document + `Extraction` mới nhất; parse `rawJson` bằng `invoiceExtractionSchema.safeParse`.
3. Bên trái (`DocumentPreview`): gọi `GET /api/documents/[id]/download?disposition=inline` để hiển thị ảnh/PDF gốc với zoom; nút tải file dùng URL attachment mặc định; link hết hạn 5 phút nên có nút làm mới.
4. Bên phải (`ReviewForm`): điền sẵn dữ liệu trích xuất; `evaluateExtraction()` chạy phía client khi sửa để highlight cảnh báo live. Khi `MOCK_AI=true`, form và header hiển thị badge “Dữ liệu mock / không đọc từ file”; khi dùng Gemini, header hiển thị badge “Gemini AI — đọc từ file”. Nếu lần trích xuất gần nhất lỗi, trang hiển thị `Extraction.errorMessage`.
5. (`ExtractButton`) gọi `POST /api/documents/[id]/extract` nếu chưa có extraction hoặc muốn trích xuất lại, sau đó `router.refresh()`.
6. Người dùng sửa dữ liệu rồi bấm Duyệt hoặc Từ chối → gọi API approve/reject (mục dưới). Chỉnh sửa chưa lưu DB cho đến khi bấm Duyệt.

## Luồng approve / reject

1. `POST /api/documents/[id]/approve` với body `{ extraction }` hoặc `POST /api/documents/[id]/reject` với body `{ reason? }`.
2. API kiểm tra document theo `id` + `workspaceId` (404) và chỉ cho phép khi `Document.status = needs_review` (409 nếu khác).
3. **Approve:** validate `extraction` bằng Zod `invoiceExtractionSchema`; so sánh với `Extraction.rawJson` mới nhất bằng `diffExtraction()`; transaction gồm:
   - `updateMany` chuyển `status: needs_review → approved` (count = 0 → rollback + 409).
   - Tạo `Invoice`: `totalCents` BigInt, `issuedDate` Date (UTC từ `YYYY-MM-DD`), `normalizedJson = { ...extraction, flags }`.
   - Tạo `AuditLog` action `approved`: `extractionId`, `changedFields`, `changes`, `flagsBefore`, `flagsAfter`.
4. **Reject:** transaction gồm `updateMany` chuyển `needs_review → rejected` (count = 0 → rollback + 409) và `AuditLog` action `rejected` với `{ reason, flags }`; không tạo `Invoice`.
5. `Extraction.rawJson` không bao giờ bị sửa; `userId` của `AuditLog` hiện là `null` vì chưa có auth.

## Neon connection policy

- `DATABASE_URL`: pooled connection cho traffic của app.
- `DATABASE_URL_UNPOOLED`: direct connection cho Prisma migration/admin.
- Không đưa connection string vào Client Component.
- Không commit `.env` hoặc `.env.local`.

## Storage policy

- Bucket `uploads` là private.
- `src/lib/storage.ts` dùng `files-sdk/neon`.
- Credential lấy từ các biến `AWS_*` do Neon inject.
- Khi cần tải/xem file, backend tạo presigned URL (`attachment` để tải, `inline` để xem trước); browser không nhận credential.
- Khi chạy Gemini AI Vision, backend đọc bytes trực tiếp từ bucket bằng `files.download()` (`downloadDocument`) rồi gửi cho Gemini; bytes file và API key không đi xuống browser.

## Luồng tổng thể

```text
Document queued
  → POST /api/documents/[id]/extract (Gemini AI Vision hoặc MOCK_AI)
  → Zod parse
  → evaluateExtraction() → flags
  → lưu Extraction + Document.status = needs_review (hoặc failed nếu lỗi kỹ thuật)
  → /documents/[id]: xem file gốc + sửa dữ liệu
  → POST /api/documents/[id]/approve (hoặc /reject)
  → Transaction: Document.status + Invoice (approve) + AuditLog.diffJson
```
