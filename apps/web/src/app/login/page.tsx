"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  LayoutGrid,
  Lock,
  LogIn,
  Mail,
  Settings,
  ShieldCheck,
  TrendingUp,
  User,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { warmupBackend } from "@/lib/api";
import { PtitTcktHeaderLockup } from "@/components/layout/PtitLogos";
import {
  STRONG_PASSWORD_HINT,
  STRONG_PASSWORD_MIN_LENGTH,
  validateStrongPassword,
} from "@/lib/security";

const ENABLE_DEMO_LOGIN = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true";
const DEMO_ADMIN_EMAIL = process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL?.trim() || "";
const DEMO_ADMIN_PASSWORD = process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD || "";
const DEMO_USER_EMAIL = process.env.NEXT_PUBLIC_DEMO_USER_EMAIL?.trim() || "";
const DEMO_USER_PASSWORD = process.env.NEXT_PUBLIC_DEMO_USER_PASSWORD || "";

const HAS_DEMO_ADMIN = Boolean(DEMO_ADMIN_EMAIL && DEMO_ADMIN_PASSWORD);
const HAS_DEMO_USER = Boolean(DEMO_USER_EMAIL && DEMO_USER_PASSWORD);
const SHOW_DEMO_SECTION = ENABLE_DEMO_LOGIN && (HAS_DEMO_ADMIN || HAS_DEMO_USER);

