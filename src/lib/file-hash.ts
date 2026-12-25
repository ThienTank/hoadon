import { createHash } from "node:crypto";

// Hash giúp phát hiện cùng một file được upload nhiều lần, không phụ thuộc tên file.
export function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}
