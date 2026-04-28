import React from "react";
import clsx from "clsx";
import {
  Beaker,
  BarChart3,
  BookOpen,
  Database,
  Home,
  LayoutGrid,
  Network,
} from "lucide-react";

export const NAV_VIEWS = [
  { id: "overview", label: "Overview", icon: Home, blurb: "What MWCCVC is and how to use this studio." },
  { id: "solver", label: "Interactive Solver", icon: Network, blurb: "Run reference algorithms on any graph; visualise the cover backbone." },
  { id: "bench", label: "Algorithm Bench", icon: Beaker, blurb: "Author and submit your own metaheuristic; compare to GD/GR/GW/HGA/HGA-v2/B&B." },
  { id: "dataset", label: "Dataset Explorer", icon: Database, blurb: "Inspect the Dağdeviren benchmark dataset (309 instances)." },
  { id: "preset", label: "Tier Reports", icon: LayoutGrid, blurb: "Pre-computed small/medium/large tier results from the paper." },
  { id: "density", label: "Density Sweep", icon: BarChart3, blurb: "Synthetic density benchmark from the legacy studio." },
];

export default function NavBar({ activeView, onChange }) {
  const active = NAV_VIEWS.find((v) => v.id === activeView);
  return (
    <nav className="reveal delay-2 relative z-1 mx-auto mt-3 max-w-[1680px] rounded-[20px] border border-[var(--border)] bg-[linear-gradient(152deg,var(--panel-soft),var(--panel))] px-2 py-2 shadow-[var(--shadow)] backdrop-blur-[18px]">
      <div className="flex flex-wrap items-center gap-1">
        {NAV_VIEWS.map((view) => {
          const Icon = view.icon;
          const isActive = activeView === view.id;
          return (
            <button
              key={view.id}
              type="button"
              onClick={() => onChange(view.id)}
              aria-current={isActive ? "page" : undefined}
              className={clsx(
                "group inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition",
                isActive
                  ? "border-[color-mix(in_srgb,var(--accent)_60%,var(--border))] bg-[color-mix(in_srgb,var(--accent)_18%,var(--panel-strong))] text-[var(--accent)]"
                  : "border-transparent text-[var(--text-dim)] hover:border-[var(--border)] hover:bg-[color-mix(in_srgb,var(--panel-strong)_94%,transparent)] hover:text-[var(--text)]",
              )}
            >
              <Icon size={14} />
              <span>{view.label}</span>
            </button>
          );
        })}
      </div>
      {active?.blurb && (
        <p className="m-0 mt-1.5 px-1 text-[11px] text-[var(--text-muted)]">{active.blurb}</p>
      )}
    </nav>
  );
}
