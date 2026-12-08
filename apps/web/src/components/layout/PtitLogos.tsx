"use client";

import React from "react";

export function PtitCrestSvg({ size = 48 }: { size?: number }) {
  const width = Math.round((size * 202) / 256);
  return (
    <img
      src="/images/ptit-logo.png"
      alt="Logo Học viện Công nghệ Bưu chính Viễn thông (PTIT)"
      width={width}
      height={size}
      style={{ height: size, width: "auto" }}
      className="object-contain shrink-0 select-none"
    />
  );
}

export function TcktLogoSvg({ height = 46 }: { height?: number }) {
  const width = Math.round((height * 382) / 178);
  return (
    <img
      src="/images/tckt-logo.png"
      alt="Logo Khoa Tài chính Kế toán (TCKT)"
      width={width}
      height={height}
      style={{ height, width: "auto" }}
      className="object-contain shrink-0 select-none"
    />
  );
}

export function PtitTcktHeaderLockup() {
  return (
    <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
      <PtitCrestSvg size={50} />
      <div className="h-10 w-px bg-[#CBD5E1] hidden sm:block" />
      <div className="min-w-0">
        <div className="text-xs sm:text-[13.5px] font-bold text-[#0F1E3D] leading-snug">
          Học viện Công nghệ Bưu chính Viễn thông
        </div>
        <div className="text-[11px] font-medium text-[#64748B]">
          PTIT — Kiến tạo tương lai số
        </div>
      </div>
      <div className="h-10 w-px bg-[#CBD5E1] hidden md:block" />
      <TcktLogoSvg height={46} />
    </div>
  );
}
