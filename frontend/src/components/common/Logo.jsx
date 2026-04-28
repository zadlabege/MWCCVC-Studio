import React from "react";

export default function Logo({ size = 18, withWord = true, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-[9px] text-[var(--text)] ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        aria-label="MWCCVC mark"
      >
        <line x1="3.5" y1="4" x2="12.5" y2="4" stroke="currentColor" strokeWidth="1.2" />
        <line x1="3.5" y1="4" x2="8" y2="12" stroke="currentColor" strokeWidth="1.2" />
        <line
          x1="12.5"
          y1="4"
          x2="8"
          y2="12"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="1.2 1.2"
          opacity="0.55"
        />
        <circle cx="3.5" cy="4" r="2" fill="currentColor" />
        <circle cx="12.5" cy="4" r="2" fill="currentColor" />
        <circle cx="8" cy="12" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      {withWord && (
        <span className="inline-flex items-baseline gap-[6px]">
          <span className="font-serif font-semibold text-[14.5px] tracking-[-0.01em]">MWCCVC</span>
          <span className="text-[13px] font-medium text-[var(--text-dim)]">Studio</span>
        </span>
      )}
    </span>
  );
}
