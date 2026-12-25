import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  // Seed tối thiểu để có workspace dùng thử ngay sau khi migrate.
  await db.workspace.upsert({ where: { id: "mvp-workspace" }, update: {}, create: { id: "mvp-workspace", name: "MVP workspace" } });
}

main().finally(() => db.$disconnect());
