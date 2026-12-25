"use client";

import { useState } from "react";
import {
  evaluateExtraction,
  type ExtractionFlag,
  type InvoiceExtraction,
} from "@/lib/invoice-schema";

type ReviewFormProps = {
  initial: InvoiceExtraction;
  attempt: number;
  readOnly: boolean;
};

const flagMessages: Record<ExtractionFlag, string> = {
  LINE_ITEMS_MISMATCH: "Tổng các dòng hàng không khớp tổng tiền hóa đơn.",
  LOW_CONFIDENCE: "Độ tin cậy trích xuất thấp (dưới 0,8).",
  MISSING_DATE: "Thiếu ngày phát hành hóa đơn.",
};

const centsFormatter = new Intl.NumberFormat("vi-VN");

function toInt(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
}

function toNumber(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function ReviewForm({ initial, attempt, readOnly }: ReviewFormProps) {
  const [form, setForm] = useState<InvoiceExtraction>(initial);

  const flags = evaluateExtraction(form);
  const hasFlag = (flag: ExtractionFlag) => flags.includes(flag);
  const mismatch = hasFlag("LINE_ITEMS_MISMATCH");
  const lowConfidence = hasFlag("LOW_CONFIDENCE");
  const missingDate = hasFlag("MISSING_DATE");

  const lineItemsTotal = form.lineItems.reduce((sum, item) => sum + item.amountCents, 0);
  const difference = lineItemsTotal - form.totalCents;
  const confidencePercent = Math.round(Math.max(0, Math.min(1, form.confidence)) * 100);

  function updateLineItem(
    index: number,
    patch: Partial<InvoiceExtraction["lineItems"][number]>,
  ) {
    setForm((current) => ({
      ...current,
      lineItems: current.lineItems.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  function addLineItem() {
    setForm((current) => ({
      ...current,
      lineItems: [
        ...current.lineItems,
        { description: "", quantity: 1, unitPriceCents: 0, amountCents: 0 },
      ],
    }));
  }

  function removeLineItem(index: number) {
    setForm((current) => ({
      ...current,
      lineItems: current.lineItems.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  const fieldClass = (warning = false) =>
    `w-full rounded-md border px-3 py-2 text-sm outline-none transition focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 ${
      warning
        ? "border-red-400 bg-red-50 text-red-900 focus:border-red-500 focus:ring-red-100"
        : "border-slate-300 bg-white focus:border-slate-500 focus:ring-slate-200"
    }`;

  const lineFieldClass = (warning = false) =>
    `w-full rounded-md border px-2 py-1.5 text-sm outline-none transition focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 ${
      warning
        ? "border-red-400 bg-red-50 text-red-900 focus:border-red-500 focus:ring-red-100"
        : "border-slate-300 bg-white focus:border-slate-500 focus:ring-slate-200"
    }`;

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">
            Dữ liệu trích xuất (lần {attempt})
          </h2>
          <p className="text-xs text-slate-500">
            Điền sẵn từ AI; chỉnh sửa để rule engine cập nhật cảnh báo ngay trên form.
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
            lowConfidence ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          Độ tin cậy {confidencePercent}%
        </span>
      </div>

      <fieldset className="space-y-5 p-4" disabled={readOnly}>
        {readOnly && (
          <p className="rounded-lg border border-slate-300 bg-slate-100 p-3 text-sm text-slate-700">
            Document đã được chốt (approved / rejected) nên không thể chỉnh sửa.
          </p>
        )}

        <div
          className={`rounded-lg border p-3 text-sm ${
            flags.length > 0
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {flags.length > 0 ? (
            <>
              <p className="font-medium">Rule engine phát hiện {flags.length} cảnh báo:</p>
              <ul className="mt-1 list-inside list-disc space-y-1">
                {flags.map((flag) => (
                  <li key={flag}>
                    <span className="font-mono text-xs">{flag}</span> — {flagMessages[flag]}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>Không có cờ cảnh báo theo rule engine. Dữ liệu vẫn cần người dùng duyệt trước khi chốt.</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Nhà cung cấp</span>
            <input
              className={fieldClass()}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  vendorName: event.target.value === "" ? null : event.target.value,
                }))
              }
              placeholder="Không xác định"
              type="text"
              value={form.vendorName ?? ""}
            />
          </label>

          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Số hóa đơn</span>
            <input
              className={fieldClass()}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  invoiceNumber: event.target.value === "" ? null : event.target.value,
                }))
              }
              placeholder="Không xác định"
              type="text"
              value={form.invoiceNumber ?? ""}
            />
          </label>

          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">
              Ngày phát hành
              {missingDate && <span className="ml-1 text-xs text-red-600">(thiếu ngày)</span>}
            </span>
            <input
              className={fieldClass(missingDate)}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  issuedDate: event.target.value === "" ? null : event.target.value,
                }))
              }
              type="date"
              value={form.issuedDate ?? ""}
            />
          </label>

          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Tiền tệ (3 ký tự)</span>
            <input
              className={fieldClass()}
              maxLength={3}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  currency: event.target.value.toUpperCase(),
                }))
              }
              type="text"
              value={form.currency}
            />
          </label>

          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">
              Tổng tiền (cents, số nguyên)
              {mismatch && <span className="ml-1 text-xs text-red-600">(lệch dòng hàng)</span>}
            </span>
            <input
              className={fieldClass(mismatch)}
              min={0}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  totalCents: toInt(event.target.value),
                }))
              }
              step={1}
              type="number"
              value={form.totalCents}
            />
          </label>

          <div
            className={`rounded-md border p-3 ${
              lowConfidence ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Độ tin cậy (AI)</span>
              <span className="font-medium">{form.confidence.toFixed(2)}</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full ${lowConfidence ? "bg-amber-500" : "bg-emerald-500"}`}
                style={{ width: `${confidencePercent}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">Ngưỡng cảnh báo: dưới 0,8.</p>
          </div>
        </div>

        <div
          className={`space-y-3 rounded-lg border p-3 ${
            mismatch ? "border-red-300 bg-red-50/40" : "border-slate-200"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Dòng hàng hóa</h3>
              <p className={`text-xs ${mismatch ? "text-red-600" : "text-slate-500"}`}>
                Tổng dòng hàng: {centsFormatter.format(lineItemsTotal)} cents
                {mismatch &&
                  ` — lệch ${difference > 0 ? "+" : ""}${centsFormatter.format(difference)} cents so với tổng tiền`}
              </p>
            </div>
            <button
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              onClick={addLineItem}
              type="button"
            >
              + Thêm dòng
            </button>
          </div>

          {form.lineItems.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có dòng hàng nào.</p>
          ) : (
            <div className="space-y-2">
              {form.lineItems.map((item, index) => (
                <div
                  className="grid gap-2 rounded-md border border-slate-200 bg-white p-2 sm:grid-cols-12"
                  key={index}
                >
                  <label className="space-y-1 text-xs sm:col-span-5">
                    <span className="font-medium text-slate-600">Mô tả</span>
                    <input
                      className={lineFieldClass(item.description.trim() === "")}
                      onChange={(event) =>
                        updateLineItem(index, { description: event.target.value })
                      }
                      placeholder="Tên hàng hóa/dịch vụ"
                      type="text"
                      value={item.description}
                    />
                  </label>
                  <label className="space-y-1 text-xs sm:col-span-2">
                    <span className="font-medium text-slate-600">Số lượng</span>
                    <input
                      className={lineFieldClass()}
                      min={0}
                      onChange={(event) =>
                        updateLineItem(index, { quantity: toNumber(event.target.value) })
                      }
                      step="any"
                      type="number"
                      value={item.quantity}
                    />
                  </label>
                  <label className="space-y-1 text-xs sm:col-span-2">
                    <span className="font-medium text-slate-600">Đơn giá (cents)</span>
                    <input
                      className={lineFieldClass()}
                      min={0}
                      onChange={(event) =>
                        updateLineItem(index, { unitPriceCents: toInt(event.target.value) })
                      }
                      step={1}
                      type="number"
                      value={item.unitPriceCents}
                    />
                  </label>
                  <label className="space-y-1 text-xs sm:col-span-2">
                    <span className="font-medium text-slate-600">Thành tiền (cents)</span>
                    <input
                      className={lineFieldClass()}
                      min={0}
                      onChange={(event) =>
                        updateLineItem(index, { amountCents: toInt(event.target.value) })
                      }
                      step={1}
                      type="number"
                      value={item.amountCents}
                    />
                  </label>
                  <div className="flex items-end sm:col-span-1">
                    <button
                      aria-label={`Xoá dòng ${index + 1}`}
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                      onClick={() => removeLineItem(index)}
                      type="button"
                    >
                      Xoá
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Chỉnh sửa chỉ diễn ra trên trình duyệt, chưa lưu vào database. Chức năng Duyệt / Từ chối và ghi AuditLog sẽ được nối ở bước tiếp theo.
        </div>

        <div className="flex justify-end gap-2">
          <button
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-500"
            disabled
            type="button"
          >
            Từ chối (bước sau)
          </button>
          <button
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white opacity-60"
            disabled
            type="button"
          >
            Duyệt (bước sau)
          </button>
        </div>
      </fieldset>
    </section>
  );
}
