import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  sanitizeCsvCell,
  validateStrongPassword,
} from "./security";

describe("validateStrongPassword", () => {
  it("accepts passwords meeting all ISO strength rules", () => {
    expect(validateStrongPassword("KtsVietnam@2026")).toBeNull();
    expect(validateStrongPassword("A1b!56789012")).toBeNull();
  });

  it("rejects passwords shorter than 12 characters", () => {
    expect(validateStrongPassword("Short@123")).toMatch(/12 ký tự/);
    expect(validateStrongPassword("Aa1@5678901")).toMatch(/12 ký tự/);
  });

  it("rejects passwords missing uppercase letters", () => {
    expect(validateStrongPassword("ktsvietnam@2026")).toMatch(/in hoa/);
  });

  it("rejects passwords missing lowercase letters", () => {
    expect(validateStrongPassword("KTSVIETNAM@2026")).toMatch(/thường/);
  });

  it("rejects passwords missing digits", () => {
    expect(validateStrongPassword("KtsVietnam@abcd")).toMatch(/chữ số/);
  });

  it("rejects passwords missing special characters", () => {
    expect(validateStrongPassword("KtsVietnam2026")).toMatch(/ký tự đặc biệt/);
  });
});

describe("escapeHtml", () => {
  it("escapes script tags and event handler payloads", () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"
    );
    expect(escapeHtml("<img src=x onerror='alert(1)'>")).toBe(
      "&lt;img src=x onerror=&#39;alert(1)&#39;&gt;"
    );
  });

  it("escapes ampersands and quotes", () => {
    expect(escapeHtml('A & B "test" \'ok\'')).toBe(
      "A &amp; B &quot;test&quot; &#39;ok&#39;"
    );
  });
});

describe("sanitizeCsvCell", () => {
  it("neutralizes formula injection prefixes", () => {
    expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe(`"'=CMD|'/C calc'!A0"`);
    expect(sanitizeCsvCell("+2+3")).toBe(`"'+2+3"`);
    expect(sanitizeCsvCell("@SUM(A1:A5)")).toBe(`"'@SUM(A1:A5)"`);
    expect(sanitizeCsvCell("-1+1")).toBe(`"'-1+1"`);
    expect(sanitizeCsvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(sanitizeCsvCell("\r=1+1")).toBe(`"'\r=1+1"`);
    expect(sanitizeCsvCell("  =1+1")).toBe(`"'  =1+1"`);
  });

  it("preserves valid negative numbers", () => {
    expect(sanitizeCsvCell("-12.5")).toBe(`"-12.5"`);
    expect(sanitizeCsvCell("-1,234.5")).toBe(`"-1,234.5"`);
    expect(sanitizeCsvCell("-1.234,56")).toBe(`"-1.234,56"`);
    expect(sanitizeCsvCell(-12.5)).toBe(`"-12.5"`);
  });

  it("keeps normal text and escapes RFC 4180 quotes", () => {
    expect(sanitizeCsvCell("Kinh te so")).toBe(`"Kinh te so"`);
    expect(sanitizeCsvCell('Nganh "Loi" ICT')).toBe(`"Nganh ""Loi"" ICT"`);
    expect(sanitizeCsvCell(null)).toBe(`""`);
    expect(sanitizeCsvCell(undefined)).toBe(`""`);
  });
});
