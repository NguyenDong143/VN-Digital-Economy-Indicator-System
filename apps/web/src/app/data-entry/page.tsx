"use client";

import React, { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ShieldAlert, Sparkles, Upload, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { SectorInputTable } from "@/components/tables/SectorInputTable";
import { useAuth } from "@/hooks/useAuth";
import { usePeriod } from "@/hooks/usePeriod";
import { useProvinceInput } from "@/hooks/useProvinceInput";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { apiClient } from "@/lib/api";
import { AutoForecastResponse, ExcelImportPreviewResponse, ForecastQuarterPreview, PeriodType } from "@/lib/types";

function formatNumber(val: string | null | undefined): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (Number.isNaN(num)) return val;
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(num);
}

function ForecastQuarterSummaryCard({ preview }: { preview: ForecastQuarterPreview }) {
  return (
    <div className="rounded-xl border border-[#E6ECF4] bg-[#F8FAFC] p-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold uppercase tracking-wider text-[#1D4E89]">
          Quý {preview.quarter} (Q{preview.quarter})
        </span>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-slate-600">
          {preview.existing_filled_cells > 0
            ? `${preview.existing_filled_cells} ô đã có số`
            : "Chưa có số liệu"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="bg-white rounded-lg p-2.5 border border-[#E6ECF4]">
          <div className="text-[11px] text-slate-500">Tổng GO</div>
          <div className="font-bold text-[#0F172A] tabular-nums mt-0.5">{formatNumber(preview.total_go)}</div>
        </div>
        <div className="bg-white rounded-lg p-2.5 border border-[#E6ECF4]">
          <div className="text-[11px] text-slate-500">Tổng VA ngành</div>
          <div className="font-bold text-[#0F172A] tabular-nums mt-0.5">{formatNumber(preview.total_sector_va)}</div>
        </div>
        <div className="bg-white rounded-lg p-2.5 border border-[#E6ECF4]">
          <div className="text-[11px] text-slate-500">Thuế sản phẩm</div>
          <div className="font-bold text-[#0F172A] tabular-nums mt-0.5">{formatNumber(preview.product_tax)}</div>
        </div>
        <div className="bg-white rounded-lg p-2.5 border border-[#E6ECF4]">
          <div className="text-[11px] text-slate-500">Tổng GRDP / GDP</div>
          <div className="font-bold text-[#2563A6] tabular-nums mt-0.5">{formatNumber(preview.grdp_total)}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1D4E89] font-medium">
          Điền mới: <strong>{preview.cells_to_fill}</strong> ô
        </span>
        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium">
          Giữ nguyên: <strong>{preview.preserved_cells}</strong> ô
        </span>
        {preview.cells_to_overwrite > 0 && (
          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-semibold">
            Sẽ ghi đè: <strong>{preview.cells_to_overwrite}</strong> ô
          </span>
        )}
      </div>
    </div>
  );
}

