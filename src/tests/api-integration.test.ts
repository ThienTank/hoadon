import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { evaluateExtraction, type InvoiceExtraction } from "@/lib/invoice-schema";

// Integration test có thao tác DB thật (Neon). Mặc định bị skip để `npm test`
// không đụng database; chạy thủ công bằng: RUN_DB_TESTS=1 npm test
const runDbTests = process.env.RUN_DB_TESTS === "1";

type ExtractPost = typeof import("@/app/api/documents/[id]/extract/route").POST;
type ApprovePost = typeof import("@/app/api/documents/[id]/approve/route").POST;
type RejectPost = typeof import("@/app/api/documents/[id]/reject/route").POST;
type ExportGet = typeof import("@/app/api/documents/export/route").GET;

type DbClient = (typeof import("@/lib/db"))["db"];

let db: DbClient;
let extractPost: ExtractPost;
let approvePost: ApprovePost;
let rejectPost: RejectPost;
let exportGet: ExportGet;
const createdIds: string[] = [];
let sourceStorageKey = "";
let sourceMimeType = "image/png";

const VALID_EXTRACTION: InvoiceExtraction = {
  vendorName: "Công ty Test Đã Sửa",
  invoiceNumber: "HD-TEST-001",
  issuedDate: "2026-12-21",
  currency: "VND",
  totalCents: 410000,
  confidence: 0.95,
  lineItems: [
    { description: "Giấy A4", quantity: 5, unitPriceCents: 70000, amountCents: 350000 },
    { description: "Bút bi", quantity: 10, unitPriceCents: 6000, amountCents: 60000 },
  ],
};

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/documents/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function createTestDocument(suffix: string) {
  const doc = await db.document.create({
    data: {
      workspaceId: "mvp-workspace",
      fileName: `test-integration-${suffix}.png`,
      mimeType: sourceMimeType,
      fileHash: `test-integration-${suffix}-${randomUUID()}`,
      storageKey: sourceStorageKey,
    },
  });
  createdIds.push(doc.id);
  return doc.id;
}

