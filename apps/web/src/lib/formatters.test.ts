import { describe, expect, it } from "vitest";
import {
  fmtMoney,
  fmtMoneyExact,
  formatViNumberString,
  parseNumericInput,
} from "./formatters";

describe("parseNumericInput (vi-VN fixed convention)", () => {
  it("treats single dot as thousands separator", () => {
    expect(parseNumericInput("12.345", false, true)).toBe("12345");
    expect(parseNumericInput("1.234.567", false, true)).toBe("1234567");
  });

  it("treats comma as decimal separator", () => {
    expect(parseNumericInput("0,25", false, true)).toBe("0.25");
    expect(parseNumericInput("12.345,67", false, true)).toBe("12345.67");
    expect(parseNumericInput(",5", false, true)).toBe("0.5");
  });

  it("preserves trailing comma while typing (finalize=false)", () => {
    expect(parseNumericInput("123,", false, false)).toBe("123.");
    expect(parseNumericInput("12.345,", false, false)).toBe("12345.");
  });

  it("strips leading zeros on finalize", () => {
    expect(parseNumericInput("00123,40", false, true)).toBe("123.40");
    expect(parseNumericInput("000", false, true)).toBe("0");
    expect(parseNumericInput("", false, true)).toBe("");
  });

  it("handles spaces, underscores, and non-breaking spaces from paste", () => {
    expect(parseNumericInput(" 12.345,6\u00a0", false, true)).toBe("12345.6");
    expect(parseNumericInput("1_000_000", false, true)).toBe("1000000");
  });

  it("respects allowNegative flag", () => {
    expect(parseNumericInput("-12.345,5", true, true)).toBe("-12345.5");
    expect(parseNumericInput("-12.345,5", false, true)).toBe("12345.5");
    expect(parseNumericInput("-", true, false)).toBe("-");
    expect(parseNumericInput("-", true, true)).toBe("");
  });

  it("round-trips with formatViNumberString", () => {
    const formatted = formatViNumberString("1234567.89");
    expect(formatted).toBe("1.234.567,89");
    expect(parseNumericInput(formatted, false, true)).toBe("1234567.89");
  });
});

describe("fmtMoney and fmtMoneyExact", () => {
  it("formats MILLION with 0 decimal places by default", () => {
    expect(fmtMoney("1586378907.472634", "MILLION")).toBe("1.586.378.907");
    expect(fmtMoney(1000, "MILLION")).toBe("1.000");
  });

  it("formats TRILLION with 2 decimal places by default", () => {
    expect(fmtMoney("1586378907.472634", "TRILLION")).toBe("1.586,38");
    expect(fmtMoney("1000000000", "TRILLION")).toBe("1.000,00");
  });

  it("respects explicit digits override", () => {
    expect(fmtMoney("1586378907.472634", "MILLION", 2)).toBe("1.586.378.907,47");
    expect(fmtMoney("1586378907.472634", "TRILLION", 4)).toBe("1.586,3789");
  });

  it("preserves exact decimals in fmtMoneyExact for tooltips", () => {
    expect(fmtMoneyExact("1586378907.472634", "MILLION")).toBe("1.586.378.907,472634");
    expect(fmtMoneyExact("1586378907.472634", "TRILLION")).toBe("1.586,378907");
    expect(fmtMoneyExact(null, "MILLION")).toBe("—");
  });
});
