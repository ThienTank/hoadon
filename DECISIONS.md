# Architecture Decisions

File này ghi lại các quyết định để sau này không phải đoán lại lý do.

## ADR-001 — Dùng một Next.js full-stack repository

- **Trạng thái:** Accepted
- **Quyết định:** Dùng Next.js App Router cho cả UI và backend Route Handlers.
- **Lý do:** MVP nhỏ, dùng chung TypeScript, giảm chi phí quản lý hai project và vẫn có ranh giới server/client rõ ràng.
- **Khi xem xét lại:** Khi có mobile client, worker độc lập, hoặc nhiều nhóm phát triển.

## ADR-002 — Dùng Neon thay PostgreSQL Docker cho môi trường chính

- **Trạng thái:** Accepted
- **Quyết định:** Dùng Neon PostgreSQL làm database của dự án.
- **Lý do:** Có connection string, branch cho môi trường test, scale-to-zero và không cần vận hành container database.
- **Không có nghĩa là:** Neon thay được mọi vai trò của Docker. Worker Python hoặc service đặc biệt vẫn có thể cần runtime riêng.

## ADR-003 — Giữ Prisma theo kế hoạch ban đầu

- **Trạng thái:** Accepted
- **Quyết định:** Dùng Prisma schema/migrations cho database.
- **Lý do:** Kế hoạch đã xác định Prisma và schema cần quan hệ/transaction rõ ràng.
- **Lưu ý:** Migration dùng `DATABASE_URL_UNPOOLED`, app dùng pooled `DATABASE_URL`.

## ADR-004 — Không để AI tự quyết định dữ liệu hợp lệ

- **Trạng thái:** Accepted
- **Quyết định:** AI chỉ trích xuất JSON; Zod và rule engine kiểm tra; người dùng phê duyệt dữ liệu cuối.
- **Lý do:** Hóa đơn cần tính đúng tiền và có audit trail.

## ADR-005 — Local upload ở MVP, Object Storage ở bước production

- **Trạng thái:** Accepted
- **Quyết định:** Tạm lưu bytes trong `uploads/` để hoàn thiện flow nhanh; sau đó chuyển sang Neon Object Storage.
- **Lý do:** Tách bài toán business flow khỏi bài toán storage deployment.

## ADR-006 — Extraction thành công luôn vào `needs_review`, flags lưu trong `normalizedJson`

- **Trạng thái:** Accepted
- **Quyết định:** Sau khi Zod parse và chạy `evaluateExtraction()`, mọi document trích xuất thành công đều chuyển `needs_review` (kể cả khi `flags` rỗng); `flags` lưu trong `Extraction.normalizedJson` dạng `{ ...extraction, flags }`. Extractor lỗi kỹ thuật → `failed` và có thể chạy lại. Document đã `approved` / `rejected` không cho trích xuất lại (409).
- **Lý do:** HITL yêu cầu con người duyệt trước khi chốt, kể cả khi không có cảnh báo; lưu `flags` trong JSON tránh phải thêm migration cột mới ở MVP.
- **Khi xem xét lại:** Khi cần filter/lọc theo từng cờ ở tầng SQL hoặc có thêm nhiều loại cảnh báo phức tạp → tách `flags` thành cột riêng.

## ADR-007 — Xem trước file bằng presigned URL `inline`; form review giữ state ở client

- **Trạng thái:** Accepted
- **Quyết định:** `GET /api/documents/[id]/download` nhận `?disposition=inline` để trả URL xem trước (`inline`), mặc định vẫn là `attachment`. Form review ở `/documents/[id]` giữ chỉnh sửa trong state React, chưa ghi DB; nút Duyệt/Từ chối sẽ gửi dữ liệu trong transaction ở bước sau.
- **Lý do:** Bucket private và không muốn stream bytes qua server Next.js; tách phạm vi màn hình review khỏi transaction approve/reject để làm từng bước nhỏ, dễ kiểm tra.
- **Khi xem xét lại:** Khi cần lưu nháp (draft) nhiều người cùng sửa hoặc cần giữ chỉnh sửa khi reload trang.

## ADR-008 — Phê duyệt bằng transaction có điều kiện status; diff lưu trong `AuditLog.diffJson`

