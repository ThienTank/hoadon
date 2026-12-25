# Changelog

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

- Approve/reject transaction và audit log.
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
