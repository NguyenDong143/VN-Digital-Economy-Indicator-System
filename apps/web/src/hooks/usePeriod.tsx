"use client";

import React, { createContext, useContext, useMemo, useState } from "react";
import { DisplayUnit } from "@/lib/formatters";
import { PeriodType } from "@/lib/types";

export type PeriodKey = "Q1" | "Q2" | "Q3" | "Q4" | "FY";

export const PERIOD_KEYS: PeriodKey[] = ["Q1", "Q2", "Q3", "Q4", "FY"];

export interface PeriodMeta {
  key: PeriodKey;
  periodType: PeriodType;
  year: number;
  quarter: number;
  label: string;
  short: string;
  isForecast: boolean;
}

export function isForecastPeriod(year: number, periodType: PeriodType, quarter: number): boolean {
  if (year > 2026) return true;
  if (year === 2026 && (periodType === "YEAR" || quarter >= 4)) return true;
  return false;
}

export function buildPeriodMeta(
  year: number,
  key: PeriodKey,
  forecastMap?: Record<string, boolean>
): PeriodMeta {
  const mapKey = `${year}:${key}`;
  if (key === "FY") {
    const isForecast =
      forecastMap && mapKey in forecastMap
        ? forecastMap[mapKey]
        : isForecastPeriod(year, "YEAR", 0);
    return {
      key,
      periodType: "YEAR",
      year,
      quarter: 0,
      label: `Cả năm ${year}`,
      short: `Cả năm ${year}${isForecast ? "*" : ""}`,
      isForecast,
    };
  }
  const quarter = Number(key.slice(1));
  const isForecast =
    forecastMap && mapKey in forecastMap
      ? forecastMap[mapKey]
      : isForecastPeriod(year, "QUARTER", quarter);
  return {
    key,
    periodType: "QUARTER",
    year,
    quarter,
    label: `Quý ${quarter} / ${year}`,
    short: `Q${quarter} ${year}${isForecast ? "*" : ""}`,
    isForecast,
  };
}

interface PeriodContextValue {
  selectedProvince: string;
  setSelectedProvince: (code: string) => void;
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  availableYears: number[];
  setAvailableYears: (years: number[]) => void;
  selectedPeriod: PeriodKey;
  setSelectedPeriod: (key: PeriodKey) => void;
  forecastMap: Record<string, boolean>;
  setForecastMap: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  unit: DisplayUnit;
  setUnit: (unit: DisplayUnit) => void;
  meta: PeriodMeta;
}

const PeriodContext = createContext<PeriodContextValue | undefined>(undefined);

export function PeriodProvider({ children }: { children: React.ReactNode }) {
  const [selectedProvince, setSelectedProvince] = useState<string>("VN");
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [availableYears, setAvailableYears] = useState<number[]>([2025, 2026]);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodKey>("Q2");
  const [forecastMap, setForecastMap] = useState<Record<string, boolean>>({});
  const [unit, setUnit] = useState<DisplayUnit>("MILLION");

  const meta = useMemo(
    () => buildPeriodMeta(selectedYear, selectedPeriod, forecastMap),
    [selectedYear, selectedPeriod, forecastMap]
  );

  return (
    <PeriodContext.Provider
      value={{
        selectedProvince,
        setSelectedProvince,
        selectedYear,
        setSelectedYear,
        availableYears,
        setAvailableYears,
        selectedPeriod,
        setSelectedPeriod,
        forecastMap,
        setForecastMap,
        unit,
        setUnit,
        meta,
      }}
    >
      {children}
    </PeriodContext.Provider>
  );
}

export function usePeriod(): PeriodContextValue {
  const ctx = useContext(PeriodContext);
  if (!ctx) {
    throw new Error("usePeriod must be used within a PeriodProvider");
  }
  return ctx;
}
