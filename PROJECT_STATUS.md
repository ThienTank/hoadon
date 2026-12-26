# Project Status

> Nguồn sự thật ngắn gọn để tiếp tục dự án. Sau mỗi phiên code, cập nhật các phần Đã hoàn thành, Đang làm, Vấn đề và Bước tiếp theo.

## Cập nhật gần nhất

- **Ngày:** 2026-12-26
- **Mốc:** Tích hợp Gemini AI Vision (thay mock khi `MOCK_AI=false`), xử lý lỗi billing/key/quota thân thiện; hoàn tất unit + integration test.
- **Trạng thái:** Build, lint, 26 unit test và 6 integration test (chạy có gate) pass. Gọi Gemini thật với key trong `.env.local` đang bị **403 do project chưa bật billing/free tier** — cần bật billing hoặc dùng API key khác để chạy trích xuất thật.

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
- [x] Tích hợp **Gemini AI Vision** (`@google/genai`) khi `MOCK_AI=false` + có `GEMINI_API_KEY`: đọc bytes file từ bucket private ở server (`downloadDocument`), gửi `inlineData` + prompt + `responseSchema` (`temperature = 0`, timeout 60 giây), model mặc định `gemini-3.8-flash` (override `GEMINI_MODEL`), validate kết quả bằng Zod.
- [x] `toFriendlyGeminiError()` map lỗi billing/free tier, key sai, quota, permission, timeout sang thông báo tiếng Việt; lỗi lưu vào `Extraction.errorMessage` và hiển thị trên `/documents/[id]`.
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

### Approve / reject và audit log

- [x] `POST /api/documents/[id]/approve`: body `{ extraction }` validate bằng Zod `invoiceExtractionSchema`; chỉ document `needs_review`; transaction cập nhật status `approved`, tạo `Invoice` (`totalCents` BigInt, `issuedDate` Date, `normalizedJson` kèm flags) và ghi `AuditLog` action `approved` kèm diff (`src/lib/invoice-diff.ts`: `changedFields`, `changes`, `flagsBefore`, `flagsAfter`).
- [x] `POST /api/documents/[id]/reject`: body `{ reason? }`; chỉ document `needs_review`; transaction cập nhật status `rejected` và ghi `AuditLog` action `rejected` (`reason`, `flags`), không tạo `Invoice`.
- [x] Chống 2 request approve/reject đồng thời bằng `updateMany` có điều kiện `status = needs_review` trong transaction → 409.
- [x] Form review: nút “Duyệt hóa đơn” / “Từ chối” gọi API, hiển thị lỗi, quay về `/documents` sau khi thành công.
- [x] Badge “Mock AI — không đọc từ file” và “Dữ liệu mock” trên UI khi `MOCK_AI=true`; badge “Gemini AI — đọc từ file” khi dùng Gemini.
- [x] `Extraction.rawJson` giữ nguyên bản AI gốc; chỉ `Invoice` lưu bản người dùng đã sửa.

### Kiểm thử tự động

- [x] Cài `vitest` (devDependency) và thêm script `npm test` (`vitest run`).
- [x] `src/lib/invoice-schema.test.ts`: validate Zod cho dữ liệu hợp lệ, nullable, số lượng/tổng tiền/ngày/confidence/currency/mô tả.
- [x] `src/lib/rule-engine.test.ts`: các nhánh `LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE` (biên 0,8), `MISSING_DATE`, gộp nhiều cờ.
- [x] `src/lib/invoice-diff.test.ts`: không đổi, đổi trường nguyên thuỷ, đổi ngày + `lineItems`.
- [x] `src/lib/extractor.test.ts`: `isMockAiEnabled`, mock ổn định theo `storageKey`, bao phủ đủ 3 nhánh cờ, mock không đọc storage, lỗi khi thiếu provider; nhánh Gemini (mock SDK `@google/genai`): đọc file đúng, gửi `inlineData`/schema/model, validate JSON/schema, map lỗi billing.
- [x] `vitest.config.mts`: alias `@` → `src/`, stub `server-only` khi chạy test, nạp `.env`/`.env.local` vào `process.env` cho test cần DB.
- [x] `src/tests/api-integration.test.ts`: gọi trực tiếp route handler `extract`/`approve`/`reject` + DB thật; bao phủ 404/400, extract → approve (Invoice + AuditLog diff + 409 khi chốt lại), extract → reject (không Invoice + AuditLog + 409), 409 trên document `queued`, race approve/reject đồng thời (một request 201, một 409). Mặc định skip; bật bằng `RUN_DB_TESTS=1 npm test`; tự xoá document test sau khi chạy.

## Đang làm

- Chờ xử lý quyền/billing cho Gemini API key: key hiện tại trong `.env.local` liệt kê được model nhưng `generateContent` trả 403 “The Gemini API free tier is not available for this project” → cần bật billing cho project đó hoặc tạo API key khác (ví dụ project cá nhân ở Google AI Studio). Sau đó chỉ cần chạy lại trích xuất trên UI để verify với hóa đơn thật, không cần sửa code.

