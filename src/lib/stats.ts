// Thống kê vận hành cho dashboard /documents.
// Toàn bộ là hàm thuần (không import Prisma/DB) để unit test độc lập.

export const DOCUMENT_STATUS_VALUES = [
  "queued",
  "processing",
  "needs_review",
  "approved",
  "rejected",
  "failed",
] as const;

export type DocumentStatusValue = (typeof DOCUMENT_STATUS_VALUES)[number];

export const INVOICE_FIELD_LABELS: Record<string, string> = {
  vendorName: "Nhà cung cấp",
  invoiceNumber: "Số hóa đơn",
  issuedDate: "Ngày phát hành",
  currency: "Tiền tệ",
  totalCents: "Tổng tiền",
  confidence: "Độ tin cậy",
  lineItems: "Dòng hàng",
};

// Thứ tự ưu tiên khi nhiều trường có cùng số lần bị sửa.
const FIELD_ORDER = [
  "vendorName",
  "invoiceNumber",
  "issuedDate",
  "currency",
  "totalCents",
  "confidence",
  "lineItems",
];

export function formatFieldLabel(field: string): string {
  return INVOICE_FIELD_LABELS[field] ?? field;
}

// AuditLog.diffJson của action "approved" lưu changedFields (mảng tên trường).
// Hàm này chịu được dữ liệu cũ/hỏng: thiếu hoặc sai kiểu → mảng rỗng.
export function extractChangedFields(diffJson: unknown): string[] {
  if (!diffJson || typeof diffJson !== "object") return [];
  const raw = (diffJson as { changedFields?: unknown }).changedFields;
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  for (const field of raw) {
    if (typeof field === "string" && field.length > 0) seen.add(field);
  }
  return [...seen];
}

export type WorkspaceStats = {
  totalDocuments: number;
  byStatus: Record<DocumentStatusValue, number>;
  needsReviewCount: number;
  needsReviewRate: number;
  approvedCount: number;
  rejectedCount: number;
  failedCount: number;
  auditedApprovedCount: number;
  editedApprovedCount: number;
  editedRate: number;
  fieldChangeCounts: Record<string, number>;
  mostChangedField: string | null;
};

// statuses: toàn bộ document trong workspace.
// approvedDiffs: diffJson của các AuditLog action "approved" trong workspace.
export function computeWorkspaceStats(
  statuses: readonly DocumentStatusValue[],
  approvedDiffs: readonly unknown[],
): WorkspaceStats {
  const byStatus = Object.fromEntries(
    DOCUMENT_STATUS_VALUES.map((status) => [status, 0]),
  ) as Record<DocumentStatusValue, number>;

  for (const status of statuses) {
    if (status in byStatus) byStatus[status] += 1;
  }

  const totalDocuments = statuses.length;
  const fieldChangeCounts: Record<string, number> = {};
  let editedApprovedCount = 0;

  for (const diffJson of approvedDiffs) {
    const changedFields = extractChangedFields(diffJson);
    if (changedFields.length > 0) editedApprovedCount += 1;
    for (const field of changedFields) {
      fieldChangeCounts[field] = (fieldChangeCounts[field] ?? 0) + 1;
    }
  }

  const auditedApprovedCount = approvedDiffs.length;
  const mostChangedField =
    Object.entries(fieldChangeCounts).sort(([fieldA, countA], [fieldB, countB]) => {
      if (countB !== countA) return countB - countA;
      const orderA = FIELD_ORDER.indexOf(fieldA);
      const orderB = FIELD_ORDER.indexOf(fieldB);
      if (orderA !== orderB) {
        if (orderA === -1) return 1;
        if (orderB === -1) return -1;
        return orderA - orderB;
      }
      return fieldA.localeCompare(fieldB);
    })[0]?.[0] ?? null;

  return {
    totalDocuments,
    byStatus,
    needsReviewCount: byStatus.needs_review,
    needsReviewRate: totalDocuments === 0 ? 0 : byStatus.needs_review / totalDocuments,
    approvedCount: byStatus.approved,
    rejectedCount: byStatus.rejected,
    failedCount: byStatus.failed,
    auditedApprovedCount,
    editedApprovedCount,
    editedRate: auditedApprovedCount === 0 ? 0 : editedApprovedCount / auditedApprovedCount,
    fieldChangeCounts,
    mostChangedField,
  };
}

const percentFormatter = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export function formatRate(rate: number): string {
  return percentFormatter.format(rate);
}