export default function DataEntryPage() {
  const { user } = useAuth();
  const { selectedProvince } = usePeriod();
  const targetProvinceCode = user?.role === "LAB_ADMIN" ? selectedProvince : user?.province_code ?? null;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingExcelFile, setPendingExcelFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<ExcelImportPreviewResponse | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importCommitBusy, setImportCommitBusy] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [forecastBusy, setForecastBusy] = useState(false);
  const [forecastCommitBusy, setForecastCommitBusy] = useState(false);
  const [forecastPreview, setForecastPreview] = useState<AutoForecastResponse | null>(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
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
  } = useProvinceInput(targetProvinceCode);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    setActionError(null);
    setImportSuccessMsg(null);
    try {
      const preview = await importExcel(file, false);
      setImportPreview(preview);
      setPendingExcelFile(preview.errors.length === 0 ? file : null);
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

  const handleConfirmImport = async () => {
    if (!pendingExcelFile) return;
    setImportCommitBusy(true);
    setActionError(null);
    try {
      const res = await importExcel(pendingExcelFile, true);
      setImportPreview(null);
      setPendingExcelFile(null);
      if (res.committed) {
        setImportSuccessMsg("Import Excel thành công và đã cập nhật vào cơ sở dữ liệu!");
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể lưu dữ liệu từ Excel.";
      setActionError(msg);
    } finally {
      setImportCommitBusy(false);
    }
  };

  const loadForecastPreview = async (overwriteFlag: boolean) => {
    if (!targetProvinceCode) return;
    setForecastBusy(true);
    setActionError(null);
    try {
      const res = await apiClient.post<AutoForecastResponse>(
        `/inputs/${targetProvinceCode}/auto-forecast`,
        null,
        {
          params: { year, commit: false, overwrite_existing: overwriteFlag },
        }
      );
      setForecastPreview(res.data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tính dự phóng tự động. Vui lòng kiểm tra dữ liệu kỳ gốc.";
      setActionError(msg);
    } finally {
      setForecastBusy(false);
    }
  };

  const handleOpenForecastPreview = async () => {
    setOverwriteExisting(false);
    setForecastMsg(null);
    await loadForecastPreview(false);
  };

  const handleToggleOverwrite = async (checked: boolean) => {
    setOverwriteExisting(checked);
    await loadForecastPreview(checked);
  };

  const handleConfirmForecastCommit = async () => {
    if (!targetProvinceCode) return;
    setForecastCommitBusy(true);
    setActionError(null);
    try {
      const res = await apiClient.post<AutoForecastResponse>(
        `/inputs/${targetProvinceCode}/auto-forecast`,
        null,
        {
          params: { year, commit: true, overwrite_existing: overwriteExisting },
        }
      );
      setForecastPreview(null);
      setForecastMsg(res.data.message);
      invalidateDashboardCache();
      await reload();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Lưu dự phóng thất bại. Giao dịch đã được hoàn tác.";
      setActionError(msg);
    } finally {
      setForecastCommitBusy(false);
    }
  };

  return (
    <RoleGuard>
      <AppShell>
        {!targetProvinceCode ? (
          <div className="bg-white rounded-[20px] border border-amber-200 shadow-sm p-6 max-w-2xl mx-auto space-y-3">
            <div className="flex items-center gap-3 text-amber-800">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h2 className="text-base font-extrabold tracking-tight">
                Tài khoản đang ở chế độ chỉ xem — Chờ phê duyệt đơn vị nhập liệu
              </h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tài khoản <strong>{user?.email}</strong> vừa đăng ký thành công nhưng chưa được{" "}
              <strong>Lab KTS Admin</strong> phê duyệt và gán đơn vị nhập liệu (Quốc gia VN hoặc Tỉnh/Thành phố).
              Bạn vẫn có thể xem các trang Tổng quan KTS, Phân tích 22 Ngành và Kinh tế Vĩ mô.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                  Nhập liệu Sản lượng (GO) &amp; Giá trị gia tăng (VA) — {data?.province_name || targetProvinceCode}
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
                  onClick={handleOpenForecastPreview}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#2563A6] hover:bg-[#1D4E89] text-white transition-colors shadow-sm cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{forecastBusy ? "Đang tính..." : `Xem trước Dự phóng Q3–Q4/${year}`}</span>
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
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{forecastMsg}</span>
              </div>
            )}

            {importSuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{importSuccessMsg}</span>
              </div>
            )}

            {importPreview && importPreview.errors.length > 0 && (
              <div className="p-3 rounded-xl border text-xs bg-red-50 border-red-200 text-[#C81E25]">
                <ul className="list-disc list-inside space-y-0.5">
                  {importPreview.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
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
        )}

        {importPreview && importPreview.errors.length === 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
            <div className="bg-white rounded-2xl border border-[#E6ECF4] shadow-xl max-w-3xl w-full p-5 lg:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#0F172A]">
                    Xem trước dữ liệu Import Excel ({importPreview.province_code} •{" "}
                    {importPreview.period_type === "YEAR"
                      ? `Năm ${importPreview.year}`
                      : `Q${importPreview.quarter}/${importPreview.year}`}
                    )
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kiểm tra tổng hợp trước khi xác nhận ghi vào cơ sở dữ liệu.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImportPreview(null);
                    setPendingExcelFile(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#E6ECF4] bg-[#F8FAFC] p-3">
                  <div className="text-[11px] text-slate-500">Tổng GO</div>
                  <div className="font-bold text-[#0F172A] tabular-nums mt-0.5">
                    {formatNumber(importPreview.total_go)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E6ECF4] bg-[#F8FAFC] p-3">
                  <div className="text-[11px] text-slate-500">Tổng VA ngành</div>
                  <div className="font-bold text-[#0F172A] tabular-nums mt-0.5">
                    {formatNumber(importPreview.total_sector_va)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E6ECF4] bg-[#F8FAFC] p-3">
                  <div className="text-[11px] text-slate-500">Thuế sản phẩm</div>
                  <div className="font-bold text-[#0F172A] tabular-nums mt-0.5">
                    {formatNumber(importPreview.product_tax)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E6ECF4] bg-[#F8FAFC] p-3">
                  <div className="text-[11px] text-slate-500">Tổng GDP / GRDP</div>
                  <div className="font-bold text-[#2563A6] tabular-nums mt-0.5">
                    {formatNumber(importPreview.grdp_total)}
                  </div>
                </div>
              </div>

              {importPreview.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-0.5">
                  {importPreview.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}

              <div className="max-h-60 overflow-y-auto rounded-xl border border-[#E6ECF4]">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] text-slate-500 sticky top-0 border-b border-[#E6ECF4]">
                    <tr>
                      <th className="text-left px-3 py-2 font-bold">Mã</th>
                      <th className="text-left px-3 py-2 font-bold">Ngành kinh tế</th>
                      <th className="text-right px-3 py-2 font-bold">GO (Triệu VNĐ)</th>
                      <th className="text-right px-3 py-2 font-bold">VA (Triệu VNĐ)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6] tabular-nums">
                    {importPreview.sectors.map((s) => (
                      <tr key={s.sector_code}>
                        <td className="px-3 py-1.5 font-bold text-[#0F172A]">{s.sector_code}</td>
                        <td className="px-3 py-1.5 text-slate-700">{s.sector_name}</td>
                        <td className="px-3 py-1.5 text-right">{formatNumber(s.go_value)}</td>
                        <td className="px-3 py-1.5 text-right">{formatNumber(s.va_value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setImportPreview(null);
                    setPendingExcelFile(null);
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={importCommitBusy}
                  onClick={handleConfirmImport}
                  className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-[#C81E25] hover:bg-[#A6171D] cursor-pointer"
                >
                  {importCommitBusy ? "Đang ghi..." : "Xác nhận ghi vào CSDL"}
                </button>
              </div>
            </div>
          </div>
        )}

        {forecastPreview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
            <div className="bg-white rounded-2xl border border-[#E6ECF4] shadow-xl max-w-2xl w-full p-5 lg:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#0F172A]">
                    Xem trước Dự phóng Q3 &amp; Q4/{forecastPreview.year}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mặc định hệ thống bảo vệ toàn bộ số thực tế đã nhập và chỉ điền vào các ô còn trống. Cả Q3 và Q4 sẽ được lưu nguyên tử trong cùng một giao dịch.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForecastPreview(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <ForecastQuarterSummaryCard preview={forecastPreview.q3} />
                <ForecastQuarterSummaryCard preview={forecastPreview.q4} />
              </div>

              {(forecastPreview.q3.existing_filled_cells > 0 || forecastPreview.q4.existing_filled_cells > 0) && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/70 text-xs text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overwriteExisting}
                    disabled={forecastBusy || forecastCommitBusy}
                    onChange={(e) => handleToggleOverwrite(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-[#C81E25] focus:ring-[#C81E25]"
                  />
                  <span>
                    <strong className="inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                      Ghi đè cả các ô đã có số thực tế
                    </strong>
                    <span className="block text-[11px] text-amber-800/90 mt-0.5">
                      Nếu không chọn, các ô thực tế đã nhập ở Q3/Q4 sẽ được giữ nguyên hoàn toàn.
                    </span>
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6ECF4]">
                <button
                  type="button"
                  disabled={forecastCommitBusy}
                  onClick={() => setForecastPreview(null)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={forecastBusy || forecastCommitBusy}
                  onClick={handleConfirmForecastCommit}
                  className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-[#2563A6] hover:bg-[#1D4E89] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {forecastCommitBusy ? "Đang lưu Q3 & Q4..." : "Xác nhận lưu dự phóng Q3 & Q4"}
                </button>
              </div>
            </div>
          </div>
        )}
      </AppShell>
    </RoleGuard>
  );
}
