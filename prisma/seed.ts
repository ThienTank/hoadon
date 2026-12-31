import { DocumentStatus, Prisma, PrismaClient } from "@prisma/client";
import { diffExtraction } from "../src/lib/invoice-diff";
import { evaluateExtraction, type InvoiceExtraction } from "../src/lib/invoice-schema";

// Seed 10 hóa đơn mẫu đủ trạng thái để mở /documents là thấy dữ liệu và số liệu thống kê.
// Idempotent: chỉ xoá/tạo lại các document có fileHash bắt đầu bằng "seed-",
// không đụng tới document thật do người dùng upload.
// Các document seed không có file thật trong bucket nên phần xem trước file sẽ báo lỗi;
// form dữ liệu, trạng thái, audit log, thống kê và export CSV vẫn hoạt động đầy đủ.

const db = new PrismaClient();
const WORKSPACE_ID = "mvp-workspace";
const SEED_HASH_PREFIX = "seed-";
const SEED_STORAGE_PREFIX = "seed/";

type SeedSpec = {
  slug: string;
  fileName: string;
  mimeType: string;
  status: DocumentStatus;
  // Bản AI trích xuất ban đầu (rawJson).
  aiExtraction?: InvoiceExtraction;
  // Bản người dùng đã sửa/chốt (chỉ khác aiExtraction khi có chỉnh sửa).
  finalExtraction?: InvoiceExtraction;
  rejectedReason?: string;
  errorMessage?: string;
};

const lineItem = (
  description: string,
  quantity: number,
  unitPriceCents: number,
  amountCents = quantity * unitPriceCents,
) => ({ description, quantity, unitPriceCents, amountCents });

