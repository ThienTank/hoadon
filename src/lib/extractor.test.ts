import { afterEach, describe, expect, it, vi } from "vitest";
import { extractInvoice, isMockAiEnabled } from "./extractor";
import { evaluateExtraction, invoiceExtractionSchema } from "./invoice-schema";

afterEach(() => {
  vi.unstubAllEnvs();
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

  it("ném lỗi rõ ràng khi MOCK_AI không bật (chưa có AI thật)", async () => {
    vi.stubEnv("MOCK_AI", "false");

    await expect(
      extractInvoice({ storageKey: "documents/x.pdf", fileName: "x.pdf" }),
    ).rejects.toThrow("MOCK_AI đang tắt và chưa cấu hình nhà cung cấp AI thật.");
  });
});
