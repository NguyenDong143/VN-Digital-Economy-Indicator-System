export const STRONG_PASSWORD_MIN_LENGTH = 12;

export const STRONG_PASSWORD_HINT =
  "Tối thiểu 12 ký tự, gồm chữ hoa (A-Z), chữ thường (a-z), chữ số (0-9) và ký tự đặc biệt.";

export function validateStrongPassword(password: string): string | null {
  if (password.length < STRONG_PASSWORD_MIN_LENGTH) {
    return `Mật khẩu phải có ít nhất ${STRONG_PASSWORD_MIN_LENGTH} ký tự.`;
  }
  if (!/[A-Z]/.test(password)) {
    return "Mật khẩu phải chứa ít nhất 1 chữ cái in hoa (A-Z).";
  }
  if (!/[a-z]/.test(password)) {
    return "Mật khẩu phải chứa ít nhất 1 chữ cái thường (a-z).";
  }
  if (!/[0-9]/.test(password)) {
    return "Mật khẩu phải chứa ít nhất 1 chữ số (0-9).";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Mật khẩu phải chứa ít nhất 1 ký tự đặc biệt (ví dụ: @, #, !, $...).";
  }
  return null;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

const VALID_NEGATIVE_NUMBER_RE =
  /^-(?:\d{1,3}(?:([.,])\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?)$/;

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '""';
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? `"${String(value)}"` : '""';
  }

  const raw = String(value);
  const trimmedStart = raw.replace(/^ +/, "");
  const startsWithFormulaTrigger =
    raw.startsWith("\t") ||
    raw.startsWith("\r") ||
    /^[=+\-@\t\r]/.test(trimmedStart);

  const isSafeNegativeNumber = VALID_NEGATIVE_NUMBER_RE.test(raw.trim());
  const safe = startsWithFormulaTrigger && !isSafeNegativeNumber ? `'${raw}` : raw;

  return `"${safe.replace(/"/g, '""')}"`;
}
