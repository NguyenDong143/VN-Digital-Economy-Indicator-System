"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { usePeriod } from "@/hooks/usePeriod";
import { NationalDashboardResponse } from "@/lib/types";

interface CacheEntry {
  data: NationalDashboardResponse;
  fetchedAt: number;
}

const CACHE_TTL_MS = 30_000;
const dashboardCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<NationalDashboardResponse>>();

export function invalidateDashboardCache(): void {
  dashboardCache.clear();
  inFlightRequests.clear();
}

function getCacheKey(provinceCode: string, periodType: string, year: number, quarter: number): string {
  return `${provinceCode}:${periodType}:${year}:${quarter}`;
}

async function fetchNationalCached(
  provinceCode: string,
  periodType: string,
  year: number,
  quarter: number,
  force = false
): Promise<NationalDashboardResponse> {
  const key = getCacheKey(provinceCode, periodType, year, quarter);
  if (!force) {
    const entry = dashboardCache.get(key);
    if (entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS) {
      return entry.data;
    }
  }

  const existingPromise = inFlightRequests.get(key);
  if (existingPromise && !force) {
    return existingPromise;
  }

  const req = apiClient
    .get<NationalDashboardResponse>("/dashboard/national", {
      params: { province_code: provinceCode, period_type: periodType, year, quarter },
    })
    .then((res) => {
      dashboardCache.set(key, { data: res.data, fetchedAt: Date.now() });
      return res.data;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, req);
  return req;
}

export function useDashboard() {
  const { user } = useAuth();
  const { meta, selectedProvince, setSelectedProvince, setAvailableYears, setForecastMap } = usePeriod();

  const effectiveProvince =
    user && user.role !== "LAB_ADMIN" && user.province_code ? user.province_code : selectedProvince;

  useEffect(() => {
    if (user && user.role !== "LAB_ADMIN" && user.province_code && selectedProvince !== user.province_code) {
      setSelectedProvince(user.province_code);
    }
  }, [user, selectedProvince, setSelectedProvince]);

  const [data, setData] = useState<NationalDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      const cached = dashboardCache.get(
        getCacheKey(effectiveProvince, meta.periodType, meta.year, meta.quarter)
      );
      if (cached && !force) {
        setData(cached.data);
        setIsLoading(false);
      } else if (!data) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);

      try {
        const res = await fetchNationalCached(
          effectiveProvince,
          meta.periodType,
          meta.year,
          meta.quarter,
          force
        );
        setData(res);
        if (res.available_years && res.available_years.length > 0) {
          setAvailableYears(res.available_years);
        }
        const nextMap: Record<string, boolean> = {};
        for (const q of res.quarters || []) {
          nextMap[`${q.year}:Q${q.quarter}`] = q.is_forecast;
        }
        if (res.annual) {
          nextMap[`${res.annual.year}:FY`] = res.annual.is_forecast;
        }
        if (Object.keys(nextMap).length > 0) {
          setForecastMap((prev) => ({ ...prev, ...nextMap }));
        }
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "Không thể tải dữ liệu Dashboard từ máy chủ.";
        setError(msg);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [effectiveProvince, meta.periodType, meta.year, meta.quarter, setAvailableYears, setForecastMap]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const reload = useCallback(() => load(true), [load]);

  return { meta, selectedProvince: effectiveProvince, data, isLoading, isRefreshing, error, reload };
}
