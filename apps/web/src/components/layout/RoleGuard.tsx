"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { UserRole } from "@/lib/types";

export function RoleGuard({
  children,
  requiredRole,
}: {
  children: React.ReactNode;
  requiredRole?: UserRole;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== "LAB_ADMIN" && !user.province_code) {
      router.replace("/pending-approval");
      return;
    }
    if (requiredRole && user.role !== requiredRole) {
      router.replace("/dashboard");
    }
  }, [user, isLoading, requiredRole, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] text-sm text-[#64748B]">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (user.role !== "LAB_ADMIN" && !user.province_code) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] text-sm text-[#64748B]">
        Đang chuyển tới trang chờ phê duyệt...
      </div>
    );
  }

  if (requiredRole && user.role !== requiredRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] text-sm text-[#C81E25] font-medium">
        Bạn không có quyền truy cập khu vực quản trị Lab KTS.
      </div>
    );
  }

  return <>{children}</>;
}
