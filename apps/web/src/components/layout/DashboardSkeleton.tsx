"use client";

import React from "react";

export function DashboardSkeleton({ variant = "overview" }: { variant?: "overview" | "sectors" | "macro" }) {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Đang tải dữ liệu">
      {variant === "overview" ? (
        <>
          <div className="h-48 rounded-[22px] exec-hero opacity-90" />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="h-32 rounded-[18px] bg-white border border-[#E6ECF4]" />
            <div className="h-32 rounded-[18px] bg-white border border-[#E6ECF4]" />
            <div className="h-32 rounded-[18px] bg-white border border-[#E6ECF4]" />
            <div className="h-32 rounded-[18px] bg-white border border-[#E6ECF4]" />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 rounded-[18px] bg-white border border-[#E6ECF4]" />
          <div className="h-28 rounded-[18px] bg-white border border-[#E6ECF4]" />
          <div className="h-28 rounded-[18px] bg-white border border-[#E6ECF4]" />
        </div>
      )}

      <div className="h-84 rounded-[20px] bg-white border border-[#E6ECF4]" />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 h-76 rounded-[20px] bg-white border border-[#E6ECF4]" />
        <div className="xl:col-span-7 h-76 rounded-[20px] bg-white border border-[#E6ECF4]" />
      </div>
    </div>
  );
}
