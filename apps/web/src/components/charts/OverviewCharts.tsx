"use client";

import React, { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { EChartWrapper } from "@/components/charts/EChartWrapper";
import { escapeHtml } from "@/lib/security";
import { NationalQuarterSlice } from "@/lib/types";
import {
  DisplayUnit,
  fmtMoney,
  fmtNum,
  fmtPctFromRatio,
  scaleMoneyValue,
  toNumber,
  unitLabel,
} from "@/lib/formatters";

const LIGHT_TOOLTIP_STYLE = {
  backgroundColor: "rgba(255, 255, 255, 0.98)",
  borderColor: "#E2E8F0",
  borderWidth: 1,
  padding: [12, 14],
  textStyle: { color: "#0F172A", fontSize: 12.5 },
  extraCssText: "box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.14); border-radius: 12px;",
};

export function OverviewMixedChart({
  quarters,
  unit = "MILLION",
}: {
  quarters: NationalQuarterSlice[];
  unit?: DisplayUnit;
}) {
  const option: EChartsOption = useMemo(() => {
    const xLabels = quarters.map((q) =>
      q.is_forecast ? `Q${q.quarter} ${q.year}*\n(Dự phóng)` : `Q${q.quarter} ${q.year}\n(Thực tế)`
    );
    const uLabel = unitLabel(unit);
    const firstForecastIdx = quarters.findIndex((q) => q.is_forecast);
    const lastForecastIdx = quarters.reduce((acc, q, idx) => (q.is_forecast ? idx : acc), -1);
    const hasForecastZone = firstForecastIdx !== -1 && lastForecastIdx >= firstForecastIdx;
    const forecastLabel = hasForecastZone
      ? firstForecastIdx === lastForecastIdx
        ? `Vùng Dự phóng (Q${quarters[firstForecastIdx].quarter}*)`
        : `Vùng Dự phóng (Q${quarters[firstForecastIdx].quarter}–Q${quarters[lastForecastIdx].quarter}*)`
      : "";

    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(15, 23, 42, 0.04)" } },
        ...LIGHT_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const idx = (arr[0] as { dataIndex: number }).dataIndex;
          const q = quarters[idx];
          if (!q) return "";
          const tag = q.is_forecast
            ? '<span style="color:#B45309;font-weight:600">(Dự phóng)</span>'
            : '<span style="color:#059669;font-weight:600">(Thực tế)</span>';
          return `<div style="font-weight:700;color:#0F172A;margin-bottom:6px">Quý ${escapeHtml(String(q.quarter))} / ${escapeHtml(String(q.year))} ${tag}</div>
            <div style="display:flex;justify-content:space-between;gap:14px"><span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#D93848;margin-right:6px"></span>GO KTS Lõi:</span><b>${escapeHtml(fmtMoney(q.kts.go_kts_core, unit))} ${escapeHtml(uLabel)}</b></div>
            <div style="display:flex;justify-content:space-between;gap:14px"><span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#3B82C4;margin-right:6px"></span>GO KTS Lan tỏa:</span><b>${escapeHtml(fmtMoney(q.kts.go_kts_spillover, unit))} ${escapeHtml(uLabel)}</b></div>
            <div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;padding-top:4px;border-top:1px solid #E2E8F0"><span>GO KTS Tổng:</span><b>${escapeHtml(fmtMoney(q.kts.go_kts_total, unit))} ${escapeHtml(uLabel)}</b></div>
            <div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px"><span style="color:#B45309;font-weight:600">Quy mô KTS / GDP:</span><b style="color:#B45309">${escapeHtml(fmtPctFromRatio(q.kts.scale_to_grdp_total))}</b></div>`;
        },
      },
      grid: { top: 56, left: 18, right: 18, bottom: 20, containLabel: true },
      xAxis: {
        type: "category",
        data: xLabels,
        axisLabel: {
          color: "#334155",
          fontSize: 12,
          fontWeight: 600,
          lineHeight: 18,
          margin: 12,
        },
        axisLine: { lineStyle: { color: "#E2E8F0" } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ",
          nameTextStyle: { color: "#475569", fontSize: 11.5, fontWeight: 600, padding: [0, 0, 6, 0] },
          max: (val) => Math.ceil(val.max * 1.48),
          axisLabel: {
            color: "#334155",
            fontSize: 11.5,
            fontWeight: 500,
            formatter: (v: number) => fmtNum(v, 0),
          },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
        },
        {
          type: "value",
          name: "KTS / GDP (%)",
          nameTextStyle: { color: "#B45309", fontSize: 11.5, fontWeight: 600, padding: [0, 0, 6, 0] },
          min: (val) => {
            const span = Math.max(8, val.max - val.min);
            return Math.max(0, Math.floor(val.min - span * 3.4));
          },
          max: (val) => {
            const span = Math.max(8, val.max - val.min);
            return Math.ceil(val.max + span * 0.72);
          },
          axisLabel: { color: "#B45309", fontSize: 11.5, fontWeight: 600, formatter: "{value}%" },
          axisTick: { show: false },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "KTS Lõi",
          type: "bar",
          stack: "total",
          barWidth: 88,
          barMaxWidth: 96,
          markArea: hasForecastZone
            ? {
                silent: true,
                itemStyle: {
                  color: "rgba(245, 158, 11, 0.05)",
                  borderColor: "rgba(217, 119, 6, 0.16)",
                  borderWidth: 1,
                  borderType: "dashed",
                },
                label: {
                  show: true,
                  position: "insideTop",
                  color: "#B45309",
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: [6, 0, 0, 0],
                },
                data: [[{ name: forecastLabel, xAxis: xLabels[firstForecastIdx] }, { xAxis: xLabels[lastForecastIdx] }]],
              }
            : undefined,
          data: quarters.map((q) => ({
            value: Number(scaleMoneyValue(q.kts.go_kts_core, unit).toFixed(unit === "TRILLION" ? 2 : 0)),
            itemStyle: {
              color: q.is_forecast
                ? "#F5B7BF"
                : {
                    type: "linear" as const,
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [
                      { offset: 0, color: "#E14757" },
                      { offset: 1, color: "#C81E25" },
                    ],
                  },
              borderColor: q.is_forecast ? "#D93848" : "transparent",
              borderWidth: q.is_forecast ? 1.5 : 0,
              borderType: (q.is_forecast ? "dashed" : "solid") as "dashed" | "solid",
              borderRadius: [0, 0, 7, 7],
            },
            label: { color: q.is_forecast ? "#881337" : "#FFFFFF" },
          })),
          label: {
            show: true,
            position: "inside",
            fontSize: unit === "TRILLION" ? 12 : 10.5,
            fontWeight: 700,
            formatter: (p) => fmtNum(Number(p.value), unit === "TRILLION" ? 2 : 0),
          },
          labelLayout: { hideOverlap: true },
        },
        {
          name: "KTS Lan tỏa",
          type: "bar",
          stack: "total",
          barWidth: 88,
          barMaxWidth: 96,
          data: quarters.map((q) => ({
            value: Number(scaleMoneyValue(q.kts.go_kts_spillover, unit).toFixed(unit === "TRILLION" ? 2 : 0)),
            itemStyle: {
              color: q.is_forecast
                ? "#BCD8F3"
                : {
                    type: "linear" as const,
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [
                      { offset: 0, color: "#5A9BD5" },
                      { offset: 1, color: "#2563A6" },
                    ],
                  },
              borderColor: q.is_forecast ? "#3B82C4" : "transparent",
              borderWidth: q.is_forecast ? 1.5 : 0,
              borderType: (q.is_forecast ? "dashed" : "solid") as "dashed" | "solid",
              borderRadius: [7, 7, 0, 0],
            },
            label: { color: q.is_forecast ? "#1E3A8A" : "#FFFFFF" },
          })),
          label: {
            show: true,
            position: "inside",
            fontSize: unit === "TRILLION" ? 12 : 10.5,
            fontWeight: 700,
            formatter: (p) => fmtNum(Number(p.value), unit === "TRILLION" ? 2 : 0),
          },
          labelLayout: { hideOverlap: true },
        },
        {
          name: "Quy mô KTS / GDP (%)",
          type: "line",
          yAxisIndex: 1,
          z: 10,
          smooth: 0.25,
          symbol: "circle",
          symbolSize: 10,
          lineStyle: {
            color: "#D97706",
            width: 3,
            shadowColor: "rgba(217, 119, 6, 0.25)",
            shadowBlur: 8,
            shadowOffsetY: 3,
          },
          itemStyle: { color: "#FFFFFF", borderColor: "#D97706", borderWidth: 2.5 },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(217, 119, 6, 0.12)" },
                { offset: 1, color: "rgba(217, 119, 6, 0)" },
              ],
            },
          },
          label: {
            show: true,
            position: "top",
            distance: 10,
            backgroundColor: "#FFFFFF",
            borderColor: "#FDE68A",
            borderWidth: 1,
            borderRadius: 6,
            padding: [4, 8],
            color: "#B45309",
            fontSize: 11.5,
            fontWeight: 700,
            shadowColor: "rgba(15, 23, 42, 0.08)",
            shadowBlur: 6,
            formatter: "{c}%",
          },
          labelLayout: { hideOverlap: true },
          data: quarters.map((q) => Number((toNumber(q.kts.scale_to_grdp_total) * 100).toFixed(2))),
        },
      ],
    };
  }, [quarters, unit]);

  return <EChartWrapper option={option} height={390} />;
}

