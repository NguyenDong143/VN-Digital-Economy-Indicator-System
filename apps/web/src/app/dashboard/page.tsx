"use client";

import React from "react";
import { Activity, Building2, Download, Layers, PieChart } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardSkeleton } from "@/components/layout/DashboardSkeleton";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { OverviewMixedChart, OverviewShareChart } from "@/components/charts/OverviewCharts";
import { useDashboard } from "@/hooks/useDashboard";
import { PeriodKey, usePeriod } from "@/hooks/usePeriod";
import {
  fmtMoney,
  fmtMoneyExact,
  fmtPctFromRatio,
  scaleMoneyValue,
  toNumber,
  unitCsvName,
  unitLabel,
  unitShortLabel,
} from "@/lib/formatters";
import { NationalQuarterSlice } from "@/lib/types";

export default function DashboardPage() {
  const { meta, data, isLoading, isRefreshing, error } = useDashboard();
  const { selectedPeriod, unit } = usePeriod();
  const uShort = unitShortLabel(unit);
  const uLong = unitLabel(unit);
  const uCsv = unitCsvName(unit);
  const csvMoneyDigits = unit === "TRILLION" ? 12 : 6;

  const quartersByNum = new Map((data?.quarters || []).map((q) => [q.quarter, q]));
  const prevQuartersByNum = new Map((data?.quarters_prev || []).map((q) => [q.quarter, q]));

  const cols: { key: PeriodKey; label: string; isForecast: boolean; slice: NationalQuarterSlice | null }[] = data
    ? [
        {
          key: "Q1",
          label: `Q1 ${meta.year}${quartersByNum.get(1)?.is_forecast ? "*" : ""}`,
          isForecast: Boolean(quartersByNum.get(1)?.is_forecast),
          slice: quartersByNum.get(1) ?? null,
        },
        {
          key: "Q2",
          label: `Q2 ${meta.year}${quartersByNum.get(2)?.is_forecast ? "*" : ""}`,
          isForecast: Boolean(quartersByNum.get(2)?.is_forecast),
          slice: quartersByNum.get(2) ?? null,
        },
        {
          key: "Q3",
          label: `Q3 ${meta.year}${quartersByNum.get(3)?.is_forecast ? "*" : ""}`,
          isForecast: Boolean(quartersByNum.get(3)?.is_forecast),
          slice: quartersByNum.get(3) ?? null,
        },
        {
          key: "Q4",
          label: `Q4 ${meta.year}${quartersByNum.get(4)?.is_forecast ? "*" : ""}`,
          isForecast: Boolean(quartersByNum.get(4)?.is_forecast),
          slice: quartersByNum.get(4) ?? null,
        },
        {
          key: "FY",
          label: `Cả năm ${meta.year}${data.annual?.is_forecast ? "*" : ""}`,
          isForecast: Boolean(data.annual?.is_forecast),
          slice: data.annual ?? null,
        },
      ]
    : [];

  const summaryRows: {
    label: string;
    cls: string;
    rowBg?: string;
    csvKey: string;
    unit: string;
    valFn: (s: NationalQuarterSlice) => string;
    csvFn: (s: NationalQuarterSlice) => string;
  }[] = [
    {
      label: "GO KTS lõi (N1, N11)",
      cls: "text-[#C81E25] font-semibold",
      csvKey: "GO KTS loi",
      unit: uCsv,
      valFn: (s) => fmtMoney(s.kts.go_kts_core, unit),
      csvFn: (s) => scaleMoneyValue(s.kts.go_kts_core, unit).toFixed(csvMoneyDigits),
    },
    {
      label: "GO KTS lan tỏa",
      cls: "text-[#2563A6] font-semibold",
      csvKey: "GO KTS lan toa",
      unit: uCsv,
      valFn: (s) => fmtMoney(s.kts.go_kts_spillover, unit),
      csvFn: (s) => scaleMoneyValue(s.kts.go_kts_spillover, unit).toFixed(csvMoneyDigits),
    },
    {
      label: "GO KTS tổng",
      cls: "font-extrabold text-[#0F172A]",
      rowBg: "bg-slate-50/90",
      csvKey: "GO KTS tong",
      unit: uCsv,
      valFn: (s) => fmtMoney(s.kts.go_kts_total, unit),
      csvFn: (s) => scaleMoneyValue(s.kts.go_kts_total, unit).toFixed(csvMoneyDigits),
    },
    {
      label: "Tỷ trọng GO KTS lõi / Tổng GO (%)",
      cls: "text-slate-600",
      csvKey: "Ty trong GO KTS loi / GO",
      unit: "%",
      valFn: (s) => fmtPctFromRatio(s.kts.share_in_go_core),
      csvFn: (s) => (toNumber(s.kts.share_in_go_core) * 100).toFixed(2),
    },
    {
      label: "Tỷ trọng GO KTS lan tỏa / Tổng GO (%)",
      cls: "text-slate-600",
      csvKey: "Ty trong GO KTS lan toa / GO",
      unit: "%",
      valFn: (s) => fmtPctFromRatio(s.kts.share_in_go_spillover),
      csvFn: (s) => (toNumber(s.kts.share_in_go_spillover) * 100).toFixed(2),
    },
    {
      label: "Tỷ trọng GO KTS tổng / Tổng GO (%)",
      cls: "font-bold text-[#2563A6]",
      csvKey: "Ty trong GO KTS tong / GO",
      unit: "%",
      valFn: (s) => fmtPctFromRatio(s.kts.share_in_go_total),
      csvFn: (s) => (toNumber(s.kts.share_in_go_total) * 100).toFixed(2),
    },
    {
      label: `Tổng GO (${unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ"})`,
      cls: "font-semibold text-[#0F172A]",
      csvKey: "Tong GO",
      unit: uCsv,
      valFn: (s) => fmtMoney(s.macro.total_go, unit),
      csvFn: (s) => scaleMoneyValue(s.macro.total_go, unit).toFixed(csvMoneyDigits),
    },
    {
      label: "Quy mô KTS lõi / GDP (%)",
      cls: "text-slate-600",
      csvKey: "Quy mo KTS loi / GDP",
      unit: "%",
      valFn: (s) => fmtPctFromRatio(s.kts.scale_to_grdp_core),
      csvFn: (s) => (toNumber(s.kts.scale_to_grdp_core) * 100).toFixed(2),
    },
    {
      label: "Quy mô KTS lan tỏa / GDP (%)",
      cls: "text-slate-600",
      csvKey: "Quy mo KTS lan toa / GDP",
      unit: "%",
      valFn: (s) => fmtPctFromRatio(s.kts.scale_to_grdp_spillover),
      csvFn: (s) => (toNumber(s.kts.scale_to_grdp_spillover) * 100).toFixed(2),
    },
    {
      label: "Quy mô KTS tổng / GDP (%)",
      cls: "font-extrabold text-amber-700",
      rowBg: "bg-amber-50/40",
      csvKey: "Quy mo KTS tong / GDP",
      unit: "%",
      valFn: (s) => fmtPctFromRatio(s.kts.scale_to_grdp_total),
      csvFn: (s) => (toNumber(s.kts.scale_to_grdp_total) * 100).toFixed(2),
    },
    {
      label: `Tổng GDP / VA + Thuế SP (${unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ"})`,
      cls: "font-semibold text-[#0F172A]",
      csvKey: "Tong GDP (VA + Thue SP)",
      unit: uCsv,
      valFn: (s) => fmtMoney(s.macro.grdp, unit),
      csvFn: (s) => scaleMoneyValue(s.macro.grdp, unit).toFixed(csvMoneyDigits),
    },
  ];

  const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;

  const exportCsv = () => {
    if (!data) return;
    const headerCols = ["Chi_Tieu", ...cols.map((c) => c.label.replace(/\s+/g, "_")), "Don_Vi"];
    const lines = [
      headerCols.map(csvCell).join(","),
      ...summaryRows.map((r) =>
        [r.csvKey, ...cols.map((c) => (c.slice ? r.csvFn(c.slice) : "")), r.unit].map(csvCell).join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VN_KTS_Quoc_Gia_${meta.year}_Theo_Quy.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sel = data?.selected;
  const ktsTotalNum = toNumber(sel?.kts.go_kts_total);
  const ktsCoreNum = toNumber(sel?.kts.go_kts_core);
  const ktsSpillNum = toNumber(sel?.kts.go_kts_spillover);
  const coreShareOfKts = ktsTotalNum > 0 ? (ktsCoreNum / ktsTotalNum) * 100 : 0;
  const spillShareOfKts = ktsTotalNum > 0 ? (ktsSpillNum / ktsTotalNum) * 100 : 0;

  const prevMatchingQuarter = meta.periodType === "QUARTER" ? prevQuartersByNum.get(meta.quarter) : undefined;
  const ktsYoyRatio =
    prevMatchingQuarter && prevMatchingQuarter.kts.computable && toNumber(prevMatchingQuarter.kts.go_kts_total) > 0
      ? (ktsTotalNum - toNumber(prevMatchingQuarter.kts.go_kts_total)) / toNumber(prevMatchingQuarter.kts.go_kts_total)
      : null;

  const prevQuarterSlice =
    meta.periodType === "QUARTER" && meta.quarter > 1 ? quartersByNum.get(meta.quarter - 1) : undefined;
  const ktsQoqRatio =
    prevQuarterSlice && prevQuarterSlice.kts.computable && toNumber(prevQuarterSlice.kts.go_kts_total) > 0
      ? (ktsTotalNum - toNumber(prevQuarterSlice.kts.go_kts_total)) / toNumber(prevQuarterSlice.kts.go_kts_total)
      : null;

  const scaleToGdpPct = Math.min(100, Math.max(0, toNumber(sel?.kts.scale_to_grdp_total) * 100));
  const shareInGoPct = Math.min(100, Math.max(0, toNumber(sel?.kts.share_in_go_total) * 100));

  const topLead = sel?.rankings.top5_kts_structure[0];
  const topDig = sel?.rankings.top5_digitalization_non_ict[0];

  return (
    <RoleGuard>
      <AppShell>
        {error && (
          <div className="p-4 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-xs font-medium text-[#C81E25]">
            {error}
          </div>
        )}

        {isLoading || !data || !sel ? (
          <DashboardSkeleton variant="overview" />
        ) : (
          <div className="space-y-6">
            {/* Signature Executive Dark Hero Banner */}
            <div className="exec-hero relative overflow-hidden rounded-[22px] shadow-[0_18px_40px_-14px_rgba(15,30,61,0.32)] p-6 lg:p-7 text-white">
              <div className="pointer-events-none absolute -right-14 -top-16 w-72 h-72 rounded-full bg-[#D93848]/20 blur-3xl" />
              <div className="pointer-events-none absolute left-1/3 -bottom-20 w-72 h-72 rounded-full bg-[#3B82C4]/20 blur-3xl" />

              <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white/10 text-white border border-white/15">
                      {sel.province_name} • {meta.label}
                    </span>
                    {meta.isForecast ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        Số liệu Dự phóng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Số liệu Thực tế
                      </span>
                    )}
                    {ktsQoqRatio !== null && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/25 tabular-nums">
                        {ktsQoqRatio >= 0 ? "▲" : "▼"} {ktsQoqRatio >= 0 ? "+" : ""}
                        {fmtPctFromRatio(ktsQoqRatio)} vs Q{meta.quarter - 1}
                      </span>
                    )}
                    {ktsYoyRatio !== null && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/10 text-sky-200 border border-white/15 tabular-nums">
                        {ktsYoyRatio >= 0 ? "+" : ""}
                        {fmtPctFromRatio(ktsYoyRatio)} YoY
                      </span>
                    )}
                    {isRefreshing && (
                      <span className="text-[11px] text-slate-300">Đang cập nhật…</span>
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-200">
                      Tổng Sản lượng Kinh tế số (Gross Output KTS)
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2.5 mt-1">
                      <span
                        title={`${fmtMoneyExact(sel.kts.go_kts_total, unit)} ${uLong}`}
                        className={`tabular-nums font-extrabold text-white break-words ${
                          unit === "MILLION"
                            ? "text-2xl sm:text-3xl xl:text-[34px]"
                            : "text-3xl sm:text-4xl xl:text-[42px]"
                        }`}
                      >
                        {fmtMoney(sel.kts.go_kts_total, unit)}
                      </span>
                      <span className="text-sm font-semibold text-slate-200">{uLong}</span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300/90 leading-relaxed max-w-xl">
                    Chiếm <b className="text-sky-300">{fmtPctFromRatio(sel.kts.share_in_go_total)}</b> tổng sản lượng GO toàn nền kinh tế và tương đương{" "}
                    <b className="text-amber-300">{fmtPctFromRatio(sel.kts.scale_to_grdp_total)}</b> GDP. Trụ cột đóng góp lớn nhất là{" "}
                    <b className="text-white">{topLead ? topLead.code : "N1"}</b> ({topLead ? fmtPctFromRatio(topLead.kts_structure_share) : "—"}); dẫn đầu số hóa khối ngoài ICT là{" "}
                    <b className="text-emerald-300">{topDig ? topDig.code : "N14"}</b> ({topDig ? fmtPctFromRatio(topDig.kts_in_sector_go) : "—"}).
                  </p>
                </div>

                {/* Glassmorphic Breakdown Panel */}
                <div className="xl:w-[420px] shrink-0 min-w-0 bg-white/[0.07] backdrop-blur-md rounded-2xl border border-white/15 p-4 space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Phân bổ Lõi ICT vs Lan tỏa</span>
                    <span className="tabular-nums text-[11px] text-slate-300">100% GO KTS</span>
                  </div>

                  <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden flex gap-0.5 p-0.5">
                    <div
                      style={{ width: `${coreShareOfKts.toFixed(1)}%` }}
                      className="h-full rounded-l-full bg-gradient-to-r from-[#F43F5E] to-[#E11D48] transition-all duration-500"
                    />
                    <div
                      style={{ width: `${spillShareOfKts.toFixed(1)}%` }}
                      className="h-full rounded-r-full bg-gradient-to-r from-[#38BDF8] to-[#2563EB] transition-all duration-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0 overflow-hidden p-3 rounded-xl bg-white/[0.06] border border-white/10">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-300">
                        <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
                        <span className="truncate">Lõi ICT (2)</span>
                      </div>
                      <div
                        title={`${fmtMoneyExact(sel.kts.go_kts_core, unit)} ${uLong}`}
                        className={`tabular-nums font-bold text-white leading-tight break-words mt-1 ${
                          unit === "MILLION" ? "text-[15px] sm:text-base" : "text-lg sm:text-xl"
                        }`}
                      >
                        {fmtMoney(sel.kts.go_kts_core, unit)}
                      </div>
                      <div className="tabular-nums text-[11px] text-slate-200 mt-0.5">
                        {uShort} • {coreShareOfKts.toFixed(1).replace(".", ",")}%
                      </div>
                    </div>

                    <div className="min-w-0 overflow-hidden p-3 rounded-xl bg-white/[0.06] border border-white/10">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                        <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                        <span className="truncate">Lan tỏa (20)</span>
                      </div>
                      <div
                        title={`${fmtMoneyExact(sel.kts.go_kts_spillover, unit)} ${uLong}`}
                        className={`tabular-nums font-bold text-white leading-tight break-words mt-1 ${
                          unit === "MILLION" ? "text-[15px] sm:text-base" : "text-lg sm:text-xl"
                        }`}
                      >
                        {fmtMoney(sel.kts.go_kts_spillover, unit)}
                      </div>
                      <div className="tabular-nums text-[11px] text-slate-200 mt-0.5">
                        {uShort} • {spillShareOfKts.toFixed(1).replace(".", ",")}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Clean, Cohesive White KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* KPI 1: Tỷ trọng KTS / Tổng GO */}
              <div className="kpi-card bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Tỷ trọng KTS / Tổng GO
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-[#EFF6FF] text-[#2563A6] flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                </div>
                <div className="tabular-nums text-2xl sm:text-[27px] font-bold text-[#0F172A]">
                  {fmtPctFromRatio(sel.kts.share_in_go_total)}
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 mt-3 overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, shareInGoPct * 2.5)}%` }}
                    className="h-full rounded-full bg-[#3B82C4] transition-all duration-300"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs tabular-nums text-slate-600">
                  <span>
                    Lõi: <b className="text-[#0F172A]">{fmtPctFromRatio(sel.kts.share_in_go_core)}</b>
                  </span>
                  <span>
                    Lan tỏa: <b className="text-[#0F172A]">{fmtPctFromRatio(sel.kts.share_in_go_spillover)}</b>
                  </span>
                </div>
              </div>

              {/* KPI 2: Quy mô KTS / GDP */}
              <div className="kpi-card bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Quy mô KTS / GDP
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <PieChart className="w-4 h-4" />
                  </div>
                </div>
                <div className="tabular-nums text-2xl sm:text-[27px] font-bold text-[#0F172A]">
                  {fmtPctFromRatio(sel.kts.scale_to_grdp_total)}
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 mt-3 overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, scaleToGdpPct)}%` }}
                    className="h-full rounded-full bg-amber-500 transition-all duration-300"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs tabular-nums text-slate-600">
                  <span>
                    Lõi: <b className="text-[#0F172A]">{fmtPctFromRatio(sel.kts.scale_to_grdp_core)}</b>
                  </span>
                  <span>
                    Lan tỏa: <b className="text-[#0F172A]">{fmtPctFromRatio(sel.kts.scale_to_grdp_spillover)}</b>
                  </span>
                </div>
              </div>

              {/* KPI 3: Tổng Sản lượng GO */}
              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Tổng Sản lượng GO
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                </div>
                <div
                  title={`${fmtMoneyExact(sel.macro.total_go, unit)} ${uLong}`}
                  className={`tabular-nums font-bold text-[#0F172A] leading-snug break-words ${
                    unit === "MILLION" ? "text-base sm:text-[17px] xl:text-[18px]" : "text-xl sm:text-[22px]"
                  }`}
                >
                  {fmtMoney(sel.macro.total_go, unit)}{" "}
                  <span className="text-xs font-medium text-slate-500">{uShort}</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1 text-xs tabular-nums text-slate-600">
                  <span className="truncate">
                    {meta.year - 1}:{" "}
                    <b className="text-[#0F172A]">
                      {sel.macro.total_go_prev !== null ? fmtMoney(sel.macro.total_go_prev, unit) : "—"}
                    </b>
                  </span>
                  {sel.macro.go_growth_yoy !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                        toNumber(sel.macro.go_growth_yoy) >= 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[#FFF1F2] text-[#C81E25]"
                      }`}
                    >
                      {toNumber(sel.macro.go_growth_yoy) >= 0 ? "▲ +" : "▼ "}
                      {fmtPctFromRatio(sel.macro.go_growth_yoy)}
                    </span>
                  )}
                </div>
              </div>

              {/* KPI 4: Tổng GDP (VA + Thuế SP) */}
              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Tổng GDP (VA + Thuế SP)
                  </span>
                  <div className="w-8 h-8 rounded-xl bg-[#FFF1F2] text-[#C81E25] flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
                <div
                  title={`${fmtMoneyExact(sel.macro.grdp, unit)} ${uLong}`}
                  className={`tabular-nums font-bold text-[#0F172A] leading-snug break-words ${
                    unit === "MILLION" ? "text-base sm:text-[17px] xl:text-[18px]" : "text-xl sm:text-[22px]"
                  }`}
                >
                  {fmtMoney(sel.macro.grdp, unit)}{" "}
                  <span className="text-xs font-medium text-slate-500">{uShort}</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1 text-xs tabular-nums text-slate-600">
                  <span>
                    VA/GO: <b className="text-[#0F172A]">{fmtPctFromRatio(sel.macro.va_to_go_ratio)}</b>
                  </span>
                  {sel.macro.grdp_growth_yoy !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                        toNumber(sel.macro.grdp_growth_yoy) >= 0
                          ? "bg-[#EFF6FF] text-[#2563A6]"
                          : "bg-[#FFF1F2] text-[#C81E25]"
                      }`}
                    >
                      {toNumber(sel.macro.grdp_growth_yoy) >= 0 ? "+" : ""}
                      {fmtPctFromRatio(sel.macro.grdp_growth_yoy)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Main Quarterly Combo Chart */}
            <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                    Diễn biến Sản lượng Kinh tế số theo Quý năm {meta.year}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Cột chồng GO KTS Lõi &amp; Lan tỏa ({unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ"}) kết hợp đường Quy mô KTS / GDP (%)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3.5 text-[11px] font-semibold text-slate-600 bg-[#F6F8FB] px-3.5 py-2 rounded-xl border border-[#E6ECF4]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#D93848]" />
                    KTS Lõi (N1, N11)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#3B82C4]" />
                    KTS Lan tỏa
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#D97706]" />
                    Quy mô KTS / GDP (%)
                  </span>
                </div>
              </div>
              <OverviewMixedChart quarters={data.quarters} unit={unit} />
            </div>

            {/* Bottom 2-Column Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-4 bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 flex flex-col">
                <div className="mb-4">
                  <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                    Tỷ trọng GO KTS / Tổng GO (%)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    So sánh đóng góp Lõi ICT, Lan tỏa và Tổng KTS qua 4 Quý
                  </p>
                </div>
                <OverviewShareChart quarters={data.quarters} />
              </div>

              <div className="xl:col-span-8 bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                      Bảng tổng hợp chỉ tiêu Sản lượng KTS ({meta.year})
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Đơn vị giá trị: {unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ"} • Dấu (*) là số liệu Dự phóng
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Xuất CSV</span>
                  </button>
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#E6ECF4] text-slate-600 uppercase text-[10.5px] font-bold tracking-wider bg-[#F6F8FB]">
                        <th className="py-2.5 px-2.5 rounded-tl-lg">Chỉ tiêu</th>
                        {cols.map((col, idx) => (
                          <th
                            key={col.key}
                            className={`py-2.5 whitespace-nowrap ${idx === cols.length - 1 ? "px-2.5 font-bold text-[#0F172A] rounded-tr-lg" : "px-1.5"} text-right ${
                              col.isForecast && idx < cols.length - 1 ? "text-amber-700" : ""
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summaryRows.map((r) => (
                        <tr key={r.label} className={r.rowBg || "hover:bg-slate-50/80"}>
                          <td className="py-2 px-2.5 font-medium text-[#0F172A] leading-snug">{r.label}</td>
                          {cols.map((col) => (
                            <td
                              key={col.key}
                              className={`py-2 px-1.5 text-right tabular-nums whitespace-nowrap ${
                                col.key === selectedPeriod ? "bg-[#EFF6FF]/70 font-bold" : ""
                              } ${r.cls === "text-slate-600" ? "text-[#334155]" : r.cls}`}
                            >
                              {col.slice ? r.valFn(col.slice) : "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </AppShell>
    </RoleGuard>
  );
}
