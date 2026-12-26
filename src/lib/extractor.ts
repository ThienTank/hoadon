import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { invoiceExtractionSchema, type InvoiceExtraction } from "./invoice-schema";

export type LoadedDocumentFile = {
  bytes: Uint8Array;
  mimeType: string;
};

export type ExtractInvoiceInput = {
  storageKey: string;
  fileName: string;
  mimeType?: string;
  // Callback đọc bytes từ storage; chỉ được gọi khi dùng AI thật (không gọi ở chế độ mock).
  loadFile?: (storageKey: string) => Promise<LoadedDocumentFile>;
};

const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
const DEFAULT_GEMINI_FALLBACK_MODELS = ["gemini-flash-lite-latest"];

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

const INVOICE_EXTRACTION_PROMPT = `Bạn là hệ thống trích xuất dữ liệu hóa đơn/chứng từ từ tệp đính kèm.
Chỉ trả về JSON đúng theo schema, không thêm giải thích.

Quy tắc bắt buộc:
1. Chỉ trích xuất thông tin có trong tài liệu; tuyệt đối không bịa. Nếu không thấy hoặc không đọc rõ thì trả null cho vendorName, invoiceNumber, issuedDate.
2. issuedDate theo định dạng YYYY-MM-DD; nếu không rõ ngày thì trả null.
3. currency là mã ISO 4217 gồm 3 ký tự viết hoa (ví dụ VND, USD); mặc định VND nếu không thấy.
4. totalCents, unitPriceCents, amountCents là số nguyên không âm, không dấu phân cách. Với VND: ghi số tiền đồng nguyên (ví dụ 620.000 ₫ → 620000), KHÔNG nhân 100. Với ngoại tệ khác: dùng đơn vị nhỏ nhất (cents).
5. lineItems liệt kê từng dòng hàng với description, quantity (> 0), unitPriceCents, amountCents; nếu tài liệu không có dòng hàng chi tiết thì trả [].
6. confidence là số từ 0 đến 1 phản ánh độ chắc chắn của việc đọc tài liệu (thấp nếu ảnh mờ hoặc không đọc rõ).
7. Không tự cộng/sửa số tiền; nếu tổng tiền trên tài liệu lệch tổng dòng hàng thì giữ đúng số trên tài liệu để rule engine cảnh báo.`;

const GEMINI_INVOICE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    vendorName: {
      type: Type.STRING,
      nullable: true,
      description: "Tên người bán/công ty phát hành hóa đơn, hoặc null nếu không đọc được.",
    },
    invoiceNumber: {
      type: Type.STRING,
      nullable: true,
      description: "Số hóa đơn, hoặc null nếu không có.",
    },
    issuedDate: {
      type: Type.STRING,
      nullable: true,
      format: "date",
      description: "Ngày phát hành theo định dạng YYYY-MM-DD, hoặc null nếu không có.",
    },
    currency: {
      type: Type.STRING,
      description: "Mã tiền tệ ISO 4217 3 ký tự viết hoa, ví dụ VND.",
    },
    totalCents: {
      type: Type.INTEGER,
      minimum: 0,
      description: "Tổng tiền trên hóa đơn, số nguyên không âm (VND: đơn vị đồng).",
    },
    confidence: {
      type: Type.NUMBER,
      minimum: 0,
      maximum: 1,
      description: "Độ tin cậy trích xuất từ 0 đến 1.",
    },
    lineItems: {
      type: Type.ARRAY,
      description: "Danh sách dòng hàng chi tiết; rỗng nếu tài liệu không có.",
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING, description: "Tên/mô tả hàng hóa dịch vụ." },
          quantity: { type: Type.NUMBER, description: "Số lượng, lớn hơn 0." },
          unitPriceCents: {
            type: Type.INTEGER,
            minimum: 0,
            description: "Đơn giá, số nguyên không âm (VND: đơn vị đồng).",
          },
          amountCents: {
            type: Type.INTEGER,
            minimum: 0,
            description: "Thành tiền, số nguyên không âm (VND: đơn vị đồng).",
          },
        },
        required: ["description", "quantity", "unitPriceCents", "amountCents"],
        propertyOrdering: ["description", "quantity", "unitPriceCents", "amountCents"],
      },
    },
  },
  required: [
    "vendorName",
    "invoiceNumber",
    "issuedDate",
    "currency",
    "totalCents",
    "confidence",
    "lineItems",
  ],
  propertyOrdering: [
    "vendorName",
    "invoiceNumber",
    "issuedDate",
    "currency",
    "totalCents",
    "confidence",
    "lineItems",
  ],
};

