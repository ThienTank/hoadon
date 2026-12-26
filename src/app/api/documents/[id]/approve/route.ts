import { DocumentStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { diffExtraction } from "@/lib/invoice-diff";
import { evaluateExtraction, invoiceExtractionSchema } from "@/lib/invoice-schema";

export const runtime = "nodejs";

const MVP_WORKSPACE_ID = "mvp-workspace";

const approveBodySchema = z.object({
  extraction: invoiceExtractionSchema,
});

class ApprovalConflictError extends Error {}

// POST /api/documents/[id]/approve
// Body: { extraction: InvoiceExtraction } (dữ liệu người dùng đã sửa/duyệt).
// Transaction: cập nhật status → tạo Invoice → ghi AuditLog kèm diff.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Body JSON không hợp lệ." }, { status: 400 });
  }

  const parsedBody = approveBodySchema.safeParse(body);
  if (!parsedBody.success) {
    return Response.json(
      {
        message: "Dữ liệu hóa đơn không hợp lệ.",
        issues: parsedBody.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  const approved = parsedBody.data.extraction;

  const document = await db.document.findFirst({
    where: { id, workspaceId: MVP_WORKSPACE_ID },
    select: { id: true, status: true },
  });

  if (!document) {
    return Response.json({ message: "Không tìm thấy document." }, { status: 404 });
  }

  if (document.status !== DocumentStatus.needs_review) {
    return Response.json(
      { message: "Chỉ có thể duyệt document đang ở trạng thái needs_review." },
      { status: 409 },
    );
  }

  const latestExtraction = await db.extraction.findFirst({
    where: { documentId: document.id },
    orderBy: { attempt: "desc" },
    select: { id: true, rawJson: true },
  });

  if (!latestExtraction) {
    return Response.json(
      { message: "Document chưa có dữ liệu trích xuất để duyệt." },
      { status: 409 },
    );
  }

  const parsedLatest = invoiceExtractionSchema.safeParse(latestExtraction.rawJson);
  if (!parsedLatest.success) {
    return Response.json(
      { message: "Dữ liệu trích xuất gốc không hợp lệ, hãy chạy lại trích xuất." },
      { status: 409 },
    );
  }

  const before = parsedLatest.data;
  const diff = diffExtraction(before, approved);
  const flagsBefore = evaluateExtraction(before);
  const flagsAfter = evaluateExtraction(approved);
  const issuedDate = approved.issuedDate
    ? new Date(`${approved.issuedDate}T00:00:00.000Z`)
    : null;

  try {
    const result = await db.$transaction(async (tx) => {
      // updateMany có điều kiện status để chống 2 request approve/reject đồng thời.
      const updated = await tx.document.updateMany({
        where: {
          id: document.id,
          workspaceId: MVP_WORKSPACE_ID,
          status: DocumentStatus.needs_review,
        },
        data: { status: DocumentStatus.approved },
      });
      if (updated.count === 0) throw new ApprovalConflictError();

      const invoice = await tx.invoice.create({
        data: {
          documentId: document.id,
          vendorName: approved.vendorName,
          invoiceNumber: approved.invoiceNumber,
          issuedDate,
          currency: approved.currency,
          totalCents: BigInt(approved.totalCents),
          normalizedJson: { ...approved, flags: flagsAfter } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });

      const auditLog = await tx.auditLog.create({
        data: {
          documentId: document.id,
          userId: null,
          action: "approved",
          diffJson: {
            extractionId: latestExtraction.id,
            changedFields: diff.changedFields,
            changes: diff.changes,
            flagsBefore,
            flagsAfter,
          } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });

      return { invoiceId: invoice.id, auditLogId: auditLog.id };
    });

    return Response.json(
      {
        message: "Đã duyệt hóa đơn.",
        documentId: document.id,
        status: DocumentStatus.approved,
        invoiceId: result.invoiceId,
        auditLogId: result.auditLogId,
        changedFields: diff.changedFields,
        flags: flagsAfter,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ApprovalConflictError) {
      return Response.json(
        { message: "Document vừa được xử lý bởi request khác." },
        { status: 409 },
      );
    }
    console.error("approve document failed", error);
    return Response.json({ message: "Không duyệt được hóa đơn." }, { status: 500 });
  }
}