function buildSeedSpecs(): SeedSpec[] {
  const approvedNoEdit: InvoiceExtraction = {
    vendorName: "Công ty TNHH Văn phòng phẩm Minh Anh",
    invoiceNumber: "MA-2026-001",
    issuedDate: "2026-12-01",
    currency: "VND",
    totalCents: 410000,
    confidence: 0.96,
    lineItems: [
      lineItem("Giấy A4 70gsm", 5, 70000),
      lineItem("Bút bi xanh", 10, 6000),
    ],
  };

  const approvedEditedAi: InvoiceExtraction = {
    vendorName: "Cong ty TNHH ABC",
    invoiceNumber: "VS-0088",
    issuedDate: "2026-12-02",
    currency: "VND",
    totalCents: 1100000,
    confidence: 0.9,
    lineItems: [lineItem("Máy in đơn năng", 1, 1100000)],
  };
  const approvedEditedFinal: InvoiceExtraction = {
    ...approvedEditedAi,
    vendorName: "Công ty Cổ phần Thiết bị Số Việt",
    totalCents: 1150000,
    lineItems: [lineItem("Máy in đơn năng", 1, 1150000)],
  };

  const approvedEditedDateAi: InvoiceExtraction = {
    vendorName: "Công ty TNHH Dịch vụ Sạch 24h",
    invoiceNumber: "S24-1203",
    issuedDate: null,
    currency: "VND",
    totalCents: 1000000,
    confidence: 0.91,
    lineItems: [lineItem("Dịch vụ vệ sinh văn phòng", 2, 500000)],
  };
  const approvedEditedDateFinal: InvoiceExtraction = {
    ...approvedEditedDateAi,
    issuedDate: "2026-12-03",
  };

  const needsReviewClean: InvoiceExtraction = {
    vendorName: "Công ty TNHH Cà phê Sáng Tạo",
    invoiceNumber: "CF-1204",
    issuedDate: "2026-12-04",
    currency: "VND",
    totalCents: 500000,
    confidence: 0.93,
    lineItems: [lineItem("Cà phê hạt rang 1kg", 2, 250000)],
  };

  // Cố tình lệch: tổng dòng hàng 300.000 nhưng totalCents 350.000 → LINE_ITEMS_MISMATCH.
  const needsReviewMismatch: InvoiceExtraction = {
    vendorName: "Nhà sách Tri Thức",
    invoiceNumber: "NT-553",
    issuedDate: "2026-12-05",
    currency: "VND",
    totalCents: 350000,
    confidence: 0.88,
    lineItems: [
      lineItem("Sách kỹ năng làm việc", 1, 180000),
      lineItem("Vở ô ly 200 trang", 10, 12000),
    ],
  };

  // Cố tình thiếu ngày + confidence thấp → LOW_CONFIDENCE, MISSING_DATE.
  const needsReviewLowConfidence: InvoiceExtraction = {
    vendorName: "Cửa hàng điện máy Hồng Hà",
    invoiceNumber: null,
    issuedDate: null,
    currency: "VND",
    totalCents: 450000,
    confidence: 0.62,
    lineItems: [lineItem("Quạt điện đứng", 1, 450000)],
  };

  const rejectedExtraction: InvoiceExtraction = {
    vendorName: "Khách sạn Biển Xanh",
    invoiceNumber: "KS-0907",
    issuedDate: "2026-12-07",
    currency: "VND",
    totalCents: 1500000,
    confidence: 0.9,
    lineItems: [lineItem("Tiền phòng 2 đêm", 2, 750000)],
  };

  return [
    {
      slug: "001",
      fileName: "seed-001-hoa-don-van-phong-pham.png",
      mimeType: "image/png",
      status: DocumentStatus.approved,
      aiExtraction: approvedNoEdit,
      finalExtraction: approvedNoEdit,
    },
    {
      slug: "002",
      fileName: "seed-002-hoa-don-thiet-bi-so.pdf",
      mimeType: "application/pdf",
      status: DocumentStatus.approved,
      aiExtraction: approvedEditedAi,
      finalExtraction: approvedEditedFinal,
    },
    {
      slug: "003",
      fileName: "seed-003-hoa-don-ve-sinh.jpg",
      mimeType: "image/jpeg",
      status: DocumentStatus.approved,
      aiExtraction: approvedEditedDateAi,
      finalExtraction: approvedEditedDateFinal,
    },
    {
      slug: "004",
      fileName: "seed-004-hoa-don-ca-phe.png",
      mimeType: "image/png",
      status: DocumentStatus.needs_review,
      aiExtraction: needsReviewClean,
    },
    {
      slug: "005",
      fileName: "seed-005-hoa-don-nha-sach-lech-tong.jpg",
      mimeType: "image/jpeg",
      status: DocumentStatus.needs_review,
      aiExtraction: needsReviewMismatch,
    },
    {
      slug: "006",
      fileName: "seed-006-hoa-don-dien-may-mo.png",
      mimeType: "image/png",
      status: DocumentStatus.needs_review,
      aiExtraction: needsReviewLowConfidence,
    },
    {
      slug: "007",
      fileName: "seed-007-hoa-don-khach-san-bi-tu-choi.pdf",
      mimeType: "application/pdf",
      status: DocumentStatus.rejected,
      aiExtraction: rejectedExtraction,
      rejectedReason: "Ảnh bị mờ, không đủ căn cứ đối chiếu với bản gốc.",
    },
    {
      slug: "008",
      fileName: "seed-008-hoa-don-loi-ai.jpg",
      mimeType: "image/jpeg",
      status: DocumentStatus.failed,
      errorMessage: "Gọi Gemini API quá thời gian chờ.",
    },
    {
      slug: "009",
      fileName: "seed-009-hoa-don-cho-xu-ly.png",
      mimeType: "image/png",
      status: DocumentStatus.queued,
    },
    {
      slug: "010",
      fileName: "seed-010-hoa-don-dang-xu-ly.pdf",
      mimeType: "application/pdf",
      status: DocumentStatus.processing,
    },
  ];
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function extractFlags(extraction: InvoiceExtraction) {
  return evaluateExtraction(extraction);
}

async function seedDocument(tx: Prisma.TransactionClient, spec: SeedSpec) {
  const document = await tx.document.create({
    data: {
      workspaceId: WORKSPACE_ID,
      fileName: spec.fileName,
      mimeType: spec.mimeType,
      fileHash: `${SEED_HASH_PREFIX}${spec.slug}`,
      storageKey: `${SEED_STORAGE_PREFIX}${spec.fileName}`,
      status: spec.status,
    },
    select: { id: true },
  });

  if (spec.aiExtraction) {
    const flags = extractFlags(spec.aiExtraction);
    const extraction = await tx.extraction.create({
      data: {
        documentId: document.id,
        rawJson: toJson(spec.aiExtraction),
        normalizedJson: toJson({ ...spec.aiExtraction, flags }),
        confidence: spec.aiExtraction.confidence,
        attempt: 1,
      },
      select: { id: true },
    });

    if (spec.status === DocumentStatus.approved && spec.finalExtraction) {
      const finalExtraction = spec.finalExtraction;
      const diff = diffExtraction(spec.aiExtraction, finalExtraction);
      const flagsBefore = extractFlags(spec.aiExtraction);
      const flagsAfter = extractFlags(finalExtraction);

      await tx.invoice.create({
        data: {
          documentId: document.id,
          vendorName: finalExtraction.vendorName,
          invoiceNumber: finalExtraction.invoiceNumber,
          issuedDate: finalExtraction.issuedDate
            ? new Date(`${finalExtraction.issuedDate}T00:00:00.000Z`)
            : null,
          currency: finalExtraction.currency,
          totalCents: BigInt(finalExtraction.totalCents),
          normalizedJson: toJson({ ...finalExtraction, flags: flagsAfter }),
        },
      });

      await tx.auditLog.create({
        data: {
          documentId: document.id,
          userId: null,
          action: "approved",
          diffJson: toJson({
            extractionId: extraction.id,
            changedFields: diff.changedFields,
            changes: diff.changes,
            flagsBefore,
            flagsAfter,
          }),
        },
      });
    }

    if (spec.status === DocumentStatus.rejected) {
      await tx.auditLog.create({
        data: {
          documentId: document.id,
          userId: null,
          action: "rejected",
          diffJson: toJson({ reason: spec.rejectedReason ?? null, flags }),
        },
      });
    }
  } else if (spec.errorMessage) {
    await tx.extraction.create({
      data: {
        documentId: document.id,
        rawJson: toJson({ error: spec.errorMessage }),
        errorMessage: spec.errorMessage,
        attempt: 1,
      },
    });
  }

  return document.id;
}

async function main() {
  const specs = buildSeedSpecs();

  const summary = await db.$transaction(
    async (tx) => {
      await tx.workspace.upsert({
        where: { id: WORKSPACE_ID },
        update: {},
        create: { id: WORKSPACE_ID, name: "MVP workspace" },
      });

      // Xoá các document seed cũ; Extraction/Invoice/AuditLog tự cascade theo FK.
      const deleted = await tx.document.deleteMany({
        where: { workspaceId: WORKSPACE_ID, fileHash: { startsWith: SEED_HASH_PREFIX } },
      });

      const ids: string[] = [];
      for (const spec of specs) {
        ids.push(await seedDocument(tx, spec));
      }

      const byStatus = specs.reduce<Record<string, number>>((acc, spec) => {
        acc[spec.status] = (acc[spec.status] ?? 0) + 1;
        return acc;
      }, {});

      return { deleted: deleted.count, created: ids.length, byStatus };
    },
    { timeout: 30_000 },
  );

  console.log(`Seed xong: đã xoá ${summary.deleted} document seed cũ, tạo mới ${summary.created} document.`);
  console.log("Phân bổ theo trạng thái:", summary.byStatus);
}

main()
  .catch((error) => {
    console.error("Seed thất bại:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