export default function LoginPage() {
  const { login, register } = useAuth();
  const router = useRouter();
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [alert, setAlert] = useState<{ type: "error" | "success"; msg: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);

  useEffect(() => {
    warmupBackend();
    router.prefetch("/dashboard");
  }, [router]);

  useEffect(() => {
    if (!isSubmitting) {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 2500);
    return () => window.clearTimeout(timer);
  }, [isSubmitting]);

  // Login form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);

  // Register form
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPass, setRegPass] = useState("");
  const [regConfirm, setRegConfirm] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);
    setIsSubmitting(true);
    try {
      await login(email, password);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Đăng nhập thất bại. Vui lòng kiểm tra email và mật khẩu.";
      setAlert({ type: "error", msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);
    const passwordError = validateStrongPassword(regPass);
    if (passwordError) {
      setAlert({ type: "error", msg: passwordError });
      return;
    }
    if (regPass !== regConfirm) {
      setAlert({ type: "error", msg: "Mật khẩu xác nhận không khớp." });
      return;
    }
    setIsSubmitting(true);
    try {
      await register(regName, regEmail, regPass);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Đăng ký thất bại. Vui lòng thử lại.";
      setAlert({ type: "error", msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setAlert(null);
    setIsSubmitting(true);
    try {
      await login(demoEmail, demoPass);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể đăng nhập tài khoản demo.";
      setAlert({ type: "error", msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full auth-bg relative overflow-hidden flex flex-col lg:flex-row">
      {/* Decorative Soft Diagonal Sweep + PTIT/TCKT Blue Wave */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <svg
          className="absolute top-0 right-0 h-full w-full lg:w-[58%] opacity-75"
          viewBox="0 0 900 900"
          fill="none"
          preserveAspectRatio="none"
        >
          <path d="M180,0 C40,260 60,640 220,900 L900,900 L900,0 Z" fill="url(#rightSweepGrad)" />
          <path
            d="M340,0 C200,300 220,660 390,900 L900,900 L900,0 Z"
            fill="url(#rightSweepGrad2)"
            opacity="0.65"
          />
          <defs>
            <linearGradient id="rightSweepGrad" x1="150" y1="0" x2="900" y2="900" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EBF4FC" />
              <stop offset="100%" stopColor="#C8E1FA" />
            </linearGradient>
            <linearGradient id="rightSweepGrad2" x1="300" y1="0" x2="900" y2="900" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#B7D7F7" stopOpacity="0.7" />
            </linearGradient>
          </defs>
        </svg>

        <svg
          className="absolute bottom-0 left-0 w-full lg:w-[56%] h-[230px] sm:h-[260px]"
          viewBox="0 0 820 260"
          fill="none"
          preserveAspectRatio="none"
        >
          <g opacity="0.16" fill="#00529B">
            <rect x="210" y="96" width="165" height="92" rx="2" />
            <rect x="375" y="74" width="180" height="114" rx="2" />
            <rect x="555" y="108" width="110" height="80" rx="2" />
            <g fill="#FFFFFF" opacity="0.85">
              <rect x="225" y="110" width="18" height="12" />
              <rect x="252" y="110" width="18" height="12" />
              <rect x="279" y="110" width="18" height="12" />
              <rect x="306" y="110" width="18" height="12" />
              <rect x="333" y="110" width="18" height="12" />
              <rect x="225" y="132" width="18" height="12" />
              <rect x="252" y="132" width="18" height="12" />
              <rect x="279" y="132" width="18" height="12" />
              <rect x="306" y="132" width="18" height="12" />
              <rect x="333" y="132" width="18" height="12" />
              <rect x="392" y="90" width="22" height="14" />
              <rect x="424" y="90" width="22" height="14" />
              <rect x="456" y="90" width="22" height="14" />
              <rect x="488" y="90" width="22" height="14" />
              <rect x="520" y="90" width="22" height="14" />
              <rect x="392" y="114" width="22" height="14" />
              <rect x="424" y="114" width="22" height="14" />
              <rect x="456" y="114" width="22" height="14" />
              <rect x="488" y="114" width="22" height="14" />
              <rect x="520" y="114" width="22" height="14" />
              <rect x="392" y="138" width="22" height="14" />
              <rect x="424" y="138" width="22" height="14" />
              <rect x="456" y="138" width="22" height="14" />
              <rect x="488" y="138" width="22" height="14" />
              <rect x="520" y="138" width="22" height="14" />
            </g>
          </g>
          <path
            d="M0,128 C165,120 340,185 570,202 C695,212 765,194 820,178 L820,260 L0,260 Z"
            fill="#5B9BD5"
            opacity="0.22"
          />
          <path
            d="M0,152 C180,148 335,204 590,214 C705,219 775,202 820,190 L820,260 L0,260 Z"
            fill="url(#ptitWaveGrad1)"
          />
          <path
            d="M0,182 C200,176 380,224 660,228 C735,229 785,218 820,208 L820,260 L0,260 Z"
            fill="url(#ptitWaveGrad2)"
          />
          <defs>
            <linearGradient id="ptitWaveGrad1" x1="0" y1="150" x2="820" y2="260" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2563A6" />
              <stop offset="100%" stopColor="#3B82C4" />
            </linearGradient>
            <linearGradient id="ptitWaveGrad2" x1="0" y1="180" x2="820" y2="260" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0F3D7A" />
              <stop offset="100%" stopColor="#2563A6" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* LEFT COLUMN: BRAND LOCKUP, HEADLINE, FORMULA, 3 METRIC CARDS */}
      <div className="relative z-10 w-full lg:w-[54%] px-6 sm:px-10 lg:px-14 xl:px-16 pt-8 pb-20 lg:py-10 flex flex-col justify-between">
        <div className="space-y-6 max-w-[600px]">
          <PtitTcktHeaderLockup />

          <div className="pt-1">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF1F2] text-[#C81E25] text-xs font-semibold border border-[#FECDD3]">
              <span className="w-2 h-2 rounded-full bg-[#C81E25]" />
              Phương pháp Gross Output (GO) + Chu kỳ Quý
            </span>
          </div>

          <div className="space-y-3">
            <h1 className="text-2xl sm:text-3xl xl:text-[34px] font-extrabold text-[#0F172A] leading-[1.22] tracking-tight">
              Tính toán &amp; Phân tích Sản lượng Kinh tế số Quốc gia
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-[540px]">
              Công cụ chuẩn hóa đo lường sản lượng Kinh tế số Việt Nam theo từng Quý, tách bạch ngành Lõi ICT và tác động Lan tỏa sang 20 ngành kinh tế.
            </p>
          </div>

          <div className="bg-white/85 backdrop-blur-xs border border-slate-200/90 border-l-4 border-l-[#2563A6] rounded-xl px-4 py-3.5 flex items-center gap-3 shadow-xs">
            <ShieldCheck className="w-4 h-4 text-[#2563A6] shrink-0" />
            <div className="text-xs sm:text-[13px] font-medium text-[#0F172A] leading-relaxed">
              Thuật toán và tham số mô hình được xử lý tập trung trên máy chủ theo phân quyền RBAC.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
            <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] text-[#2563A6] flex items-center justify-center shrink-0 mt-0.5">
                <LayoutGrid className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">PHẠM VI</div>
                <div className="text-base font-extrabold text-[#0F172A] mt-0.5 leading-tight">22 Ngành</div>
                <div className="text-[11px] text-slate-500 mt-0.5">2 Lõi; 20 Lan tỏa</div>
              </div>
            </div>

            <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] text-[#2563A6] flex items-center justify-center shrink-0 mt-0.5">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">CHUỖI DỮ LIỆU</div>
                <div className="text-base font-extrabold text-[#0F172A] mt-0.5 leading-tight">Q1 - Q4</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Năm 2025 - 2026</div>
              </div>
            </div>

            <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] text-[#2563A6] flex items-center justify-center shrink-0 mt-0.5">
                <Settings className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">MÔ HÌNH HÓA</div>
                <div className="text-base font-extrabold text-[#2563A6] mt-0.5 leading-tight">Tự động</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Dự phóng Q3 - Q4</div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer on Blue Wave */}
        <div className="pt-10 lg:pt-14 flex flex-wrap items-center justify-between gap-3 text-[11px] font-medium text-white/95 max-w-[600px]">
          <span>Hệ thống Đo lường Kinh tế số Quốc gia</span>
          <span>Phiên bản quyền RBAC • PTIT – TCKT • v3.0</span>
        </div>
      </div>

      {/* RIGHT COLUMN: FLOATING WHITE AUTH CARD */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-6 pb-12 pt-4 lg:p-12">
        <div className="w-full max-w-[430px] bg-white rounded-[20px] border border-slate-200/80 shadow-[0_20px_50px_-12px_rgba(15,30,61,0.12),0_4px_12px_rgba(59,130,196,0.06)] p-6 sm:p-8 space-y-5">
          {/* Pill Tab Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-xl bg-slate-100 border border-slate-200/60">
            <button
              type="button"
              onClick={() => {
                setAuthTab("login");
                setAlert(null);
              }}
              className={`py-2.5 rounded-lg text-xs transition-all cursor-pointer ${
                authTab === "login"
                  ? "font-bold bg-[#C81E25] text-white shadow-sm"
                  : "font-semibold text-slate-600 hover:text-[#0F172A]"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab("register");
                setAlert(null);
              }}
              className={`py-2.5 rounded-lg text-xs transition-all cursor-pointer ${
                authTab === "register"
                  ? "font-bold bg-[#C81E25] text-white shadow-sm"
                  : "font-semibold text-slate-600 hover:text-[#0F172A]"
              }`}
            >
              Đăng ký
            </button>
          </div>

          {alert && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-start gap-2 ${
                alert.type === "error"
                  ? "bg-[#FFF1F2] text-[#C81E25] border border-[#FECDD3]"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}
            >
              <span>{alert.msg}</span>
            </div>
          )}

          {authTab === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-xl font-extrabold text-[#0F172A]">Đăng nhập hệ thống</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Truy cập Dashboard Sản lượng Kinh tế số Việt Nam theo Quý.
                </p>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="vietnam@thongke.vn"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-xs bg-slate-50 border border-slate-200 text-[#0F172A] focus:bg-white focus:border-[#2563A6] focus:ring-2 focus:ring-[#2563A6]/15 focus:outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">Mật khẩu</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl text-xs bg-slate-50 border border-slate-200 text-[#0F172A] focus:bg-white focus:border-[#2563A6] focus:ring-2 focus:ring-[#2563A6]/15 focus:outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0F172A] cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-[#C81E25] hover:bg-[#A51820] disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{isSubmitting ? "Đang xác thực..." : "Đăng nhập"}</span>
              </button>

              {isSubmitting && slowNotice && (
                <p className="text-[11px] text-slate-500 text-center">
                  Đang đánh thức máy chủ xác thực (lần đầu khởi động có thể mất 20–40 giây)...
                </p>
              )}

              {SHOW_DEMO_SECTION && (
                <div className="pt-3 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="h-[1px] flex-1 bg-slate-200" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      ĐĂNG NHẬP NHANH (DEV DEMO)
                    </span>
                    <div className="h-[1px] flex-1 bg-slate-200" />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {HAS_DEMO_ADMIN && (
                      <button
                        type="button"
                        onClick={() => quickDemoLogin(DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD)}
                        className="p-3 rounded-xl bg-[#FFF1F2] hover:bg-[#FFE4E6]/80 border border-[#FECDD3] text-left transition-colors flex items-start gap-2.5 cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-white text-[#C81E25] border border-[#FECDD3]/80 flex items-center justify-center shrink-0 mt-0.5">
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#C81E25] truncate">Lab KTS Admin</div>
                          <div className="text-[10px] text-slate-600 font-mono truncate mt-0.5">
                            {DEMO_ADMIN_EMAIL}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">Toàn quyền 5 tab</div>
                        </div>
                      </button>
                    )}

                    {HAS_DEMO_USER && (
                      <button
                        type="button"
                        onClick={() => quickDemoLogin(DEMO_USER_EMAIL, DEMO_USER_PASSWORD)}
                        className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition-colors flex items-start gap-2.5 cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-white text-[#2563A6] border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                          <UserCheck className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A] truncate">Chuyên viên</div>
                          <div className="text-[10px] text-slate-600 font-mono truncate mt-0.5">
                            {DEMO_USER_EMAIL}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">Khóa tab Tham số</div>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#0F172A]">Đăng ký tài khoản</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tạo tài khoản mới cho Hệ thống VN-KTS PTIT – TCKT.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">Họ và tên</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full pl-10 pr-3 py-2 rounded-xl text-xs bg-slate-50 border border-slate-200 text-[#0F172A] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="ten@ptit.edu.vn"
                    className="w-full pl-10 pr-3 py-2 rounded-xl text-xs bg-slate-50 border border-slate-200 text-[#0F172A] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] text-[#0F172A]">
                Vai trò mặc định: <strong className="text-[#2563A6]">Chuyên viên Thống kê</strong> (Xem Dashboard &amp; Nhập liệu GO/VA).
              </div>

              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">
                      Mật khẩu (≥ {STRONG_PASSWORD_MIN_LENGTH} ký tự)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={STRONG_PASSWORD_MIN_LENGTH}
                      value={regPass}
                      onChange={(e) => setRegPass(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 border border-slate-200 text-[#0F172A] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">Xác nhận mật khẩu</label>
                    <input
                      type="password"
                      required
                      minLength={STRONG_PASSWORD_MIN_LENGTH}
                      value={regConfirm}
                      onChange={(e) => setRegConfirm(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 border border-slate-200 text-[#0F172A] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{STRONG_PASSWORD_HINT}</p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#2563A6] hover:bg-[#1D4E89] disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors mt-1 flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isSubmitting ? "Đang tạo tài khoản..." : "Đăng ký & Vào hệ thống"}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
