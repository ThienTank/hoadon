# Kế hoạch chi tiết dự án: Trợ lý xử lý hóa đơn có Human-in-the-loop (HITL)

## 1. Mục tiêu dự án
Xây dựng một ứng dụng web full-stack cho phép tải lên ảnh/PDF hóa đơn, dùng AI trích xuất dữ liệu có cấu trúc, tự động kiểm tra sai lệch bằng code thuần, sau đó đưa qua màn hình **con người duyệt/sửa (Human-in-the-loop)** trước khi chốt sổ và lưu lịch sử kiểm toán (`audit_logs`).

**Giá trị khi đưa vào CV:** Chứng minh bạn biết kết hợp **Full-stack + Database chuẩn xác + AI có kiểm soát rủi ro**, thay vì chỉ gọi API chatbot đơn thuần.

---

## 2. Công nghệ sử dụng (MVP gọn nhẹ)
* **Ngôn ngữ:** TypeScript (frontend + backend), SQL (PostgreSQL).
* **Framework & UI:** Next.js (App Router), React, Tailwind CSS.
* **Validation & AI:** Zod (ép kiểu & khóa schema), 1 LLM Vision API (có bật/tắt chế độ `MOCK_AI=true` để test không tốn tiền).
* **Database & Lưu trữ:** PostgreSQL (chạy bằng Docker Compose), Prisma ORM, thư mục `./uploads` local (sau này dễ đổi sang S3/R2).

---

## 3. Lộ trình thực hiện chi tiết (3 tuần)

### Giai đoạn 0: Chuẩn bị môi trường & Dữ liệu mẫu (Ngày 1–2)

#### Bước 0.1: Khởi tạo dự án & Git
* **Làm gì:** Tạo dự án Next.js (TypeScript + Tailwind + App Router), cài `zod`, `prisma`, `@prisma/client`, tạo repo GitHub và file `.env` (nhớ thêm `.env` và `uploads/` vào `.gitignore`).
* **Tác dụng gì:** Tạo khung làm việc sạch sẽ, tránh lộ API key lên GitHub (lỗi rất dễ mất điểm với nhà tuyển dụng).

#### Bước 0.2: Dựng PostgreSQL bằng Docker Compose
* **Làm gì:** Tạo file `docker-compose.yml` chạy container PostgreSQL local và kết nối qua `DATABASE_URL`.
* **Tác dụng gì:** Dễ reset dữ liệu khi test, môi trường chạy giống nhau trên mọi máy, chứng minh bạn biết dùng Docker cơ bản.

#### Bước 0.3: Chuẩn bị bộ dữ liệu test (10–15 file)
* **Làm gì:** Gom hoặc tự tạo 3 nhóm ảnh/PDF hóa đơn:
  1. *Nhóm chuẩn (5–8 file):* Rõ nét, đủ ngày, tổng tiền khớp dòng hàng.
  2. *Nhóm lỗi logic (3–5 file):* Tổng tiền lệch tổng dòng hàng, thiếu ngày, mờ.
  3. *Nhóm trùng (2 file):* Copy y hệt 1 file cũ để test chống upload trùng.
* **Tác dụng gì:** Có dữ liệu thực tế để kiểm chứng mọi nhánh lỗi của hệ thống thay vì chỉ test trường hợp "mọi thứ đều đẹp".

---

### Tuần 1: Lõi dữ liệu, Upload & Chống trùng lặp (Ngày 3–7)

#### Bước 1.1: Định nghĩa "Hợp đồng dữ liệu" với Zod (`src/lib/invoice-schema.ts`)
* **Làm gì:** Khai báo schema cho hóa đơn (`vendorName`, `invoiceNumber`, `issuedDate`, `currency`, `totalCents`, `lineItems`, `confidence`) và viết hàm `evaluateExtraction()` kiểm tra tổng dòng hàng, độ tin cậy, thiếu ngày.
* **Tác dụng gì:** Dùng chung 1 chuẩn dữ liệu cho cả đầu ra AI, API backend và form duyệt frontend; tách riêng phần kiểm tra logic bằng code thuần để không phụ thuộc hoàn toàn vào AI.

