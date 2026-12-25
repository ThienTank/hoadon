import { z } from "zod";

// Đây là "hợp đồng dữ liệu" dùng chung cho AI, API và form review.
// Mọi dữ liệu trích xuất phải đi qua schema này trước khi được lưu hoặc hiển thị.
export const invoiceLineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().positive(),
  unitPriceCents: z.number().int().nonnegative(),
  amountCents: z.number().int().nonnegative(),
});

export const invoiceExtractionSchema = z.object({
  vendorName: z.string().min(1).nullable(),
  invoiceNumber: z.string().min(1).nullable(),
  issuedDate: z.string().date().nullable(),
  currency: z.string().length(3).default("VND"),
  totalCents: z.number().int().nonnegative(),
  confidence: z.number().min(0).max(1),
  lineItems: z.array(invoiceLineItemSchema),
});

export type InvoiceExtraction = z.infer<typeof invoiceExtractionSchema>;

export type ExtractionFlag =
  | "LINE_ITEMS_MISMATCH"
  | "LOW_CONFIDENCE"
  | "MISSING_DATE";

// Rule engine thuần code: không gọi AI và có thể test độc lập.
// Mục tiêu là không để AI tự quyết định hóa đơn đã hợp lệ hay chưa.
export function evaluateExtraction(data: InvoiceExtraction): ExtractionFlag[] {
  const flags: ExtractionFlag[] = [];
  const lineItemsTotal = data.lineItems.reduce(
    (sum, item) => sum + item.amountCents,
    0,
  );

  if (lineItemsTotal !== data.totalCents) flags.push("LINE_ITEMS_MISMATCH");
  if (data.confidence < 0.8) flags.push("LOW_CONFIDENCE");
  if (!data.issuedDate) flags.push("MISSING_DATE");

  return flags;
}
