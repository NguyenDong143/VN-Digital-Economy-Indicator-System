"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Save, ShieldCheck, UserCheck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { apiClient } from "@/lib/api";
import { AdminProvinceOption, AdminUser, AdminUsersListResponse, UserRole } from "@/lib/types";

interface UserDraft {
  role: UserRole;
  province_code: string;
  is_active: boolean;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [provinces, setProvinces] = useState<AdminProvinceOption[]>([]);
  const [drafts, setDrafts] = useState<Record<number, UserDraft>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<AdminUsersListResponse>("/admin/users");
      setUsers(res.data.users);
      setProvinces(res.data.provinces);
      const nextDrafts: Record<number, UserDraft> = {};
      for (const u of res.data.users) {
        nextDrafts[u.id] = {
          role: u.role,
          province_code: u.province_code ?? "",
          is_active: u.is_active,
        };
      }
      setDrafts(nextDrafts);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tải danh sách tài khoản.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleSaveUser = async (userId: number) => {
    const draft = drafts[userId];
    if (!draft) return;
    setSavingId(userId);
    setMessage(null);
    setError(null);
    try {
      await apiClient.patch<AdminUser>(`/admin/users/${userId}`, {
        role: draft.role,
        province_code: draft.province_code || null,
        clear_province: draft.province_code === "",
        is_active: draft.is_active,
      });
      await loadUsers();
      setMessage("Đã cập nhật phân quyền tài khoản thành công.");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Cập nhật phân quyền thất bại.";
      setError(msg);
    } finally {
      setSavingId(null);
    }
  };

  const pendingCount = users.filter((u) => u.role !== "LAB_ADMIN" && !u.province_code).length;

  return (
    <RoleGuard requiredRole="LAB_ADMIN">
      <AppShell>
        <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#C81E25]" />
                Phê duyệt Tài khoản &amp; Phân quyền Đơn vị Nhập liệu
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Tài khoản tự đăng ký mặc định chưa có quyền ghi dữ liệu quốc gia (VN) hoặc địa phương cho đến khi Lab KTS Admin gán đơn vị tại đây.
              </p>
            </div>

            {pendingCount > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">
                <UserCheck className="w-4 h-4" />
                <span>{pendingCount} tài khoản chờ gán đơn vị</span>
              </div>
            )}
          </div>

          {message && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="py-10 text-center text-sm text-slate-500">Đang tải danh sách tài khoản...</div>
          ) : (
            <div className="overflow-x-auto border border-[#E6ECF4] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E6ECF4] text-[#475569] font-bold">
                    <th className="py-3 px-4">Người dùng</th>
                    <th className="py-3 px-4">Vai trò</th>
                    <th className="py-3 px-4">Đơn vị được phép nhập liệu</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6ECF4]">
                  {users.map((u) => {
                    const draft = drafts[u.id] ?? {
                      role: u.role,
                      province_code: u.province_code ?? "",
                      is_active: u.is_active,
                    };
                    const isPending = u.role !== "LAB_ADMIN" && !u.province_code;
                    return (
                      <tr key={u.id} className={isPending ? "bg-amber-50/40" : "hover:bg-slate-50/60"}>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#0F172A] flex items-center gap-2">
                            <span>{u.full_name}</span>
                            {isPending && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                Chờ phê duyệt
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={draft.role}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [u.id]: { ...draft, role: e.target.value as UserRole },
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F172A]"
                          >
                            <option value="PROVINCE_USER">Chuyên viên / Địa phương</option>
                            <option value="LAB_ADMIN">Lab KTS Admin</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={draft.province_code}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [u.id]: { ...draft, province_code: e.target.value },
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F172A] min-w-[210px]"
                          >
                            <option value="">Chưa gán (Chỉ xem)</option>
                            {provinces.map((p) => (
                              <option key={p.code} value={p.code}>
                                {p.code} — {p.name}
                                {p.is_national ? " (Quốc gia)" : ""}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.is_active}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: { ...draft, is_active: e.target.checked },
                                }))
                              }
                              className="rounded border-slate-300 text-[#2563A6]"
                            />
                            <span className={draft.is_active ? "text-emerald-700 font-semibold" : "text-slate-400"}>
                              {draft.is_active ? "Hoạt động" : "Đã khóa"}
                            </span>
                          </label>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={savingId === u.id}
                            onClick={() => handleSaveUser(u.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#2563A6] hover:bg-[#1D4E89] text-white transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingId === u.id ? "Đang lưu..." : "Lưu"}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
