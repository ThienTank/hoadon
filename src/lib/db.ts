import { PrismaClient } from "@prisma/client";

// Một PrismaClient dùng lại trong dev để Next.js hot reload không mở quá nhiều kết nối Neon.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
