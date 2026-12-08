"use client";

import React, { useRef, useState } from "react";
import { Download, Sparkles, Upload } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { SectorInputTable } from "@/components/tables/SectorInputTable";
import { useProvinceInput } from "@/hooks/useProvinceInput";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { apiClient } from "@/lib/api";
import { ExcelImportPreviewResponse, PeriodType } from "@/lib/types";

export default function DataEntryPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ExcelImportPreviewResponse | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [forecastBusy, setForecastBusy] = useState(false);
  const [forecastMsg, setForecastMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    periodType,
    setPeriodType,
    year,
    setYear,
    quarter,
    setQuarter,
    data,
    isLoading,
    isSaving,
    error,
    saveInputs,
    downloadTemplate,
    importExcel,
    reload,
  } = useProvinceInput("VN");

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    setActionError(null);
    try {
      const preview = await importExcel(file, true);
      setImportPreview(preview);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Import Excel thất bại. Vui lòng kiểm tra định dạng tệp.";
      setActionError(msg);
    } finally {
      setImportBusy(false);
      e.target.value = "";
    }
  };

  const handleAutoForecast = async () => {
    setForecastBusy(true);
    setForecastMsg(null);
    setActionError(null);
    try {
      const res = await apiClient.post<{ message: string }>("/inputs/VN/auto-forecast", null, {
        params: { year },
      });
      setForecastMsg(res.data.message);
      invalidateDashboardCache();
      await reload();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tính dự phóng tự động. Vui lòng kiểm tra dữ liệu kỳ gốc.";
      setActionError(msg);
    } finally {
      setForecastBusy(false);
    }
  };

  return (
    <RoleGuard>
      <AppShell>
        <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                Nhập liệu Sản lượng (GO) &amp; Giá trị gia tăng (VA) theo Quý
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Đơn vị: <strong className="text-[#0F172A]">Triệu VNĐ</strong>. Thay đổi số liệu và nhấn{" "}
                <strong className="text-[#0F172A]">Lưu thay đổi</strong> để tính lại toàn bộ hệ thống.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#F6F8FC] border border-[#E2E8F0] text-[#1E3A5F] focus:outline-none focus:border-[#3B76B8]"
              >
                <option value={2027}>Năm 2027</option>
                <option value={2026}>Năm 2026</option>
                <option value={2025}>Năm 2025</option>
              </select>

              <select
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value as PeriodType)}
                className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#F6F8FC] border border-[#E2E8F0] text-[#1E3A5F] focus:outline-none focus:border-[#3B76B8]"
              >
                <option value="QUARTER">Theo Quý</option>
                <option value="YEAR">Cả năm</option>
              </select>

              {periodType === "QUARTER" && (
                <select
                  value={quarter}
                  onChange={(e) => setQuarter(Number(e.target.value))}
                  className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#F6F8FC] border border-[#E2E8F0] text-[#1E3A5F] focus:outline-none focus:border-[#3B76B8]"
                >
                  <option value={1}>Quý 1 (Q1)</option>
                  <option value={2}>Quý 2 (Q2)</option>
                  <option value={3}>Quý 3 (Q3)</option>
                  <option value={4}>Quý 4 (Q4)</option>
                </select>
              )}

              <button
                type="button"
                disabled={forecastBusy}
                onClick={handleAutoForecast}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#2563A6] hover:bg-[#1D4E89] text-white transition-colors shadow-sm cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{forecastBusy ? "Đang tính..." : `Tự động Dự phóng Q3–Q4/${year}`}</span>
              </button>

              <button
                type="button"
                onClick={downloadTemplate}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#2563A6] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Mẫu .xlsx</span>
              </button>

              <button
                type="button"
                disabled={importBusy}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#0F172A] hover:bg-slate-800 text-white transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{importBusy ? "Đang nạp..." : "Import Excel"}</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleFileSelected}
              />
            </div>
          </div>

          {forecastMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
              {forecastMsg}
            </div>
          )}

          {importPreview && (
            <div
              className={`p-3 rounded-xl border text-xs ${
                importPreview.errors.length > 0
                  ? "bg-red-50 border-red-200 text-[#C81E25]"
                  : "bg-emerald-50 border-emerald-200 text-emerald-700"
              }`}
            >
              {importPreview.errors.length > 0 ? (
                <ul className="list-disc list-inside space-y-0.5">
                  {importPreview.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              ) : (
                <p className="font-semibold">Import Excel thành công và đã cập nhật vào cơ sở dữ liệu!</p>
              )}
            </div>
          )}

          {(error || actionError) && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {actionError || error}
            </div>
          )}

          {isLoading || !data ? (
            <div className="py-12 text-center text-sm text-[#64748B]">
              Đang tải biểu mẫu 22 ngành...
            </div>
          ) : (
            <SectorInputTable
              data={data}
              isSaving={isSaving}
              onSave={async (payload) => {
                await saveInputs(payload);
              }}
            />
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
