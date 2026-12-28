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
  if (digits !== undefined) {
    return new Intl.NumberFormat("vi-VN", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(scaled);
  }
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: unit === "TRILLION" ? 2 : 0,
    maximumFractionDigits: unit === "TRILLION" ? 2 : 0,
  }).format(scaled);
}

export function fmtMoneyExact(
  millionValue: string | number | null | undefined,
  unit: DisplayUnit = "MILLION",
  maxDigits = 6
): string {
  if (millionValue === null || millionValue === undefined) return "—";
  const scaled = scaleMoneyValue(millionValue, unit);
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: unit === "TRILLION" ? 2 : 0,
    maximumFractionDigits: maxDigits,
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
  const compact = raw.replace(/[\s_\u00a0]/g, "");
  if (!compact) return "";

  const sign = allowNegative && compact.startsWith("-") ? "-" : "";
  const body = compact.replace(/[^0-9.,]/g, "");
  if (!body) return !finalize && sign ? "-" : "";

  // Quy ước cố định vi-VN: '.' là phân cách nghìn, ',' là phần thập phân
  const commaIdx = body.indexOf(",");
  let intPart = "";
  let decPart = "";
  let hasDecimal = false;

  if (commaIdx !== -1) {
    intPart = body.slice(0, commaIdx).replace(/[.,]/g, "");
    decPart = body.slice(commaIdx + 1).replace(/[.,]/g, "");
    hasDecimal = true;
  } else {
    intPart = body.replace(/\./g, "");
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
