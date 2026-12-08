"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/api";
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

function getCacheKey(periodType: string, year: number, quarter: number): string {
  return `${periodType}:${year}:${quarter}`;
}

async function fetchNationalCached(
  periodType: string,
  year: number,
  quarter: number,
  force = false
): Promise<NationalDashboardResponse> {
  const key = getCacheKey(periodType, year, quarter);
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
      params: { period_type: periodType, year, quarter },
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
  const { meta, setAvailableYears } = usePeriod();
  const key = getCacheKey(meta.periodType, meta.year, meta.quarter);
  const cached = dashboardCache.get(key)?.data ?? null;

  const [data, setData] = useState<NationalDashboardResponse | null>(cached);
  const [isLoading, setIsLoading] = useState<boolean>(cached === null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (force = false) => {
      const hit = !force ? dashboardCache.get(key) : undefined;
      if (hit) {
        setData(hit.data);
        setIsLoading(false);
        if (hit.data.available_years?.length) {
          setAvailableYears(hit.data.available_years);
        }
        if (Date.now() - hit.fetchedAt < CACHE_TTL_MS) {
          return;
        }
        setIsRefreshing(true);
      } else if (!dashboardCache.get(key)) {
        setIsLoading(true);
      }

      setError(null);
      try {
        const result = await fetchNationalCached(meta.periodType, meta.year, meta.quarter, force);
        setData(result);
        if (result.available_years && result.available_years.length > 0) {
          setAvailableYears(result.available_years);
        }
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "Không thể tải dữ liệu Dashboard cả nước.";
        setError(msg);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [key, meta.periodType, meta.year, meta.quarter, setAvailableYears]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  return {
    meta,
    data,
    isLoading,
    isRefreshing,
    error,
    refresh: () => loadDashboard(true),
  };
}
