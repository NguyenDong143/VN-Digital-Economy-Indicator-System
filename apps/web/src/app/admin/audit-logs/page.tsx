"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, FileClock, RefreshCw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { AuditLogItem, fetchAuditLogs } from "@/lib/api";

const PAGE_SIZE = 25;

const EVENT_TYPE_OPTIONS = [
  "LOGIN_SUCCESS",
  "LOGIN_FAILED",
  "REGISTER",
  "REFRESH_ROTATED",
  "REFRESH_REPLAY_DETECTED",
  "LOGOUT",
  "PASSWORD_CHANGED",
  "ADMIN_USER_UPDATED",
  "ADMIN_PARAM_UPDATED",
  "ADMIN_SECTOR_UPDATED",
  "MACRO_INPUT_UPDATED",
  "EXCEL_IMPORTED",
  "EXCEL_UPLOAD_REJECTED",
] as const;

const STATUS_OPTIONS = ["SUCCESS", "FAILURE", "DENIED", "WARNING"] as const;

const VN_DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function formatTimestampVN(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return VN_DATE_FORMATTER.format(date);
}

function getStatusBadgeClass(status: string): string {
  switch (status.toUpperCase()) {
    case "SUCCESS":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "FAILURE":
    case "DENIED":
      return "bg-red-50 text-[#C81E25] border-red-200";
    case "WARNING":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function formatDetails(details: Record<string, unknown> | null): string {
  if (!details || Object.keys(details).length === 0) return "—";
  try {
    return JSON.stringify(details);
  } catch {
    return "[Không thể hiển thị JSON]";
  }
}

function shortenRequestId(requestId: string | null): string {
  if (!requestId) return "—";
  return requestId.length > 10 ? `${requestId.slice(0, 8)}...` : requestId;
}

export default function AdminAuditLogsPage() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [eventType, setEventType] = useState("");
  const [status, setStatus] = useState("");
  const [actorEmail, setActorEmail] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(
    async (nextOffset: number) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchAuditLogs({
          event_type: eventType || undefined,
          status: status || undefined,
          actor_email: actorEmail.trim() || undefined,
          limit: PAGE_SIZE,
          offset: nextOffset,
        });
        setItems(res.items);
        setTotal(res.total);
        setOffset(res.offset);
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "Không thể tải nhật ký kiểm toán bảo mật.";
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [actorEmail, eventType, status]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadLogs(0);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [eventType, status, actorEmail, loadLogs]);

  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canPrev = offset > 0;
  const canNext = offset + PAGE_SIZE < total;

  return (
    <RoleGuard requiredRole="LAB_ADMIN">
      <AppShell>
        <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight flex items-center gap-2">
                <FileClock className="w-5 h-5 text-[#C81E25]" />
                Nhật ký Kiểm toán Bảo mật
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Theo dõi các sự kiện xác thực, luân chuyển phiên, thay đổi cấu hình và thao tác quản trị hệ thống (giờ Việt Nam UTC+7).
              </p>
            </div>
            <div className="text-xs font-semibold text-slate-500 bg-[#F8FAFC] border border-[#E6ECF4] px-3 py-1.5 rounded-full">
              Tổng cộng: <span className="font-bold text-[#0F172A] tabular-nums">{total}</span> sự kiện
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 bg-[#F8FAFC] border border-[#E6ECF4] rounded-xl p-3">
            <select
              aria-label="Lọc theo loại sự kiện"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F172A] min-w-[200px]"
            >
              <option value="">Tất cả loại sự kiện</option>
              {EVENT_TYPE_OPTIONS.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo trạng thái"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F172A] min-w-[155px]"
            >
              <option value="">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Tìm theo email tài khoản"
                value={actorEmail}
                onChange={(e) => setActorEmail(e.target.value)}
                placeholder="Tìm theo email tài khoản..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4E89]/25 focus:border-[#1D4E89]"
              />
            </div>

            <button
              type="button"
              onClick={() => loadLogs(offset)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#0F2942] hover:bg-[#1E3A5F] text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span>Làm mới</span>
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Đang tải nhật ký kiểm toán...
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-[#CBD5E1] rounded-xl">
              Không tìm thấy sự kiện bảo mật phù hợp với bộ lọc.
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#E6ECF4] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E6ECF4] text-[#475569] font-bold">
                    <th className="py-3 px-3.5 whitespace-nowrap">Thời gian (VN)</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Sự kiện</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Trạng thái</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Tài khoản</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Đối tượng</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">IP</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Request ID</th>
                    <th className="py-3 px-3.5">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6ECF4]">
                  {items.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] text-slate-700">
                        {formatTimestampVN(log.created_at)}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span className="font-mono text-[11px] font-semibold text-[#1D4E89] bg-[#EFF6FF] border border-[#BFDBFE]/80 px-2 py-0.5 rounded">
                          {log.event_type}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClass(
                            log.status
                          )}`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-medium text-[#0F172A]">
                          {log.actor_email || "—"}
                        </div>
                        {log.actor_user_id !== null && (
                          <div className="text-[10px] text-slate-400">ID: {log.actor_user_id}</div>
                        )}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap text-slate-700">
                        {log.target_type || log.target_id ? (
                          <span className="font-mono text-[11px]">
                            {[log.target_type, log.target_id].filter(Boolean).join(":")}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] text-slate-600">
                        {log.ip_address || "—"}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] text-slate-500">
                        <span title={log.request_id ?? undefined}>
                          {shortenRequestId(log.request_id)}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 max-w-[280px]">
                        <div
                          className="font-mono text-[10px] text-slate-600 break-words line-clamp-2"
                          title={formatDetails(log.details)}
                        >
                          {formatDetails(log.details)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-500">
              Trang <span className="font-bold text-[#0F172A]">{currentPage}</span> /{" "}
              <span className="font-bold text-[#0F172A]">{totalPages}</span>
              {total > 0 && (
                <span className="ml-2">
                  (hiển thị {offset + 1}–{Math.min(offset + items.length, total)} / {total})
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canPrev || isLoading}
                onClick={() => loadLogs(Math.max(0, offset - PAGE_SIZE))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Trang trước</span>
              </button>
              <button
                type="button"
                disabled={!canNext || isLoading}
                onClick={() => loadLogs(offset + PAGE_SIZE)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Trang sau</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </AppShell>
    </RoleGuard>
  );
}
