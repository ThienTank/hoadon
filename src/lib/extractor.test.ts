import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractInvoice,
  getGeminiModel,
  getGeminiModels,
  isGeminiConfigured,
  isMockAiEnabled,
} from "./extractor";
import { evaluateExtraction, invoiceExtractionSchema, type InvoiceExtraction } from "./invoice-schema";

const mocks = vi.hoisted(() => {
  const generateContent = vi.fn();
  const GoogleGenAI = vi.fn(function () {
    return { models: { generateContent } };
  });
  return { generateContent, GoogleGenAI };
});

vi.mock("@google/genai", () => ({
  GoogleGenAI: mocks.GoogleGenAI,
  Type: {
    STRING: "STRING",
    NUMBER: "NUMBER",
    INTEGER: "INTEGER",
    BOOLEAN: "BOOLEAN",
    ARRAY: "ARRAY",
    OBJECT: "OBJECT",
  },
}));

const geminiExtraction: InvoiceExtraction = {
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
};

const sampleBytes = new Uint8Array([1, 2, 3, 4]);

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.generateContent.mockReset();
  mocks.GoogleGenAI.mockClear();
});

describe("extractor (mock)", () => {
  it("isMockAiEnabled phản ánh đúng biến môi trường MOCK_AI", () => {
    vi.stubEnv("MOCK_AI", "true");
    expect(isMockAiEnabled()).toBe(true);

    vi.stubEnv("MOCK_AI", "false");
    expect(isMockAiEnabled()).toBe(false);
  });

  it("MOCK_AI=true: trả dữ liệu hợp lệ theo schema, ổn định theo storageKey", async () => {
    vi.stubEnv("MOCK_AI", "true");
    const input = { storageKey: "documents/seed-2.pdf", fileName: "a.pdf" };

    const first = await extractInvoice(input);
    const second = await extractInvoice(input);

    expect(first).toEqual(second);
    expect(() => invoiceExtractionSchema.parse(first)).not.toThrow();
  });

  it("MOCK_AI=true: các seed khác nhau bao phủ đủ 3 nhánh của rule engine", async () => {
    vi.stubEnv("MOCK_AI", "true");

    const flagSets = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const extraction = await extractInvoice({
        storageKey: `documents/seed-${i}.pdf`,
        fileName: "a.pdf",
      });
      flagSets.add(JSON.stringify(evaluateExtraction(extraction)));
    }

    expect(flagSets).toEqual(
      new Set([
        "[]",
        JSON.stringify(["LINE_ITEMS_MISMATCH"]),
        JSON.stringify(["LOW_CONFIDENCE", "MISSING_DATE"]),
      ]),
    );
  });

  it("MOCK_AI=true: không đọc file từ storage", async () => {
    vi.stubEnv("MOCK_AI", "true");
    const loadFile = vi.fn();

    await extractInvoice({ storageKey: "documents/a.pdf", fileName: "a.pdf", loadFile });

    expect(loadFile).not.toHaveBeenCalled();
  });

  it("báo lỗi rõ ràng khi MOCK_AI tắt và chưa có GEMINI_API_KEY", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "");

    expect(isGeminiConfigured()).toBe(false);
    await expect(
      extractInvoice({ storageKey: "documents/x.pdf", fileName: "x.pdf" }),
    ).rejects.toThrow("Chưa cấu hình nhà cung cấp AI: đặt GEMINI_API_KEY hoặc bật MOCK_AI=true.");
  });
});

