import Link from "next/link";
import { DocumentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { computeWorkspaceStats } from "@/lib/stats";
import { DocumentStats } from "@/components/document-stats";

// Database query này chạy ở Server Component, không gửi DATABASE_URL xuống browser.
export const dynamic = "force-dynamic";

const MVP_WORKSPACE_ID = "mvp-workspace";

const statusLabels: Record<DocumentStatus, string> = {
  queued: "Đang chờ",
  processing: "Đang xử lý",
  needs_review: "Cần review",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
  failed: "Thất bại",
};

export default async function DocumentsPage() {
  const [documents, statusRows, approvedAudits] = await Promise.all([
    db.document.findMany({
      where: { workspaceId: MVP_WORKSPACE_ID },
      orderBy: { createdAt: "desc" },
      select: { id: true, fileName: true, mimeType: true, status: true, createdAt: true },
    }),
    // Chỉ lấy cột status để tính thống kê, không kéo toàn bộ document.
    db.document.findMany({
      where: { workspaceId: MVP_WORKSPACE_ID },
      select: { status: true },
    }),
    // Audit log của lần duyệt để tính tỷ lệ trường bị người dùng sửa so với AI.
    db.auditLog.findMany({
      where: { action: "approved", document: { workspaceId: MVP_WORKSPACE_ID } },
      select: { diffJson: true },
    }),
  ]);

  const stats = computeWorkspaceStats(
    statusRows.map((row) => row.status),
    approvedAudits.map((audit) => audit.diffJson),
  );

  return (
    <main className="mx-auto min-h-screen max-w-5xl space-y-8 px-6 py-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link className="text-sm text-blue-600 hover:underline" href="/">← Upload file mới</Link>
          <h1 className="mt-3 text-3xl font-bold">Danh sách chứng từ</h1>
          <p className="mt-2 text-slate-600">Theo dõi các hóa đơn đã upload và trạng thái xử lý.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {stats.approvedCount > 0 ? (
            <a
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
              download
              href="/api/documents/export"
            >
              Xuất CSV hóa đơn đã duyệt ({stats.approvedCount})
            </a>
          ) : (
            <span
              className="cursor-not-allowed rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-400"
              title="Chưa có hóa đơn nào được duyệt để xuất CSV"
            >
              Xuất CSV hóa đơn đã duyệt
            </span>
          )}
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">
            {documents.length} chứng từ
          </span>
        </div>
      </header>

      <DocumentStats stats={stats} />

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {documents.length === 0 ? (
          <div className="p-8 text-center text-slate-500">Chưa có chứng từ nào. Hãy upload file đầu tiên.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Tên file</th>
                  <th className="px-5 py-3">Loại</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3">Ngày upload</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((document) => (
                  <tr className="border-b border-slate-100 last:border-0" key={document.id}>
                    <td className="px-5 py-4 font-medium">
                      <Link
                        className="text-blue-700 hover:underline"
                        href={`/documents/${document.id}`}
                      >
                        {document.fileName}
                      </Link>
                    </td>
                    <td className="px-5 py-4 text-slate-500">{document.mimeType}</td>
                    <td className="px-5 py-4">
                      <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
                        {statusLabels[document.status]}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-500">
                      {document.createdAt.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        className="font-medium text-blue-600 hover:underline"
                        href={`/documents/${document.id}`}
                      >
                        Xem / duyệt →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