- **Trạng thái:** Accepted
- **Quyết định:** Approve/reject chỉ áp dụng cho document `needs_review`. Trong `$transaction` dùng `updateMany` với điều kiện `status = needs_review` để chống 2 request quyết định đồng thời (count = 0 → rollback + 409). Approve tạo `Invoice` từ dữ liệu người dùng đã sửa và ghi `AuditLog` (`approved`) gồm `changedFields`, `changes`, `flagsBefore`, `flagsAfter`; reject chỉ đổi status + ghi `AuditLog` (`rejected`) với `reason`, `flags`. Không sửa `Extraction.rawJson` để giữ lịch sử AI gốc.
- **Lý do:** Đảm bảo toàn vẹn dữ liệu tài chính và audit trail; người duyệt vẫn được phép duyệt dù còn cờ cảnh báo, nhưng mọi khác biệt so với AI đều được ghi lại.
- **Khi xem xét lại:** Khi có auth thật (gán `AuditLog.userId`) hoặc khi cần cho phép sửa lại Invoice đã duyệt.

## ADR-009 — Dùng Vitest; integration test API/DB bị gate bởi `RUN_DB_TESTS`

- **Trạng thái:** Accepted
- **Quyết định:** Dùng Vitest cho unit test domain logic (schema, rule engine, diff, extractor mock) và integration test gọi trực tiếp route handler kết hợp Prisma. Integration test đặt ở `src/tests/`, mặc định skip; chỉ chạy khi `RUN_DB_TESTS=1`. `vitest.config.mts` nạp env từ `.env`/`.env.local` để test DB dùng được `DATABASE_URL` mà không hard-code secret.
- **Lý do:** Unit test nhanh, thuần logic, không cần DB; integration test xác nhận transaction/audit log thật nhưng môi trường dev hiện đang trỏ vào branch `production` của Neon nên không được tự động chạy/ghi dữ liệu mỗi lần `npm test`. Test tự tạo document với `storageKey` của document mẫu và xoá sạch (cascade) sau khi chạy.
- **Khi xem xét lại:** Khi có Neon branch riêng cho test/CI hoặc có database test cục bộ → bỏ gate `RUN_DB_TESTS` và chạy integration test trong CI trên branch đó.

## ADR-010 — Tích hợp Gemini AI Vision qua `@google/genai` với structured output; đọc file từ storage ở server

- **Trạng thái:** Accepted
- **Quyết định:** Khi `MOCK_AI !== "true"`, `extractInvoice()` dùng Gemini API nếu có `GEMINI_API_KEY` (model mặc định `gemini-3.8-flash`, override bằng `GEMINI_MODEL`). Route `extract` truyền callback `downloadDocument` để extractor chỉ đọc bytes từ bucket private khi thật sự gọi AI; gửi file dạng `inlineData` (base64 + MIME type, hỗ trợ JPG/PNG/PDF ≤ 10MB) kèm prompt tiếng Việt, `responseMimeType = application/json`, `responseSchema` cố định, `temperature = 0`, timeout 60 giây. Kết quả vẫn bắt buộc đi qua Zod `invoiceExtractionSchema` và rule engine. `MOCK_AI=true` luôn được ưu tiên để test offline; integration test DB stub `MOCK_AI=true`. Lỗi Gemini (billing/free tier, key, quota, permission, timeout) được map sang thông báo ngắn tiếng Việt, lưu vào `Extraction.errorMessage` và trả kèm `detail` trong HTTP 500.
- **Lý do:** Gemini hỗ trợ đọc ảnh/PDF trực tiếp; structured output giảm lỗi parse JSON; giữ API key và bytes file ở server; cấu trúc input có `loadFile` giúp unit test mock SDK không cần mạng hay storage.
- **Hệ quả / giới hạn:** File inline bị giới hạn bởi request size của Gemini (upload hiện tối đa 10MB nên còn trong ngưỡng); nếu tăng giới hạn file cần chuyển sang Files API. Project của API key phải có quyền dùng Gemini (project chưa bật billing có thể bị 403 dù key hợp lệ). Dữ liệu hóa đơn thật gửi lên Gemini cần cân nhắc chính sách dữ liệu của gói đang dùng.
- **Khi xem xét lại:** Khi cần hỗ trợ nhiều nhà cung cấp AI, file lớn hơn, hoặc cần chạy AI trong hàng đợi/worker riêng.

