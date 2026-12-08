"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import {
  ExcelImportPreviewResponse,
  PeriodType,
  ProvinceInputResponse,
  TaxInputMode,
} from "@/lib/types";

export function useProvinceInput(provinceCode: string | null) {
  const [periodType, setPeriodType] = useState<PeriodType>("QUARTER");
  const [year, setYear] = useState<number>(2026);
  const [quarter, setQuarter] = useState<number>(2);
  const [data, setData] = useState<ProvinceInputResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadInputs = useCallback(async () => {
    if (!provinceCode) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ProvinceInputResponse>(`/inputs/${provinceCode}`, {
        params: {
          period_type: periodType,
          year,
          quarter: periodType === "YEAR" ? 0 : quarter,
        },
      });
      setData(res.data);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        "Không thể tải dữ liệu nhập liệu.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [provinceCode, periodType, year, quarter]);

  useEffect(() => {
    loadInputs();
  }, [loadInputs]);

  const saveInputs = useCallback(
    async (payload: {
      tax_input_mode: TaxInputMode;
      product_tax: string | null;
      grdp_target: string | null;
      sectors: { sector_code: string; go_value: string | null; va_value: string | null }[];
    }) => {
      if (!provinceCode) return;
      setIsSaving(true);
      setError(null);
      try {
        const res = await apiClient.put<ProvinceInputResponse>(`/inputs/${provinceCode}`, {
          period_type: periodType,
          year,
          quarter: periodType === "YEAR" ? 0 : quarter,
          ...payload,
        });
        setData(res.data);
        invalidateDashboardCache();
        return res.data;
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "Lưu dữ liệu thất bại.";
        setError(msg);
        throw new Error(msg);
      } finally {
        setIsSaving(false);
      }
    },
    [provinceCode, periodType, year, quarter]
  );

  const downloadTemplate = useCallback(async () => {
    if (!provinceCode) return;
    const res = await apiClient.get("/inputs/template.xlsx", {
      params: {
        province_code: provinceCode,
        period_type: periodType,
        year,
        quarter: periodType === "YEAR" ? 0 : quarter,
      },
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `VN_KTS_Template_${provinceCode}_${year}${periodType === "QUARTER" ? `_Q${quarter}` : ""}.xlsx`
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  }, [provinceCode, periodType, year, quarter]);

  const importExcel = useCallback(
    async (file: File, commit: boolean): Promise<ExcelImportPreviewResponse> => {
      if (!provinceCode) throw new Error("Thiếu mã đơn vị.");
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiClient.post<ExcelImportPreviewResponse>(
        `/inputs/${provinceCode}/import`,
        formData,
        {
          params: {
            period_type: periodType,
            year,
            quarter: periodType === "YEAR" ? 0 : quarter,
            commit,
          },
          headers: { "Content-Type": "multipart/form-data" },
        }
      );
      if (commit && res.data.committed) {
        invalidateDashboardCache();
        await loadInputs();
      }
      return res.data;
    },
    [provinceCode, periodType, year, quarter, loadInputs]
  );

  return {
    periodType,
    setPeriodType,
    year,
    setYear,
    quarter,
    setQuarter,
    data,
    isLoading,
    isSaving,
    error,
    saveInputs,
    downloadTemplate,
    importExcel,
    reload: loadInputs,
  };
}
