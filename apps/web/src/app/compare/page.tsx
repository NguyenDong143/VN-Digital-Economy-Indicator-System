"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { GitCompareArrows } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { RoleGuard } from "@/components/layout/RoleGuard";
import { EChartWrapper } from "@/components/charts/EChartWrapper";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { usePeriod } from "@/hooks/usePeriod";
import { fmtMoney, fmtNum, fmtPctFromRatio, scaleMoneyValue, toNumber, unitLabel } from "@/lib/formatters";
import {
  DashboardCompareResponse,
  DashboardTimeseriesResponse,
  ProvinceOption,
} from "@/lib/types";

export default function ComparePage() {
  const { user } = useAuth();
  const { meta, unit } = usePeriod();
  const isAdmin = user?.role === "LAB_ADMIN";
  const uLabel = unitLabel(unit);

  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);
  const [selectedTargets, setSelectedTargets] = useState<string[]>(["HN", "HCM", "HP", "DN"]);
  const [compareData, setCompareData] = useState<DashboardCompareResponse | null>(null);
  const [tsData, setTsData] = useState<DashboardTimeseriesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<ProvinceOption[]>("/dashboard/provinces")
      .then((res) => setProvinces(res.data.filter((p) => !p.is_national)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    setIsLoading(true);
    setError(null);
    const baseCode = isAdmin ? "VN" : user.province_code || "VN";
    const targetList = isAdmin ? selectedTargets.filter((c) => c !== baseCode) : [];
    const codesParam = [baseCode, ...targetList].join(",");

    Promise.all([
      apiClient.get<DashboardCompareResponse>("/dashboard/compare", {
        params: {
          base: baseCode,
          targets: targetList.join(","),
          period_type: meta.periodType,
          year: meta.year,
          quarter: meta.quarter,
        },
      }),
      apiClient.get<DashboardTimeseriesResponse>("/dashboard/timeseries", {
        params: { codes: codesParam, period_type: meta.periodType },
      }),
    ])
      .then(([cmpRes, tsRes]) => {
        setCompareData(cmpRes.data);
        setTsData(tsRes.data);
      })
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "Không thể tải dữ liệu so sánh liên tỉnh.";
        setError(msg);
      })
      .finally(() => setIsLoading(false));
  }, [user, isAdmin, selectedTargets, meta.periodType, meta.year, meta.quarter]);

  const toggleProvince = (code: string) => {
    setSelectedTargets((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 6) return prev;
      return [...prev, code];
    });
  };

  const allItems = useMemo(() => {
    if (!compareData) return [];
    return [compareData.base, ...compareData.targets];
  }, [compareData]);

  const barOption: EChartsOption = useMemo(() => {
    const names = allItems.map((i) => i.province_name);
    const digits = unit === "TRILLION" ? 2 : 0;
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#475569", fontSize: 11 } },
      grid: { top: 28, left: 14, right: 14, bottom: 38, containLabel: true },
      xAxis: { type: "category", data: names, axisLabel: { color: "#334155", fontSize: 11, fontWeight: 600 } },
      yAxis: [
        {
          type: "value",
          name: unit === "TRILLION" ? "Nghìn tỷ VNĐ" : "Triệu VNĐ",
          axisLabel: { color: "#334155", fontSize: 11, formatter: (v: number) => fmtNum(v, 0) },
          splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
        },
        {
          type: "value",
          name: "KTS / GDP (%)",
          axisLabel: { color: "#B45309", fontSize: 11, formatter: "{value}%" },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "GO KTS Lõi",
          type: "bar",
          stack: "kts",
          itemStyle: { color: "#D93848" },
          data: allItems.map((i) => Number(scaleMoneyValue(i.kts.go_kts_core, unit).toFixed(digits))),
        },
        {
          name: "GO KTS Lan tỏa",
          type: "bar",
          stack: "kts",
          itemStyle: { color: "#3B82C4", borderRadius: [5, 5, 0, 0] },
          data: allItems.map((i) => Number(scaleMoneyValue(i.kts.go_kts_spillover, unit).toFixed(digits))),
        },
        {
          name: "Quy mô KTS / GDP (%)",
          type: "line",
          yAxisIndex: 1,
          itemStyle: { color: "#D97706" },
          lineStyle: { color: "#D97706", width: 2.5 },
          data: allItems.map((i) => Number((toNumber(i.kts.scale_to_grdp_total) * 100).toFixed(2))),
        },
      ],
    };
  }, [allItems, unit]);

  const tsOption: EChartsOption = useMemo(() => {
    const seriesList = tsData?.series || [];
    const labels = seriesList[0]?.points.map((p) => p.label) || [];
    const palette = ["#0F172A", "#C81E25", "#2563A6", "#0D9488", "#D97706", "#7C3AED", "#0284C7"];
    return {
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { color: "#475569", fontSize: 11 } },
      grid: { top: 24, left: 14, right: 14, bottom: 42, containLabel: true },
      xAxis: { type: "category", data: labels, axisLabel: { color: "#334155", fontSize: 11 } },
      yAxis: {
        type: "value",
        name: "KTS / GDP (%)",
        axisLabel: { color: "#334155", fontSize: 11, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "#EEF2F6", type: "dashed" } },
      },
      series: seriesList.map((s, idx) => ({
        name: s.province_name,
        type: "line",
        smooth: 0.25,
        lineStyle: { width: s.is_national ? 3 : 2, color: palette[idx % palette.length] },
        itemStyle: { color: palette[idx % palette.length] },
        data: s.points.map((pt) => Number((toNumber(pt.scale_to_grdp_total) * 100).toFixed(2))),
      })),
    };
  }, [tsData]);

  return (
    <RoleGuard>
      <AppShell>
        <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 lg:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#2563A6] flex items-center justify-center">
                <GitCompareArrows className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0F172A]">
                  So sánh Liên tỉnh &amp; Chuỗi thời gian ({meta.label})
                </h2>
                <p className="text-xs text-slate-500">
                  {isAdmin
                    ? "Chọn tối đa 6 tỉnh/thành phố để đối chiếu với mặt bằng Quốc gia (Việt Nam)"
                    : "Theo dõi diễn biến chuỗi thời gian của đơn vị được phân quyền"}
                </p>
              </div>
            </div>
          </div>

          {isAdmin && provinces.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {provinces.map((p) => {
                const active = selectedTargets.includes(p.code);
                return (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => toggleProvince(p.code)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#0F172A] text-white border-[#0F172A]"
                        : "bg-[#F8FAFC] text-slate-600 border-[#E2E8F0] hover:border-[#2563A6]"
                    }`}
                  >
                    {p.name}
                    {p.has_data ? " •" : ""}
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">Đang tải dữ liệu đối chiếu...</div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pt-2">
              <div className="rounded-2xl border border-[#E6ECF4] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Quy mô GO KTS ({uLabel}) &amp; KTS / GDP (%)
                </h3>
                <EChartWrapper option={barOption} height={340} />
              </div>
              <div className="rounded-2xl border border-[#E6ECF4] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Diễn biến Quy mô KTS / GDP (%) qua các kỳ
                </h3>
                <EChartWrapper option={tsOption} height={340} />
              </div>
            </div>
          )}
        </div>

        {!isLoading && allItems.length > 0 && (
          <div className="bg-white rounded-[20px] border border-[#E6ECF4] shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6ECF4]">
              <h3 className="text-sm font-extrabold text-[#0F172A]">
                Bảng đối chiếu chỉ tiêu KTS theo đơn vị ({meta.label})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] text-slate-500 border-b border-[#E6ECF4]">
                  <tr>
                    <th className="text-left px-5 py-3 font-bold">Đơn vị</th>
                    <th className="text-right px-4 py-3 font-bold">GO KTS Lõi ({uLabel})</th>
                    <th className="text-right px-4 py-3 font-bold">GO KTS Lan tỏa ({uLabel})</th>
                    <th className="text-right px-4 py-3 font-bold">GO KTS Tổng ({uLabel})</th>
                    <th className="text-right px-4 py-3 font-bold">KTS / GO</th>
                    <th className="text-right px-5 py-3 font-bold">KTS / GDP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6] tabular-nums">
                  {allItems.map((item) => (
                    <tr key={item.province_code} className={item.is_national ? "bg-[#EFF6FF]/50 font-semibold" : ""}>
                      <td className="px-5 py-3 text-[#0F172A] font-semibold">
                        {item.province_name}
                        {!item.kts.computable && (
                          <span className="ml-2 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            Chưa đủ kỳ gốc
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-[#C81E25]">{fmtMoney(item.kts.go_kts_core, unit)}</td>
                      <td className="px-4 py-3 text-right text-[#2563A6]">{fmtMoney(item.kts.go_kts_spillover, unit)}</td>
                      <td className="px-4 py-3 text-right font-bold text-[#0F172A]">{fmtMoney(item.kts.go_kts_total, unit)}</td>
                      <td className="px-4 py-3 text-right text-slate-700">{fmtPctFromRatio(item.kts.share_in_go_total)}</td>
                      <td className="px-5 py-3 text-right font-bold text-amber-700">{fmtPctFromRatio(item.kts.scale_to_grdp_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </AppShell>
    </RoleGuard>
  );
}
