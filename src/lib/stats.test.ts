import { describe, expect, it } from "vitest";
import {
  computeWorkspaceStats,
  extractChangedFields,
  formatFieldLabel,
  formatRate,
  type DocumentStatusValue,
} from "./stats";

describe("extractChangedFields", () => {
  it("lấy mảng changedFields hợp lệ, bỏ trùng và bỏ giá trị không phải chuỗi", () => {
    expect(
      extractChangedFields({
        changedFields: ["totalCents", "vendorName", "totalCents", 123, "", null],
      }),
    ).toEqual(["totalCents", "vendorName"]);
  });

  it("trả mảng rỗng với diffJson thiếu/sai kiểu", () => {
    expect(extractChangedFields(null)).toEqual([]);
    expect(extractChangedFields(undefined)).toEqual([]);
    expect(extractChangedFields("approved")).toEqual([]);
    expect(extractChangedFields({ changedFields: "totalCents" })).toEqual([]);
    expect(extractChangedFields({ reason: "ảnh mờ" })).toEqual([]);
  });
});

describe("computeWorkspaceStats", () => {
  it("trả toàn số 0 khi workspace chưa có dữ liệu", () => {
    const stats = computeWorkspaceStats([], []);
    expect(stats.totalDocuments).toBe(0);
    expect(stats.needsReviewCount).toBe(0);
    expect(stats.needsReviewRate).toBe(0);
    expect(stats.editedRate).toBe(0);
    expect(stats.mostChangedField).toBeNull();
    expect(stats.byStatus).toEqual({
      queued: 0,
      processing: 0,
      needs_review: 0,
      approved: 0,
      rejected: 0,
      failed: 0,
    });
  });

  it("đếm theo trạng thái, tỷ lệ cần duyệt tay và tỷ lệ trường bị sửa", () => {
    const statuses: DocumentStatusValue[] = [
      "needs_review",
      "needs_review",
      "needs_review",
      "approved",
      "approved",
      "approved",
      "rejected",
      "failed",
      "queued",
      "processing",
    ];
    const diffs = [
      { changedFields: ["totalCents", "vendorName"] },
      { changedFields: ["totalCents"] },
      { changedFields: [] },
    ];

    const stats = computeWorkspaceStats(statuses, diffs);

    expect(stats.totalDocuments).toBe(10);
    expect(stats.needsReviewCount).toBe(3);
    expect(stats.needsReviewRate).toBeCloseTo(0.3);
    expect(stats.approvedCount).toBe(3);
    expect(stats.rejectedCount).toBe(1);
    expect(stats.failedCount).toBe(1);
    expect(stats.auditedApprovedCount).toBe(3);
    expect(stats.editedApprovedCount).toBe(2);
    expect(stats.editedRate).toBeCloseTo(2 / 3);
    expect(stats.fieldChangeCounts).toEqual({ totalCents: 2, vendorName: 1 });
    expect(stats.mostChangedField).toBe("totalCents");
  });

  it("bỏ qua audit log hỏng và chọn trường bị sửa nhiều nhất theo thứ tự ổn định", () => {
    const stats = computeWorkspaceStats(
      ["approved", "approved"],
      [null, { changedFields: ["lineItems", "vendorName"] }],
    );
    expect(stats.auditedApprovedCount).toBe(2);
    expect(stats.editedApprovedCount).toBe(1);
    expect(stats.editedRate).toBe(0.5);
    // Cùng số lần sửa (1) → ưu tiên vendorName vì đứng trước trong FIELD_ORDER.
    expect(stats.mostChangedField).toBe("vendorName");
  });
});

describe("format helpers", () => {
  it("formatRate dùng định dạng phần trăm tiếng Việt", () => {
    expect(formatRate(0)).toBe("0%");
    expect(formatRate(0.3)).toBe("30%");
    expect(formatRate(2 / 3)).toBe("66,7%");
  });

  it("formatFieldLabel có nhãn tiếng Việt và giữ nguyên trường lạ", () => {
    expect(formatFieldLabel("totalCents")).toBe("Tổng tiền");
    expect(formatFieldLabel("unknownField")).toBe("unknownField");
  });
});