#### Bước 1.2: Thiết kế & Migrate Database (`prisma/schema.prisma`)
* **Làm gì:** Tạo 5 bảng chính:
  * `users` / `workspaces` (tối giản ở MVP, có phân quyền cơ bản).
  * `documents` (lưu `file_hash`, `storage_key`, `status`: `queued | processing | needs_review | approved | rejected | failed`).
  * `extractions` (lưu `raw_json` từ AI, `normalized_json`, `confidence`, `attempt`, `error_message`).
  * `invoices` (bản hóa đơn đã được người dùng duyệt chốt, lưu tiền bằng `BigInt` theo đơn vị nhỏ nhất).
  * `audit_logs` (lưu ai sửa, hành động gì, `diff_json` giá trị cũ → mới).
* **Tác dụng gì:** Đảm bảo dữ liệu có vết kiểm toán, không sai số tiền tệ (tránh dùng `float`), tách biệt dữ liệu thô AI đoán với dữ liệu thật đã duyệt.

#### Bước 1.3: API Upload & Chống trùng bằng SHA-256 (`POST /api/documents`)
* **Làm gì:** Nhận file upload, kiểm tra định dạng/dung lượng, tính mã băm SHA-256 của file. Nếu `file_hash` đã tồn tại trong DB thì trả về bản ghi cũ; nếu chưa thì lưu file vào `./uploads` và tạo dòng mới trong `documents`.
* **Tác dụng gì:** Ngăn người dùng upload nhầm 1 hóa đơn 2 lần (tránh duyệt trùng và tiết kiệm chi phí gọi AI).

#### Bước 1.4: Trang danh sách chứng từ
* **Làm gì:** Xây trang hiển thị bảng các chứng từ đã upload kèm bộ lọc theo trạng thái (`needs_review`, `approved`, `failed`...) và nút tải lên file mới.
* **Tác dụng gì:** Hoàn thiện khung ứng dụng để theo dõi toàn bộ vòng đời của một chứng từ.

---

### Tuần 2: Tích hợp AI, Retry & Màn hình Human-in-the-loop (Ngày 8–14)

#### Bước 2.1: Viết tầng trích xuất AI có chế độ Mock (`src/lib/extractor.ts`)
* **Làm gì:** Viết hàm đọc file và trả về JSON theo `invoiceExtractionSchema`:
  * Khi `MOCK_AI=true`: Trả về dữ liệu giả lập (có cả mẫu đúng và mẫu cố tình lệch tổng tiền).
  * Khi `MOCK_AI=false`: Gọi LLM Vision API với structured output + timeout + retry tối đa 2–3 lần nếu lỗi mạng hoặc sai JSON.
* **Tác dụng gì:** Phát triển giao diện nhanh mà không tốn tiền API; khi nối AI thật thì hệ thống không bị sập nếu AI trả sai định dạng.

#### Bước 2.2: Gắn Rule Engine sau khi AI trích xuất
* **Làm gì:** Sau khi nhận JSON hợp lệ từ AI, chạy `evaluateExtraction()`. Nếu có cờ lỗi (`LINE_ITEMS_MISMATCH`, `LOW_CONFIDENCE`, `MISSING_DATE`) → gắn trạng thái `needs_review` và lưu lý do; nếu lỗi kỹ thuật sau khi hết retry → chuyển `failed` và cho phép bấm **Chạy lại (Re-run)**.
* **Tác dụng gì:** Biến AI thành công cụ có kiểm soát — hệ thống tự biết khi nào cần con người can thiệp.

#### Bước 2.3: Xây màn hình Review chia đôi (Split-view UI)
* **Làm gì:** Tạo trang `/documents/[id]`:
  * **Bên trái:** Hiển thị ảnh/PDF hóa đơn gốc (có zoom cơ bản).
  * **Bên phải:** Form điền sẵn dữ liệu AI trích xuất, highlight cảnh báo ở những trường bị lệch tổng tiền hoặc thiếu dữ liệu.