describe.skipIf(!runDbTests)("API integration (DB thật)", () => {
  beforeAll(async () => {
    vi.stubEnv("MOCK_AI", "true");
    ({ db } = await import("@/lib/db"));
    ({ POST: extractPost } = await import("@/app/api/documents/[id]/extract/route"));
    ({ POST: approvePost } = await import("@/app/api/documents/[id]/approve/route"));
    ({ POST: rejectPost } = await import("@/app/api/documents/[id]/reject/route"));
    ({ GET: exportGet } = await import("@/app/api/documents/export/route"));

    const source = await db.document.findFirst({
      where: { workspaceId: "mvp-workspace", storageKey: { not: "" } },
      select: { storageKey: true, mimeType: true },
    });
    if (!source) throw new Error("Không có document mẫu để lấy storageKey");
    sourceStorageKey = source.storageKey;
    sourceMimeType = source.mimeType;
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await db.document.deleteMany({ where: { id: { in: createdIds } } });
    }
    await db.$disconnect();
    vi.unstubAllEnvs();
  });

  it("trả 404 khi extract/approve/reject id không tồn tại", async () => {
    const extractRes = await extractPost(
      new Request("http://localhost/api/documents/khong-ton-tai/extract", { method: "POST" }),
      params("khong-ton-tai"),
    );
    expect(extractRes.status).toBe(404);

    const approveRes = await approvePost(
      jsonRequest({ extraction: VALID_EXTRACTION }),
      params("khong-ton-tai"),
    );
    expect(approveRes.status).toBe(404);

    const rejectRes = await rejectPost(jsonRequest({}), params("khong-ton-tai"));
    expect(rejectRes.status).toBe(404);
  });

  it("trả 400 khi body approve không hợp lệ", async () => {
    const res = await approvePost(jsonRequest({}), params("khong-ton-tai"));
    expect(res.status).toBe(400);
  });

  it("extract → approve: lưu Extraction, tạo Invoice, ghi AuditLog diff và chặn thao tác lại", async () => {
    const id = await createTestDocument("approve");

    const extractRes = await extractPost(
      new Request(`http://localhost/api/documents/${id}/extract`, { method: "POST" }),
      params(id),
    );
    expect(extractRes.status).toBe(201);
    const extracted = (await extractRes.json()) as {
      extraction: InvoiceExtraction;
      flags: string[];
      status: string;
      attempt: number;
    };
    expect(extracted.status).toBe("needs_review");
    expect(extracted.attempt).toBe(1);
    expect(extracted.flags).toEqual(evaluateExtraction(extracted.extraction));

    const savedExtraction = await db.extraction.findFirstOrThrow({
      where: { documentId: id },
      orderBy: { attempt: "desc" },
    });
    expect(savedExtraction.normalizedJson).toEqual({
      ...extracted.extraction,
      flags: extracted.flags,
    });

    const approveRes = await approvePost(
      jsonRequest({ extraction: VALID_EXTRACTION }),
      params(id),
    );
    expect(approveRes.status).toBe(201);
    const approved = (await approveRes.json()) as {
      status: string;
      invoiceId: string;
      auditLogId: string;
      changedFields: string[];
      flags: string[];
    };
    expect(approved.status).toBe("approved");
    expect(approved.flags).toEqual([]);

    const doc = await db.document.findUniqueOrThrow({ where: { id } });
    expect(doc.status).toBe("approved");

    const invoice = await db.invoice.findUniqueOrThrow({ where: { documentId: id } });
    expect(invoice.id).toBe(approved.invoiceId);
    expect(invoice.vendorName).toBe(VALID_EXTRACTION.vendorName);
    expect(invoice.invoiceNumber).toBe(VALID_EXTRACTION.invoiceNumber);
    expect(invoice.totalCents).toBe(BigInt(VALID_EXTRACTION.totalCents));
    expect(invoice.issuedDate?.toISOString()).toBe("2026-12-21T00:00:00.000Z");

    const audit = await db.auditLog.findUniqueOrThrow({ where: { id: approved.auditLogId } });
    expect(audit.action).toBe("approved");
    const diff = audit.diffJson as {
      extractionId: string;
      changedFields: string[];
      flagsBefore: string[];
      flagsAfter: string[];
    };
    expect(diff.extractionId).toBe(savedExtraction.id);
    expect(diff.changedFields.sort()).toEqual([...approved.changedFields].sort());
    expect(diff.flagsBefore).toEqual(extracted.flags);
    expect(diff.flagsAfter).toEqual([]);

    // Đã chốt: approve lại và extract lại đều 409.
    const approveAgain = await approvePost(
      jsonRequest({ extraction: VALID_EXTRACTION }),
      params(id),
    );
    expect(approveAgain.status).toBe(409);

    const extractAgain = await extractPost(
      new Request(`http://localhost/api/documents/${id}/extract`, { method: "POST" }),
      params(id),
    );
    expect(extractAgain.status).toBe(409);
  });

  it("extract → reject: đổi status, không tạo Invoice, ghi AuditLog reason + flags", async () => {
    const id = await createTestDocument("reject");

    const extractRes = await extractPost(
      new Request(`http://localhost/api/documents/${id}/extract`, { method: "POST" }),
      params(id),
    );
    expect(extractRes.status).toBe(201);
    const extracted = (await extractRes.json()) as { flags: string[] };

    const reason = "Ảnh mờ, không đủ căn cứ";
    const rejectRes = await rejectPost(jsonRequest({ reason }), params(id));
    expect(rejectRes.status).toBe(201);
    const rejected = (await rejectRes.json()) as { status: string; auditLogId: string };
    expect(rejected.status).toBe("rejected");

    const doc = await db.document.findUniqueOrThrow({ where: { id } });
    expect(doc.status).toBe("rejected");
    expect(await db.invoice.findUnique({ where: { documentId: id } })).toBeNull();

    const audit = await db.auditLog.findUniqueOrThrow({ where: { id: rejected.auditLogId } });
    expect(audit.action).toBe("rejected");
    expect(audit.diffJson).toEqual({ reason, flags: extracted.flags });

    const rejectAgain = await rejectPost(jsonRequest({}), params(id));
    expect(rejectAgain.status).toBe(409);
  });

  it("trả 409 khi approve/reject document chưa needs_review (queued)", async () => {
    const id = await createTestDocument("queued");

    const approveRes = await approvePost(
      jsonRequest({ extraction: VALID_EXTRACTION }),
      params(id),
    );
    expect(approveRes.status).toBe(409);

    const rejectRes = await rejectPost(jsonRequest({}), params(id));
    expect(rejectRes.status).toBe(409);
  });

  it("approve và reject đồng thời chỉ một request thắng (201), còn lại 409", async () => {
    const id = await createTestDocument("race");

    const extractRes = await extractPost(
      new Request(`http://localhost/api/documents/${id}/extract`, { method: "POST" }),
      params(id),
    );
    expect(extractRes.status).toBe(201);

    const [approveRes, rejectRes] = await Promise.all([
      approvePost(jsonRequest({ extraction: VALID_EXTRACTION }), params(id)),
      rejectPost(jsonRequest({ reason: "race" }), params(id)),
    ]);
    const statuses = [approveRes.status, rejectRes.status].sort();
    expect(statuses).toEqual([201, 409]);

    const doc = await db.document.findUniqueOrThrow({ where: { id } });
    const logs = await db.auditLog.findMany({ where: { documentId: id } });
    expect(logs).toHaveLength(1);

    if (approveRes.status === 201) {
      expect(doc.status).toBe("approved");
      expect(logs[0]?.action).toBe("approved");
      expect(await db.invoice.findUnique({ where: { documentId: id } })).not.toBeNull();
    } else {
      expect(doc.status).toBe("rejected");
      expect(logs[0]?.action).toBe("rejected");
      expect(await db.invoice.findUnique({ where: { documentId: id } })).toBeNull();
    }
  });

  it("export CSV trả hóa đơn đã duyệt kèm trường người dùng sửa", async () => {
    const id = await createTestDocument("export");

    const extractRes = await extractPost(
      new Request(`http://localhost/api/documents/${id}/extract`, { method: "POST" }),
      params(id),
    );
    expect(extractRes.status).toBe(201);

    const editedVendor = `Nhà cung cấp CSV, Đã Sửa ${id}`;
    const edited: InvoiceExtraction = { ...VALID_EXTRACTION, vendorName: editedVendor };
    const approveRes = await approvePost(jsonRequest({ extraction: edited }), params(id));
    expect(approveRes.status).toBe(201);
    const approved = (await approveRes.json()) as { changedFields: string[] };
    expect(approved.changedFields).toContain("vendorName");

    const exportRes = await exportGet();
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(exportRes.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="invoices-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(Number(exportRes.headers.get("X-Total-Count"))).toBeGreaterThanOrEqual(1);

    const csv = await exportRes.text();
    expect(csv).toContain("Tên file,Nhà cung cấp,Số hóa đơn,Ngày phát hành");
    expect(csv).toContain("test-integration-export.png");
    expect(csv).toContain(`"${editedVendor}"`);
    expect(csv).toContain("vendorName");
  });
});
