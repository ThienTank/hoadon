# Invoice HITL

Ứng dụng web xử lý hóa đơn có **Human-in-the-loop**: AI trích xuất dữ liệu, code kiểm tra các quy tắc, sau đó người dùng xem lại và phê duyệt trước khi dữ liệu được chốt.

## Mục tiêu MVP

- Upload PDF/JPG/PNG hóa đơn.
- Chống upload trùng bằng SHA-256.
- Lưu trạng thái và dữ liệu vào Neon PostgreSQL.
- Trích xuất dữ liệu có schema rõ ràng bằng Zod.
- Đưa hóa đơn lỗi hoặc độ tin cậy thấp vào hàng chờ review.
- Lưu phiên bản đã duyệt và audit log.

## Công nghệ

- Next.js App Router + React + TypeScript
- Prisma ORM
- Neon PostgreSQL
- Zod
- Tailwind CSS
- Neon Object Storage (bucket `uploads` private, dùng cho upload/download)
- Gemini API (`@google/genai`, đọc ảnh/PDF bằng AI Vision; cần API key)
- Vitest cho unit/integration test

## Chạy local

```bash
npm install
npm run dev
```

Mở `http://localhost:3000`.

## Các lệnh quan trọng

```bash
npm run lint          # Kiểm tra lint
npm test              # Chạy unit test (Vitest), integration test DB bị skip
RUN_DB_TESTS=1 npm test  # Chạy thêm integration test API/DB (PowerShell: $env:RUN_DB_TESTS='1'; npm test)
npm run build         # Kiểm tra production build
npm run db:generate   # Generate Prisma Client
npm run db:migrate    # Tạo và chạy migration
npm run db:seed       # Tạo workspace + 10 hóa đơn mẫu đủ trạng thái (idempotent)
```

## Trích xuất AI (Gemini)

- `MOCK_AI="true"`: trả 3 mẫu mock cố định, **không đọc file** (UI hiện badge “Mock AI — không đọc từ file”).
- `MOCK_AI="false"` + có `GEMINI_API_KEY`: tải bytes file từ bucket private ở server, gửi Gemini API kèm prompt và JSON schema, validate kết quả bằng Zod rồi chạy rule engine (UI hiện badge “Gemini AI — đọc từ file”).
- `MOCK_AI="false"` + thiếu `GEMINI_API_KEY`: extractor báo lỗi cấu hình và document chuyển `failed`.
- `GEMINI_MODEL`: tuỳ chọn, mặc định `gemini-3.1-flash-lite`; có thể đổi sang model khác mà key được phép dùng.
- `GEMINI_FALLBACK_MODELS`: tuỳ chọn, danh sách model dự phòng cách nhau bởi dấu phẩy (mặc định `gemini-flash-lite-latest`), tự thử khi model chính gặp 503/429/404/timeout.
- `GEMINI_API_KEY` chỉ đặt trong `.env.local` và chỉ dùng ở server; xem mẫu biến môi trường trong `.env.example`.
- Nếu API key bị 403 do project chưa bật billing/free tier, lỗi được rút gọn và hiển thị trên trang `/documents/[id]`.

## Neon

Project hiện được liên kết trong `.neon` với branch `production`. Secret nằm trong `.env`/`.env.local`; không commit các file này.

- `DATABASE_URL`: pooled connection cho ứng dụng.
- `DATABASE_URL_UNPOOLED`: direct connection cho Prisma migration.
- `neon.ts`: cấu hình các dịch vụ Neon, hiện có bucket `uploads` private.

## Thống kê, Export CSV và Seed data

- Trang `/documents` có 4 thẻ thống kê vận hành:
  - **Tổng chứng từ** (kèm số đã duyệt / từ chối / thất bại).
  - **Cần duyệt tay** = số document `needs_review` và tỷ lệ trên tổng số chứng từ.
  - **Tỷ lệ trường bị sửa** = số hóa đơn đã duyệt có ít nhất một trường khác bản AI (`AuditLog` action `approved` có `changedFields` khác rỗng) / tổng số audit log đã duyệt.
  - **Trường bị sửa nhiều nhất** (ví dụ `Tổng tiền`, `Nhà cung cấp`…).
- Nút **“Xuất CSV hóa đơn đã duyệt (N)”** gọi `GET /api/documents/export`, trả file `invoices-YYYY-MM-DD.csv` (UTF-8 BOM, CRLF, chống CSV formula injection) gồm: tên file, nhà cung cấp, số hóa đơn, ngày phát hành, tiền tệ, tổng tiền, số dòng hàng, ngày duyệt, trường người dùng sửa.
- `npm run db:seed` tạo **10 hóa đơn mẫu** đủ 6 trạng thái (3 `approved` — 2 có chỉnh sửa so với AI, 3 `needs_review` — đủ các cờ cảnh báo, 1 `rejected`, 1 `failed`, 1 `queued`, 1 `processing`) kèm `Extraction`, `Invoice`, `AuditLog`. Script idempotent: chỉ xoá/tạo lại các document có `fileHash` bắt đầu bằng `seed-`; document thật không bị ảnh hưởng.
- Lưu ý: document seed không có file thật trong bucket nên khung xem trước file trên `/documents/[id]` sẽ báo lỗi; form dữ liệu, cảnh báo, audit log, thống kê và export CSV vẫn hoạt động đầy đủ.

## Quy trình làm việc

1. Đọc `PROJECT_STATUS.md` trước khi bắt đầu.
2. Chọn đúng một mục trong phần **Bước tiếp theo**.
3. Code và kiểm tra bằng `npm run lint` hoặc `npm run build`.
4. Cập nhật `PROJECT_STATUS.md` và `CHANGELOG.md`.
5. Nếu có quyết định kiến trúc mới, ghi vào `DECISIONS.md`.

## Quy tắc an toàn

- Không commit `.env`, `.env.local`, API key hoặc database URL.
- Không tự ý thay Neon bằng Docker.
- Không gọi AI trực tiếp từ browser bằng secret key.
- Dữ liệu AI phải đi qua Zod và rule engine trước khi được chốt.
- Migration phải được kiểm tra trước khi áp dụng vào branch production.

## Tài liệu dự án

- [PROJECT_STATUS.md](./PROJECT_STATUS.md): trạng thái hiện tại và bước tiếp theo.
- [ARCHITECTURE.md](./ARCHITECTURE.md): cấu trúc và luồng dữ liệu.
- [DECISIONS.md](./DECISIONS.md): các quyết định kỹ thuật.
- [CHANGELOG.md](./CHANGELOG.md): lịch sử thay đổi theo từng mốc.
- [plan.md](./plan.md): kế hoạch sản phẩm ban đầu.
