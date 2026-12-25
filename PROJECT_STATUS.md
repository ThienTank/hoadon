# Project Status

> Nguồn sự thật ngắn gọn để tiếp tục dự án. Sau mỗi phiên code, cập nhật các phần Đã hoàn thành, Đang làm, Vấn đề và Bước tiếp theo.

## Cập nhật gần nhất

- **Ngày:** 2026-12-25
- **Mốc:** Hoàn thiện download/presigned URL, mock AI extraction, rule engine và màn hình review split-view.
- **Trạng thái:** Build và lint pass; database đã có migration khởi tạo trên Neon.

## Mục tiêu hiện tại

Xây dựng MVP xử lý hóa đơn có upload, trích xuất dữ liệu, kiểm tra quy tắc, màn hình người duyệt và audit log.

## Đã hoàn thành

### Nền tảng

- [x] Next.js App Router + TypeScript.
- [x] Prisma, Zod, Tailwind CSS và ESLint.
- [x] `.gitignore` cho dependency, build output, env và uploads.
- [x] `npm run lint` pass.
- [x] `npm run build` pass.

### Neon

- [x] Liên kết project `solitary-cloud-92446080` thuộc organization `org-jolly-morning-12222557`.
- [x] Đang dùng branch `production`, region `aws-ap-southeast-1`.
- [x] Có `.neon` và `neon.ts`.
- [x] Bucket `uploads` private.
- [x] Env đã được pull vào `.env.local` và `.env` local.

### Database và domain logic

- [x] Prisma schema cho User, Workspace, Document, Extraction, Invoice, AuditLog.
- [x] Migration khởi tạo đã được tạo/chạy.
- [x] Prisma Client đã generate.
- [x] Zod invoice schema.
- [x] Rule engine: `LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE`, `MISSING_DATE`.

### Upload và danh sách

- [x] `POST /api/documents` nhận PDF/JPG/PNG tối đa 10MB.
- [x] SHA-256 chống upload trùng.
- [x] Storage adapter server-only tại `src/lib/storage.ts`.
- [x] Bytes được upload vào Neon Object Storage bucket `uploads`.
- [x] Database chỉ lưu `storageKey`.
- [x] `GET /api/documents` và filter theo status.
- [x] Trang `/documents` hiển thị danh sách chứng từ.

### Download và extraction

- [x] `GET /api/documents/[id]/download` trả presigned URL từ bucket `uploads` (hết hạn 300 giây), 404 nếu không tìm thấy document.
- [x] `getDownloadUrl()` tạo URL có `Content-Disposition` UTF-8 cho tên file tiếng Việt.
- [x] `src/lib/extractor.ts` có mock AI extraction khi `MOCK_AI=true`; mẫu mock gồm ca hợp lệ, lệch tổng dòng hàng và độ tin cậy thấp/thiếu ngày.
- [x] `POST /api/documents/[id]/extract` gọi extractor, validate bằng Zod `invoiceExtractionSchema` và lưu bản ghi `Extraction` (`rawJson`, `confidence`, `attempt`).
- [x] Rule engine `evaluateExtraction()` chạy sau khi parse; `flags` được lưu trong `Extraction.normalizedJson` và trả trong response.
- [x] `Document.status`: `processing` khi đang trích xuất → `needs_review` khi thành công → `failed` khi extractor lỗi (có ghi `Extraction` với `errorMessage`).
- [x] Chặn trích xuất lại (409) với document đã `approved` / `rejected`.

### Màn hình review split-view

- [x] Trang `/documents/[id]` (Server Component) tải document + `Extraction` mới nhất, parse lại `rawJson` bằng `invoiceExtractionSchema.safeParse`.
- [x] Bên trái: xem file gốc (ảnh/PDF) qua presigned URL inline (`?disposition=inline`), có zoom, mở tab mới, tải file (attachment), làm mới link.
- [x] Bên phải: form điền sẵn dữ liệu trích xuất, highlight cảnh báo theo `flags`; `evaluateExtraction()` chạy lại phía client khi sửa để cảnh báo cập nhật live.
- [x] Nút chạy / trích xuất lại (mock) gọi `POST /api/documents/[id]/extract` rồi `router.refresh()`.
- [x] Link từ `/documents` sang `/documents/[id]`.
- [x] `getDownloadUrl()` hỗ trợ `disposition: "attachment" | "inline"`.

## Đang làm

- Đang chuẩn bị transaction approve/reject và audit log.

## Vấn đề và lưu ý

- Chưa có Git repository hoặc GitHub remote.
- Chưa có test tự động cho schema, rule engine và API.
- `npm audit` đang báo dependency vulnerability; chưa chạy `npm audit fix` vì có thể gây breaking changes.
- Docker chưa cần cho giai đoạn hiện tại.
- Form review mới chỉnh sửa ở client, chưa lưu DB; nút Duyệt / Từ chối đang disabled và reload trang sẽ mất chỉnh sửa.
- `MOCK_AI=true` cần có trong `.env.local` để bật mock; khi tắt chưa có nhà cung cấp AI thật.

## Bước tiếp theo được đề xuất

1. [x] Tạo endpoint download/presigned URL cho file private.
2. [x] Thêm mock AI extraction.
3. [x] Gắn rule engine vào extraction flow.
4. [x] Tạo màn hình review split-view.
4. [ ] Tạo màn hình review split-view.
5. [ ] Tạo transaction approve/reject và audit log.
6. [ ] Viết unit/integration test.
7. [ ] Tạo Git repository và GitHub remote.

## Kiểm tra gần nhất

- `npm run lint` — pass.
- `npm run build` — pass.
- Route: `/`, `/documents`, `/documents/[id]`, `/api/documents`, `/api/documents/[id]/download`, `/api/documents/[id]/extract`.
- Test tay `POST /api/documents/[id]/extract`: id không tồn tại → 404; document thật → 201 kèm `flags`, `Document.status = needs_review`, `Extraction.normalizedJson` chứa `flags`; chạy lại tăng `attempt`.
- Test tay `/documents/[id]`: document thật → 200 (hiển thị file gốc, form, cảnh báo `LINE_ITEMS_MISMATCH`); id không tồn tại → 404.
- Test tay `/api/documents/[id]/download?disposition=inline`: URL trả header `Content-Disposition: inline`, còn mặc định là `attachment`.

## Mẫu cập nhật sau mỗi phiên code

Copy mẫu này xuống cuối file khi cần ghi một mốc mới:

```md
### YYYY-MM-DD — Tên mốc

#### Đã làm
- [x] ...

#### File đã thay đổi
- `path/to/file.ts` — mô tả thay đổi.

#### Đã kiểm tra
- Lệnh: `...`
- Kết quả: pass/fail — ghi lỗi ngắn nếu có.

#### Vấn đề còn lại
- ...

#### Bước tiếp theo duy nhất
- ...
```
