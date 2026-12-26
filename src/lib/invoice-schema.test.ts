import { describe, expect, it } from "vitest";
import { invoiceExtractionSchema } from "./invoice-schema";

const validExtraction = {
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

describe("invoiceExtractionSchema (Zod)", () => {
  it("chấp nhận dữ liệu hợp lệ và điền mặc định currency = VND khi thiếu", () => {
    const { currency: _currency, ...withoutCurrency } = validExtraction;
    void _currency;

    const parsed = invoiceExtractionSchema.parse(withoutCurrency);

    expect(parsed.currency).toBe("VND");
    expect(parsed.totalCents).toBe(620000);
    expect(parsed.lineItems).toHaveLength(2);
  });

  it("chấp nhận các trường nullable là null", () => {
    const parsed = invoiceExtractionSchema.parse({
      ...validExtraction,
      vendorName: null,
      invoiceNumber: null,
      issuedDate: null,
    });

    expect(parsed.vendorName).toBeNull();
    expect(parsed.invoiceNumber).toBeNull();
    expect(parsed.issuedDate).toBeNull();
  });

  it("từ chối số lượng dòng hàng <= 0", () => {
    const result = invoiceExtractionSchema.safeParse({
      ...validExtraction,
      lineItems: [{ description: "Hàng lỗi", quantity: 0, unitPriceCents: 1000, amountCents: 0 }],
    });

    expect(result.success).toBe(false);
  });

  it("từ chối totalCents âm hoặc không phải số nguyên", () => {
    expect(
      invoiceExtractionSchema.safeParse({ ...validExtraction, totalCents: -1 }).success,
    ).toBe(false);
    expect(
      invoiceExtractionSchema.safeParse({ ...validExtraction, totalCents: 1000.5 }).success,
    ).toBe(false);
  });

  it("từ chối ngày sai định dạng, confidence ngoài [0,1] và currency không đủ 3 ký tự", () => {
    expect(
      invoiceExtractionSchema.safeParse({ ...validExtraction, issuedDate: "20/12/2026" }).success,
    ).toBe(false);
    expect(
      invoiceExtractionSchema.safeParse({ ...validExtraction, confidence: 1.2 }).success,
    ).toBe(false);
    expect(
      invoiceExtractionSchema.safeParse({ ...validExtraction, currency: "VN" }).success,
    ).toBe(false);
  });

  it("từ chối mô tả dòng hàng rỗng", () => {
    const result = invoiceExtractionSchema.safeParse({
      ...validExtraction,
      lineItems: [{ description: "", quantity: 1, unitPriceCents: 1000, amountCents: 1000 }],
    });

    expect(result.success).toBe(false);
  });
});
