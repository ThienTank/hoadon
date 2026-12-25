import path from "node:path";
import { DocumentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/file-hash";
import { uploadDocument } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

const MVP_WORKSPACE_ID = "mvp-workspace";

// GET /api/documents?status=queued
// API đọc danh sách documents để UI và sau này các màn hình filter dùng chung.
export async function GET(request: Request) {
  const statusParam = new URL(request.url).searchParams.get("status");
  const status = statusParam && Object.values(DocumentStatus).includes(statusParam as DocumentStatus)
    ? (statusParam as DocumentStatus)
    : undefined;

  const documents = await db.document.findMany({
    where: { workspaceId: MVP_WORKSPACE_ID, ...(status ? { status } : {}) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return Response.json({
    documents: documents.map((document) => ({
      ...document,
      // Date không nên trả trực tiếp cho client; chuyển thành ISO string ổn định.
      createdAt: document.createdAt.toISOString(),
      updatedAt: document.updatedAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) return Response.json({ message: "Thiếu file upload." }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type)) return Response.json({ message: "Chỉ nhận PDF, JPG hoặc PNG." }, { status: 400 });
  if (file.size > MAX_FILE_SIZE) return Response.json({ message: "File tối đa 10MB." }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const fileHash = sha256(buffer);

  // MVP dùng workspace mặc định. Khi có Auth sẽ lấy workspaceId từ session.
  const workspace = await db.workspace.upsert({
    where: { id: MVP_WORKSPACE_ID },
    update: {},
    create: { id: MVP_WORKSPACE_ID, name: "MVP workspace" },
  });

  const existing = await db.document.findUnique({ where: { workspaceId_fileHash: { workspaceId: workspace.id, fileHash } } });
  if (existing) return Response.json({ message: "File này đã được upload trước đó.", documentId: existing.id }, { status: 409 });

  // Lưu bytes local cho MVP. Khi chuyển production, thay đoạn này bằng Neon Object Storage/S3.
  // Chỉ dùng hash + extension làm key để tránh tên file người dùng chứa path lạ.
  // Bytes được lưu ở Neon Object Storage; PostgreSQL chỉ lưu storageKey.
  const extension = path.extname(file.name).toLowerCase();
  const storageKey = `documents/${fileHash}${extension}`;
  await uploadDocument(storageKey, buffer, file.type);

  const document = await db.document.create({
    data: { workspaceId: workspace.id, fileName: file.name, mimeType: file.type, fileHash, storageKey },
  });

  return Response.json({ message: "Upload thành công.", documentId: document.id }, { status: 201 });
}
