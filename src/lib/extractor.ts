import { invoiceExtractionSchema, type InvoiceExtraction } from "./invoice-schema";

export type ExtractInvoiceInput = {
  storageKey: string;
  fileName: string;
};

// Các mẫu mock cố định, mỗi mẫu nhắm vào một nhánh của rule engine:
// 0: hợp lệ, 1: lệch tổng dòng hàng, 2: độ tin cậy thấp + thiếu ngày.
const MOCK_SAMPLES: InvoiceExtraction[] = [
  {
    vendorName: "Công ty TNHH Bánh Mì Sài Gòn",
    invoiceNumber: "HD-2026-001",
    issuedDate: "2026-12-20",
    currency: "VND",
    totalCents: 620000,
    confidence: 0.95,
    lineItems: [
      { description: "Bánh mì thịt", quantity: 20, unitPriceCents: 15000, amountCents: 300000 },
      { description: "Cà phê sữa", quantity: 16, unitPriceCents: 20000, amountCents: 320000 },
    ],
  },
  {
    vendorName: "Cửa hàng Văn phòng phẩm Minh Châu",
    invoiceNumber: "HD-2026-002",
    issuedDate: "2026-12-21",
    currency: "VND",
    totalCents: 650000,
    confidence: 0.92,
    lineItems: [
      { description: "Giấy A4", quantity: 5, unitPriceCents: 70000, amountCents: 350000 },
      { description: "Bút bi", quantity: 10, unitPriceCents: 6000, amountCents: 60000 },
    ],
  },
  {
    vendorName: "Tiệm Tạp hóa Cô Ba",
    invoiceNumber: "HD-2026-003",
    issuedDate: null,
    currency: "VND",
    totalCents: 180000,
    confidence: 0.55,
    lineItems: [
      { description: "Nước suối", quantity: 12, unitPriceCents: 10000, amountCents: 120000 },
      { description: "Khăn giấy", quantity: 4, unitPriceCents: 15000, amountCents: 60000 },
    ],
  },
];

export function isMockAiEnabled() {
  return process.env.MOCK_AI === "true";
}

// Chọn mẫu ổn định theo storageKey để upload lại cùng file cho cùng kết quả mock.
function pickMockSample(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return MOCK_SAMPLES[hash % MOCK_SAMPLES.length];
}

// Tầng trích xuất duy nhất: API chỉ gọi hàm này, không tự gọi AI.
// Khi MOCK_AI=true trả dữ liệu giả lập; nhà cung cấp AI thật sẽ được nối ở bước sau.
export async function extractInvoice(input: ExtractInvoiceInput): Promise<InvoiceExtraction> {
  if (!isMockAiEnabled()) {
    throw new Error("MOCK_AI đang tắt và chưa cấu hình nhà cung cấp AI thật.");
  }

  const raw = pickMockSample(input.storageKey);

  // Mọi dữ liệu trích xuất phải qua schema chung trước khi được lưu hoặc hiển thị.
  return invoiceExtractionSchema.parse(raw);
}
