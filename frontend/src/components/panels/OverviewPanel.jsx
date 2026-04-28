import React from "react";

const BIBTEX = `@article{mwccvc2026,
  title   = {Minimum-Weighted Connected Capacitated Vertex Cover for IoT-Enabled WSN Link Monitoring},
  author  = {…},
  journal = {Sensors},
  year    = {2026}
}`;

const METHOD_ROWS = [
  ["HGA", "hybrid GA", "  0.00", "42.6 s", "309 / 309", "ok"],
  ["HGA-v2", "hybrid GA, fast", "+ 3.10", "4.1 s", "309 / 309", "ok"],
  ["GR", "greedy ratio", "+ 4.30", "0.08 s", "309 / 309", "ok"],
  ["GW", "greedy weight", "+ 7.40", "0.06 s", "309 / 309", "ok"],
  ["GD", "greedy degree", "+ 9.10", "0.05 s", "309 / 309", "ok"],
  ["B&B", "exact", "  0.00", "— (small only)", "112 / 309", "warn"],
];

const TIERS = [
  {
    tier: "Tier I · small",
    range: "n ∈ [10, 60]",
    density: "m/n ∈ [1.5, 3.0]",
    count: "103 instances",
    note: "B&B feasible · ground truth available",
  },
  {
    tier: "Tier II · medium",
    range: "n ∈ [80, 200]",
    density: "m/n ∈ [1.5, 4.0]",
    count: "103 instances",
    note: "B&B times out · HGA reference",
  },
  {
    tier: "Tier III · large",
    range: "n ∈ [250, 500]",
    density: "m/n ∈ [2.0, 5.0]",
    count: "103 instances",
    note: "Heuristic only · HGA-v2 recommended",
  },
];

