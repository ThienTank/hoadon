// Sinh CSV cho danh sách hóa đơn đã duyệt.
// Hàm thuần, không phụ thuộc DB để unit test dễ dàng.

export const UTF8_BOM = "\uFEFF";

export const APPROVED_INVOICE_CSV_HEADERS = [
  "Tên file",
  "Nhà cung cấp",
  "Số hóa đơn",
  "Ngày phát hành",
  "Tiền tệ",
  "Tổng tiền",
  "Số dòng hàng",
  "Ngày duyệt",
  "Trường người dùng sửa",
] as const;

export type ApprovedInvoiceCsvRow = {
  fileName: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  issuedDate: string | null;
  currency: string;
  totalCents: number | bigint;
  lineItemCount: number;
  approvedAt: string | null;
  changedFields: string[];
};

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

// Escape 1 ô CSV theo RFC 4180 và chặn CSV formula injection
// (ô bắt đầu bằng =, +, -, @, tab, CR sẽ được thêm dấu nháy đơn ở đầu).
export function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);

  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildApprovedInvoicesCsv(rows: readonly ApprovedInvoiceCsvRow[]): string {
  const lines: string[] = [
    APPROVED_INVOICE_CSV_HEADERS.map((header) => escapeCsvCell(header)).join(","),
  ];

  for (const row of rows) {
    lines.push(
      [
        row.fileName,
        row.vendorName,
        row.invoiceNumber,
        row.issuedDate,
        row.currency,
        row.totalCents,
        row.lineItemCount,
        row.approvedAt,
        row.changedFields.join("; "),
      ]
        .map((cell) => escapeCsvCell(cell))
        .join(","),
    );
  }

  // Kết thúc mỗi dòng bằng CRLF để Excel và các công cụ CSV mở đúng.
  return `${lines.join("\r\n")}\r\n`;
}
