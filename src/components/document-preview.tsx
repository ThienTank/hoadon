"use client";

import { useCallback, useEffect, useState } from "react";

type DocumentPreviewProps = {
  documentId: string;
  fileName: string;
  mimeType: string;
};

type DownloadResponse = { url?: string; message?: string };

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const ZOOM_STEP = 0.25;

export function DocumentPreview({ documentId, fileName, mimeType }: DocumentPreviewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);

  const isPdf = mimeType === "application/pdf";

  const requestPreviewUrl = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(`/api/documents/${documentId}/download?disposition=inline`, {
        cache: "no-store",
        signal,
      });
      const data = (await response.json()) as DownloadResponse;
      if (!response.ok || !data.url) {
        throw new Error(data.message ?? "Không lấy được link xem file.");
      }
      return data.url;
    },
    [documentId],
  );

  useEffect(() => {
    const controller = new AbortController();

    requestPreviewUrl(controller.signal)
      .then((nextUrl) => {
        if (controller.signal.aborted) return;
        setUrl(nextUrl);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setUrl(null);
        setError(err instanceof Error ? err.message : "Không lấy được link xem file.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [requestPreviewUrl]);

  async function refreshPreview() {
    setLoading(true);
    setError(null);
    try {
      const nextUrl = await requestPreviewUrl();
      setUrl(nextUrl);
    } catch (err) {
      setUrl(null);
      setError(err instanceof Error ? err.message : "Không lấy được link xem file.");
    } finally {
      setLoading(false);
    }
  }

  function changeZoom(delta: number) {
    setZoom((current) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current + delta));
      return Math.round(next * 100) / 100;
    });
  }

  async function handleDownload() {
    setDownloading(true);
    setError(null);
    try {
      const response = await fetch(`/api/documents/${documentId}/download`, { cache: "no-store" });
      const data = (await response.json()) as DownloadResponse;
      if (!response.ok || !data.url) {
        throw new Error(data.message ?? "Không lấy được link tải file.");
      }
      // URL có Content-Disposition: attachment nên trình duyệt sẽ tải xuống.
      window.location.assign(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được file.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">File gốc</h2>
          <p className="max-w-[260px] truncate text-xs text-slate-500" title={fileName}>{fileName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-1 py-0.5">
            <button
              aria-label="Thu nhỏ"
              className="rounded px-2 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => changeZoom(-ZOOM_STEP)}
              type="button"
            >
              −
            </button>
            <span className="w-12 text-center text-xs font-medium text-slate-700">
              {Math.round(zoom * 100)}%
            </span>
            <button
              aria-label="Phóng to"
              className="rounded px-2 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => changeZoom(ZOOM_STEP)}
              type="button"
            >
              +
            </button>
            <button
              className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
              onClick={() => setZoom(1)}
              type="button"
            >
              100%
            </button>
          </div>
          {url && (
            <a
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              href={url}
              rel="noreferrer"
              target="_blank"
            >
              Mở tab mới
            </a>
          )}
          <button
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={downloading}
            onClick={handleDownload}
            type="button"
          >
            {downloading ? "Đang tải..." : "Tải file"}
          </button>
          <button
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={loading}
            onClick={() => void refreshPreview()}
            type="button"
          >
            Làm mới link
          </button>
        </div>
      </div>

      <div className="h-[70vh] overflow-auto bg-slate-100 p-3">
        {loading && (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Đang tải file xem trước...
          </div>
        )}

        {!loading && error && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <button
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              onClick={() => void refreshPreview()}
              type="button"
            >
              Thử lại
            </button>
          </div>
        )}

        {!loading && !error && url && isPdf && (
          <div
            className="min-h-full min-w-full"
            style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
          >
            <iframe
              className="h-full w-full rounded border border-slate-200 bg-white"
              src={url}
              title={`Xem trước ${fileName}`}
            />
          </div>
        )}

        {!loading && !error && url && !isPdf && (
          <div className="flex min-h-full items-start justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`Xem trước ${fileName}`}
              className="h-auto rounded border border-slate-200 bg-white shadow-sm"
              src={url}
              style={{ width: `${zoom * 100}%` }}
            />
          </div>
        )}
      </div>
      <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-500">
        Link xem/tải là presigned URL từ bucket private, hết hạn sau 5 phút. Bấm “Làm mới link” nếu file không còn hiển thị.
      </p>
    </section>
  );
}
