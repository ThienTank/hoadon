import { describe, expect, it } from "vitest";
import { diffExtraction } from "./invoice-diff";
import type { InvoiceExtraction } from "./invoice-schema";

const before: InvoiceExtraction = {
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
};

describe("diffExtraction", () => {
  it("trả về rỗng khi không có trường nào thay đổi", () => {
    expect(diffExtraction(before, { ...before })).toEqual({
      changedFields: [],
      changes: {},
    });
  });

  it("ghi nhận đúng from/to cho các trường nguyên thuỷ bị sửa", () => {
    const after: InvoiceExtraction = {
      ...before,
      vendorName: "Công ty Test Đã Sửa",
      totalCents: 410000,
    };

    const diff = diffExtraction(before, after);

    expect(diff.changedFields.sort()).toEqual(["totalCents", "vendorName"]);
    expect(diff.changes.vendorName).toEqual({
      from: "Cửa hàng Văn phòng phẩm Minh Châu",
      to: "Công ty Test Đã Sửa",
    });
    expect(diff.changes.totalCents).toEqual({ from: 650000, to: 410000 });
  });

  it("ghi nhận thay đổi ngày và lineItems (so sánh cả mảng)", () => {
    const after: InvoiceExtraction = {
      ...before,
      issuedDate: null,
      lineItems: [
        ...before.lineItems,
        { description: "Kẹp giấy", quantity: 2, unitPriceCents: 5000, amountCents: 10000 },
      ],
    };

    const diff = diffExtraction(before, after);

    expect(diff.changedFields.sort()).toEqual(["issuedDate", "lineItems"]);
    expect(diff.changes.issuedDate).toEqual({ from: "2026-12-21", to: null });
    expect(diff.changes.lineItems.to).toHaveLength(3);
  });
});
