import { UploadForm } from "@/components/upload-form";
import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl space-y-8 px-6 py-16">
      <header className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">Invoice HITL</p>
        <h1 className="text-4xl font-bold tracking-tight">Trợ lý xử lý hóa đơn</h1>
        <p className="max-w-2xl text-slate-600">
          MVP đầu tiên: upload hóa đơn, chống trùng bằng SHA-256 và lưu trạng thái xử lý vào Neon Postgres.
          Bước AI và màn hình người duyệt sẽ nối vào nền tảng này sau.
        </p>
      </header>
      <section>
        <h2 className="mb-3 text-xl font-semibold">Bước 1 — Upload chứng từ</h2>
        <UploadForm />
        <Link className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline" href="/documents">
          Xem danh sách chứng từ →
        </Link>
      </section>
    </main>
  );
}
