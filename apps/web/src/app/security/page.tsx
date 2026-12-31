"use client";

import React, { useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { useAuth } from "@/hooks/useAuth";
import { apiClient, storeAuthSession } from "@/lib/api";
import {
  STRONG_PASSWORD_HINT,
  STRONG_PASSWORD_MIN_LENGTH,
  validateStrongPassword,
} from "@/lib/security";
import { User } from "@/lib/types";

export default function SecurityPage() {
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);

    if (!currentPassword) {
      setError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    const passwordError = validateStrongPassword(newPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Mật khẩu mới và xác nhận mật khẩu không khớp.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Mật khẩu mới phải khác mật khẩu hiện tại.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient.post<{
        status: string;
        message: string;
        access_token?: string;
        refresh_token?: string;
        user?: User;
      }>("/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (res.data.access_token && res.data.refresh_token) {
        storeAuthSession(res.data.access_token, res.data.refresh_token, res.data.user ?? user);
      }
      setMessage(res.data.message || "Đã đổi mật khẩu thành công.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Đổi mật khẩu thất bại. Vui lòng thử lại.";
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <RoleGuard>
      <AppShell>
        <div className="max-w-2xl space-y-5">
          <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
            <div className="flex items-start gap-3 pb-4 border-b border-[#E6ECF4]">
              <div className="w-10 h-10 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#C81E25]" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                  Quản lý Bảo mật Tài khoản
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đổi mật khẩu cho tài khoản <span className="font-semibold text-[#0F172A]">{user?.email}</span>{" "}
                  ({user?.role === "LAB_ADMIN" ? "Lab KTS Admin" : user?.province_name || "Chuyên viên"}).
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Mật khẩu hiện tại
                </label>
                <div className="relative">
                  <input
                    type={showCurrent ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu đang sử dụng"
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4E89]/25 focus:border-[#1D4E89]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    aria-label={showCurrent ? "Ẩn mật khẩu hiện tại" : "Hiện mật khẩu hiện tại"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Mật khẩu mới
                </label>
                <div className="relative">
                  <input
                    type={showNew ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={STRONG_PASSWORD_MIN_LENGTH}
                    placeholder={`Tối thiểu ${STRONG_PASSWORD_MIN_LENGTH} ký tự`}
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4E89]/25 focus:border-[#1D4E89]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? "Ẩn mật khẩu mới" : "Hiện mật khẩu mới"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">{STRONG_PASSWORD_HINT}</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Xác nhận mật khẩu mới
                </label>
                <input
                  type={showNew ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Nhập lại mật khẩu mới"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4E89]/25 focus:border-[#1D4E89]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2942] hover:bg-[#1E3A5F] disabled:opacity-60 text-white text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{isSubmitting ? "Đang cập nhật..." : "Cập nhật mật khẩu"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </AppShell>
    </RoleGuard>
  );
}
