"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type ExtractButtonProps = {
  documentId: string;
  label?: string;
  variant?: "primary" | "secondary";
};

export function ExtractButton({
  documentId,
  label = "Chạy trích xuất",
  variant = "primary",
}: ExtractButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runExtraction() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/documents/${documentId}/extract`, { method: "POST" });
      const data = (await response.json()) as { message?: string; detail?: string };
      if (!response.ok) {
        throw new Error(
          data.detail ? `${data.message ?? "Trích xuất thất bại."} ${data.detail}` : (data.message ?? "Trích xuất thất bại."),
        );
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trích xuất thất bại.");
    } finally {
      setBusy(false);
    }
  }

  const className =
    variant === "primary"
      ? "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      : "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="flex flex-col items-start gap-1">
      <button className={className} disabled={busy} onClick={runExtraction} type="button">
        {busy ? "Đang trích xuất..." : label}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
