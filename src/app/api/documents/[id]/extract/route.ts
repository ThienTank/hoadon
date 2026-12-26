import { DocumentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { evaluateExtraction } from "@/lib/invoice-schema";
import { extractInvoice } from "@/lib/extractor";
import { downloadDocument } from "@/lib/storage";

export const runtime = "nodejs";

const MVP_WORKSPACE_ID = "mvp-workspace";

// POST /api/documents/[id]/extract
// Chạy trích xuất (mock khi MOCK_AI=true), validate bằng Zod, chạy rule engine
// và lưu kết quả vào bảng extractions.
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const document = await db.document.findFirst({
    where: { id, workspaceId: MVP_WORKSPACE_ID },
    select: { id: true, storageKey: true, fileName: true, mimeType: true, status: true },
  });

  if (!document) {
    return Response.json({ message: "Không tìm thấy document." }, { status: 404 });
  }

  if (
    document.status === DocumentStatus.approved ||
    document.status === DocumentStatus.rejected
  ) {
    return Response.json(
      { message: "Document đã được chốt, không thể trích xuất lại." },
      { status: 409 },
    );
  }

  // Mỗi lần gọi là một attempt mới để giữ lịch sử các lần trích xuất.
  const lastExtraction = await db.extraction.findFirst({
    where: { documentId: document.id },
    orderBy: { attempt: "desc" },
    select: { attempt: true },
  });
  const attempt = (lastExtraction?.attempt ?? 0) + 1;

  await db.document.update({
    where: { id: document.id },
    data: { status: DocumentStatus.processing },
  });

  let extraction;
  try {
    extraction = await extractInvoice({
      storageKey: document.storageKey,
      fileName: document.fileName,
      mimeType: document.mimeType,
      // Chỉ được gọi khi không bật mock; mock không cần đọc bytes từ storage.
      loadFile: downloadDocument,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Lỗi không xác định";
    console.error("extractInvoice failed", error);

    // Lỗi kỹ thuật: vẫn ghi lại attempt thất bại và chuyển document sang failed để có thể chạy lại.
    try {
      await db.$transaction([
        db.extraction.create({
          data: {
            documentId: document.id,
            rawJson: { error: errorMessage },
            errorMessage,
            attempt,
          },
        }),
        db.document.update({
          where: { id: document.id },
          data: { status: DocumentStatus.failed },
        }),
      ]);
    } catch (persistError) {
      console.error("persist failed extraction failed", persistError);
    }

    return Response.json(
      { message: "Không trích xuất được hóa đơn.", detail: errorMessage },
      { status: 500 },
    );
  }

  // Rule engine thuần code: quyết định cờ cảnh báo, không để AI tự chốt hợp lệ.
  const flags = evaluateExtraction(extraction);

  // Mọi kết quả trích xuất đều cần người duyệt trước khi chốt, kể cả khi không có cờ.
  const saved = await db.$transaction(async (tx) => {
    const row = await tx.extraction.create({
      data: {
        documentId: document.id,
        rawJson: extraction,
        normalizedJson: { ...extraction, flags },
        confidence: extraction.confidence,
        attempt,
      },
      select: { id: true, attempt: true, createdAt: true },
    });

    await tx.document.update({
      where: { id: document.id },
      data: { status: DocumentStatus.needs_review },
    });

    return row;
  });

  return Response.json(
    {
      message: "Trích xuất thành công.",
      extractionId: saved.id,
      attempt: saved.attempt,
      status: DocumentStatus.needs_review,
      flags,
      extraction,
    },
    { status: 201 },
  );
}
