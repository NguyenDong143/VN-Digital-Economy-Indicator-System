"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { apiClient } from "@/lib/api";
import { SectorOut } from "@/lib/types";

export default function SectorsAdminPage() {
  const [sectors, setSectors] = useState<SectorOut[]>([]);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newCore, setNewCore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSectors = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.get<SectorOut[]>("/admin/sectors");
      setSectors(res.data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tải danh mục ngành.";
      setError(msg);
    }
  }, []);

  useEffect(() => {
    loadSectors();
  }, [loadSectors]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newName.trim()) return;
    setError(null);
    try {
      await apiClient.post("/admin/sectors", {
        code: newCode.trim(),
        name: newName.trim(),
        is_core_ict: newCore,
        display_order: sectors.length + 1,
        is_active: true,
      });
      setNewCode("");
      setNewName("");
      setNewCore(false);
      invalidateDashboardCache();
      await loadSectors();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể thêm ngành mới.";
      setError(msg);
    }
  };

  const toggleCore = async (s: SectorOut) => {
    setError(null);
    try {
      await apiClient.put(`/admin/sectors/${s.id}`, { is_core_ict: !s.is_core_ict });
      invalidateDashboardCache();
      await loadSectors();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể cập nhật phân loại lõi ICT.";
      setError(msg);
    }
  };

  const toggleActive = async (s: SectorOut) => {
    setError(null);
    try {
      await apiClient.put(`/admin/sectors/${s.id}`, { is_active: !s.is_active });
      invalidateDashboardCache();
      await loadSectors();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể cập nhật trạng thái ngành.";
      setError(msg);
    }
  };

  return (
    <RoleGuard requiredRole="LAB_ADMIN">
      <AppShell>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] shadow-[0_1px_3px_rgba(15,30,61,0.04)] p-5 lg:p-6 space-y-5">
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
                Chỉ dành cho Lab KTS
              </span>
            </div>
            <h1 className="text-base font-bold text-[#1E3A5F]">
              Quản lý Danh mục Ngành Kinh tế động &amp; Cờ Lõi ICT
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Dễ dàng điều chỉnh khi Tổng cục Thống kê (GSO) cập nhật phân ngành mới
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          <form
            onSubmit={handleCreate}
            className="p-4 rounded-xl bg-[#F6F8FC] border border-[#E2E8F0] flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                Mã ngành
              </label>
              <input
                type="text"
                placeholder="N23"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="w-28 px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] text-xs font-mono focus:outline-none focus:border-[#3B76B8]"
              />
            </div>
            <div className="flex-1 min-w-64">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                Tên ngành kinh tế
              </label>
              <input
                type="text"
                placeholder="Tên ngành mới..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] text-xs focus:outline-none focus:border-[#3B76B8]"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#1E3A5F] pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newCore}
                onChange={(e) => setNewCore(e.target.checked)}
                className="accent-[#C81E25]"
              />
              <span>Ngành lõi ICT</span>
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#132952] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm ngành</span>
            </button>
          </form>

          <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
            <table className="w-full text-xs border-collapse text-left">
              <thead className="bg-[#F1F5FA]">
                <tr className="border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px]">
                  <th className="px-3.5 py-3 w-24">Mã</th>
                  <th className="px-3.5 py-3">Tên ngành kinh tế</th>
                  <th className="px-3.5 py-3 text-center w-36">Lõi ICT</th>
                  <th className="px-3.5 py-3 text-center w-36">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7]">
                {sectors.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F6F8FC]">
                    <td
                      className={`px-3.5 py-2.5 font-mono font-semibold ${
                        s.is_core_ict ? "text-[#C81E25]" : "text-[#1E3A5F]"
                      }`}
                    >
                      {s.code}
                    </td>
                    <td className="px-3.5 py-2.5 text-[#1E3A5F]">{s.name}</td>
                    <td className="px-3.5 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleCore(s)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          s.is_core_ict
                            ? "bg-[#FDF2F2] text-[#C81E25]"
                            : "bg-[#EEF5FC] text-[#3B76B8]"
                        }`}
                      >
                        {s.is_core_ict ? "Lõi ICT" : "Ngoài ICT"}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleActive(s)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          s.is_active
                            ? "bg-[#059669]/15 text-[#059669]"
                            : "bg-[#C81E25]/10 text-[#C81E25]"
                        }`}
                      >
                        {s.is_active ? "Đang dùng" : "Đã ẩn"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </AppShell>
    </RoleGuard>
  );
}
