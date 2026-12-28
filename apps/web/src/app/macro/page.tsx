"use client";

import React, { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { Activity } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardSkeleton } from "@/components/layout/DashboardSkeleton";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { EChartWrapper } from "@/components/charts/EChartWrapper";
import { useDashboard } from "@/hooks/useDashboard";
import { usePeriod } from "@/hooks/usePeriod";
import {
  fmtMoney,
  fmtMoneyExact,
  fmtNum,
  fmtPctFromRatio,
  scaleMoneyValue,
  shortSectorName,
  toNumber,
  unitLabel,
  unitShortLabel,
} from "@/lib/formatters";

const LIGHT_TOOLTIP_STYLE = {
  backgroundColor: "rgba(255, 255, 255, 0.98)",
  borderColor: "#E2E8F0",
  borderWidth: 1,
  padding: [12, 14],
  textStyle: { color: "#0F172A", fontSize: 12 },
  extraCssText: "box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.14); border-radius: 12px;",
};

export default function MacroPage() {
  const { meta, data, isLoading } = useDashboard();
  const { unit } = usePeriod();
  const sel = data?.selected;
  const currYear = meta.year;
  const prevYear = currYear - 1;
  const uLabel = unitLabel(unit);
  const uShort = unitShortLabel(unit);
  const uTitle = unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ";
  const moneyDigits = unit === "TRILLION" ? 2 : 0;

  const macroGoOption: EChartsOption = useMemo(() => {
    const prevByQ = new Map((data?.quarters_prev || []).map((q) => [q.quarter, q]));
    const currByQ = new Map((data?.quarters || []).map((q) => [q.quarter, q]));
    const qNums = [1, 2, 3, 4];
    const xLabels = qNums.map((qn) => {
      const q = currByQ.get(qn);
      return q?.is_forecast ? `Q${qn}*` : `Q${qn}`;
    });
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(15, 23, 42, 0.04)" } },
        ...LIGHT_TOOLTIP_STYLE,
      },
      legend: { bottom: 0, textStyle: { color: "#475569", fontSize: 11 } },
      grid: { top: 28, left: 12, right: 12, bottom: 38, containLabel: true },
      xAxis: {
        type: "category",
        data: xLabels,
        axisLabel: { color: "#475569", fontSize: 11, fontWeight: 600 },
        axisLine: { lineStyle: { color: "#E2E8F0" } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          max: (val) => Math.ceil(val.max * 1.2),
          axisLabel: { color: "#334155", fontSize: 11.5, formatter: (v: number) => fmtNum(v, 0) },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
        },
        {
          type: "value",
          min: (val) => Math.floor(val.min - 8),
          max: (val) => Math.ceil(val.max + 4),
          axisLabel: { color: "#B45309", fontSize: 11.5, fontWeight: 600, formatter: "{value}%" },
          axisTick: { show: false },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: `GO ${prevYear}`,
          type: "bar",
          barWidth: 18,
          itemStyle: { color: "#CBD5E1", borderRadius: [4, 4, 0, 0] },
          data: qNums.map((qn) => {
            const q = prevByQ.get(qn);
            return q ? Number(scaleMoneyValue(q.macro.total_go, unit).toFixed(moneyDigits)) : null;
          }),
        },
        {
          name: `GO ${currYear}`,
          type: "bar",
          barWidth: 18,
          itemStyle: { color: "#3B82C4", borderRadius: [4, 4, 0, 0] },
          data: qNums.map((qn) => {
            const q = currByQ.get(qn);
            return q ? Number(scaleMoneyValue(q.macro.total_go, unit).toFixed(moneyDigits)) : null;
          }),
        },
        {
          name: "Tăng trưởng YoY (%)",
          type: "line",
          yAxisIndex: 1,
          z: 10,
          smooth: 0.2,
          symbolSize: 7,
          lineStyle: { color: "#D97706", width: 2.5 },
          itemStyle: { color: "#FFFFFF", borderColor: "#D97706", borderWidth: 2 },
          label: {
            show: true,
            position: "top",
            distance: 7,
            color: "#B45309",
            fontSize: 10,
            fontWeight: 700,
            backgroundColor: "rgba(255, 255, 255, 0.96)",
            borderColor: "#FDE68A",
            borderWidth: 1,
            borderRadius: 6,
            padding: [2, 6],
            formatter: "{c}%",
          },
          labelLayout: { hideOverlap: true },
          data: qNums.map((qn) => {
            const q = currByQ.get(qn);
            return q && q.macro.go_growth_yoy !== null
              ? Number((toNumber(q.macro.go_growth_yoy) * 100).toFixed(2))
              : null;
          }),
        },
      ],
    };
  }, [data, currYear, prevYear, unit, moneyDigits]);

  const macroGdpOption: EChartsOption = useMemo(() => {
    const prevByQ = new Map((data?.quarters_prev || []).map((q) => [q.quarter, q]));
    const currByQ = new Map((data?.quarters || []).map((q) => [q.quarter, q]));
    const qNums = [1, 2, 3, 4];
    const xLabels = qNums.map((qn) => {
      const q = currByQ.get(qn);
      return q?.is_forecast ? `Q${qn}*` : `Q${qn}`;
    });
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(15, 23, 42, 0.04)" } },
        ...LIGHT_TOOLTIP_STYLE,
      },
      legend: { bottom: 0, textStyle: { color: "#475569", fontSize: 11 } },
      grid: { top: 28, left: 12, right: 12, bottom: 38, containLabel: true },
      xAxis: {
        type: "category",
        data: xLabels,
        axisLabel: { color: "#475569", fontSize: 11, fontWeight: 600 },
        axisLine: { lineStyle: { color: "#E2E8F0" } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          max: (val) => Math.ceil(val.max * 1.2),
          axisLabel: { color: "#334155", fontSize: 11.5, formatter: (v: number) => fmtNum(v, 0) },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
        },
        {
          type: "value",
          min: (val) => {
            const span = Math.max(6, val.max - val.min);
            return Math.max(0, Math.floor(val.min - span * 1.8));
          },
          max: (val) => {
            const span = Math.max(6, val.max - val.min);
            return Math.ceil(val.max + span * 0.45);
          },
          axisLabel: { color: "#B45309", fontSize: 11.5, fontWeight: 600, formatter: "{value}%" },
          axisTick: { show: false },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: `GDP ${prevYear}`,
          type: "bar",
          barWidth: 18,
          itemStyle: { color: "#CBD5E1", borderRadius: [4, 4, 0, 0] },
          data: qNums.map((qn) => {
            const q = prevByQ.get(qn);
            return q ? Number(scaleMoneyValue(q.macro.grdp, unit).toFixed(moneyDigits)) : null;
          }),
        },
        {
          name: `GDP ${currYear}`,
          type: "bar",
          barWidth: 18,
          itemStyle: { color: "#0D9488", borderRadius: [4, 4, 0, 0] },
          data: qNums.map((qn) => {
            const q = currByQ.get(qn);
            return q ? Number(scaleMoneyValue(q.macro.grdp, unit).toFixed(moneyDigits)) : null;
          }),
        },
        {
          name: `VA / GO ${currYear} (%)`,
          type: "line",
          yAxisIndex: 1,
          z: 10,
          smooth: 0.2,
          symbolSize: 7,
          lineStyle: { color: "#D97706", width: 2.5 },
          itemStyle: { color: "#FFFFFF", borderColor: "#D97706", borderWidth: 2 },
          label: {
            show: true,
            position: "top",
            distance: 7,
            color: "#B45309",
            fontSize: 10,
            fontWeight: 700,
            backgroundColor: "rgba(255, 255, 255, 0.96)",
            borderColor: "#FDE68A",
            borderWidth: 1,
            borderRadius: 6,
            padding: [2, 6],
            formatter: "{c}%",
          },
          labelLayout: { hideOverlap: true },
          data: qNums.map((qn) => {
            const q = currByQ.get(qn);
            return q && q.macro.va_to_go_ratio !== null
              ? Number((toNumber(q.macro.va_to_go_ratio) * 100).toFixed(2))
              : null;
          }),
        },
      ],
    };
  }, [data, currYear, prevYear, unit, moneyDigits]);

  const top5GoOption: EChartsOption = useMemo(() => {
    const list = [...(sel?.rankings.top5_go || [])].reverse();
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(15, 23, 42, 0.04)" } },
        ...LIGHT_TOOLTIP_STYLE,
        valueFormatter: (v) => `${fmtNum(Number(v), moneyDigits)} ${uLabel}`,
      },
      grid: { top: 10, left: 10, right: unit === "TRILLION" ? 80 : 120, bottom: 10, containLabel: true },
      xAxis: {
        type: "value",
        max: (val) => Math.ceil(val.max * 1.18),
        axisLabel: { color: "#334155", fontSize: 11.5, formatter: (v: number) => fmtNum(v, 0) },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: list.map((x) => {
          const s = `${x.code} · ${shortSectorName(x.name)}`;
          return s.length > 36 ? s.slice(0, 36) + "…" : s;
        }),
        axisLabel: { color: "#1E293B", fontSize: 11.5, fontWeight: 500 },
        axisLine: { lineStyle: { color: "#E2E8F0" } },
        axisTick: { show: false },
      },
      series: [
        {
          type: "bar",
          barWidth: 22,
          data: list.map((x) => ({
            value: Number(scaleMoneyValue(x.go_t, unit).toFixed(moneyDigits)),
            itemStyle: { color: x.is_core_ict ? "#D93848" : "#3B82C4", borderRadius: [0, 6, 6, 0] },
          })),
          label: {
            show: true,
            position: "right",
            color: "#0F172A",
            fontSize: 11.5,
            fontWeight: 700,
            formatter: (p) => fmtNum(Number(p.value), moneyDigits),
          },
        },
      ],
    };
  }, [sel, unit, moneyDigits, uLabel]);

  const periodInline = meta.short;
  const vaGoDeltaPts =
    sel && sel.macro.va_to_go_ratio !== null && sel.macro.va_to_go_ratio_prev !== null
      ? (toNumber(sel.macro.va_to_go_ratio) - toNumber(sel.macro.va_to_go_ratio_prev)) * 100
      : null;

  return (
    <RoleGuard>
      <AppShell>
        {isLoading || !sel ? (
          <DashboardSkeleton variant="macro" />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Tổng Sản lượng GO ({meta.short})
                  </div>
                  {sel.macro.go_growth_yoy !== null && (
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                        toNumber(sel.macro.go_growth_yoy) >= 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[#FFF1F2] text-[#C81E25]"
                      }`}
                    >
                      {toNumber(sel.macro.go_growth_yoy) >= 0 ? "▲ +" : "▼ "}
                      {fmtPctFromRatio(sel.macro.go_growth_yoy)} YoY
                    </span>
                  )}
                </div>
                <div
                  title={`${fmtMoneyExact(sel.macro.total_go, unit)} ${uLabel}`}
                  className={`tabular-nums font-extrabold text-[#0F172A] leading-tight break-words mt-2.5 ${
                    unit === "MILLION" ? "text-lg sm:text-xl" : "text-2xl sm:text-3xl"
                  }`}
                >
                  {fmtMoney(sel.macro.total_go, unit)}{" "}
                  <span className="text-xs font-sans font-medium text-slate-400">{uShort}</span>
                </div>
                <div className="text-xs text-slate-500 mt-2 tabular-nums break-words">
                  {sel.macro.total_go_prev !== null ? (
                    <>
                      Cùng kỳ {prevYear}:{" "}
                      <b className="text-[#0F172A]">
                        {fmtMoney(sel.macro.total_go_prev, unit)} {uShort}
                      </b>
                    </>
                  ) : (
                    <span>Chưa có dữ liệu cùng kỳ {prevYear}</span>
                  )}
                </div>
              </div>

              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Tổng GDP (VA + Thuế SP) ({meta.short})
                  </div>
                  {sel.macro.grdp_growth_yoy !== null && (
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                        toNumber(sel.macro.grdp_growth_yoy) >= 0
                          ? "bg-[#EFF6FF] text-[#2563A6]"
                          : "bg-[#FFF1F2] text-[#C81E25]"
                      }`}
                    >
                      {toNumber(sel.macro.grdp_growth_yoy) >= 0 ? "+" : ""}
                      {fmtPctFromRatio(sel.macro.grdp_growth_yoy)} YoY
                    </span>
                  )}
                </div>
                <div
                  title={`${fmtMoneyExact(sel.macro.grdp, unit)} ${uLabel}`}
                  className={`tabular-nums font-extrabold text-[#0F172A] leading-tight break-words mt-2.5 ${
                    unit === "MILLION" ? "text-lg sm:text-xl" : "text-2xl sm:text-3xl"
                  }`}
                >
                  {fmtMoney(sel.macro.grdp, unit)}{" "}
                  <span className="text-xs font-sans font-medium text-slate-400">{uShort}</span>
                </div>
                <div className="text-xs text-slate-500 mt-2 tabular-nums break-words">
                  {prevYear}: <b className="text-[#0F172A]">{fmtMoney(sel.macro.grdp_prev, unit)}</b> • Thuế SP:{" "}
                  <b className="text-[#0F172A]">{fmtMoney(sel.macro.product_tax, unit)}</b>
                </div>
              </div>

              <div className="kpi-card min-w-0 overflow-hidden bg-white rounded-[18px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Hiệu quả tạo giá trị gia tăng (VA / GO)
                  </div>
                  <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
                <div className="tabular-nums text-2xl font-extrabold text-[#0F172A] mt-2.5">
                  {fmtPctFromRatio(sel.macro.va_to_go_ratio)}
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 mt-2 tabular-nums">
                  <span>
                    Cùng kỳ {prevYear}:{" "}
                    <b className="text-[#0F172A]">{fmtPctFromRatio(sel.macro.va_to_go_ratio_prev)}</b>
                  </span>
                  {vaGoDeltaPts !== null && (
                    <span
                      className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                        vaGoDeltaPts >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {vaGoDeltaPts >= 0 ? "+" : ""}
                      {vaGoDeltaPts.toFixed(2).replace(".", ",")} đpt
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
                <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                  Tổng GO theo Quý ({prevYear} vs {currYear}) &amp; Tăng trưởng YoY
                </h2>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Cột: {uTitle} • Đường: Tốc độ tăng trưởng cùng kỳ (%)
                </p>
                <EChartWrapper option={macroGoOption} height={320} />
              </div>

              <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
                <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                  Tổng GDP (VA + Thuế SP) &amp; Tỷ trọng VA/GO
                </h2>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Cột: {uTitle} • Đường: Hiệu quả tạo giá trị gia tăng VA/GO năm {currYear} (%)
                </p>
                <EChartWrapper option={macroGdpOption} height={320} />
              </div>
            </div>

            <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04),0_4px_14px_rgba(15,23,42,0.03)] p-5 lg:p-6">
              <h2 className="text-[15px] font-extrabold text-[#0F172A] tracking-tight">
                Top 5 ngành có Sản lượng GO lớn nhất —{" "}
                <span className="text-[#C81E25]">{periodInline}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1 mb-4">Đơn vị: {uTitle}</p>
              <EChartWrapper option={top5GoOption} height={280} />
            </div>
          </div>
        )}
      </AppShell>
    </RoleGuard>
  );
}
