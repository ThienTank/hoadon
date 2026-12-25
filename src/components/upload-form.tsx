"use client";

import { useState } from "react";

// UI MVP: gửi file lên API. Màn hình review split-view sẽ được xây ở bước tiếp theo.
export function UploadForm() {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!file) return setMessage("Hãy chọn một file hóa đơn trước.");
    setBusy(true);
    setMessage("Đang upload...");
    const formData = new FormData();
    formData.set("file", file);
    const response = await fetch("/api/documents", { method: "POST", body: formData });
    const data = (await response.json()) as { message?: string };
    setMessage(data.message ?? (response.ok ? "Upload thành công." : "Upload thất bại."));
    setBusy(false);
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <label className="block text-sm font-medium" htmlFor="invoice-file">File hóa đơn (PDF/JPG/PNG)</label>
      <input id="invoice-file" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      <button className="rounded-md bg-slate-900 px-4 py-2 text-white disabled:opacity-50" disabled={busy} onClick={submit}>
        {busy ? "Đang xử lý..." : "Upload hóa đơn"}
      </button>
      {message && <p className="text-sm text-slate-600">{message}</p>}
    </div>
  );
}
