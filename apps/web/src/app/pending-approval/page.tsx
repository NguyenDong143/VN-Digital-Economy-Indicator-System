"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, LogOut, RefreshCw } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { PtitCrestSvg, TcktLogoSvg } from "@/components/layout/PtitLogos";

export default function PendingApprovalPage() {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role === "LAB_ADMIN" || user.province_code) {
      router.replace("/dashboard");
    }
  }, [user, isLoading, router]);

  const handleRecheck = () => {
    setChecking(true);
    window.location.reload();
  };

  if (isLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] text-sm text-[#64748B]">
        Đang kiểm tra trạng thái tài khoản...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8FC] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 text-center">
        <div className="flex items-center justify-center gap-4 mb-5">
          <PtitCrestSvg size={42} />
          <TcktLogoSvg height={38} />
        </div>

        <div className="mx-auto w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mb-4">
          <Clock className="w-6 h-6 text-amber-600" />
        </div>

        <h1 className="text-xl font-bold text-[#0F172A] mb-2">
          Tài khoản đang chờ phê duyệt
        </h1>
        <p className="text-sm text-[#475569] leading-relaxed mb-5">
          Xin chào <span className="font-semibold text-[#0F172A]">{user.full_name}</span> ({user.email}).
          Tài khoản của bạn đã được tạo thành công nhưng chưa được Lab KTS gán đơn vị địa phương.
          Vui lòng liên hệ quản trị viên Lab KTS để được cấp quyền truy cập số liệu.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={handleRecheck}
            disabled={checking}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2942] text-white text-sm font-medium hover:bg-[#1E3A5F] disabled:opacity-60 transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
            Kiểm tra lại
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#CBD5E1] text-[#334155] text-sm font-medium hover:bg-[#F8FAFC] transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );
}
