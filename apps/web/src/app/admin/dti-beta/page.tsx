"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Save } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { apiClient } from "@/lib/api";
import { DtiBetaYearResponse } from "@/lib/types";

export default function DtiBetaAdminPage() {
  const [year, setYear] = useState(2026);
  const [data, setData] = useState<DtiBetaYearResponse | null>(null);
  const [betaVnInput, setBetaVnInput] = useState("");
  const [dtiDraft, setDtiDraft] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get<DtiBetaYearResponse>(`/admin/dti-beta/${year}`);
      setData(res.data);
      setBetaVnInput(res.data.beta_vn_input ?? "");
      const map: Record<string, string> = {};
      for (const p of res.data.provinces) {
        map[p.province_code] = p.dti_value ?? "";
      }
      setDtiDraft(map);
      setMessage(null);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tải dữ liệu DTI & Beta.";
      setError(msg);
    }
  }, [year]);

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
      const res = await apiClient.put<DtiBetaYearResponse>(`/admin/dti-beta/${year}`, {
        beta_vn_input: betaVnInput,
        provinces: data.provinces.map((p) => ({
          province_code: p.province_code,
          dti_value: dtiDraft[p.province_code]?.trim() || null,
        })),
      });
      invalidateDashboardCache();
      setData(res.data);
      setMessage("Đã tính lại DTI Việt Nam và Beta 34 tỉnh/thành phố.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Lưu dữ liệu DTI & Beta thất bại.";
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
                Quản trị Chỉ số DTI 34 Tỉnh &amp; Hệ số Beta Quốc gia
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Cập nhật chỉ số DTI của 34 tỉnh/thành phố và đồng bộ hệ số quy đổi cấp địa phương
              </p>
            </div>

            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="text-xs font-semibold px-3 py-2 rounded-lg bg-[#F6F8FC] border border-[#E2E8F0] text-[#1E3A5F] focus:outline-none focus:border-[#3B76B8]"
            >
              {[2024, 2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  Năm {y}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          {data && (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-[#F6F8FC] border border-[#E2E8F0] items-end">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Beta Việt Nam (Nhập tay)
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={betaVnInput}
                    onChange={(e) => setBetaVnInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6ECF4] bg-white tabular-nums text-sm font-bold text-[#0F172A] focus:outline-none focus:border-[#2563A6]"
                  />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    DTI Việt Nam (Trung bình cộng)
                  </p>
                  <div className="px-3 py-2 rounded-lg bg-[#F1F5F9] border border-[#E6ECF4] tabular-nums text-sm font-bold text-[#2563A6]">
                    {data.dti_vn_average ? Number(data.dti_vn_average).toFixed(6) : "—"}
                  </div>
                </div>
                <div className="flex md:justify-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#C81E25] hover:bg-[#A8181E] disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{isSaving ? "Đang tính & lưu..." : "Lưu & Tính lại Beta 34 tỉnh"}</span>
                  </button>
                </div>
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
                      <th className="px-3.5 py-3 w-24">Mã</th>
                      <th className="px-3.5 py-3">Tỉnh / Thành phố</th>
                      <th className="px-3.5 py-3 text-right w-44">DTI (Nhập)</th>
                      <th className="px-3.5 py-3 text-right w-52">Beta quy đổi (Hệ thống tính)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.provinces.map((p) => (
                      <tr key={p.province_code} className="hover:bg-slate-50">
                        <td className="px-3.5 py-2.5 font-bold text-[#0F172A]">
                          {p.province_code}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#0F172A]">{p.province_name}</td>
                        <td className="px-3.5 py-1.5">
                          <input
                            type="number"
                            step="any"
                            value={dtiDraft[p.province_code] ?? ""}
                            onChange={(e) =>
                              setDtiDraft((prev) => ({ ...prev, [p.province_code]: e.target.value }))
                            }
                            className="w-full text-right tabular-nums font-medium text-[#0F172A] px-2.5 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-[#2563A6]">
                          {p.beta_calculated ? Number(p.beta_calculated).toFixed(8) : "—"}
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