export function isMockAiEnabled() {
  return process.env.MOCK_AI === "true";
}

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiModel() {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

// Danh sách model theo thứ tự thử: model chính rồi các model dự phòng khi model chính quá tải.
export function getGeminiModels() {
  const primary = getGeminiModel();
  const rawFallback = process.env.GEMINI_FALLBACK_MODELS?.trim();
  const fallbacks = (
    rawFallback ? rawFallback.split(",").map((model) => model.trim()) : DEFAULT_GEMINI_FALLBACK_MODELS
  ).filter((model) => model.length > 0 && model !== primary);

  return [primary, ...new Set(fallbacks)];
}

// Chọn mẫu ổn định theo storageKey để upload lại cùng file cho cùng kết quả mock.
function pickMockSample(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return MOCK_SAMPLES[hash % MOCK_SAMPLES.length];
}

// Chuyển lỗi kỹ thuật của Gemini thành thông báo ngắn, dễ hiểu để lưu/ hiển thị trên UI.
export function toFriendlyGeminiError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "Lỗi không xác định");

  if (message.includes("free tier is not available")) {
    return "Gemini API từ chối: project của API key chưa bật billing nên không dùng được free tier. Hãy bật billing cho project hoặc dùng API key ở project khác.";
  }
  if (message.includes("API_KEY_INVALID") || message.includes("API key not valid")) {
    return "GEMINI_API_KEY không hợp lệ.";
  }
  if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
    return "Gemini API đã hết hạn mức (quota). Thử lại sau ít phút.";
  }
  if (message.includes("UNAVAILABLE") || message.includes("503") || message.includes("high demand")) {
    return "Model Gemini đang quá tải tạm thời (503). Hãy thử lại sau ít phút hoặc đổi model trong GEMINI_MODEL.";
  }
  if (message.includes("NOT_FOUND") || message.includes("404") || message.includes("no longer available")) {
    return "Model Gemini không khả dụng với API key này. Hãy đổi GEMINI_MODEL (ví dụ gemini-3.1-flash-lite).";
  }
  if (message.includes("PERMISSION_DENIED") || message.includes("403")) {
    return "Gemini API từ chối quyền truy cập. Kiểm tra billing và quyền của API key.";
  }
  if (
    message.toLowerCase().includes("timeout") ||
    message.includes("ETIMEDOUT") ||
    message.includes("aborted")
  ) {
    return "Gọi Gemini API quá thời gian chờ.";
  }

  return message.length > 500 ? `${message.slice(0, 500)}…` : message;
}

// Lỗi tạm thời/không khả dụng của một model → thử model kế tiếp trong danh sách dự phòng.
function isRetryableGeminiError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    message.includes("UNAVAILABLE") ||
    message.includes("503") ||
    message.includes("high demand") ||
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("429") ||
    message.includes("NOT_FOUND") ||
    message.includes("404") ||
    message.includes("no longer available") ||
    message.toLowerCase().includes("timeout") ||
    message.includes("ETIMEDOUT") ||
    message.includes("aborted") ||
    message.includes("ECONNRESET")
  );
}

async function extractWithGemini(input: ExtractInvoiceInput): Promise<InvoiceExtraction> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Chưa cấu hình GEMINI_API_KEY.");
  }
  if (!input.loadFile) {
    throw new Error("Thiếu hàm đọc file để gửi cho Gemini.");
  }

  const file = await input.loadFile(input.storageKey);
  const mimeType = file.mimeType || input.mimeType || "application/octet-stream";
  const base64Data = Buffer.from(file.bytes).toString("base64");

  const ai = new GoogleGenAI({
    apiKey,
    // Không log key; timeout để route không treo vô hạn khi Gemini chậm.
    httpOptions: { timeout: 60_000 },
  });

  let response;
  let lastError: unknown;
  for (const model of getGeminiModels()) {
    try {
      response = await ai.models.generateContent({
        model,
        contents: [
          { inlineData: { mimeType, data: base64Data } },
          { text: INVOICE_EXTRACTION_PROMPT },
        ],
        config: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: GEMINI_INVOICE_SCHEMA,
        },
      });
      break;
    } catch (error) {
      lastError = error;
      if (!isRetryableGeminiError(error)) {
        throw new Error(toFriendlyGeminiError(error), { cause: error });
      }
    }
  }
  if (!response) {
    throw new Error(toFriendlyGeminiError(lastError), { cause: lastError });
  }

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini không trả về nội dung trích xuất.");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Gemini trả về JSON không hợp lệ.");
  }

  // Mọi dữ liệu trích xuất phải qua schema chung trước khi được lưu hoặc hiển thị.
  return invoiceExtractionSchema.parse(raw);
}

// Tầng trích xuất duy nhất: API chỉ gọi hàm này, không tự gọi AI.
// MOCK_AI=true → dữ liệu giả lập; ngược lại dùng Gemini khi có GEMINI_API_KEY.
export async function extractInvoice(input: ExtractInvoiceInput): Promise<InvoiceExtraction> {
  if (isMockAiEnabled()) {
    const raw = pickMockSample(input.storageKey);
    return invoiceExtractionSchema.parse(raw);
  }

  if (isGeminiConfigured()) {
    return extractWithGemini(input);
  }

  throw new Error(
    "Chưa cấu hình nhà cung cấp AI: đặt GEMINI_API_KEY hoặc bật MOCK_AI=true.",
  );
}
