"use client";

import React, { useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { Award, Factory, Search, Zap } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardSkeleton } from "@/components/layout/DashboardSkeleton";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { EChartWrapper } from "@/components/charts/EChartWrapper";
import { useDashboard } from "@/hooks/useDashboard";
import { usePeriod } from "@/hooks/usePeriod";
import {
  fmtMoney,
  fmtMoneyExact,
  fmtPctFromRatio,
  shortSectorName,
  toNumber,
  unitLabel,
  unitShortLabel,
} from "@/lib/formatters";
import { escapeHtml } from "@/lib/security";
import { SectorMetric } from "@/lib/types";

type SortKey =
  | "code"
  | "name"
  | "is_core_ict"
  | "go_kts"
  | "kts_structure_share"
  | "kts_in_sector_go";

const LIGHT_TOOLTIP_STYLE = {
  backgroundColor: "rgba(255, 255, 255, 0.98)",
  borderColor: "#E2E8F0",
  borderWidth: 1,
  padding: [12, 14],
  textStyle: { color: "#0F172A", fontSize: 12 },
  extraCssText: "box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.14); border-radius: 12px;",
};

export default function SectorsAnalysisPage() {
  const { meta, data, isLoading } = useDashboard();
  const { unit } = usePeriod();
  const uLabel = unitLabel(unit);
  const uShort = unitShortLabel(unit);

  const [filter, setFilter] = useState<"ALL" | "CORE" | "NON_CORE">("ALL");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("go_kts");
  const [sortAsc, setSortAsc] = useState(false);

  const sel = data?.selected;

  const ktsStructurePieOption: EChartsOption = useMemo(() => {
    const coreRaw = sel?.kts.go_kts_core || "0";
    const spillRaw = sel?.kts.go_kts_spillover || "0";
    const coreVal = toNumber(coreRaw);
    const spillVal = toNumber(spillRaw);
    const totalVal = coreVal + spillVal;
    const fmtShare = (v: number) =>
      totalVal > 0 ? `${((v / totalVal) * 100).toFixed(2).replace(".", ",")}%` : "0,00%";

    const slices = [
      {
        name: "GO KTS Lõi ICT (N1, N11)",
        shortName: "Lõi ICT",
        value: coreVal,
        raw: coreRaw,
        color: "#D93848",
      },
      {
        name: "GO KTS Ngoài ICT (20 ngành)",
        shortName: "Ngoài ICT",
        value: spillVal,
        raw: spillRaw,
        color: "#2563A6",
      },
    ];

    return {
      tooltip: {
        trigger: "item",
        ...LIGHT_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const idx = (params as { dataIndex: number }).dataIndex;
          const item = slices[idx];
          if (!item) return "";
          return `<div style="font-weight:700;color:#0F172A;margin-bottom:4px">${escapeHtml(item.name)}</div>
            <div>Tỷ trọng: <b style="color:${item.color}">${escapeHtml(fmtShare(item.value))}</b></div>
            <div>GO KTS: <b>${escapeHtml(fmtMoney(item.raw, unit))} ${escapeHtml(uLabel)}</b></div>`;
        },
      },
      legend: {
        bottom: 0,
        left: "center",
        itemWidth: 12,
        itemHeight: 12,
        itemGap: 20,
        textStyle: { color: "#334155", fontSize: 12, fontWeight: 600 },
      },
      series: [
        {
          name: "Cơ cấu GO KTS",
          type: "pie",
          radius: ["46%", "72%"],
          center: ["50%", "45%"],
          avoidLabelOverlap: true,
          itemStyle: {
            borderColor: "#FFFFFF",
            borderWidth: 3,
            borderRadius: 6,
          },
          label: {
            show: true,
            position: "outside",
            color: "#0F172A",
            fontSize: 12,
            lineHeight: 17,
            formatter: (params: unknown) => {
              const idx = (params as { dataIndex: number }).dataIndex;
              const item = slices[idx];
              if (!item) return "";
              return `{name|${item.shortName}}\n{pct|${fmtShare(item.value)}}`;
            },
            rich: {
              name: { color: "#475569", fontSize: 11.5, fontWeight: 600 },
              pct: { color: "#0F172A", fontSize: 13, fontWeight: 800 },
            },
          },
          labelLine: {
            length: 14,
            length2: 12,
            smooth: true,
            lineStyle: { color: "#CBD5E1" },
          },
          emphasis: {
            scale: true,
            scaleSize: 6,
          },
          data: slices.map((s) => ({
            name: s.name,
            value: s.value,
            itemStyle: { color: s.color },
          })),
        },
      ],
    };
  }, [sel, unit, uLabel]);

  const top5DigitalOption: EChartsOption = useMemo(() => {
    const list = [...(sel?.rankings.top5_digitalization_non_ict || [])].reverse();
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(15, 23, 42, 0.04)" } },
        ...LIGHT_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const item = list[(arr[0] as { dataIndex: number }).dataIndex];
          if (!item) return "";
          return `<div style="font-weight:700;color:#0F172A;margin-bottom:4px">${escapeHtml(item.name)}</div>
            <div>Mức độ số hóa: <b style="color:#059669">${escapeHtml(fmtPctFromRatio(item.kts_in_sector_go))}</b></div>
            <div>GO KTS: <b>${escapeHtml(fmtMoney(item.go_kts, unit))} ${escapeHtml(uLabel)}</b></div>`;
        },
      },
      grid: { top: 10, left: 10, right: 64, bottom: 10, containLabel: true },
      xAxis: {
        type: "value",
        max: (val) => Math.ceil(val.max * 1.18),
        axisLabel: { color: "#334155", fontSize: 11.5, formatter: "{value}%" },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: list.map((x) => {
          const s = `${x.code} · ${shortSectorName(x.name)}`;
          return s.length > 26 ? s.slice(0, 26) + "…" : s;
        }),
        axisLabel: { color: "#1E293B", fontSize: 11.5, fontWeight: 500 },
        axisLine: { lineStyle: { color: "#E2E8F0" } },
        axisTick: { show: false },
      },
      series: [
        {
          type: "bar",
          barWidth: 22,
          showBackground: true,
          backgroundStyle: { color: "#F1F5F9", borderRadius: [0, 6, 6, 0] },
          itemStyle: { color: "#0D9488", borderRadius: [0, 6, 6, 0] },
          data: list.map((x) => Number((toNumber(x.kts_in_sector_go) * 100).toFixed(2))),
          label: {
            show: true,
            position: "right",
            color: "#0F172A",
            fontSize: 11.5,
            fontWeight: 700,
            formatter: "{c}%",
          },
        },
      ],
    };
  }, [sel, unit, uLabel]);

  const filteredRows = useMemo(() => {
    let rows: SectorMetric[] = [...(sel?.sectors || [])];
    if (filter === "CORE") rows = rows.filter((r) => r.is_core_ict);
    if (filter === "NON_CORE") rows = rows.filter((r) => !r.is_core_ict);
    const q = search.trim().toLowerCase();
    if (q) rows = rows.filter((r) => r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));

    rows.sort((a, b) => {
      if (sortKey === "code" || sortKey === "name") {
        return sortAsc ? a[sortKey].localeCompare(b[sortKey]) : b[sortKey].localeCompare(a[sortKey]);
      }
      if (sortKey === "is_core_ict") {
        return sortAsc ? Number(a.is_core_ict) - Number(b.is_core_ict) : Number(b.is_core_ict) - Number(a.is_core_ict);
      }
      return sortAsc ? toNumber(a[sortKey]) - toNumber(b[sortKey]) : toNumber(b[sortKey]) - toNumber(a[sortKey]);
    });
    return rows;
  }, [sel, filter, search, sortKey, sortAsc]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortAsc((v) => !v);
    else {
      setSortKey(k);
      setSortAsc(false);
    }
  };

  const periodInline = meta.short;
  const topCore = (sel?.sectors || []).filter((s) => s.is_core_ict).sort((a, b) => toNumber(b.go_kts) - toNumber(a.go_kts))[0];
  const topSpill = (sel?.sectors || []).filter((s) => !s.is_core_ict).sort((a, b) => toNumber(b.go_kts) - toNumber(a.go_kts))[0];
  const topDig = sel?.rankings.top5_digitalization_non_ict[0];

  return (
    <RoleGuard>
      <AppShell>
        {isLoading || !sel ? (
          <DashboardSkeleton variant="sectors" />
        ) : (
          <div className="space-y-6">
            {/* Key Sector Insights Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-4 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFF1F2] text-[#C81E25] flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Trụ cột Lõi ICT lớn nhất
                  </div>
                  <div className="text-sm font-extrabold text-[#0F172A] truncate mt-0.5">
                    {topCore ? `${topCore.code} · ${shortSectorName(topCore.name)}` : "—"}
                  </div>
                  <div
                    title={topCore ? `${fmtMoneyExact(topCore.go_kts, unit)} ${uLabel}` : undefined}
                    className={`text-[#C81E25] font-bold tabular-nums break-words mt-1 ${
                      unit === "MILLION" ? "text-[11px] sm:text-xs" : "text-xs"
                    }`}
                  >
                    {topCore ? fmtMoney(topCore.go_kts, unit) : "0"} {uShort}{" "}
                    <span className="text-slate-500 font-medium">
                      ({topCore ? fmtPctFromRatio(topCore.kts_structure_share) : "0%"} KTS)
                    </span>
                  </div>
                </div>
              </div>

              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-4 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#2563A6] flex items-center justify-center shrink-0">
                  <Factory className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Ngành Lan tỏa quy mô lớn nhất
                  </div>
                  <div className="text-sm font-extrabold text-[#0F172A] truncate mt-0.5">
                    {topSpill ? `${topSpill.code} · ${shortSectorName(topSpill.name)}` : "—"}
                  </div>
                  <div
                    title={topSpill ? `${fmtMoneyExact(topSpill.go_kts, unit)} ${uLabel}` : undefined}
                    className={`text-[#2563A6] font-bold tabular-nums break-words mt-1 ${
                      unit === "MILLION" ? "text-[11px] sm:text-xs" : "text-xs"
                    }`}
                  >
                    {topSpill ? fmtMoney(topSpill.go_kts, unit) : "0"} {uShort}{" "}
                    <span className="text-slate-500 font-medium">
                      ({topSpill ? fmtPctFromRatio(topSpill.kts_structure_share) : "0%"} KTS)
                    </span>
                  </div>
                </div>
              </div>

              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-4 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Zap className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Số hóa sâu nhất (ngoài ICT)
                  </div>
                  <div className="text-sm font-extrabold text-[#0F172A] truncate mt-0.5">
                    {topDig ? `${topDig.code} · ${shortSectorName(topDig.name)}` : "—"}
                  </div>
                  <div className="text-xs text-emerald-700 font-bold tabular-nums mt-1">
                    {topDig ? fmtPctFromRatio(topDig.kts_in_sector_go) : "0%"}{" "}
                    <span className="text-slate-500 font-medium">tỷ trọng KTS / GO ngành</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
                <div className="mb-4">
                  <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                    Cơ cấu GO KTS: Lõi ICT và Ngoài ICT
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Tỷ trọng đóng góp trong Tổng GO KTS (
                    <span className="font-bold text-[#0F172A]">{periodInline}</span>) • Tổng:{" "}
                    <span className="font-bold text-[#0F172A] tabular-nums">
                      {fmtMoney(sel.kts.go_kts_total, unit)} {uShort}
                    </span>
                  </p>
                </div>
                <EChartWrapper option={ktsStructurePieOption} height={320} />
              </div>

              <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
                <div className="mb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                      Top 5 ngành ngoài ICT có mức độ số hóa cao nhất
                    </h2>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF1F2] text-[#C81E25] border border-[#FECDD3]">
                      Loại trừ N1, N11
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Tỷ trọng GO KTS trong GO của chính ngành đó (
                    <span className="font-bold text-[#0F172A]">{periodInline}</span>)
                  </p>
                </div>
                <EChartWrapper option={top5DigitalOption} height={320} />
              </div>
            </div>

            <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                    Chi tiết 22 Ngành kinh tế —{" "}
                    <span className="text-[#C81E25]">{periodInline}</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Đơn vị tiền tệ: {unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ"} • Nhấn vào tiêu đề cột để sắp xếp
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center bg-[#F1F5F9] p-0.5 rounded-lg border border-[#E6ECF4] text-xs">
                    {(
                      [
                        ["ALL", "Tất cả (22)"],
                        ["CORE", "Lõi ICT (2)"],
                        ["NON_CORE", "Lan tỏa (20)"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setFilter(k)}
                        className={`px-2.5 py-1 rounded-md cursor-pointer ${
                          filter === k
                            ? "font-bold bg-[#0F172A] text-white shadow-sm"
                            : "font-medium text-slate-600 hover:text-[#0F172A]"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Tìm mã hoặc tên ngành..."
                      className="text-xs pl-8 pr-3 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:outline-none focus:border-[#2563A6] w-56"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E6ECF4] text-slate-600 uppercase text-[11px] font-bold tracking-wider bg-[#F6F8FB]">
                      <th className="py-3 px-2.5 cursor-pointer hover:text-[#C81E25]" onClick={() => toggleSort("code")}>
                        Mã
                      </th>
                      <th className="py-3 px-2.5 cursor-pointer hover:text-[#C81E25]" onClick={() => toggleSort("name")}>
                        Tên ngành kinh tế
                      </th>
                      <th className="py-3 px-2.5 cursor-pointer hover:text-[#C81E25]" onClick={() => toggleSort("is_core_ict")}>
                        Loại
                      </th>
                      <th className="py-3 px-2.5 text-right cursor-pointer hover:text-[#C81E25]" onClick={() => toggleSort("go_kts")}>
                        GO KTS
                      </th>
                      <th className="py-3 px-2.5 text-right cursor-pointer hover:text-[#C81E25]" onClick={() => toggleSort("kts_structure_share")}>
                        Cấu trúc KTS
                      </th>
                      <th className="py-3 px-2.5 text-right cursor-pointer hover:text-[#C81E25]" onClick={() => toggleSort("kts_in_sector_go")}>
                        KTS / GO
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.map((r) => {
                      const sharePct = toNumber(r.kts_structure_share) * 100;
                      const digPct = toNumber(r.kts_in_sector_go) * 100;
                      return (
                        <tr key={r.code} className="hover:bg-slate-50/90 transition-colors">
                          <td
                            className={`py-2.5 px-2.5 font-bold tabular-nums ${
                              r.is_core_ict ? "text-[#C81E25]" : "text-[#0F172A]"
                            }`}
                          >
                            {r.code}
                          </td>
                          <td className="py-2.5 px-2.5 text-[#0F172A]">{r.name}</td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {r.is_core_ict ? (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FFF1F2] text-[#C81E25] font-bold border border-[#FECDD3]">
                                Lõi ICT
                              </span>
                            ) : (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563A6] font-semibold border border-[#BFDBFE]/70">
                                Lan tỏa
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-right tabular-nums font-bold text-[#C81E25]">
                            {fmtMoney(r.go_kts, unit)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right tabular-nums">
                            <div className="flex items-center justify-end gap-2">
                              <div className="hidden sm:block w-14 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  style={{ width: `${Math.min(100, sharePct * 1.4)}%` }}
                                  className={`h-full rounded-full ${r.is_core_ict ? "bg-[#D93848]" : "bg-[#3B82C4]"}`}
                                />
                              </div>
                              <span>{fmtPctFromRatio(r.kts_structure_share)}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 text-right tabular-nums">
                            {r.is_core_ict ? (
                              <span className="px-2 py-0.5 rounded-md bg-[#FFF1F2] text-[#C81E25] font-bold">
                                100,00%
                              </span>
                            ) : (
                              <div className="flex items-center justify-end gap-2">
                                <div className="hidden sm:block w-14 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    style={{ width: `${Math.min(100, digPct * 1.6)}%` }}
                                    className="h-full rounded-full bg-teal-600"
                                  />
                                </div>
                                <span className="font-semibold text-[#0F172A]">
                                  {fmtPctFromRatio(r.kts_in_sector_go)}
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </AppShell>
    </RoleGuard>
  );
}