* **Tác dụng gì:** Tối ưu trải nghiệm duyệt thủ công — đây là điểm nhấn trực quan nhất khi bạn demo cho nhà tuyển dụng.

#### Bước 2.4: Luồng Duyệt / Từ chối & Ghi Audit Log (`POST /api/documents/[id]/approve`)
* **Làm gì:** Khi người dùng sửa form và bấm **Duyệt**, dùng **Database Transaction** để làm đồng thời 3 việc:
  1. Cập nhật `documents.status = 'approved'`.
  2. Lưu bản chốt vào bảng `invoices`.
  3. So sánh bản AI trích xuất với bản người dùng sửa để ghi `diff_json` vào `audit_logs`.
* **Tác dụng gì:** Đảm bảo tính toàn vẹn dữ liệu (không bao giờ có chuyện đã duyệt nhưng quên ghi log) và tạo dữ liệu để đo xem AI hay sai ở trường nào.

---

### Tuần 3: Hoàn thiện, Đo lường & Đóng gói cho CV (Ngày 15–21)

#### Bước 3.1: Xuất dữ liệu & Thống kê nhỏ
* **Làm gì:** Thêm nút **Export CSV** cho các hóa đơn đã duyệt và một thẻ thống kê nhỏ (Tổng số hóa đơn, Tỷ lệ cần duyệt tay, Tỷ lệ trường bị sửa từ `audit_logs`).
* **Tác dụng gì:** Biến dự án từ "demo kỹ thuật" thành sản phẩm có giá trị vận hành thật, có số liệu cụ thể để kể khi phỏng vấn.

#### Bước 3.2: Viết test cho các luồng cốt lõi
* **Làm gì:** Dùng Vitest viết 5–8 unit test cho: hàm kiểm tra lệch tổng tiền, validation Zod, và logic tạo `diff_json`.
* **Tác dụng gì:** Chứng minh tư duy kỹ sư phần mềm chuyên nghiệp, không chỉ code cho chạy.

#### Bước 3.3: Seed data, Deploy & Viết README chuẩn
* **Làm gì:**
  * Viết script `seed` tạo sẵn 10 hóa đơn mẫu (đủ các trạng thái) để người xem mở lên là thấy dữ liệu ngay.
  * Deploy lên Vercel / Railway (hoặc quay video demo 60–90 giây rõ nét).
  * Viết `README.md` gồm: Sơ đồ luồng xử lý, Kiến trúc DB, Cách chạy local, và 3 bài toán kỹ thuật bạn đã giải quyết (Deduplication, Structured Output + Retry, Transaction + Audit Log).
* **Tác dụng gì:** Giúp HR và Tech Lead hiểu giá trị dự án của bạn trong vòng 1–2 phút.

---

## 4. Hướng mở rộng sau khi xong MVP (Tùy chọn)
* **Queue thật (Redis + BullMQ):** Tách việc gọi AI ra worker chạy nền khi lượng file lớn.
* **Object Storage (Cloudflare R2 / AWS S3):** Thay thư mục `./uploads` local bằng lưu trữ đám mây có Signed URL.
* **Python Worker (FastAPI):** Thêm OCR chuyên sâu cho hóa đơn scan chất lượng thấp hoặc bảng nhiều trang.

---

## 5. Checklist tự kiểm tra trước khi đưa vào CV
- [ ] Upload cùng 1 file 2 lần không tạo bản ghi trùng.
- [ ] Hóa đơn lệch tổng tiền tự động bị gắn cờ `needs_review`.
- [ ] Màn hình split-view cho phép sửa và lưu `audit_logs` chính xác.
- [ ] Không commit file `.env` hay API key lên GitHub.
- [ ] Có live demo hoặc video 90s kèm `README.md` rõ ràng.