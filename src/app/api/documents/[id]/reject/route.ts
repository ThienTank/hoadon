import { DocumentStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { evaluateExtraction, invoiceExtractionSchema } from "@/lib/invoice-schema";

export const runtime = "nodejs";

const MVP_WORKSPACE_ID = "mvp-workspace";

const rejectBodySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

class RejectionConflictError extends Error {}

// POST /api/documents/[id]/reject
// Body (tuỳ chọn): { reason?: string }.
// Transaction: cập nhật status = rejected và ghi AuditLog; không tạo Invoice.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let body: unknown = {};
  const rawText = await request.text();
  if (rawText.trim() !== "") {
    try {
      body = JSON.parse(rawText);
    } catch {
      return Response.json({ message: "Body JSON không hợp lệ." }, { status: 400 });
    }
  }

  const parsedBody = rejectBodySchema.safeParse(body);
  if (!parsedBody.success) {
    return Response.json(
      {
        message: "Dữ liệu từ chối không hợp lệ.",
        issues: parsedBody.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  const reason = parsedBody.data.reason || null;

  const document = await db.document.findFirst({
    where: { id, workspaceId: MVP_WORKSPACE_ID },
    select: { id: true, status: true },
  });

  if (!document) {
    return Response.json({ message: "Không tìm thấy document." }, { status: 404 });
  }

  if (document.status !== DocumentStatus.needs_review) {
    return Response.json(
      { message: "Chỉ có thể từ chối document đang ở trạng thái needs_review." },
      { status: 409 },
    );
  }

  const latestExtraction = await db.extraction.findFirst({
    where: { documentId: document.id },
    orderBy: { attempt: "desc" },
    select: { rawJson: true },
  });
  const parsedLatest = latestExtraction
    ? invoiceExtractionSchema.safeParse(latestExtraction.rawJson)
    : null;
  const flags = parsedLatest?.success ? evaluateExtraction(parsedLatest.data) : [];

  try {
    const result = await db.$transaction(async (tx) => {
      // updateMany có điều kiện status để chống 2 request approve/reject đồng thời.
      const updated = await tx.document.updateMany({
        where: {
          id: document.id,
          workspaceId: MVP_WORKSPACE_ID,
          status: DocumentStatus.needs_review,
        },
        data: { status: DocumentStatus.rejected },
      });
      if (updated.count === 0) throw new RejectionConflictError();

      const auditLog = await tx.auditLog.create({
        data: {
          documentId: document.id,
          userId: null,
          action: "rejected",
          diffJson: { reason, flags } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });

      return { auditLogId: auditLog.id };
    });

    return Response.json(
      {
        message: "Đã từ chối hóa đơn.",
        documentId: document.id,
        status: DocumentStatus.rejected,
        auditLogId: result.auditLogId,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof RejectionConflictError) {
      return Response.json(
        { message: "Document vừa được xử lý bởi request khác." },
        { status: 409 },
      );
    }
    console.error("reject document failed", error);
    return Response.json({ message: "Không từ chối được hóa đơn." }, { status: 500 });
  }
}
