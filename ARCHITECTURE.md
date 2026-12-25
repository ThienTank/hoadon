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
src/lib/file-hash.ts      # SHA-256 utility
prisma/schema.prisma      # Database schema
neon.ts                   # Neon infrastructure configuration
```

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
2. Server query Neon trực tiếp bằng Prisma.
3. Browser chỉ nhận các field cần hiển thị.
4. `GET /api/documents?status=queued` cung cấp dữ liệu cho UI client sau này.

## Luồng download

1. Client gọi `GET /api/documents/[id]/download`.
2. API tìm document theo `id` + `workspaceId`, chỉ lấy `storageKey` và `fileName`.
3. Không tìm thấy → HTTP 404.
4. `getDownloadUrl()` tạo presigned URL từ bucket `uploads` (hết hạn 300 giây). Mặc định `Content-Disposition: attachment`; thêm `?disposition=inline` cho khung xem trước.
5. API trả JSON `{ url, expiresIn }` với `Cache-Control: no-store`; browser tải file trực tiếp từ storage.

## Luồng extraction (mock + rule engine)

1. Client gọi `POST /api/documents/[id]/extract`.
2. API tìm document theo `id` + `workspaceId`; không tìm thấy → HTTP 404. Document đã `approved` / `rejected` → HTTP 409.
3. API chuyển `Document.status = processing` và tính `attempt` kế tiếp.
4. `src/lib/extractor.ts` trả dữ liệu mock khi `MOCK_AI=true` (chọn mẫu ổn định theo `storageKey`).
5. Kết quả được parse bằng `invoiceExtractionSchema` (Zod).
6. `evaluateExtraction()` chạy rule engine để sinh `flags` (`LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE`, `MISSING_DATE`).
7. Transaction lưu `Extraction` (`rawJson`, `normalizedJson = { ...extraction, flags }`, `confidence`, `attempt`) và chuyển `Document.status = needs_review`.
8. Nếu extractor lỗi kỹ thuật: ghi `Extraction` thất bại kèm `errorMessage`, chuyển `Document.status = failed`, trả HTTP 500; document `failed` có thể gọi lại endpoint để chạy lại.

## Luồng review UI

1. `/documents` link sang `/documents/[id]`.
2. Server Component query document + `Extraction` mới nhất; parse `rawJson` bằng `invoiceExtractionSchema.safeParse`.
3. Bên trái (`DocumentPreview`): gọi `GET /api/documents/[id]/download?disposition=inline` để hiển thị ảnh/PDF gốc với zoom; nút tải file dùng URL attachment mặc định; link hết hạn 5 phút nên có nút làm mới.
4. Bên phải (`ReviewForm`): điền sẵn dữ liệu trích xuất; `evaluateExtraction()` chạy phía client khi sửa để highlight cảnh báo live. Chỉnh sửa chưa lưu vào DB.
5. (`ExtractButton`) gọi `POST /api/documents/[id]/extract` nếu chưa có extraction hoặc muốn trích xuất lại, sau đó `router.refresh()`.
6. Approve / Reject + AuditLog sẽ được nối ở bước #5.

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

## Luồng tổng thể

```text
Document queued
  → POST /api/documents/[id]/extract (AI extraction hoặc MOCK_AI)
  → Zod parse
  → evaluateExtraction() → flags
  → lưu Extraction + Document.status = needs_review (hoặc failed nếu lỗi kỹ thuật)
  → /documents/[id]: xem file gốc + sửa dữ liệu (client, chưa lưu DB)
  → User sửa và approve/reject        # bước tiếp theo
  → Transaction cập nhật Invoice + AuditLog
```
