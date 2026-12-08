export type DisplayUnit = "MILLION" | "TRILLION";

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function fmtNum(value: string | number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(toNumber(value));
}

export function scaleMoneyValue(
  millionValue: string | number | null | undefined,
  unit: DisplayUnit = "MILLION"
): number {
  const raw = toNumber(millionValue);
  return unit === "TRILLION" ? raw / 1_000_000 : raw;
}

export function fmtMoney(
  millionValue: string | number | null | undefined,
  unit: DisplayUnit = "MILLION",
  digits?: number
): string {
  if (millionValue === null || millionValue === undefined) return "—";
  const scaled = scaleMoneyValue(millionValue, unit);
  const resolvedDigits = digits ?? (unit === "TRILLION" ? 2 : 0);
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: resolvedDigits,
    maximumFractionDigits: resolvedDigits,
  }).format(scaled);
}

export function unitLabel(unit: DisplayUnit): string {
  return unit === "TRILLION" ? "nghìn tỷ VNĐ" : "triệu VNĐ";
}

export function unitShortLabel(unit: DisplayUnit): string {
  return unit === "TRILLION" ? "nghìn tỷ" : "triệu đ";
}

export function unitCsvName(unit: DisplayUnit): string {
  return unit === "TRILLION" ? "Nghin ty VND" : "Trieu VND";
}

export function fmtNghinTy(millionValue: string | number | null | undefined, digits = 2): string {
  if (millionValue === null || millionValue === undefined) return "—";
  const val = toNumber(millionValue) / 1_000_000;
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(val);
}

export function fmtPctFromRatio(ratio: string | number | null | undefined, digits = 2): string {
  if (ratio === null || ratio === undefined) return "—";
  const pct = toNumber(ratio) * 100;
  return `${new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(pct)}%`;
}

export function shortSectorName(fullName: string): string {
  const commaIdx = fullName.indexOf(",");
  if (commaIdx > 0 && commaIdx < 5) {
    return fullName.slice(commaIdx + 1).trim();
  }
  return fullName.trim();
}