export function OverviewShareChart({ quarters }: { quarters: NationalQuarterSlice[] }) {
  const option: EChartsOption = useMemo(() => {
    const labels = quarters.map((q) => q.label);
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(15, 23, 42, 0.04)" } },
        ...LIGHT_TOOLTIP_STYLE,
        valueFormatter: (v) => `${Number(v).toFixed(2)}%`,
      },
      legend: { bottom: 0, textStyle: { color: "#334155", fontSize: 11.5, fontWeight: 500 } },
      grid: { top: 30, left: 16, right: 16, bottom: 44, containLabel: true },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { color: "#334155", fontSize: 11.5, fontWeight: 600, margin: 12 },
        axisLine: { lineStyle: { color: "#E2E8F0" } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        max: (val) => Math.ceil(val.max * 1.24),
        axisLabel: { color: "#334155", fontSize: 11.5, formatter: "{value}%" },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
      },
      series: [
        {
          name: "Lõi ICT",
          type: "bar",
          barWidth: 16,
          itemStyle: { color: "#D93848", borderRadius: [5, 5, 0, 0] },
          data: quarters.map((q) => Number((toNumber(q.kts.share_in_go_core) * 100).toFixed(2))),
        },
        {
          name: "Lan tỏa",
          type: "bar",
          barWidth: 16,
          itemStyle: { color: "#3B82C4", borderRadius: [5, 5, 0, 0] },
          data: quarters.map((q) => Number((toNumber(q.kts.share_in_go_spillover) * 100).toFixed(2))),
        },
        {
          name: "Tổng KTS / GO",
          type: "line",
          z: 10,
          smooth: 0.25,
          symbolSize: 8,
          lineStyle: { color: "#0F172A", width: 2.5 },
          itemStyle: { color: "#FFFFFF", borderColor: "#0F172A", borderWidth: 2 },
          label: {
            show: true,
            position: "top",
            distance: 7,
            color: "#0F172A",
            fontSize: 11,
            fontWeight: 700,
            backgroundColor: "rgba(255, 255, 255, 0.96)",
            borderColor: "#E2E8F0",
            borderWidth: 1,
            borderRadius: 6,
            padding: [2, 6],
            formatter: "{c}%",
          },
          labelLayout: { hideOverlap: true },
          data: quarters.map((q) => Number((toNumber(q.kts.share_in_go_total) * 100).toFixed(2))),
        },
      ],
    };
  }, [quarters]);

  return <EChartWrapper option={option} height={310} />;
}