## Vấn đề và lưu ý

- Đã có Git repository + GitHub remote `origin` → `ThienTank/hoadon` (nhánh `main`); cần commit/push đều đặn.
- **Gemini key hiện tại bị 403 do project chưa bật billing/free tier.** Code đã sẵn sàng; lỗi được hiển thị rõ trên `/documents/[id]` (kèm gợi ý bật billing hoặc dùng key khác). Chưa verify được trích xuất thật trên file vì lỗi quyền của key.
- `.env.local` và `.env` đang đặt `MOCK_AI="false"`; `.env.local` có `GEMINI_API_KEY` và `GEMINI_MODEL="gemini-3.8-flash"`. Muốn quay lại mock tạm thời thì đặt `MOCK_AI="true"`.
- Integration test tự động bị skip mặc định vì môi trường dev đang trỏ vào Neon branch `production`; cần Neon branch riêng cho test/CI trước khi bỏ gate `RUN_DB_TESTS`.
- Chưa có CI (GitHub Actions) chạy `npm test`, `npm run lint`, `npm run build`.
- `npm audit` đang báo 4 high severity vulnerabilities; chưa chạy `npm audit fix` vì có thể gây breaking changes.
- Docker chưa cần cho giai đoạn hiện tại.
- Form review lưu chỉnh sửa vào DB khi bấm Duyệt; reload trang trước khi duyệt sẽ mất chỉnh sửa.
- `AuditLog.userId` hiện là `null` vì chưa có đăng nhập.
- Dữ liệu hóa đơn thật gửi lên Gemini cần cân nhắc chính sách dữ liệu của gói đang dùng.

## Bước tiếp theo được đề xuất

1. [x] Tạo endpoint download/presigned URL cho file private.
2. [x] Thêm mock AI extraction.
3. [x] Gắn rule engine vào extraction flow.
4. [x] Tạo màn hình review split-view.
5. [x] Tạo transaction approve/reject và audit log.
6. [x] Viết unit test (Vitest).
7. [x] Tạo Git repository và GitHub remote.
8. [x] Tích hợp trích xuất AI Vision thật bằng Gemini (`@google/genai`, structured output, đọc file từ bucket private).
9. [x] Viết integration test API/DB (extract, approve, reject) — gated bằng `RUN_DB_TESTS=1`.
10. [ ] Xử lý billing/quyền cho Gemini API key để chạy extract thật thành công (bật billing hoặc dùng key khác).
11. [ ] Chạy lại trích xuất thật trên hóa đơn mẫu để verify kết quả khớp file (sau bước 10).

## Kiểm tra gần nhất

- `npm test` — pass: 4 test files, 26 tests (1 file integration skipped, 6 tests skipped), Vitest 5.1.2.
- `RUN_DB_TESTS=1 npm test` — pass: 5 test files, 32 tests.
- `npm run lint` — pass.
- `npm run build` — pass.
- Gọi Gemini thật với key trong `.env.local`: `models.list` OK; `generateContent` trên `gemini-2.5-flash`, `gemini-flash-latest`, `gemini-3.8-flash` đều trả 403 PERMISSION_DENIED (free tier not available for this project).
- Test API extract với temp document (đã xoá sau khi test): HTTP 500 kèm `detail` tiếng Việt gợi ý bật billing; trang `/documents/[id]` hiển thị đúng lỗi; document gốc `cmy2oerea0001vej8gblorioc` giữ nguyên `needs_review`, trang hiện badge “Gemini AI — đọc từ file”, không còn badge mock.
- Route: `/`, `/documents`, `/documents/[id]`, `/api/documents`, `/api/documents/[id]/download`, `/api/documents/[id]/extract`, `/api/documents/[id]/approve`, `/api/documents/[id]/reject`.
- Test tay `POST /api/documents/[id]/extract`: id không tồn tại → 404; document thật → 201 kèm `flags`, `Document.status = needs_review`, `Extraction.normalizedJson` chứa `flags`; chạy lại tăng `attempt`.
- Test tay `/documents/[id]`: document thật → 200 (hiển thị file gốc, form, badge mock, cảnh báo `LINE_ITEMS_MISMATCH`); id không tồn tại → 404.
- Test tay `/api/documents/[id]/download?disposition=inline`: URL trả header `Content-Disposition: inline`, còn mặc định là `attachment`.
- Test integration approve/reject bằng script tạm (đã xoá document test sau khi chạy): approve sửa dữ liệu → 201, tạo `Invoice` + `AuditLog` diff đúng, `flagsBefore/After` đúng; reject → 201, không tạo `Invoice`, `AuditLog` đúng; approve/reject lại hoặc trên document chưa `needs_review` → 409; body sai → 400; id lạ → 404.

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
