import { db } from "@/lib/db";
import { getDownloadUrl } from "@/lib/storage";

export const runtime = "nodejs";

const MVP_WORKSPACE_ID = "mvp-workspace";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const inline = new URL(request.url).searchParams.get("disposition") === "inline";

  const document = await db.document.findFirst({
    where: { id, workspaceId: MVP_WORKSPACE_ID },
    select: { storageKey: true, fileName: true },
  });

  if (!document) {
    return Response.json({ message: "Không tìm thấy document." }, { status: 404 });
  }

  // Mặc định attachment để tải file; ?disposition=inline dùng cho khung xem trước.
  const url = await getDownloadUrl(
    document.storageKey,
    document.fileName,
    300,
    inline ? "inline" : "attachment",
  );

  return Response.json(
    { url, expiresIn: 300 },
    { headers: { "Cache-Control": "no-store" } },
  );
}