export default function OverviewPanel({ onNavigate }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-14 pb-[72px] pt-10">
        <p className="eyebrow">MDPI Sensors · companion artefact · 2026</p>
        <h1
          className="mt-2.5 max-w-[22ch] font-serif text-[38px] leading-[1.1] tracking-[-0.015em]"
        >
          Minimum-weighted connected capacitated vertex cover for WSN link monitoring.
        </h1>
        <p className="mt-[18px] max-w-[64ch] text-[15px] leading-[1.6] text-[var(--text-dim)]">
          A reproducible workbench for the MWCCVC problem. Six reference algorithms, 309 benchmark
          instances, and a submission slot for your own metaheuristic.
        </p>

        <Section label="Cite">
          <pre className="m-0 overflow-auto rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-3.5 font-mono text-[11.5px] text-[var(--text-dim)]">
{BIBTEX}
          </pre>
          <div className="mt-2 flex gap-2.5">
            <button type="button" className="btn-ghost">Copy BibTeX</button>
            <button type="button" className="btn-ghost">Copy DOI</button>
            <button type="button" className="btn-ghost">Read PDF</button>
          </div>
        </Section>

        <Section label="Problem">
          <p className="m-0 text-[14px] text-[var(--text-dim)]">
            Given a weighted graph <em>G = (V, E, w)</em> and a vertex capacity{" "}
            <em>c : V → ℕ</em>, find a vertex set C ⊆ V minimising Σ w(v) such that:
          </p>
          <ul className="mt-3.5 list-none space-y-0 p-0 font-mono text-[12.5px] text-[var(--text)]">
            <ConstraintRow label="cover" body="∀ (u, v) ∈ E,  u ∈ C ∨ v ∈ C" />
            <ConstraintRow label="connect" body="G[C] is connected" />
            <ConstraintRow
              label="capacity"
              body={
                <>
                  ∀ v ∈ C,  load(v) ≤ c(v){"  "}
                  <span className="text-[var(--text-muted)]">(max-flow validated)</span>
                </>
              }
              last
            />
          </ul>
          <p className="mt-3.5 max-w-[64ch] text-[13.5px] text-[var(--text-dim)]">
            Application: place the smallest possible monitor backbone in an IoT WSN such that every
            wireless link is observed by an in-range, in-budget monitor and the monitor set itself
            stays connected for telemetry.
          </p>
          <ProblemFigure />
        </Section>

        <Section label="Six methods" hint="Gap measured against HGA across the full benchmark.">
          <table className="tbl">
            <thead>
              <tr>
                <th className="w-[12ch]">Method</th>
                <th>Family</th>
                <th className="num">Gap %</th>
                <th className="num">Median time</th>
                <th className="num">Feasible</th>
              </tr>
            </thead>
            <tbody>
              {METHOD_ROWS.map(([m, fam, gap, t, feas, kind]) => (
                <tr key={m}>
                  <td className="label">{m}</td>
                  <td>{fam}</td>
                  <td className="num">{gap}</td>
                  <td className="num">{t}</td>
                  <td
                    className="num"
                    style={{ color: kind === "warn" ? "var(--warn)" : "var(--ok)" }}
                  >
                    {feas}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section label="Benchmark tiers">
          <div className="grid grid-cols-3 gap-3">
            {TIERS.map((t) => (
              <TierCard key={t.tier} {...t} />
            ))}
          </div>
        </Section>

        <div className="mt-14 flex items-center justify-between border-t border-[var(--border)] pt-5">
          <p className="m-0 max-w-[52ch] text-[13.5px] text-[var(--text-dim)]">
            Reproduce the paper, or submit a competing metaheuristic against the same instances.
          </p>
          <div className="flex gap-2.5">
            <button type="button" className="btn-ghost">Read the paper (PDF)</button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onNavigate?.("bench")}
            >
              Submit your algorithm →
            </button>
          </div>
        </div>

        <footer className="mt-9 font-mono text-[11.5px] text-[var(--text-muted)]">
          Source on GitHub · Built with FastAPI, React, recharts, CodeMirror.
        </footer>
      </div>
    </div>
  );
}

function Section({ label, hint, children }) {
  return (
    <section className="mt-10 grid grid-cols-[180px_1fr] gap-8 border-t border-[var(--border)] pt-[22px]">
      <div>
        <p className="eyebrow">{label}</p>
        {hint && (
          <p className="mt-1.5 max-w-[20ch] text-[11.5px] leading-[1.45] text-[var(--text-muted)]">
            {hint}
          </p>
        )}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function TierCard({ tier, range, density, count, note }) {
  return (
    <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel)] p-3.5">
      <p className="m-0 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {tier}
      </p>
      <p className="m-0 mt-2 font-mono text-[12px] text-[var(--text)]">{range}</p>
      <p className="m-0 mt-0.5 font-mono text-[12px] text-[var(--text-dim)]">{density}</p>
      <p className="m-0 mt-3 text-[12px] text-[var(--text-dim)]">{count}</p>
      <p className="m-0 mt-1.5 text-[11.5px] text-[var(--text-muted)]">{note}</p>
    </div>
  );
}

function ConstraintRow({ label, body, last = false }) {
  return (
    <li
      className={[
        "flex gap-4 py-1.5 border-t border-dotted border-[var(--border-strong)]",
        last && "border-b",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span className="w-20 text-[var(--text-muted)]">{label}</span>
      <span>{body}</span>
    </li>
  );
}

function ProblemFigure() {
  const w = 520;
  const h = 160;
  const nodes = [
    { id: 1, x: 60, y: 40, on: true },
    { id: 2, x: 140, y: 90, on: false },
    { id: 3, x: 220, y: 38, on: true, tight: true },
    { id: 4, x: 300, y: 110, on: false },
    { id: 5, x: 380, y: 50, on: true },
    { id: 6, x: 460, y: 95, on: false },
    { id: 7, x: 175, y: 18, on: false },
  ];
  const edges = [
    [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
    [1, 7], [3, 7], [2, 7], [3, 5], [4, 6],
  ];
  const node = (id) => nodes.find((n) => n.id === id);
  const isCovered = ([a, b]) => node(a).on || node(b).on;
  return (
    <div className="mt-4 rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-3.5">
      <div className="mb-2 flex items-baseline justify-between">
        <p className="eyebrow m-0">Figure 1 — A 7-vertex instance</p>
        <p className="m-0 font-mono text-[11px] text-[var(--text-muted)]">
          |C| = 3 · Σw = 18.4 · feasible
        </p>
      </div>
      <svg width="100%" viewBox={`0 0 ${w} ${h}`} className="block">
        {edges.map(([a, b], i) => {
          const A = node(a);
          const B = node(b);
          const cov = isCovered([a, b]);
          return (
            <line
              key={i}
              x1={A.x}
              y1={A.y}
              x2={B.x}
              y2={B.y}
              stroke={cov ? "var(--accent)" : "var(--border-strong)"}
              strokeWidth={cov ? 1.4 : 1}
              strokeDasharray={cov ? "0" : "3 3"}
              opacity={cov ? 0.85 : 0.7}
            />
          );
        })}
        {nodes.map((n) => (
          <g key={n.id}>
            <circle
              cx={n.x}
              cy={n.y}
              r={n.on ? 7 : 5}
              fill={n.on ? (n.tight ? "var(--warn)" : "var(--accent)") : "var(--panel-strong)"}
              stroke={n.on ? "transparent" : "var(--border-strong)"}
              strokeWidth={1}
            />
            <text
              x={n.x + 12}
              y={n.y + 4}
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--text-muted)"
            >
              v{n.id}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 font-mono text-[10.5px] text-[var(--text-muted)]">
        <LegendDot color="var(--accent)" label="monitor v ∈ C" />
        <LegendDot color="var(--warn)" label="capacity tight" />
        <LegendLine color="var(--accent)" label="edge covered" />
        <LegendLine color="var(--border-strong)" label="edge uncovered" dashed />
      </div>
    </div>
  );
}

function LegendDot({ color, label }) {
  return (
    <span className="inline-flex items-center">
      <span
        className="mr-1.5 inline-block h-2 w-2 rounded-full"
        style={{ background: color }}
      />
      {label}
    </span>
  );
}

function LegendLine({ color, label, dashed }) {
  return (
    <span className="inline-flex items-center">
      <span
        className="mr-1.5 inline-block w-3"
        style={{
          height: 1.5,
          borderTop: dashed ? `1.5px dashed ${color}` : "none",
          background: dashed ? "transparent" : color,
        }}
      />
      {label}
    </span>
  );
}
