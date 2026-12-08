"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Save } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { apiClient } from "@/lib/api";
import { DtiBetaYearResponse, IctSpendingYearResponse } from "@/lib/types";

export default function AdminParamsPage() {
  const [year, setYear] = useState(2026);
  const [betaVnInput, setBetaVnInput] = useState("");
  const [dtiVnAvg, setDtiVnAvg] = useState("");
  const [dtiData, setDtiData] = useState<DtiBetaYearResponse | null>(null);
  const [ictData, setIctData] = useState<IctSpendingYearResponse | null>(null);
  const [ictDraft, setIctDraft] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [dtiRes, ictRes] = await Promise.all([
        apiClient.get<DtiBetaYearResponse>(`/admin/dti-beta/${year}`),
        apiClient.get<IctSpendingYearResponse>(`/admin/ict-spending/${year}`, {
          params: { province_code: "VN" },
        }),
      ]);
      setDtiData(dtiRes.data);
      setBetaVnInput(dtiRes.data.beta_vn_input ?? "");
      setDtiVnAvg(dtiRes.data.dti_vn_average ?? "");

      setIctData(ictRes.data);
      const map: Record<string, string> = {};
      for (const r of ictRes.data.rows) {
        map[r.sector_code] = r.ict_national_rate ?? "";
      }
      setIctDraft(map);
      setMessage(null);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tải tham số Beta & ICT.";
      setError(msg);
    }
  }, [year]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dtiData || !ictData) return;
    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      await Promise.all([
        apiClient.put(`/admin/dti-beta/${year}`, {
          beta_vn_input: betaVnInput,
          provinces: dtiData.provinces.map((p) => ({
            province_code: p.province_code,
            dti_value: p.dti_value,
          })),
        }),
        apiClient.put(`/admin/ict-spending/${year}`, {
          province_code: "VN",
          rows: ictData.rows.map((r) => ({
            sector_code: r.sector_code,
            ict_national_rate: r.is_core_ict ? "100" : ictDraft[r.sector_code]?.trim() || null,
            conversion_factor: "1",
          })),
        }),
      ]);
      invalidateDashboardCache();
      await loadAll();
      setMessage("Đã lưu tham số Beta & ICT và tính toán lại toàn bộ hệ thống!");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Lưu tham số thất bại. Vui lòng kiểm tra lại giá trị nhập.";
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <RoleGuard requiredRole="LAB_ADMIN">
      <AppShell>
        <form
          onSubmit={handleSave}
          className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                Tham số Hệ số Beta &amp; Tỷ lệ Chi tiêu ICT Quốc gia
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Cấu hình hệ số Beta quốc gia và tỷ lệ chi tiêu ICT tham chiếu cho 22 ngành kinh tế
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#F6F8FC] border border-[#E2E8F0] text-[#1E3A5F]"
              >
                <option value={2027}>Năm 2027</option>
                <option value={2026}>Năm 2026</option>
                <option value={2025}>Năm 2025</option>
              </select>
              <Link
                href="/admin/dti-beta"
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#F1F5FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#1E3A5F]"
              >
                Chi tiết DTI 34 Tỉnh
              </Link>
              <Link
                href="/admin/ict-spending"
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#F1F5FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#1E3A5F]"
              >
                Chi tiêu ICT Tỉnh
              </Link>
              <Link
                href="/admin/sectors"
                className="px-3 py-2 rounded-lg text-xs font-medium bg-[#F1F5FA] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[#1E3A5F]"
              >
                Quản lý 22 Ngành
              </Link>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#C81E25] hover:bg-[#A8181E] text-white transition-colors shadow-sm cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? "Đang lưu..." : "Lưu tham số & Tính lại"}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          {message && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
              {message}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-[#F6F8FB] border border-[#E6ECF4]">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Hệ số Beta Việt Nam (Đã chuẩn hóa theo thang % ICT)
              </label>
              <input
                type="number"
                step="0.0000001"
                required
                value={betaVnInput}
                onChange={(e) => setBetaVnInput(e.target.value)}
                className="w-full tabular-nums text-sm font-bold px-3 py-2 rounded-lg bg-white border border-[#E6ECF4] text-[#0F172A] focus:outline-none focus:border-[#2563A6]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Chỉ số DTI Việt Nam (Trung bình cộng 34 tỉnh tham chiếu)
              </label>
              <input
                type="text"
                readOnly
                value={dtiVnAvg ? Number(dtiVnAvg).toFixed(6) : "—"}
                className="w-full tabular-nums text-sm font-bold px-3 py-2 rounded-lg bg-[#F1F5F9] border border-[#E6ECF4] text-[#2563A6]"
              />
            </div>
          </div>

          {ictData && (
            <div className="overflow-x-auto border border-[#E6ECF4] rounded-xl">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-[#F6F8FB]">
                  <tr className="border-b border-[#E6ECF4] text-slate-600 uppercase text-[11px] font-bold tracking-wider">
                    <th className="py-3 px-3.5 w-16">Mã</th>
                    <th className="py-3 px-3.5">Tên ngành kinh tế</th>
                    <th className="py-3 px-3.5 w-32">Phân loại</th>
                    <th className="py-3 px-3.5 text-right w-52">Tỷ lệ Chi tiêu ICT (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ictData.rows.map((r) => (
                    <tr key={r.sector_code} className="hover:bg-slate-50">
                      <td
                        className={`py-2.5 px-3.5 font-bold ${
                          r.is_core_ict ? "text-[#C81E25]" : "text-[#0F172A]"
                        }`}
                      >
                        {r.sector_code}
                      </td>
                      <td className="py-2.5 px-3.5 text-[#0F172A]">{r.sector_name}</td>
                      <td className="py-2.5 px-3.5">
                        {r.is_core_ict ? (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FFF1F2] text-[#C81E25] font-bold">
                            Lõi ICT
                          </span>
                        ) : (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563A6] font-semibold">
                            Lan tỏa
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-3.5 text-right">
                        {r.is_core_ict ? (
                          <span className="px-2.5 py-1 rounded-lg bg-[#FFF1F2] text-[#C81E25] tabular-nums font-bold">
                            100,00% (Khóa lõi)
                          </span>
                        ) : (
                          <input
                            type="number"
                            step="0.000001"
                            value={ictDraft[r.sector_code] ?? ""}
                            onChange={(e) =>
                              setIctDraft((prev) => ({
                                ...prev,
                                [r.sector_code]: e.target.value,
                              }))
                            }
                            className="w-36 text-right tabular-nums font-medium text-[#0F172A] px-2.5 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </form>
      </AppShell>
    </RoleGuard>
  );
}
