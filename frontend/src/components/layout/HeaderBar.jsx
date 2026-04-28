import React from "react";
import { Activity, Moon, Network, Radio, SunMedium } from "lucide-react";
import clsx from "clsx";

export default function HeaderBar({
  source,
  activeK,
  graphStats,
  themeMode,
  onToggleTheme,
  solveStatus,
  compact = false,
}) {
  return (
    <header className="reveal delay-1 relative z-1 mx-auto max-w-[1680px] rounded-[26px] border border-[var(--border-strong)] bg-[linear-gradient(152deg,var(--panel-soft),var(--panel))] px-5 py-4 shadow-[var(--shadow)] backdrop-blur-[22px] backdrop-saturate-[142%] md:px-7 md:py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandMark />
          <div>
            <p className="m-0 text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--text-muted)]">
              IoT-enabled WSN link monitoring
            </p>
            <h1 className="m-0 mt-0.5 text-[1.45rem] font-[760] leading-[0.98] tracking-tight md:text-[1.6rem]">
              MWCCVC Studio
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!compact && source && (
            <Pill icon={Network}>
              Source: <strong className="text-[var(--text)]">{source}</strong>
            </Pill>
          )}
          {!compact && activeK !== undefined && (
            <Pill icon={Activity}>
              K: <strong className="text-[var(--text)]">{activeK}</strong>
            </Pill>
          )}
          {!compact && graphStats && (
            <Pill icon={Radio}>
              <strong className="text-[var(--text)]">
                {graphStats ? `${graphStats.n} V / ${graphStats.m} E` : "—"}
              </strong>
            </Pill>
          )}
          {solveStatus && solveStatus !== "idle" && !compact && (
            <Pill
              className={clsx(
                solveStatus === "loading" &&
                  "border-[color-mix(in_srgb,var(--accent)_54%,var(--border))] text-[var(--accent)]",
                solveStatus === "error" &&
                  "border-[color-mix(in_srgb,var(--danger)_52%,var(--border))] text-[var(--danger)]",
                solveStatus === "completed" &&
                  "border-[color-mix(in_srgb,var(--success)_52%,var(--border))] text-[var(--success)]",
              )}
            >
              <strong className="capitalize">{solveStatus}</strong>
            </Pill>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[color-mix(in_srgb,var(--panel-strong)_94%,transparent)] px-3 text-xs font-semibold text-[var(--text-dim)] transition hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--accent)_54%,var(--border))]"
          >
            {themeMode === "dark" ? <SunMedium size={14} /> : <Moon size={14} />}
            {themeMode === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </div>
    </header>
  );
}

function BrandMark() {
  return (
    <div
      className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border border-[color-mix(in_srgb,var(--accent)_54%,var(--border))] bg-[color-mix(in_srgb,var(--accent)_18%,var(--panel-strong))]"
      aria-hidden
    >
      <svg viewBox="0 0 32 32" width="22" height="22">
        <line x1="6" y1="22" x2="16" y2="8" stroke="currentColor" strokeWidth="1.5" opacity="0.5" />
        <line x1="16" y1="8" x2="26" y2="22" stroke="currentColor" strokeWidth="1.5" opacity="0.5" />
        <line x1="6" y1="22" x2="26" y2="22" stroke="currentColor" strokeWidth="1.5" opacity="0.5" />
        <circle cx="6" cy="22" r="3" fill="currentColor" />
        <circle cx="16" cy="8" r="3" fill="currentColor" />
        <circle cx="26" cy="22" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

function Pill({ children, icon: Icon, className = "" }) {
  return (
    <div
      className={clsx(
        "inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[color-mix(in_srgb,var(--panel-strong)_94%,transparent)] px-3 text-xs font-semibold text-[var(--text-dim)]",
        className,
      )}
    >
      {Icon && <Icon size={13} className="opacity-80" />}
      {children}
    </div>
  );
}
