"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Info } from "lucide-react";
import { ProvinceInputResponse, TaxInputMode } from "@/lib/types";
import { fmtNum, toNumber } from "@/lib/formatters";
import { FormattedNumberInput } from "@/components/tables/FormattedNumberInput";

interface SectorInputTableProps {
  data: ProvinceInputResponse;
  isSaving: boolean;
  onSave: (payload: {
    tax_input_mode: TaxInputMode;
    product_tax: string | null;
    grdp_target: string | null;
    sectors: { sector_code: string; go_value: string | null; va_value: string | null }[];
  }) => Promise<void>;
}

export function SectorInputTable({ data, isSaving, onSave }: SectorInputTableProps) {
  const [rows, setRows] = useState<
    { sector_code: string; sector_name: string; is_core_ict: boolean; go: string; va: string }[]
  >([]);
  const [taxMode, setTaxMode] = useState<TaxInputMode>("DIRECT_TAX");
  const [productTaxInput, setProductTaxInput] = useState<string>("");
  const [grdpTargetInput, setGrdpTargetInput] = useState<string>("");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setRows(
      data.sectors.map((s) => ({
        sector_code: s.sector_code,
        sector_name: s.sector_name,
        is_core_ict: s.is_core_ict,
        go: s.go_value ?? "",
        va: s.va_value ?? "",
      }))
    );
    setProductTaxInput(data.product_tax ?? "0");
    setGrdpTargetInput(data.grdp_total ?? "0");
    setSaveMessage(null);
    setSaveError(null);
  }, [data]);

  const totals = useMemo(() => {
    const sumGo = rows.reduce((acc, r) => acc + toNumber(r.go), 0);
    const sumVa = rows.reduce((acc, r) => acc + toNumber(r.va), 0);
    const tax =
      taxMode === "DIRECT_TAX" ? toNumber(productTaxInput) : toNumber(grdpTargetInput) - sumVa;
    const grdp = taxMode === "DIRECT_TAX" ? sumVa + tax : toNumber(grdpTargetInput);
    return { sumGo, sumVa, tax, grdp };
  }, [rows, taxMode, productTaxInput, grdpTargetInput]);

  const showZeroTaxNotice =
    data.year === 2026 && data.quarter >= 3 && toNumber(productTaxInput) === 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    try {
      await onSave({
        tax_input_mode: taxMode,
        product_tax: taxMode === "DIRECT_TAX" ? productTaxInput.trim() || "0" : null,
        grdp_target: taxMode === "TARGET_GRDP" ? grdpTargetInput.trim() || "0" : null,
        sectors: rows.map((r) => ({
          sector_code: r.sector_code,
          go_value: r.go.trim() === "" ? null : r.go.trim(),
          va_value: r.va.trim() === "" ? null : r.va.trim(),
        })),
      });
      setSaveMessage(
        `Đã lưu số liệu ${data.period_type === "YEAR" ? `Cả năm ${data.year}` : `Quý ${data.quarter}/${data.year}`} và cập nhật toàn bộ Dashboard!`
      );
    } catch (err: unknown) {
      setSaveError((err as Error).message || "Không thể lưu dữ liệu.");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center bg-[#F1F5FA] p-0.5 rounded-lg border border-[#E2E8F0] text-xs">
          <button
            type="button"
            onClick={() => setTaxMode("DIRECT_TAX")}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              taxMode === "DIRECT_TAX"
                ? "font-semibold bg-[#1E3A5F] text-white shadow-sm"
                : "font-medium text-[#475569] hover:text-[#1E3A5F]"
            }`}
          >
            Nhập Thuế SP trực tiếp
          </button>
          <button
            type="button"
            onClick={() => setTaxMode("TARGET_GRDP")}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              taxMode === "TARGET_GRDP"
                ? "font-semibold bg-[#1E3A5F] text-white shadow-sm"
                : "font-medium text-[#475569] hover:text-[#1E3A5F]"
            }`}
          >
            Nhập Tổng GDP (tự tính Thuế SP)
          </button>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#C81E25] hover:bg-[#A8181E] disabled:opacity-60 text-white transition-colors shadow-sm cursor-pointer"
        >
          {isSaving ? "Đang lưu..." : "Lưu thay đổi"}
        </button>
      </div>

      {showZeroTaxNotice && (
        <div className="p-3 rounded-xl bg-[#EEF5FC] border border-[#BFDBFE] text-xs text-[#1E3A5F] flex items-center gap-2">
          <Info className="w-4 h-4 text-[#3B76B8] shrink-0" />
          <span>
            <strong>Lưu ý số liệu gốc:</strong> Dòng <em>Thuế sản phẩm</em> của Q3 và Q4 năm 2026 hiện bằng{" "}
            <strong>0</strong> theo bộ dữ liệu khởi tạo mặc định.
          </span>
        </div>
      )}

      {saveMessage && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
          {saveMessage}
        </div>
      )}
      {saveError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#C81E25]">
          {saveError}
        </div>
      )}

      <p className="text-[11px] text-[#64748B]">
        Quy ước nhập số: dùng dấu phẩy (<strong>,</strong>) cho phần thập phân, dấu chấm (<strong>.</strong>) phân cách hàng nghìn.
      </p>

      <div className="overflow-x-auto border border-[#E6ECF4] rounded-xl">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead className="bg-[#F6F8FB]">
            <tr className="border-b border-[#E6ECF4] text-slate-600 uppercase text-[11px] font-bold">
              <th className="py-3 px-3 w-16">Mã</th>
              <th className="py-3 px-3">Tên ngành kinh tế</th>
              <th className="py-3 px-3 text-right w-52">Sản lượng GO (Triệu VNĐ)</th>
              <th className="py-3 px-3 text-right w-52">Giá trị gia tăng VA (Triệu VNĐ)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, idx) => (
              <tr key={row.sector_code} className="hover:bg-slate-50">
                <td
                  className={`py-2 px-3 font-bold tabular-nums ${
                    row.is_core_ict ? "text-[#C81E25]" : "text-[#0F172A]"
                  }`}
                >
                  {row.sector_code}
                </td>
                <td className="py-2 px-3 text-[#0F172A]">{row.sector_name}</td>
                <td className="py-1.5 px-3">
                  <FormattedNumberInput
                    ariaLabel={`Sản lượng GO ${row.sector_code}`}
                    value={row.go}
                    onChange={(val) => {
                      setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, go: val } : it)));
                    }}
                    className="w-full text-right tabular-nums font-medium text-[#0F172A] px-2.5 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                  />
                </td>
                <td className="py-1.5 px-3">
                  <FormattedNumberInput
                    ariaLabel={`Giá trị gia tăng VA ${row.sector_code}`}
                    value={row.va}
                    onChange={(val) => {
                      setRows((prev) => prev.map((it, i) => (i === idx ? { ...it, va: val } : it)));
                    }}
                    className="w-full text-right tabular-nums font-medium text-[#0F172A] px-2.5 py-1.5 rounded-lg bg-[#F6F8FB] border border-[#E6ECF4] focus:bg-white focus:border-[#2563A6] focus:outline-none"
                  />
                </td>
              </tr>
            ))}

            <tr className="bg-[#FFF1F2] font-semibold">
              <td className="py-2.5 px-3 font-bold text-[#C81E25]">TAX</td>
              <td className="py-2.5 px-3 text-[#C81E25]">
                Thuế sản phẩm (Chỉ cộng vào Tổng GDP, không cộng vào Tổng GO)
              </td>
              <td className="py-2 px-3 text-right text-[#64748B]">—</td>
              <td className="py-1.5 px-3">
                {taxMode === "DIRECT_TAX" ? (
                  <FormattedNumberInput
                    ariaLabel="Thuế sản phẩm"
                    allowNegative
                    value={productTaxInput}
                    onChange={setProductTaxInput}
                    className="w-full text-right tabular-nums px-2.5 py-1.5 rounded-lg bg-white border border-[#F5C6C8] focus:border-[#C81E25] focus:outline-none"
                  />
                ) : (
                  <div className="text-right tabular-nums px-2.5 py-1.5 text-[#C81E25]">
                    {fmtNum(totals.tax, 2)}
                  </div>
                )}
              </td>
            </tr>
          </tbody>

          <tfoot className="border-t-2 border-[#CBD5E1] font-bold bg-[#F1F5FA]">
            <tr>
              <td colSpan={2} className="py-3 px-3 uppercase text-[11px] text-[#1E3A5F]">
                Tổng cộng (Tổng GO &amp; Tổng GDP)
              </td>
              <td className="py-3 px-3 text-right tabular-nums text-[#C81E25]">
                {fmtNum(totals.sumGo, 2)}
              </td>
              <td className="py-3 px-3 text-right tabular-nums text-[#3B76B8]">
                {taxMode === "TARGET_GRDP" ? (
                  <FormattedNumberInput
                    ariaLabel="Tổng GDP mục tiêu"
                    allowNegative
                    value={grdpTargetInput}
                    onChange={setGrdpTargetInput}
                    className="w-full text-right tabular-nums px-2.5 py-1 rounded-lg bg-white border border-[#3B76B8] focus:outline-none"
                  />
                ) : (
                  fmtNum(totals.grdp, 2)
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </form>
  );
}