describe("extractor (Gemini)", () => {
  it("isGeminiConfigured và getGeminiModel đọc đúng biến môi trường", () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    expect(isGeminiConfigured()).toBe(true);

    vi.stubEnv("GEMINI_MODEL", "");
    expect(getGeminiModel()).toBe("gemini-3.1-flash-lite");
    expect(getGeminiModels()).toEqual(["gemini-3.1-flash-lite", "gemini-flash-lite-latest"]);

    vi.stubEnv("GEMINI_MODEL", "gemini-test-model");
    expect(getGeminiModel()).toBe("gemini-test-model");
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "fallback-a, fallback-b, fallback-a, gemini-test-model");
    expect(getGeminiModels()).toEqual(["gemini-test-model", "fallback-a", "fallback-b"]);
  });

  it("MOCK_AI=false + có key: đọc bytes từ storage, gọi Gemini với schema và trả dữ liệu đã validate", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_MODEL", "gemini-test-model");
    mocks.generateContent.mockResolvedValue({ text: JSON.stringify(geminiExtraction) });
    const loadFile = vi.fn().mockResolvedValue({ bytes: sampleBytes, mimeType: "image/png" });

    const result = await extractInvoice({
      storageKey: "documents/invoice.png",
      fileName: "invoice.png",
      mimeType: "image/png",
      loadFile,
    });

    expect(result).toEqual(geminiExtraction);
    expect(loadFile).toHaveBeenCalledWith("documents/invoice.png");
    expect(mocks.GoogleGenAI).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "test-key" }),
    );

    const request = mocks.generateContent.mock.calls[0]?.[0] as {
      model: string;
      contents: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }>;
      config: { responseMimeType: string; responseSchema?: unknown; temperature?: number };
    };
    expect(request.model).toBe("gemini-test-model");
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseSchema).toBeDefined();
    expect(request.contents).toHaveLength(2);
    expect(request.contents[0]?.inlineData).toEqual({
      mimeType: "image/png",
      data: Buffer.from(sampleBytes).toString("base64"),
    });
    expect(request.contents[1]?.text).toContain("Không tự cộng/sửa số tiền");
  });

  it("báo lỗi khi thiếu hàm đọc file", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");

    await expect(
      extractInvoice({ storageKey: "documents/x.pdf", fileName: "x.pdf" }),
    ).rejects.toThrow("Thiếu hàm đọc file để gửi cho Gemini.");
    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it("báo lỗi khi Gemini không trả nội dung hoặc trả JSON không hợp lệ", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const loadFile = vi.fn().mockResolvedValue({ bytes: sampleBytes, mimeType: "application/pdf" });
    const input = { storageKey: "documents/x.pdf", fileName: "x.pdf", mimeType: "application/pdf", loadFile };

    mocks.generateContent.mockResolvedValueOnce({ text: "   " });
    await expect(extractInvoice(input)).rejects.toThrow("Gemini không trả về nội dung trích xuất.");

    mocks.generateContent.mockResolvedValueOnce({ text: "not-json" });
    await expect(extractInvoice(input)).rejects.toThrow("Gemini trả về JSON không hợp lệ.");
  });

  it("tự chuyển sang model dự phòng khi model chính quá tải (503)", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_MODEL", "primary-model");
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "fallback-a,fallback-b");
    mocks.generateContent
      .mockRejectedValueOnce(
        new Error(
          '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}',
        ),
      )
      .mockResolvedValueOnce({ text: JSON.stringify(geminiExtraction) });
    const loadFile = vi.fn().mockResolvedValue({ bytes: sampleBytes, mimeType: "image/png" });

    const result = await extractInvoice({
      storageKey: "documents/x.png",
      fileName: "x.png",
      loadFile,
    });

    expect(result).toEqual(geminiExtraction);
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
    expect(mocks.generateContent.mock.calls[0]?.[0]).toMatchObject({ model: "primary-model" });
    expect(mocks.generateContent.mock.calls[1]?.[0]).toMatchObject({ model: "fallback-a" });
  });

  it("báo lỗi quá tải dễ hiểu khi tất cả model đều 503", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_MODEL", "primary-model");
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "fallback-a");
    mocks.generateContent.mockRejectedValue(
      new Error(
        '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}',
      ),
    );
    const loadFile = vi.fn().mockResolvedValue({ bytes: sampleBytes, mimeType: "image/png" });

    await expect(
      extractInvoice({ storageKey: "documents/x.png", fileName: "x.png", loadFile }),
    ).rejects.toThrow("Model Gemini đang quá tải tạm thời (503).");
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });

  it("chuyển lỗi billing/permission của Gemini thành thông báo dễ hiểu", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockRejectedValue(
      new Error(
        '{"error":{"code":403,"message":"The Gemini API free tier is not available for this project.","status":"PERMISSION_DENIED"}}',
      ),
    );
    const loadFile = vi.fn().mockResolvedValue({ bytes: sampleBytes, mimeType: "image/png" });

    await expect(
      extractInvoice({ storageKey: "documents/x.png", fileName: "x.png", loadFile }),
    ).rejects.toThrow(
      "Gemini API từ chối: project của API key chưa bật billing nên không dùng được free tier.",
    );
  });

  it("báo lỗi Zod khi Gemini trả JSON sai schema", async () => {
    vi.stubEnv("MOCK_AI", "false");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue({
      text: JSON.stringify({ ...geminiExtraction, totalCents: -5 }),
    });
    const loadFile = vi.fn().mockResolvedValue({ bytes: sampleBytes, mimeType: "image/png" });

    await expect(
      extractInvoice({ storageKey: "documents/x.png", fileName: "x.png", loadFile }),
    ).rejects.toThrow();
  });
});
