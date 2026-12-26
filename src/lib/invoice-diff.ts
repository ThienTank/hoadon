import type { InvoiceExtraction } from "./invoice-schema";

export type InvoiceFieldChange = { from: unknown; to: unknown };

export type InvoiceDiff = {
  changedFields: string[];
  changes: Record<string, InvoiceFieldChange>;
};

const COMPARED_FIELDS: Array<keyof InvoiceExtraction> = [
  "vendorName",
  "invoiceNumber",
  "issuedDate",
  "currency",
  "totalCents",
  "confidence",
  "lineItems",
];

// So sánh bản AI trích xuất (rawJson) với bản người dùng đã sửa trước khi duyệt.
// Dùng JSON.stringify để so sánh cả giá trị nguyên thuỷ lẫn mảng lineItems.
export function diffExtraction(
  before: InvoiceExtraction,
  after: InvoiceExtraction,
): InvoiceDiff {
  const changes: Record<string, InvoiceFieldChange> = {};

  for (const field of COMPARED_FIELDS) {
    if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
      changes[field] = { from: before[field], to: after[field] };
    }
  }

  return { changedFields: Object.keys(changes), changes };
}
