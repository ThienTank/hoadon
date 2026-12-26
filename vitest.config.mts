import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Nạp .env/.env.local vào process.env cho integration test gọi DB (không in giá trị ra log).
const env = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Test chạy ngoài Next server nên thay guard "server-only" bằng stub rỗng.
      "server-only": fileURLToPath(new URL("./src/tests/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    env,
  },
});