## ADR-011 — Đổi model mặc định sang `gemini-3.1-flash-lite` và tự fallback model khi quá tải

- **Trạng thái:** Accepted
- **Quyết định:** Model mặc định đổi từ `gemini-3.8-flash` sang `gemini-3.1-flash-lite`; thêm `GEMINI_FALLBACK_MODELS` (mặc định `gemini-flash-lite-latest`). `extractWithGemini()` thử lần lượt model chính rồi model dự phòng khi gặp lỗi tạm thời (`503 UNAVAILABLE`, `429 RESOURCE_EXHAUSTED`, `404 NOT_FOUND`, timeout, `ECONNRESET`); lỗi không thể khắc phục bằng đổi model (`403` billing/permission, key sai, `400`) dừng ngay. Lỗi 503/404 cũng được map sang thông báo tiếng Việt dễ hiểu.
- **Lý do:** Test thật cho thấy `gemini-3.8-flash` đang quá tải/timeout, `gemini-flash-latest` trả 503, còn `gemini-2.5-flash`/`2.5-flash-lite` đã không còn cho user mới; `gemini-3.1-flash-lite` phản hồi ~0.8s và trích xuất đúng hóa đơn mẫu (HTTP 201, 3 dòng hàng, tổng tiền khớp). Fallback giúp chịu được các đợt quá tải ngắn của từng model.
- **Khi xem xét lại:** Khi Google đổi tên/khai tử model, hoặc khi cần độ chính xác cao hơn cho hóa đơn phức tạp → đặt `GEMINI_MODEL=gemini-3.5-flash` (hoặc model Pro) và chỉnh danh sách fallback.

## ADR-012 — Thống kê bằng hàm thuần từ status + AuditLog; Export CSV qua Route Handler; seed idempotent theo tiền tố `seed-`

- **Trạng thái:** Accepted
- **Quyết định:** (1) Thống kê trên `/documents` tính bằng hàm thuần `computeWorkspaceStats()` từ danh sách `Document.status` và `diffJson` của các `AuditLog` action `approved`; “tỷ lệ cần duyệt tay” = `needs_review / tổng document`, “tỷ lệ trường bị sửa” = số hóa đơn đã duyệt có `changedFields` khác rỗng / tổng số audit log đã duyệt, kèm đếm số lần từng trường bị sửa. (2) `GET /api/documents/export` xuất CSV từ bảng `Invoice` (bản đã duyệt) qua `buildApprovedInvoicesCsv()`: UTF-8 BOM, CRLF, escape RFC 4180, thêm `'` trước ô bắt đầu bằng `=`, `+`, `-`, `@`, tab, CR để chống CSV formula injection. (3) `prisma/seed.ts` tạo 10 document mẫu trong một transaction, chỉ xoá/tạo lại document có `fileHash` bắt đầu bằng `seed-`.
- **Lý do:** Không cần thêm bảng/cột hay migration cho thống kê; hàm thuần dễ unit test và không kéo toàn bộ document về bộ nhớ. CSV lấy từ `Invoice` đảm bảo chỉ xuất dữ liệu đã chốt, an toàn khi mở bằng Excel. Seed idempotent và có tiền tố riêng để không phá dữ liệu thật khi chạy lại nhiều lần.
- **Hệ quả / giới hạn:** Thống kê query toàn bộ status/audit log của workspace mỗi lần mở `/documents` (chấp nhận được ở quy mô MVP); document seed không có file thật trong bucket nên khung xem trước file báo lỗi, còn form/audit/export vẫn hoạt động. Export hiện xuất toàn bộ hóa đơn đã duyệt, chưa lọc theo khoảng ngày.
- **Khi xem xét lại:** Khi dữ liệu lớn → chuyển sang `groupBy`/SQL aggregate hoặc cache; khi cần lọc export theo ngày/trạng thái hoặc upload file thật cho seed.
