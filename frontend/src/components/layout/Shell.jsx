import React from "react";
import { Moon, SunMedium } from "lucide-react";
import Logo from "../common/Logo";

export const NAV = [
  { id: "overview", num: "§1", label: "Overview" },
  { id: "solver", num: "§2", label: "Solver" },
  { id: "bench", num: "§3", label: "Bench" },
  { id: "dataset", num: "§4", label: "Dataset" },
  { id: "preset", num: "§5", label: "Tier reports" },
  { id: "density", num: "§6", label: "Density sweep" },
  { id: "docs", num: "§7", label: "Docs" },
];

export default function Shell({
  activeView,
  onChangeView,
  themeMode,
  onToggleTheme,
  children,
}) {
  const active = NAV.find((n) => n.id === activeView) || NAV[0];
  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <TopBar
        activeLabel={active.label}
        themeMode={themeMode}
        onToggleTheme={onToggleTheme}
        onDocs={() => onChangeView("docs")}
      />
      <div className="narrow-warn">
        <span className="dot" />
        MWCCVC Studio works best on a desktop. The Bench editor needs at least 1280 px wide; some
        controls may overflow.
      </div>
      <div className="flex min-h-0 flex-1">
        <NavRail activeView={activeView} onChange={onChangeView} />
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {children}
        </main>
      </div>
    </div>
  );
}

function TopBar({ activeLabel, themeMode, onToggleTheme, onDocs }) {
  return (
    <header
      className="flex h-11 shrink-0 items-center border-b border-[var(--border)] bg-[var(--panel-soft)] pl-4 pr-3.5"
    >
      <Logo size={18} />
      <span className="ml-4 font-mono text-[11px] text-[var(--text-muted)]">/ {activeLabel}</span>
      <div className="ml-auto flex items-center gap-2.5">
        <span className="hidden font-mono text-[11px] text-[var(--text-muted)] md:inline">
          v0.4.2 · paper:rev d3a1f
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="btn-ghost inline-flex items-center gap-1.5"
          aria-label="Toggle theme"
          title={`Switch to ${themeMode === "dark" ? "light" : "dark"} theme`}
        >
          {themeMode === "dark" ? <SunMedium size={12} /> : <Moon size={12} />}
          {themeMode === "dark" ? "Light" : "Dark"}
        </button>
        <a
          href="https://github.com/zadlabege/MWCCVC"
          target="_blank"
          rel="noreferrer"
          className="btn-ghost inline-flex items-center gap-1.5"
          title="Open the source repository on GitHub"
        >
          GitHub
        </a>
        {onDocs && (
          <button
            type="button"
            onClick={onDocs}
            className="btn-ghost inline-flex items-center gap-1.5"
            title="Open the framework reference"
          >
            Docs
          </button>
        )}
      </div>
    </header>
  );
}

function NavRail({ activeView, onChange }) {
  return (
    <aside className="flex w-[188px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--panel-soft)]">
      <nav className="flex flex-col gap-px py-3.5">
        {NAV.map((item) => {
          const isActive = item.id === activeView;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={[
                "flex items-baseline gap-2.5 px-4 py-[7px] pl-4 text-left text-[13px] transition-colors",
                "border-l-2",
                isActive
                  ? "border-[var(--accent)] bg-[var(--panel-soft)] text-[var(--text)]"
                  : "border-transparent text-[var(--text-dim)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)]",
              ].join(" ")}
            >
              <span className="w-[18px] font-mono text-[10.5px] text-[var(--text-muted)]">{item.num}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="mt-auto border-t border-[var(--border)] px-4 py-3.5">
        <p className="eyebrow mb-1.5">Companion</p>
        <p className="m-0 text-[11.5px] leading-snug text-[var(--text-dim)]">
          Paper: <span className="ulink">Sensors 2026, X(Y), Z.</span>
        </p>
        <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">doi:10.3390/s2026XXXXX</p>
      </div>
    </aside>
  );
}
