import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getGeminiModel, isGeminiConfigured, isMockAiEnabled } from "@/lib/extractor";
import { evaluateExtraction, invoiceExtractionSchema } from "@/lib/invoice-schema";
import { DocumentPreview } from "@/components/document-preview";
import { ExtractButton } from "@/components/extract-button";
import { ReviewForm } from "@/components/review-form";

// Database query chạy ở Server Component; không gửi DATABASE_URL xuống browser.
export const dynamic = "force-dynamic";

const statusLabels: Record<DocumentStatus, string> = {
  queued: "Đang chờ",
  processing: "Đang xử lý",
  needs_review: "Cần review",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
  failed: "Thất bại",
};

const statusClasses: Record<DocumentStatus, string> = {
  queued: "bg-slate-100 text-slate-700",
  processing: "bg-blue-50 text-blue-700",
  needs_review: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
  failed: "bg-red-100 text-red-800",
};

export default async function DocumentReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const document = await db.document.findFirst({
    where: { id, workspaceId: "mvp-workspace" },
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      status: true,
      createdAt: true,
    },
  });

  if (!document) notFound();

  const latestExtraction = await db.extraction.findFirst({
    where: { documentId: document.id },
    orderBy: { attempt: "desc" },
    select: { id: true, attempt: true, rawJson: true, errorMessage: true, createdAt: true },
  });

  // Dữ liệu từ DB phải qua Zod trước khi hiển thị; bản ghi cũ/hỏng sẽ bị bỏ qua.
  const parsed = latestExtraction
    ? invoiceExtractionSchema.safeParse(latestExtraction.rawJson)
    : null;
  const extraction = parsed?.success ? parsed.data : null;
  const flags = extraction ? evaluateExtraction(extraction) : [];

  const isFinal =
    document.status === DocumentStatus.approved ||
    document.status === DocumentStatus.rejected;
  const mockAi = isMockAiEnabled();
  const geminiAi = !mockAi && isGeminiConfigured();

  return (
    <main className="mx-auto min-h-screen max-w-7xl space-y-6 px-6 py-10">
      <header className="space-y-3">
        <Link className="text-sm text-blue-600 hover:underline" href="/documents">
          ← Danh sách chứng từ
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold break-all text-slate-900">{document.fileName}</h1>
            <p className="mt-1 text-sm text-slate-500">
              Upload lúc {document.createdAt.toLocaleString("vi-VN")}
              {latestExtraction && ` · Lần trích xuất ${latestExtraction.attempt}`}
              {extraction && ` · ${flags.length} cảnh báo`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mockAi && (
              <span
                className="rounded-full bg-purple-100 px-3 py-1 text-xs font-medium text-purple-800"
                title="MOCK_AI=true: dữ liệu trích xuất là mẫu giả, không đọc từ file"
              >
                Mock AI — không đọc từ file
              </span>
            )}
            {geminiAi && (
              <span
                className="rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-800"
                title={`Gemini API (${getGeminiModel()}) đọc nội dung file`}
              >
                Gemini AI — đọc từ file
              </span>
            )}
            <span
              className={`rounded-full px-3 py-1 text-sm font-medium ${statusClasses[document.status]}`}
            >
              {statusLabels[document.status]}
            </span>
            {!isFinal && (
              <ExtractButton
                documentId={document.id}
                label={extraction ? "Trích xuất lại" : "Chạy trích xuất"}
                variant={extraction ? "secondary" : "primary"}
              />
            )}
          </div>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <DocumentPreview
          documentId={document.id}
          fileName={document.fileName}
          mimeType={document.mimeType}
        />

        {extraction && latestExtraction ? (
          <ReviewForm
            attempt={latestExtraction.attempt}
            documentId={document.id}
            isMock={mockAi}
            // key để form reset khi có lần trích xuất mới sau router.refresh()
            key={latestExtraction.id}
            initial={extraction}
            readOnly={isFinal}
          />
        ) : (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Chưa có dữ liệu trích xuất</h2>
            {latestExtraction?.errorMessage ? (
              <p className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm break-words text-red-700">
                Lần trích xuất gần nhất thất bại: {latestExtraction.errorMessage}
              </p>
            ) : latestExtraction ? (
              <p className="mt-2 text-sm text-slate-600">
                Bản ghi trích xuất gần nhất không vượt qua Zod hoặc sai định dạng. Hãy chạy lại
                trích xuất để tạo dữ liệu mới.
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                Document đang ở trạng thái “{statusLabels[document.status]}”. Chạy trích xuất
                (Gemini AI đọc file, hoặc mock khi{" "}
                <code className="rounded bg-slate-100 px-1">MOCK_AI=true</code>) để sinh dữ liệu
                và đưa chứng từ sang bước review.
              </p>
            )}

            {isFinal ? (
              <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                Document đã được chốt nên không thể trích xuất lại.
              </p>
            ) : (
              <div className="mt-4">
                <ExtractButton documentId={document.id} />
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
