"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ChevronsLeft,
  FileClock,
  GitCompareArrows,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { buildPeriodMeta, PERIOD_KEYS, PeriodKey, usePeriod } from "@/hooks/usePeriod";
import { ProvinceOption } from "@/lib/types";
import { PtitCrestSvg } from "@/components/layout/PtitLogos";

interface NavItem {
  href: string;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan KTS Quý", group: "Phân tích & Báo cáo", icon: LayoutDashboard },
  { href: "/sectors", label: "Phân tích 22 Ngành", group: "Phân tích & Báo cáo", icon: BarChart3 },
  { href: "/macro", label: "Kinh tế Vĩ mô", group: "Phân tích & Báo cáo", icon: TrendingUp },
  { href: "/compare", label: "So sánh Liên tỉnh", group: "Phân tích & Báo cáo", icon: GitCompareArrows },
  { href: "/data-entry", label: "Nhập liệu GO & VA", group: "Quản trị & Dữ liệu", icon: Table2 },
  { href: "/security", label: "Bảo mật & Mật khẩu", group: "Quản trị & Dữ liệu", icon: KeyRound },
  { href: "/admin/params", label: "Tham số Beta & ICT", group: "Quản trị & Dữ liệu", icon: SlidersHorizontal, adminOnly: true },
  { href: "/admin/users", label: "Phê duyệt Tài khoản", group: "Quản trị & Dữ liệu", icon: Users, adminOnly: true },
  { href: "/admin/audit-logs", label: "Nhật ký bảo mật", group: "Quản trị & Dữ liệu", icon: FileClock, adminOnly: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const {
    selectedProvince,
    setSelectedProvince,
    selectedYear,
    setSelectedYear,
    availableYears,
    selectedPeriod,
    setSelectedPeriod,
    forecastMap,
    unit,
    setUnit,
    meta,
  } = usePeriod();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);

  const isAdmin = user?.role === "LAB_ADMIN";

  useEffect(() => {
    if (!isAdmin) return;
    apiClient
      .get<ProvinceOption[]>("/dashboard/provinces")
      .then((res) => setProvinces(res.data))
      .catch(() => {});
  }, [isAdmin]);

  const yearOptions = Array.from(new Set([...availableYears, selectedYear, 2025, 2026])).sort((a, b) => a - b);

  const matchesNavItem = (item: NavItem) =>
    pathname === item.href ||
    pathname.startsWith(`${item.href}/`) ||
    (item.href === "/admin/params" &&
      pathname.startsWith("/admin/") &&
      !pathname.startsWith("/admin/users") &&
      !pathname.startsWith("/admin/audit-logs"));
  const currentItem = NAV_ITEMS.find(matchesNavItem) || NAV_ITEMS[0];

