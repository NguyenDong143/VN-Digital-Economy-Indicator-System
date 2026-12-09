"use client";

import React, { useState } from "react";
import {
  formatViNumberString,
  parseNumericInput,
  stripTrailingDecimalZeros,
} from "@/lib/formatters";

interface FormattedNumberInputProps {
  value: string;
  onChange: (value: string) => void;
  allowNegative?: boolean;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}

export function FormattedNumberInput({
  value,
  onChange,
  allowNegative = false,
  className,
  placeholder,
  ariaLabel,
}: FormattedNumberInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const [hasEdited, setHasEdited] = useState(false);

  const handleFocus = () => {
    setIsFocused(true);
    setHasEdited(false);
    setDraft(stripTrailingDecimalZeros(value).replace(".", ","));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sign = allowNegative && raw.trimStart().startsWith("-") ? "-" : "";
    const sanitized = `${sign}${raw.replace(/[^0-9.,]/g, "")}`;
    setHasEdited(true);
    setDraft(sanitized);
    onChange(parseNumericInput(sanitized, allowNegative, false));
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (!hasEdited) return;
    const normalized = parseNumericInput(draft, allowNegative, true);
    if (normalized !== value) {
      onChange(normalized);
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={isFocused ? draft : formatViNumberString(value)}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
}
