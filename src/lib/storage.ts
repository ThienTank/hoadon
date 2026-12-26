import "server-only";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

// Server-only storage client. Neon injects AWS_* variables into .env.local.
// The browser must never receive these credentials.
const files = new Files({
  adapter: neon({ bucket: "uploads" }),
});

// Lưu file vào bucket Neon và trả về key để lưu trong PostgreSQL.
export async function uploadDocument(key: string, body: Buffer, contentType: string) {
  await files.upload(key, body, { contentType });
  return key;
}

// Đọc bytes file từ bucket private ở phía server (dùng cho AI Vision đọc nội dung file).
export async function downloadDocument(key: string) {
  const file = await files.download(key);
  const arrayBuffer = await file.arrayBuffer();
  return {
    bytes: new Uint8Array(arrayBuffer),
    mimeType: file.contentType,
  };
}

export async function getDownloadUrl(
  key: string,
  fileName: string,
  expiresIn = 300,
  disposition: "attachment" | "inline" = "attachment",
) {
  // Mã hóa để tên file tiếng Việt không làm hỏng header
  const encoded = encodeURIComponent(fileName).replace(/'/g, "%27");

  const responseContentDisposition =
    disposition === "inline"
      ? `inline; filename="preview"; filename*=UTF-8''${encoded}`
      : `attachment; filename="download"; filename*=UTF-8''${encoded}`;

  return files.url(key, {
    expiresIn, // tính bằng giây
    responseContentDisposition,
  });
}