  const initials = (user?.full_name || "VN")
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  const renderGroup = (groupName: string) => {
    const items = NAV_ITEMS.filter((i) => i.group === groupName);
    return (
      <div className="space-y-1">
        {!collapsed && (
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#1D4E89]/70">
            {groupName}
          </div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = matchesNavItem(item);
          const isLocked = Boolean(item.adminOnly && !isAdmin);

          if (isLocked) {
            return (
              <div
                key={item.href}
                title="Chỉ tài khoản Lab KTS Admin mới có quyền truy cập mục này"
                className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-slate-500 opacity-75 cursor-not-allowed ${
                  collapsed ? "justify-center px-0" : ""
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0 text-slate-400" />
                {!collapsed && (
                  <>
                    <span className="truncate">{item.label}</span>
                    <Lock className="w-3.5 h-3.5 ml-auto text-slate-400 shrink-0" />
                  </>
                )}
              </div>
            );
          }

          return (
            <div key={item.href} className="relative group">
              <Link
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] transition-all ${
                  collapsed ? "justify-center px-0" : ""
                } ${
                  isActive
                    ? "font-bold bg-white text-[#C81E25] shadow-sm border border-[#FECDD3]/70"
                    : "font-medium text-slate-700 hover:bg-white/65 hover:text-[#0F172A]"
                }`}
              >
                <span
                  className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#C81E25] transition-opacity ${
                    isActive && !collapsed ? "opacity-100" : "opacity-0"
                  }`}
                />
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive ? "text-[#C81E25]" : "text-slate-600 group-hover:text-[#0F172A]"
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
              {collapsed && (
                <div className="pointer-events-none hidden lg:block absolute left-[70px] top-1/2 -translate-y-1/2 -translate-x-1 opacity-0 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 bg-[#0F172A] text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap z-50 shadow-lg">
                  {item.label}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full flex bg-[#F6F8FB]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#091328]/45 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsible Tinted Gradient Sidebar (260px <-> 74px) */}
      <aside
        style={{ width: collapsed ? 74 : 260 }}
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen shrink-0 transition-[width,transform] duration-200 sb-tinted text-slate-700 flex flex-col justify-between select-none overflow-hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Subtle Top Brand Accent Bar */}
        <div className="h-1 w-full bg-gradient-to-r from-[#C81E25] via-[#3B82C4] to-[#1D4E89] shrink-0" />

        <div className="flex flex-col min-h-0 flex-1">
          <div
            className={`h-16 px-4 flex items-center border-b border-[#BFDBFE]/70 bg-white/45 backdrop-blur-sm shrink-0 ${
              collapsed ? "justify-center" : "justify-between"
            }`}
          >
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-white/95 border border-[#FECDD3] p-1 flex items-center justify-center shrink-0 shadow-xs">
                <PtitCrestSvg size={26} />
              </div>
              {!collapsed && (
                <div className="truncate">
                  <div className="font-extrabold text-sm tracking-tight text-[#0F172A] leading-tight flex items-center gap-1.5">
                    <span>VN-KTS</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/90 text-[#2563A6] border border-[#BFDBFE]/80">
                      TCKT
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">Kinh tế số Quốc gia</div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title="Thu gọn / Mở rộng thanh điều hướng"
              className={`hidden lg:flex w-7 h-7 rounded-lg bg-white/80 hover:bg-white border border-[#BFDBFE]/80 items-center justify-center text-slate-600 hover:text-[#0F172A] transition-colors shrink-0 shadow-xs cursor-pointer ${
                collapsed ? "hidden" : ""
              }`}
            >
              <ChevronsLeft className="w-4 h-4 transition-transform duration-200" />
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-white/70 text-slate-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {collapsed && (
            <div className="hidden lg:flex justify-center pt-2.5">
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                title="Mở rộng thanh điều hướng"
                className="w-8 h-7 rounded-lg bg-white/80 hover:bg-white border border-[#BFDBFE]/80 flex items-center justify-center text-slate-600 hover:text-[#0F172A] shadow-xs cursor-pointer"
              >
                <ChevronsLeft className="w-4 h-4 rotate-180" />
              </button>
            </div>
          )}

          <nav className="p-3 space-y-6 overflow-y-auto flex-1">
            {renderGroup("Phân tích & Báo cáo")}
            {renderGroup("Quản trị & Dữ liệu")}
          </nav>
        </div>

        {/* Sidebar Footer: Model Status + User Card */}
        <div className="p-3 border-t border-[#BFDBFE]/70 bg-white/35 backdrop-blur-sm space-y-2.5 shrink-0">
          {!collapsed ? (
            <>
              <div className="px-3 py-2 rounded-xl bg-white/80 border border-white shadow-xs flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-[11px] font-semibold text-slate-700 truncate">
                    Mô hình GO • 22 Ngành
                  </span>
                </div>
                <span className="tabular-nums text-[10px] font-bold text-[#2563A6] bg-[#EFF6FF] px-1.5 py-0.5 rounded border border-[#BFDBFE]/80 shrink-0">
                  {isAdmin ? "Lab RBAC" : "2 Lõi · 20 LT"}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-white/85 border border-white shadow-sm space-y-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0F172A] to-[#1D4E89] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#0F172A] truncate">
                      {user?.full_name || "Người dùng"}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate font-mono">
                      {user?.email}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border truncate ${
                      isAdmin
                        ? "bg-[#FFF1F2] text-[#C81E25] border-[#FECDD3]"
                        : "bg-[#EFF6FF] text-[#2563A6] border-[#BFDBFE]"
                    }`}
                  >
                    {isAdmin ? "Lab KTS Admin" : "Chuyên viên"}
                  </span>
                  <button
                    type="button"
                    onClick={logout}
                    title="Đăng xuất"
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-[#FFF1F2] text-slate-600 hover:text-[#C81E25] border border-slate-200 text-[11px] font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Thoát</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div
                title={user?.full_name}
                className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0F172A] to-[#1D4E89] text-white font-bold text-xs flex items-center justify-center shadow-xs"
              >
                {initials}
              </div>
              <button
                type="button"
                onClick={logout}
                title="Đăng xuất"
                className="w-9 h-8 rounded-lg bg-white/85 hover:bg-[#FFF1F2] border border-[#BFDBFE]/80 text-slate-600 hover:text-[#C81E25] flex items-center justify-center transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-[#E6ECF4] px-4 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-400 truncate">
                {currentItem.group}
              </div>
              <div className="flex items-center gap-2.5 mt-0.5">
                <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate tracking-tight">
                  {currentItem.label}
                </h1>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                    meta.isForecast
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  {meta.isForecast ? "Dự phóng" : "Thực tế"}
                </span>
              </div>
            </div>
          </div>

          {/* Unit Toggle + Province Selector + Year Selector + Segmented Period Selector */}
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {isAdmin && provinces.length > 0 ? (
              <select
                aria-label="Chọn đơn vị hành chính"
                value={selectedProvince}
                onChange={(e) => setSelectedProvince(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4E89] focus:outline-none focus:border-[#2563A6] cursor-pointer max-w-[190px]"
              >
                {provinces.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.is_national ? "Việt Nam (Cả nước)" : p.name}
                    {p.has_data ? "" : " (chưa có số)"}
                  </option>
                ))}
              </select>
            ) : (
              user?.province_name && (
                <span className="px-3 py-2 rounded-xl text-xs font-bold bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4E89]">
                  {user.province_name}
                </span>
              )
            )}

            <div className="flex items-center bg-[#F1F5F9] p-1 rounded-xl border border-[#E6ECF4] text-xs">
              <button
                type="button"
                onClick={() => setUnit("MILLION")}
                className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                  unit === "MILLION"
                    ? "font-bold bg-[#0F172A] text-white shadow-sm"
                    : "font-semibold text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                Triệu VNĐ
              </button>
              <button
                type="button"
                onClick={() => setUnit("TRILLION")}
                className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                  unit === "TRILLION"
                    ? "font-bold bg-[#0F172A] text-white shadow-sm"
                    : "font-semibold text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                Nghìn tỷ
              </button>
            </div>

            <select
              aria-label="Chọn năm phân tích"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-[#F1F5F9] border border-[#E6ECF4] text-[#0F172A] focus:outline-none focus:border-[#2563A6] cursor-pointer"
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  Năm {yr}
                </option>
              ))}
            </select>

            <div className="flex items-center bg-[#F1F5F9] p-1 rounded-xl border border-[#E6ECF4] overflow-x-auto max-w-full">
              {PERIOD_KEYS.map((key: PeriodKey) => {
                const pMeta = buildPeriodMeta(selectedYear, key, forecastMap);
                const active = selectedPeriod === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedPeriod(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "font-bold bg-[#0F172A] text-white shadow-sm"
                        : "font-semibold text-slate-600 hover:text-[#0F172A]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        pMeta.isForecast ? "bg-amber-500" : "bg-emerald-500"
                      }`}
                    />
                    <span>{pMeta.short}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1520px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
