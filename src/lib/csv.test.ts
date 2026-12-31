import { describe, expect, it } from "vitest";
import {
  APPROVED_INVOICE_CSV_HEADERS,
  buildApprovedInvoicesCsv,
  escapeCsvCell,
  type ApprovedInvoiceCsvRow,
} from "./csv";

describe("escapeCsvCell", () => {
  it("trả về rỗng cho null/undefined, giữ chuỗi thường nguyên vẹn", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell("Bia 333")).toBe("Bia 333");
    expect(escapeCsvCell(1532000)).toBe("1532000");
  });

  it("bọc ngoặc kép khi có dấu phẩy, ngoặc kép hoặc xuống dòng", () => {
    expect(escapeCsvCell("Công ty A, B")).toBe('"Công ty A, B"');
    expect(escapeCsvCell('Tên "đặc biệt"')).toBe('"Tên ""đặc biệt"""');
    expect(escapeCsvCell("dòng 1\ndòng 2")).toBe('"dòng 1\ndòng 2"');
  });

  it("chặn CSV formula injection bằng dấu nháy đơn", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("=HYPERLINK(\"http://x\")")).toBe('"\'=HYPERLINK(""http://x"")"');
  });
});

describe("buildApprovedInvoicesCsv", () => {
  it("chỉ có header khi chưa có hóa đơn nào", () => {
    expect(buildApprovedInvoicesCsv([])).toBe(`${APPROVED_INVOICE_CSV_HEADERS.join(",")}\r\n`);
  });

  it("xuất đúng cột, kết thúc CRLF và nối changedFields", () => {
    const row: ApprovedInvoiceCsvRow = {
      fileName: "hoa-don, thang 12.png",
      vendorName: "Công ty TNHH Minh Anh",
      invoiceNumber: "MA-2026-001",
      issuedDate: "2026-12-01",
      currency: "VND",
      totalCents: BigInt(410000),
      lineItemCount: 2,
      approvedAt: "2026-12-02T03:04:05.000Z",
      changedFields: ["vendorName", "totalCents"],
    };

    const csv = buildApprovedInvoicesCsv([row]);
    const lines = csv.split("\r\n");

    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(APPROVED_INVOICE_CSV_HEADERS.join(","));
    expect(lines[1]).toBe(
      [
        '"hoa-don, thang 12.png"',
        "Công ty TNHH Minh Anh",
        "MA-2026-001",
        "2026-12-01",
        "VND",
        "410000",
        "2",
        "2026-12-02T03:04:05.000Z",
        "vendorName; totalCents",
      ].join(","),
    );
    expect(lines[2]).toBe("");
  });
});
