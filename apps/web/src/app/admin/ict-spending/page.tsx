"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Save } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { apiClient } from "@/lib/api";
import { IctSpendingYearResponse, ProvinceOption } from "@/lib/types";

export default function IctSpendingAdminPage() {
  const [year, setYear] = useState(2026);
  const [provinceCode, setProvinceCode] = useState("VN");
  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);
  const [data, setData] = useState<IctSpendingYearResponse | null>(null);
  const [draft, setDraft] = useState<Record<string, { vn: string; conv: string }>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<ProvinceOption[]>("/dashboard/provinces")
      .then((res) => setProvinces(res.data))
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get<IctSpendingYearResponse>(`/admin/ict-spending/${year}`, {
        params: { province_code: provinceCode },
      });
      setData(res.data);
      const next: Record<string, { vn: string; conv: string }> = {};
      for (const r of res.data.rows) {
        next[r.sector_code] = {
          vn: r.ict_national_rate ?? "",
          conv: r.conversion_factor ?? "",
        };
      }
      setDraft(next);
      setMessage(null);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tải dữ liệu Chi tiêu ICT.";
      setError(msg);
    }
  }, [year, provinceCode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiClient.put<IctSpendingYearResponse>(`/admin/ict-spending/${year}`, {
        province_code: provinceCode,
        rows: data.rows.map((r) => ({
          sector_code: r.sector_code,
          ict_national_rate: r.is_core_ict ? "100" : draft[r.sector_code]?.vn?.trim() || null,
          conversion_factor: r.is_core_ict ? "1" : draft[r.sector_code]?.conv?.trim() || null,
        })),
      });
      invalidateDashboardCache();
      setData(res.data);
      setMessage(`Đã lưu và quy đổi tỷ lệ Chi tiêu ICT cho ${res.data.province_name}.`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Lưu tỷ lệ Chi tiêu ICT thất bại.";
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <RoleGuard requiredRole="LAB_ADMIN">
      <AppShell>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] shadow-[0_1px_3px_rgba(15,30,61,0.04)] p-5 lg:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Link
                  href="/admin/params"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#1E3A5F]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Quay lại Tham số</span>
                </Link>
                <span className="text-[#CBD5E1]">•</span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#C81E25]">
                  Chỉ dành cho Lab KTS (Mật)
                </span>
              </div>
              <h1 className="text-base font-bold text-[#1E3A5F]">
                Quản trị Chi tiêu ICT cả nước &amp; Hệ số chuyển đổi tỉnh
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Thiết lập tỷ lệ chi tiêu ICT cả nước và hệ số điều chỉnh cho từng đơn vị hành chính
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={provinceCode}
                onChange={(e) => setProvinceCode(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F6F8FC] text-xs font-semibold text-[#1E3A5F] focus:outline-none focus:border-[#3B76B8]"
              >
                {provinces.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F6F8FC] text-xs font-semibold text-[#1E3A5F] focus:outline-none focus:border-[#3B76B8]"
              >
                {[2024, 2025, 2026, 2027].map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          {data && (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C81E25] hover:bg-[#A8181E] disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{isSaving ? "Đang lưu..." : "Lưu & Tính lại Chi tiêu ICT"}</span>
                </button>
              </div>

              {message && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
                  {message}
                </div>
              )}

              <div className="overflow-x-auto border border-[#E6ECF4] rounded-xl">
                <table className="w-full text-[13px] border-collapse text-left">
                  <thead className="bg-[#F6F8FB]">
                    <tr className="border-b border-[#E6ECF4] text-slate-600 uppercase text-[11px] font-bold">
                      <th className="px-3.5 py-3 w-20">Mã</th>
                      <th className="px-3.5 py-3">Ngành kinh tế</th>
                      <th className="px-3.5 py-3 text-right w-44">Chi tiêu ICT cả nước</th>
                      <th className="px-3.5 py-3 text-right w-44">Hệ số chuyển đổi</th>
                      <th className="px-3.5 py-3 text-right w-44">Chi tiêu ICT đơn vị</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((r) => (
                      <tr key={r.sector_code} className="hover:bg-slate-50">
                        <td
                          className={`px-3.5 py-2.5 font-bold ${
                            r.is_core_ict ? "text-[#C81E25]" : "text-[#0F172A]"
                          }`}
                        >
                          {r.sector_code}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#1E3A5F]">
                          <span>{r.sector_name}</span>
                          {r.is_core_ict && (
                            <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FDF2F2] text-[#C81E25]">
                              Lõi ICT
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            disabled={r.is_core_ict}
                            value={draft[r.sector_code]?.vn ?? ""}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                [r.sector_code]: { ...prev[r.sector_code], vn: e.target.value },
                              }))
                            }
                            className="w-full text-right tabular-nums font-medium text-[#0F172A] px-2.5 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:border-[#2563A6] focus:outline-none disabled:bg-[#F1F5F9] disabled:text-slate-500"
                          />
                        </td>
                        <td className="px-3.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            disabled={r.is_core_ict || provinceCode === "VN"}
                            value={draft[r.sector_code]?.conv ?? ""}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                [r.sector_code]: { ...prev[r.sector_code], conv: e.target.value },
                              }))
                            }
                            className="w-full text-right tabular-nums font-medium text-[#0F172A] px-2.5 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:border-[#2563A6] focus:outline-none disabled:bg-[#F1F5F9] disabled:text-slate-500"
                          />
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-[#2563A6]">
                          {r.ict_province_rate ? Number(r.ict_province_rate).toFixed(6) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </form>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
