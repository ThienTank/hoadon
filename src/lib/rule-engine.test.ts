import { describe, expect, it } from "vitest";
import { evaluateExtraction, type InvoiceExtraction } from "./invoice-schema";

const validInvoice: InvoiceExtraction = {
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

describe("evaluateExtraction (rule engine)", () => {
  it("không có cờ khi tổng dòng hàng khớp, confidence cao và có ngày", () => {
    expect(evaluateExtraction(validInvoice)).toEqual([]);
  });

  it("LINE_ITEMS_MISMATCH khi tổng dòng hàng lệch tổng tiền", () => {
    expect(evaluateExtraction({ ...validInvoice, totalCents: 650000 })).toEqual([
      "LINE_ITEMS_MISMATCH",
    ]);
  });

  it("LINE_ITEMS_MISMATCH khi không có dòng hàng nhưng tổng tiền > 0", () => {
    expect(evaluateExtraction({ ...validInvoice, lineItems: [] })).toEqual([
      "LINE_ITEMS_MISMATCH",
    ]);
    expect(evaluateExtraction({ ...validInvoice, lineItems: [], totalCents: 0 })).toEqual([]);
  });

  it("LOW_CONFIDENCE khi confidence dưới 0,8; đúng 0,8 thì không cảnh báo", () => {
    expect(evaluateExtraction({ ...validInvoice, confidence: 0.79 })).toEqual([
      "LOW_CONFIDENCE",
    ]);
    expect(evaluateExtraction({ ...validInvoice, confidence: 0.8 })).toEqual([]);
  });

  it("MISSING_DATE khi issuedDate là null", () => {
    expect(evaluateExtraction({ ...validInvoice, issuedDate: null })).toEqual([
      "MISSING_DATE",
    ]);
  });

  it("gộp nhiều cờ cùng lúc theo thứ tự ổn định", () => {
    expect(
      evaluateExtraction({
        ...validInvoice,
        totalCents: 1,
        confidence: 0.5,
        issuedDate: null,
      }),
    ).toEqual(["LINE_ITEMS_MISMATCH", "LOW_CONFIDENCE", "MISSING_DATE"]);
  });
});
