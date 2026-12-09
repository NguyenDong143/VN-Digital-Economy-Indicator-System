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

export function stripTrailingDecimalZeros(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.includes(".")) return trimmed;
  const [intPart, decPart] = trimmed.split(".");
  const cleanDec = decPart.replace(/0+$/, "");
  return cleanDec ? `${intPart}.${cleanDec}` : intPart;
}

export function formatViNumberString(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value).trim();
  if (!str) return "";

  const match = str.match(/^(-?)(\d+)(?:\.(\d*))?$/);
  if (!match) return str;

  const [, sign, intPart, decPart = ""] = match;
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const cleanDec = decPart.replace(/0+$/, "");
  return cleanDec ? `${sign}${groupedInt},${cleanDec}` : `${sign}${groupedInt}`;
}

export function parseNumericInput(
  raw: string,
  allowNegative = false,
  finalize = false
): string {
  const compact = raw.replace(/[\s_]/g, "");
  if (!compact) return "";

  const sign = allowNegative && compact.startsWith("-") ? "-" : "";
  const body = compact.replace(/[^0-9.,]/g, "");
  if (!body) return !finalize && sign ? "-" : "";

  const dots = (body.match(/\./g) || []).length;
  const commas = (body.match(/,/g) || []).length;

  let intPart = "";
  let decPart = "";
  let hasDecimal = false;

  if (dots > 0 && commas > 0) {
    const sepIdx = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));
    intPart = body.slice(0, sepIdx).replace(/[.,]/g, "");
    decPart = body.slice(sepIdx + 1).replace(/[.,]/g, "");
    hasDecimal = true;
  } else if (dots > 1) {
    intPart = body.replace(/\./g, "");
  } else if (commas > 1) {
    intPart = body.replace(/,/g, "");
  } else if (dots === 1 || commas === 1) {
    const sepIdx = Math.max(body.indexOf("."), body.indexOf(","));
    intPart = body.slice(0, sepIdx);
    decPart = body.slice(sepIdx + 1);
    hasDecimal = true;
  } else {
    intPart = body;
  }

  if (!finalize) {
    return hasDecimal ? `${sign}${intPart}.${decPart}` : `${sign}${intPart}`;
  }

  const normalizedInt = intPart.replace(/^0+(?=\d)/, "");
  if (!decPart) {
    return normalizedInt ? `${sign}${normalizedInt}` : "";
  }
  return `${sign}${normalizedInt || "0"}.${decPart}`;
}
