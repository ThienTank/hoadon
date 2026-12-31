import { db } from "@/lib/db";
import { buildApprovedInvoicesCsv, UTF8_BOM, type ApprovedInvoiceCsvRow } from "@/lib/csv";
import { invoiceExtractionSchema } from "@/lib/invoice-schema";
import { extractChangedFields } from "@/lib/stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MVP_WORKSPACE_ID = "mvp-workspace";

// GET /api/documents/export
// Xuất CSV các hóa đơn đã duyệt (bảng Invoice) kèm AuditLog diff của lần duyệt.
export async function GET() {
  const invoices = await db.invoice.findMany({
    where: { document: { workspaceId: MVP_WORKSPACE_ID } },
    orderBy: { createdAt: "desc" },
    select: {
      vendorName: true,
      invoiceNumber: true,
      issuedDate: true,
      currency: true,
      totalCents: true,
      normalizedJson: true,
      document: {
        select: {
          fileName: true,
          auditLogs: {
            where: { action: "approved" },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true, diffJson: true },
          },
        },
      },
    },
  });

  const rows: ApprovedInvoiceCsvRow[] = invoices.map((invoice) => {
    const parsed = invoiceExtractionSchema.safeParse(invoice.normalizedJson);
    const approvalLog = invoice.document.auditLogs[0];

    return {
      fileName: invoice.document.fileName,
      vendorName: invoice.vendorName,
      invoiceNumber: invoice.invoiceNumber,
      issuedDate: invoice.issuedDate ? invoice.issuedDate.toISOString().slice(0, 10) : null,
      currency: invoice.currency,
      totalCents: invoice.totalCents,
      lineItemCount: parsed.success ? parsed.data.lineItems.length : 0,
      approvedAt: approvalLog ? approvalLog.createdAt.toISOString() : null,
      changedFields: extractChangedFields(approvalLog?.diffJson),
    };
  });

  const today = new Date().toISOString().slice(0, 10);

  return new Response(`${UTF8_BOM}${buildApprovedInvoicesCsv(rows)}`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-${today}.csv"`,
      "Cache-Control": "no-store",
      "X-Total-Count": String(rows.length),
    },
  });
}
