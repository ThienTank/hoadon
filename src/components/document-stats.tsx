import { formatFieldLabel, formatRate, type WorkspaceStats } from "@/lib/stats";

// Thẻ thống kê nhỏ cho trang /documents. Server Component thuần hiển thị, không gọi DB.
export function DocumentStats({ stats }: { stats: WorkspaceStats }) {
  const cards = [
    {
      label: "Tổng chứng từ",
      value: String(stats.totalDocuments),
      hint: `${stats.approvedCount} đã duyệt · ${stats.rejectedCount} từ chối · ${stats.failedCount} thất bại`,
      className: "border-slate-200 bg-white",
    },
    {
      label: "Cần duyệt tay",
      value: String(stats.needsReviewCount),
      hint: `${formatRate(stats.needsReviewRate)} tổng số chứng từ đang chờ người duyệt`,
      className: "border-amber-200 bg-amber-50",
    },
    {
      label: "Tỷ lệ trường bị sửa",
      value: stats.auditedApprovedCount === 0 ? "—" : formatRate(stats.editedRate),
      hint:
        stats.auditedApprovedCount === 0
          ? "Chưa có hóa đơn nào được duyệt"
          : `${stats.editedApprovedCount}/${stats.auditedApprovedCount} hóa đơn đã duyệt có chỉnh sửa so với AI`,
      className: "border-emerald-200 bg-emerald-50",
    },
    {
      label: "Trường bị sửa nhiều nhất",
      value: stats.mostChangedField ? formatFieldLabel(stats.mostChangedField) : "—",
      hint: stats.mostChangedField
        ? `${stats.fieldChangeCounts[stats.mostChangedField] ?? 0} hóa đơn đã duyệt chỉnh sửa trường này`
        : "Người duyệt chưa phải sửa dữ liệu AI",
      className: "border-sky-200 bg-sky-50",
    },
  ];

  return (
    <section aria-label="Thống kê vận hành" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div className={`rounded-xl border p-5 shadow-sm ${card.className}`} key={card.label}>
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{card.label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
          <p className="mt-1 text-xs text-slate-600">{card.hint}</p>
        </div>
      ))}
    </section>
  );
}
