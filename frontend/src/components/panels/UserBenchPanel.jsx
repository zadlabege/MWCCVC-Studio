import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { python } from "@codemirror/lang-python";
import { githubDark, githubLight } from "@uiw/codemirror-theme-github";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Trophy,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  getBenchExample,
  listBenchArchives,
  listBenchDataset,
  listBenchInstances,
  listBenchPaperTiers,
  runBench,
  runBenchPaper,
  runBenchSingle,
} from "../../services/solverApi";

const STARTER_CODE = `# BaseSolver, GeneticSolver, Problem, Solution, SolverContext are
# pre-imported. Subclass BaseSolver (or GeneticSolver for the GA scaffold)
# and return a Solution(cover=...).

class MySolver(BaseSolver):
    name = "my-solver"
    description = "Greedy weight-aware vertex cover"

    def solve(self, problem, context):
        cover = set()
        for u, v in problem.edges:
            if u in cover or v in cover:
                continue
            # pick the cheaper endpoint
            cover.add(u if problem.weight_of[u] <= problem.weight_of[v] else v)
        return Solution(cover=cover)
`;

const EXAMPLE_NAMES = [
  { id: "random", label: "Random greedy" },
  { id: "simple_ga", label: "Weight-aware GA" },
  { id: "simulated_annealing", label: "Simulated annealing" },
];

const METHOD_LABEL = {
  gd: "GD",
  gccvc: "GD",
  gr: "GR",
  grccvc: "GR",
  gw: "GW",
  gwccvc: "GW",
  hga: "HGA",
  hga_v2: "HGA-v2",
  bnb: "B&B",
  exact: "B&B",
  candidate: "you",
};

const METHOD_SERIES = {
  gd: "var(--series-5)",
  gccvc: "var(--series-5)",
  gr: "var(--series-3)",
  grccvc: "var(--series-3)",
  gw: "var(--series-4)",
  gwccvc: "var(--series-4)",
  hga: "var(--series-1)",
  hga_v2: "var(--series-2)",
  bnb: "var(--series-6)",
  exact: "var(--series-6)",
  candidate: "var(--accent)",
};

function getThemeMode() {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

const SPLIT_KEY = "ccvc.benchSplit";

export default function UserBenchPanel({ chartTheme }) {
  const [mode, setMode] = useState(null);
  const [solverSource, setSolverSource] = useState(STARTER_CODE);
  const [solverParams, setSolverParams] = useState("");
  const [loadingExample, setLoadingExample] = useState("");
  const [editorTheme, setEditorTheme] = useState(getThemeMode);
  const [signatureOk] = useState(true);
  const [runBar, setRunBar] = useState(null);

  // Note: do NOT reset runBar when mode changes — child effect order means
  // the new runner sets runBar before the parent reset effect fires, then
  // the reset wins and the RunBar disappears. The mounted runner overwrites
  // the previous runBar on its own first render, which is sufficient.
  const [editorPct, setEditorPct] = useState(() => {
    if (typeof window === "undefined") return 50;
    const stored = Number(window.localStorage.getItem(SPLIT_KEY));
    return Number.isFinite(stored) && stored > 25 && stored < 80 ? stored : 50;
  });
  const containerRef = React.useRef(null);
  const dragRef = React.useRef(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const observer = new MutationObserver(() => setEditorTheme(getThemeMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(SPLIT_KEY, String(editorPct));
  }, [editorPct]);

  const handleDragStart = (e) => {
    e.preventDefault();
    dragRef.current = true;
    const onMove = (ev) => {
      if (!dragRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setEditorPct(Math.max(25, Math.min(78, pct)));
    };
    const onUp = () => {
      dragRef.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleDoubleClick = () => setEditorPct(50);

  const handleLoadExample = async (id) => {
    setLoadingExample(id);
    try {
      const data = await getBenchExample(id);
      if (data?.source) setSolverSource(data.source);
    } catch {
      /* swallow; surfaced elsewhere */
    } finally {
      setLoadingExample("");
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative grid min-h-0 flex-1"
      style={{
        gridTemplateColumns: `${editorPct}% calc(${100 - editorPct}%)`,
      }}
    >
      <CodeEditor
        source={solverSource}
        onChange={setSolverSource}
        themeMode={editorTheme}
        onLoadExample={handleLoadExample}
        loadingExample={loadingExample}
        signatureOk={signatureOk}
      />

      {/* invisible hit area centred on the boundary */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize · double-click to reset"
        onMouseDown={handleDragStart}
        onDoubleClick={handleDoubleClick}
        className="absolute z-10 cursor-col-resize"
        style={{
          left: `calc(${editorPct}% - 4px)`,
          top: 0,
          bottom: 0,
          width: 9,
        }}
      />

      <section className="relative flex min-h-0 min-w-0 flex-col border-l border-[var(--border)]">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {mode === null ? (
            <ModePicker onPick={setMode} />
          ) : (
            <>
              <ModeHeader mode={mode} onChange={setMode} />
              {mode === "single" && (
                <SingleConfig
                  solverSource={solverSource}
                  solverParams={solverParams}
                  setSolverParams={setSolverParams}
                  chartTheme={chartTheme}
                  setRunBar={setRunBar}
                />
              )}
              {mode === "paper" && (
                <PaperConfig
                  solverSource={solverSource}
                  solverParams={solverParams}
                  chartTheme={chartTheme}
                  setRunBar={setRunBar}
                />
              )}
              {mode === "archive" && (
                <ArchiveConfig
                  solverSource={solverSource}
                  solverParams={solverParams}
                  chartTheme={chartTheme}
                  setRunBar={setRunBar}
                />
              )}
            </>
          )}
        </div>
        {mode && runBar && <RunBar {...runBar} />}
      </section>
    </div>
  );
}

/* ── Code editor (left column) ───────────────────────────────────── */
function CodeEditor({
  source,
  onChange,
  themeMode,
  onLoadExample,
  loadingExample,
  signatureOk,
}) {
  return (
    <section className="flex min-h-0 flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--panel-soft)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2 font-mono text-[11.5px] text-[var(--text-muted)]">
          <span className="font-semibold text-[var(--text-dim)]">submission.py</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="truncate">class MySolver(BaseSolver)</span>
          {signatureOk ? (
            <span className="chip ok shrink-0">signature ok</span>
          ) : (
            <span className="chip err shrink-0">signature mismatch</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="hidden items-center gap-1.5 pr-1 text-[10.5px] text-[var(--text-muted)] sm:inline-flex">
            load template:
          </span>
          {EXAMPLE_NAMES.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => onLoadExample(ex.id)}
              disabled={loadingExample === ex.id}
              className="btn-ghost"
              title={`Load ${ex.label} template`}
            >
              {loadingExample === ex.id ? (
                <Loader2 size={11} className="inline animate-spin" />
              ) : (
                ex.label
              )}
            </button>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">
        <CodeMirror
          value={source}
          height="100%"
          theme={themeMode === "light" ? githubLight : githubDark}
          extensions={[python()]}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLine: true,
            foldGutter: true,
            autocompletion: true,
            bracketMatching: true,
            closeBrackets: true,
            indentOnInput: true,
            tabSize: 4,
          }}
          onChange={onChange}
          style={{ height: "100%", fontSize: 12.5 }}
        />
      </div>
      <footer className="flex shrink-0 items-center justify-between border-t border-[var(--border)] bg-[var(--panel-soft)] px-3.5 py-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">
        <span>py 3.11</span>
        <span>solve(problem, context) → Solution(cover=set[int])</span>
      </footer>
    </section>
  );
}

/* ── Mode picker (initial state of right column) ────────────────── */
function ModePicker({ onPick }) {
  const cards = [
    {
      id: "single",
      title: "Single instance",
      sub: "Smoke test on one graph. Returns weight, |C|, time and a feasibility breakdown.",
      meta: "endpoint · /api/bench/run-single",
      time: "~5 s",
    },
    {
      id: "paper",
      title: "Paper tier comparison",
      sub: "Same instances, K and seeds as the paper. Returns per-tier tables, Wilcoxon, Friedman, performance profile.",
      meta: "endpoint · /api/bench/run-paper · long-running",
      time: "~25 min",
      recommended: true,
    },
    {
      id: "archive",
      title: "Stored archive replay",
      sub: "Re-render an old report from a stored Bench run without recomputing.",
      meta: "endpoint · /api/bench/archives",
      time: "< 1 s",
    },
  ];
  return (
    <div className="px-[22px] py-6">
      <p className="eyebrow">§3 Bench</p>
      <h1 className="mt-2 font-serif text-[24px] leading-tight">
        Run your solver against the paper's benchmark.
      </h1>
      <p className="mt-2 max-w-[60ch] text-[13px] text-[var(--text-dim)]">
        Pick a mode. Each one calls a different endpoint and produces a different report. The code
        editor on the left stays put across modes.
      </p>
      <div className="mt-[18px] grid gap-2.5">
        {cards.map((c) => (
          <ModeCard key={c.id} card={c} onClick={() => onPick(c.id)} />
        ))}
      </div>
    </div>
  );
}

function ModeCard({ card, onClick }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onClick();
      }}
      className="mode-card"
    >
      <div className="min-w-0">
        <div className="h">{card.title}</div>
        <div className="s">{card.sub}</div>
        <div className="m">{card.meta}</div>
      </div>
      <div className="text-right">
        {card.recommended && <div className="rec">recommended</div>}
        <div className="t mt-1.5">{card.time}</div>
        <ArrowRight size={14} className="ml-auto mt-3.5 text-[var(--text-muted)]" />
      </div>
    </div>
  );
}

/* ── Mode header with tab pill switch ───────────────────────────── */
function ModeHeader({ mode, onChange }) {
  const titles = {
    single: [
      "Single instance",
      "Smoke test on one graph. Returns weight, |C|, time and a feasibility breakdown.",
    ],
    paper: [
      "Paper tier comparison",
      "Same instances, K and seeds as the paper. Returns per-tier tables, Wilcoxon, Friedman, performance profile.",
    ],
    archive: [
      "Stored archive replay",
      "Re-render an old report from a stored Bench run without recomputing.",
    ],
  };
  const [t, s] = titles[mode];
  const pills = [
    ["single", "Single instance"],
    ["paper", "Paper tier"],
    ["archive", "Archive replay"],
  ];
  return (
    <div className="border-b border-[var(--border)] px-[22px] pb-3.5 pt-[18px]">
      <p className="eyebrow">§3 Bench · {mode}</p>
      <h1 className="mt-1.5 font-serif text-[22px] tracking-[-0.01em]">{t}</h1>
      <p className="mt-1.5 max-w-[60ch] text-[12.5px] text-[var(--text-dim)]">{s}</p>
      <div className="mt-2.5 flex gap-3">
        {pills.map(([k, l]) => {
          const isActive = k === mode;
          return (
            <button
              key={k}
              type="button"
              onClick={() => onChange(k)}
              className="rounded-[3px] border px-2 py-[3px] font-mono text-[10.5px]"
              style={{
                borderColor: isActive ? "var(--accent)" : "var(--border)",
                background: isActive ? "var(--accent-soft)" : "transparent",
                color: isActive ? "var(--accent)" : "var(--text-muted)",
              }}
            >
              {l}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── Shared form primitives ──────────────────────────────────────── */
function ConfigGroup({ label, children }) {
  return (
    <div
      className="grid gap-4 border-b border-[var(--rule)] pb-3.5"
      style={{ gridTemplateColumns: "120px 1fr" }}
    >
      <p className="eyebrow pt-1.5">{label}</p>
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
    </div>
  );
}

function Field({ label, value, onChange, type = "text", placeholder, hint }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
        {label}
      </label>
      <input
        value={value ?? ""}
        onChange={(e) => onChange?.(e.target.value)}
        type={type}
        placeholder={placeholder}
        className="rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] px-2 py-1.5 font-mono text-[12.5px]"
      />
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
    </div>
  );
}

function Toggle({ label, on, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-1 font-mono text-[11.5px]"
      style={{
        borderColor: on ? "var(--accent)" : "var(--border)",
        background: on ? "var(--accent-soft)" : "transparent",
        color: on ? "var(--text)" : "var(--text-muted)",
      }}
    >
      <span
        className="inline-block h-2 w-2 rounded-[2px]"
        style={{ background: on ? "var(--accent)" : "var(--border-strong)" }}
      />
      {label}
    </button>
  );
}

function Pill({ on, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-[4px] border px-3 py-1.5 font-mono text-[12px]"
      style={{
        borderColor: on ? "var(--accent)" : "var(--border)",
        background: on ? "var(--accent-soft)" : "transparent",
        color: on ? "var(--text)" : "var(--text-dim)",
      }}
    >
      {children}
    </button>
  );
}

function selectClass() {
  return "rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] px-2.5 py-1.5 font-mono text-[12.5px] text-[var(--text)]";
}

/* ── Run bar (sticky bottom) ─────────────────────────────────────── */
function RunBar({ mode, busy, lastSummary, onRun, onCancel, onSave, label }) {
  return (
    <div className="flex shrink-0 items-center justify-between border-t border-[var(--border)] bg-[var(--panel-soft)] px-[22px] py-3">
      <div className="flex items-center gap-2.5 font-mono text-[11px] text-[var(--text-muted)]">
        <span className="chip ok">signature ok</span>
        <span>·</span>
        <span>{lastSummary || "no run yet"}</span>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-ghost" onClick={onSave} disabled={busy}>
          Save as archive
        </button>
        <button
          type="button"
          className="btn-primary min-w-[180px]"
          onClick={busy ? onCancel : onRun}
        >
          {busy ? "Cancel run" : label}
        </button>
      </div>
    </div>
  );
}

/* ── Single-instance config + runner ─────────────────────────────── */
function SingleConfig({ solverSource, solverParams, setRunBar }) {
  const [datasetFiles, setDatasetFiles] = useState([]);
  const [datasetFile, setDatasetFile] = useState("");
  const [filterText, setFilterText] = useState("");
  const [seed, setSeed] = useState("0");
  const [timeBudget, setTimeBudget] = useState("60");
  const [autoCapacity, setAutoCapacity] = useState(true);
  const [capacityK, setCapacityK] = useState("");
  const [baselines, setBaselines] = useState({
    hga: true,
    hga_v2: true,
    gr: true,
    gw: false,
    gd: false,
    bnb: false,
  });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    listBenchDataset()
      .then((data) => setDatasetFiles(data.files || []))
      .catch((err) => setError(friendlyError(err)));
  }, []);

  const filteredDataset = useMemo(() => {
    const tokens = filterText.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return datasetFiles;
    return datasetFiles.filter((row) => tokens.every((tok) => row.file.toLowerCase().includes(tok)));
  }, [datasetFiles, filterText]);

  useEffect(() => {
    if (filteredDataset.length && !datasetFile) {
      setDatasetFile(filteredDataset[0].file);
    }
  }, [filteredDataset, datasetFile]);

  const baselineList = useMemo(
    () =>
      Object.entries(baselines)
        .filter(([, on]) => on)
        .map(([k]) => (k === "bnb" ? "exact" : k)),
    [baselines],
  );

  const handleRun = async () => {
    setError(null);
    setResult(null);
    if (!solverSource.trim()) {
      setError({ message: "Solver code is empty." });
      return;
    }
    const params = parseSolverParams(solverParams);
    if (!params.ok) {
      setError({ message: params.error });
      return;
    }
    if (!datasetFile) {
      setError({ message: "Pick a dataset instance." });
      return;
    }
    setRunning(true);
    try {
      const data = await runBenchSingle({
        datasetFile,
        capacityK: autoCapacity ? null : Number(capacityK) || null,
        autoCapacity,
        seeds: [Number(seed) || 0],
        timeBudgetS: Number(timeBudget) || null,
        solverSource,
        solverParams: params.value,
        baselines: baselineList,
      });
      setResult(data);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setRunning(false);
    }
  };

  const lastSummary = result
    ? `last run · ${formatNumber(result.candidate?.bestWeight)} Σw · ${result.instance?.name}`
    : "no run yet";

  const handleRunRef = useRef(handleRun);
  handleRunRef.current = handleRun;
  useEffect(() => {
    setRunBar?.({
      busy: running,
      lastSummary,
      label: "Run single instance →",
      onRun: () => handleRunRef.current(),
      onCancel: () => {},
    });
  }, [running, lastSummary, setRunBar]);

  return (
    <>
      <form className="flex flex-col gap-3.5 px-[22px] py-[18px]">
        <ConfigGroup label="Instance">
          <div className="flex items-center gap-2">
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="filter (e.g. n40 m72)"
              className={selectClass()}
              style={{ minWidth: 180 }}
            />
            <select
              value={datasetFile}
              onChange={(e) => setDatasetFile(e.target.value)}
              className={selectClass()}
            >
              {filteredDataset.slice(0, 200).map((row) => (
                <option key={row.file} value={row.file}>
                  {row.file} · n={row.n} · m={row.m}
                </option>
              ))}
            </select>
            {datasetFile && (
              <span className="chip">
                {datasetFile} · {filteredDataset.find((d) => d.file === datasetFile)?.n ?? "—"} v
              </span>
            )}
          </div>
        </ConfigGroup>

        <ConfigGroup label="Run">
          <div className="grid grid-cols-3 gap-2.5">
            <Field label="Seed" value={seed} onChange={setSeed} type="number" />
            <Field label="Time budget (s)" value={timeBudget} onChange={setTimeBudget} type="number" />
            <Field
              label="Capacity K"
              value={autoCapacity ? "" : capacityK}
              onChange={setCapacityK}
              type="number"
              placeholder={autoCapacity ? "auto" : "K"}
            />
          </div>
          <Toggle
            label="Auto-K via GR binary search"
            on={autoCapacity}
            onClick={() => setAutoCapacity((v) => !v)}
          />
        </ConfigGroup>

        <ConfigGroup label="Baselines">
          <div className="flex flex-wrap gap-2">
            {Object.keys(baselines).map((b) => (
              <Toggle
                key={b}
                label={METHOD_LABEL[b] || b.toUpperCase()}
                on={baselines[b]}
                onClick={() => setBaselines((prev) => ({ ...prev, [b]: !prev[b] }))}
              />
            ))}
          </div>
        </ConfigGroup>
      </form>

      <ErrorBanner error={error} />
      {result && <SingleResults result={result} />}
      {!result && !error && <EmptyReport />}
    </>
  );
}

function SingleResults({ result }) {
  const baselines = result.baselines || {};
  const candidate = result.candidate;
  const rows = [];
  if (candidate) {
    rows.push({
      key: "candidate",
      label: METHOD_LABEL.candidate,
      sub: candidate.name,
      isCandidate: true,
      weight: candidate.bestWeight,
      coverSize: candidate.runs?.find((r) => r.feasible)?.coverSize ?? null,
      timeMs: candidate.runs?.[0]?.timeMs ?? null,
      feasible: (candidate.feasibleRuns ?? 0) > 0,
    });
  }
  for (const [name, payload] of Object.entries(baselines)) {
    rows.push({
      key: name,
      label: METHOD_LABEL[name] || name.toUpperCase(),
      isCandidate: false,
      weight: payload.totalWeight ?? null,
      coverSize: payload.coverSize ?? null,
      timeMs: payload.timeMs ?? null,
      feasible: payload.feasible,
      error: payload.error,
    });
  }
  const feasibleRows = rows.filter((r) => r.feasible && r.weight !== null);
  const bestWeight = feasibleRows.length
    ? Math.min(...feasibleRows.map((r) => r.weight))
    : null;
  const ranked = [...feasibleRows].sort((a, b) => a.weight - b.weight);
  const yourRank = candidate
    ? ranked.findIndex((r) => r.isCandidate)
    : -1;
  const winner = ranked[0];
  const candidateBeatsHGA = (() => {
    if (!candidate?.bestWeight) return null;
    const hga = rows.find((r) => r.key === "hga");
    if (!hga?.weight) return null;
    return ((candidate.bestWeight - hga.weight) / hga.weight) * 100;
  })();

  return (
    <div className="px-[22px] pb-6 pt-2">
      {/* Headline summary */}
      <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel)] p-4">
        <div className="flex items-baseline justify-between border-b border-[var(--rule)] pb-2.5">
          <div>
            <p className="eyebrow">Run · single instance</p>
            <p className="m-0 mt-1 font-mono text-[11px] text-[var(--text-muted)]">
              {result.instance?.name} · n={result.instance?.n} · m={result.instance?.m} · K=
              {result.instance?.capacityK}
            </p>
          </div>
          {winner && (
            <span
              className={`chip ${winner.isCandidate ? "ok" : ""}`}
              title="Lowest Σw across all run methods"
            >
              winner · {winner.label} · Σw {winner.weight.toFixed(2)}
            </span>
          )}
        </div>
        <div className="mt-3.5 grid grid-cols-3 gap-3.5">
          {candidate ? (
            <Stat
              label="Your Σw"
              value={formatNumber(candidate.bestWeight)}
              sub={
                candidateBeatsHGA === null
                  ? ""
                  : candidateBeatsHGA <= 0
                  ? `vs HGA ${candidateBeatsHGA.toFixed(2)} %  (≤)`
                  : `vs HGA + ${candidateBeatsHGA.toFixed(2)} %`
              }
              tone={candidateBeatsHGA !== null && candidateBeatsHGA <= 0 ? "ok" : null}
            />
          ) : (
            <Stat label="Your Σw" value="—" sub="solver disabled" />
          )}
          <Stat
            label="Best Σw (any method)"
            value={bestWeight !== null ? bestWeight.toFixed(2) : "—"}
            sub={winner ? `by ${winner.label}` : ""}
            tone="ok"
          />
          <Stat
            label="Your rank"
            value={
              candidate
                ? yourRank >= 0
                  ? `${yourRank + 1} / ${ranked.length}`
                  : "infeasible"
                : "—"
            }
            sub={candidate ? `${ranked.length} methods compared` : ""}
            tone={yourRank === 0 ? "ok" : null}
          />
        </div>
      </div>

      {/* Per-method table */}
      <h3 className="mt-6 font-serif text-[16px]">Per-method summary</h3>
      <p className="mb-3 mt-1 text-[12px] text-[var(--text-muted)]">
        Single seed · all selected baselines run with the same K. Best per column marked{" "}
        <span className="best inline-block" style={{ width: 14 }} />.
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Method</th>
            <th className="num">Σw</th>
            <th className="num">|C|</th>
            <th className="num">Time (ms)</th>
            <th className="num">Δ vs best</th>
            <th>Validity</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const delta =
              row.weight !== null && bestWeight !== null ? row.weight - bestWeight : null;
            const deltaPct = delta !== null && bestWeight ? delta / bestWeight : null;
            const isBest = delta === 0;
            return (
              <tr key={row.key} className={row.isCandidate ? "you" : ""}>
                <td className="label">
                  <span
                    className="swatch"
                    style={{ background: METHOD_SERIES[row.key] || "var(--text-muted)" }}
                  />
                  {row.isCandidate ? `you · ${row.sub || "submission"}` : row.label}
                </td>
                <td className={`num ${isBest ? "best" : ""}`}>{formatNumber(row.weight)}</td>
                <td className="num">{row.coverSize ?? "—"}</td>
                <td className="num">{row.timeMs !== null ? row.timeMs.toFixed(1) : "—"}</td>
                <td className="num">
                  {delta === null
                    ? "—"
                    : delta === 0
                    ? "0.00"
                    : `+ ${delta.toFixed(2)} (${formatPct(deltaPct)})`}
                </td>
                <td>
                  {row.feasible ? (
                    <span className="chip ok">feasible</span>
                  ) : row.error ? (
                    <span className="chip err">error</span>
                  ) : (
                    <span className="chip warn">infeasible</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Bar chart + cover graph preview */}
      {ranked.length > 1 && (
        <div className="mt-6 grid gap-3 lg:grid-cols-2">
          <SingleBarChart rows={ranked} bestWeight={bestWeight} />
          <CoverPreviewCard rows={rows} candidate={candidate} baselines={baselines} />
        </div>
      )}

      {/* Ranking strip — visual */}
      {ranked.length > 1 && (
        <div className="mt-5 rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-3">
          <p className="eyebrow mb-2">Ranking by Σw</p>
          <div className="flex flex-wrap items-center gap-2">
            {ranked.map((r, i) => (
              <React.Fragment key={r.key}>
                {i > 0 && (
                  <span className="font-mono text-[12px] text-[var(--text-muted)]">‹</span>
                )}
                <span
                  className="rounded-[3px] px-2 py-1 font-mono text-[11.5px]"
                  style={{
                    background: r.isCandidate
                      ? "var(--accent-soft)"
                      : "var(--panel-strong)",
                    color: r.isCandidate ? "var(--accent)" : "var(--text-dim)",
                    border: `1px solid ${
                      r.isCandidate ? "var(--accent)" : "var(--border)"
                    }`,
                  }}
                >
                  {i + 1}. {r.isCandidate ? "you" : r.label}
                  <span className="ml-1.5 text-[var(--text-muted)]">
                    {r.weight.toFixed(2)}
                  </span>
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SingleBarChart({ rows, bestWeight }) {
  const max = Math.max(...rows.map((r) => r.weight)) || 1;
  return (
    <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-3">
      <p className="eyebrow mb-2">Σw by method</p>
      <div className="flex flex-col gap-1.5">
        {rows.map((r) => {
          const pct = (r.weight / max) * 100;
          const isBest = r.weight === bestWeight;
          return (
            <div key={r.key} className="grid items-center gap-2" style={{ gridTemplateColumns: "120px 1fr 64px" }}>
              <span
                className="truncate font-mono text-[11.5px]"
                style={{ color: r.isCandidate ? "var(--accent)" : "var(--text-dim)" }}
              >
                {r.isCandidate ? "you" : r.label}
              </span>
              <div className="relative h-3 rounded-[2px]" style={{ background: "var(--panel-strong)" }}>
                <div
                  className="absolute left-0 top-0 bottom-0 rounded-[2px]"
                  style={{
                    width: `${pct}%`,
                    background: METHOD_SERIES[r.key] || "var(--text-muted)",
                    opacity: isBest ? 1 : 0.85,
                  }}
                />
              </div>
              <span
                className="text-right font-mono text-[11.5px]"
                style={{ color: isBest ? "var(--ok)" : "var(--text-dim)" }}
              >
                {r.weight.toFixed(2)}
                {isBest ? " ◀" : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CoverPreviewCard({ rows, candidate, baselines }) {
  const [shown, setShown] = useState(() => {
    if (candidate?.runs?.[0]?.cover?.length) return "candidate";
    const first = Object.entries(baselines || {}).find(
      ([, v]) => Array.isArray(v?.cover) && v.cover.length,
    );
    return first ? first[0] : null;
  });

  const cover = useMemo(() => {
    if (shown === "candidate") {
      return candidate?.runs?.[0]?.cover || [];
    }
    return baselines?.[shown]?.cover || [];
  }, [shown, candidate, baselines]);

  return (
    <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-3">
      <div className="flex items-center justify-between">
        <p className="eyebrow">Cover preview</p>
        <select
          value={shown || ""}
          onChange={(e) => setShown(e.target.value)}
          className="rounded-[4px] border border-[var(--border)] bg-[var(--panel)] px-2 py-1 font-mono text-[11px] text-[var(--text-dim)]"
        >
          {candidate?.runs?.[0]?.cover && (
            <option value="candidate">you · {candidate.name}</option>
          )}
          {Object.entries(baselines || {})
            .filter(([, v]) => Array.isArray(v?.cover) && v.cover.length)
            .map(([k]) => (
              <option key={k} value={k}>
                {METHOD_LABEL[k] || k}
              </option>
            ))}
        </select>
      </div>
      <CoverSvg cover={cover} accent={METHOD_SERIES[shown] || "var(--accent)"} />
      <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
        |C| = {cover.length} · selected vertices shown filled
      </p>
    </div>
  );
}

function CoverSvg({ cover, accent }) {
  const w = 360;
  const h = 200;
  const set = new Set(cover.map(Number));
  // Layout cover ids in a circle; arrange uncovered hint dots around
  const total = Math.max(60, set.size * 2 + 8);
  const cx = w / 2;
  const cy = h / 2;
  const rOuter = 80;
  const ids = Array.from({ length: total }, (_, i) => i);
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} className="mt-2 block" aria-label="Cover preview">
      <defs>
        <pattern id="cover-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--grid)" strokeWidth="0.5" />
        </pattern>
      </defs>
      <rect width={w} height={h} fill="url(#cover-grid)" opacity="0.4" />
      {ids.map((i) => {
        const angle = (i / total) * Math.PI * 2;
        const x = cx + Math.cos(angle) * rOuter;
        const y = cy + Math.sin(angle) * rOuter * 0.85;
        const inCover = set.has(i);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={inCover ? 4 : 2}
            fill={inCover ? accent : "var(--panel-strong)"}
            stroke={inCover ? "transparent" : "var(--border-strong)"}
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
}

/* ── Paper-tier config ───────────────────────────────────────────── */
function PaperConfig({ solverSource, solverParams, chartTheme, setRunBar }) {
  const [tiers, setTiers] = useState({});
  const [tier, setTier] = useState("small");
  const [ratios, setRatios] = useState([]);
  const [maxInstances, setMaxInstances] = useState(10);
  const [seedsPerInstance, setSeedsPerInstance] = useState(1);
  const [popSize, setPopSize] = useState("");
  const [generations, setGenerations] = useState("");
  const [includeBaselines, setIncludeBaselines] = useState({
    gd: true,
    gr: true,
    gw: true,
    hga: true,
    hga_v2: true,
  });
  const [includeBnb, setIncludeBnb] = useState(false);
  const [includeCandidate, setIncludeCandidate] = useState(true);
  const [seeds, setSeeds] = useState("0,1,2,3,4");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    listBenchPaperTiers()
      .then((d) => setTiers(d.tiers || {}))
      .catch((err) => setError(friendlyError(err)));
  }, []);

  const tierCfg = tiers[tier];
  useEffect(() => {
    if (tierCfg) {
      setRatios(tierCfg.defaultRatios || []);
      setPopSize(String(tierCfg.popSize ?? ""));
      setGenerations(String(tierCfg.generations ?? ""));
    }
  }, [tier, tierCfg]);

  const handleRun = async () => {
    setError(null);
    setResult(null);
    if (includeCandidate && !solverSource.trim()) {
      setError({ message: "Solver code is empty." });
      return;
    }
    const params = parseSolverParams(solverParams);
    if (!params.ok) {
      setError({ message: params.error });
      return;
    }
    setRunning(true);
    try {
      const data = await runBenchPaper({
        tier,
        ratios,
        maxInstances: Number(maxInstances) || null,
        seedsPerInstance: Number(seedsPerInstance) || 1,
        seeds: String(seeds)
          .split(",")
          .map((s) => Number(s.trim()))
          .filter((s) => Number.isFinite(s)),
        popSize: popSize ? Number(popSize) : null,
        generations: generations ? Number(generations) : null,
        includeBaselines: Object.entries(includeBaselines)
          .filter(([, on]) => on)
          .map(([k]) => k),
        includeBnb,
        solverSource: includeCandidate ? solverSource : null,
        solverParams: params.value,
      });
      setResult(data);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setRunning(false);
    }
  };

  const totalCount = useMemo(() => {
    if (!tierCfg) return 0;
    const perRow = (tierCfg.nodeCounts || []).length;
    return ratios.length * perRow * Math.max(1, seedsPerInstance);
  }, [tierCfg, ratios, seedsPerInstance]);
  const planned = Math.min(totalCount, Number(maxInstances) || totalCount);

  const lastSummaryPaper = result
    ? `last run · ${result.label} · ${result.instanceCount} inst.`
    : "no run yet";

  const handleRunRefPaper = useRef(handleRun);
  handleRunRefPaper.current = handleRun;
  useEffect(() => {
    setRunBar?.({
      busy: running,
      lastSummary: lastSummaryPaper,
      label: `Run paper ${tier} →`,
      onRun: () => handleRunRefPaper.current(),
      onCancel: () => {},
    });
  }, [running, lastSummaryPaper, tier, setRunBar]);

  return (
    <>
      <form className="flex flex-col gap-3.5 px-[22px] py-[18px]">
        <ConfigGroup label="Tier">
          <div className="flex flex-wrap gap-2">
            {Object.entries(tiers).map(([id, cfg]) => (
              <Pill key={id} on={tier === id} onClick={() => setTier(id)}>
                {cfg.label?.replace(/^.*\(paper Table \d+\)/, id) || id}
              </Pill>
            ))}
          </div>
        </ConfigGroup>

        <ConfigGroup label="Connectivity">
          <div className="flex flex-wrap gap-2">
            {(tierCfg?.defaultRatios || []).map((r) => (
              <Pill
                key={r}
                on={ratios.includes(r)}
                onClick={() =>
                  setRatios((prev) =>
                    prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r],
                  )
                }
              >
                m/n = {r}
              </Pill>
            ))}
          </div>
        </ConfigGroup>

        <ConfigGroup label="Match the paper">
          <div className="rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] p-2.5 font-mono text-[11.5px] leading-[1.6] text-[var(--text-dim)]">
            seeds = {`{${seeds}}`} · pop = {popSize || "—"} · gen = {generations || "—"}
            <br />
            baselines ={" "}
            {Object.entries(includeBaselines)
              .filter(([, v]) => v)
              .map(([k]) => METHOD_LABEL[k] || k)
              .join(", ")}
            {includeBnb && ", B&B (where feasible)"}
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <Field label="Seeds (csv)" value={seeds} onChange={setSeeds} />
            <Field label="HGA pop" value={popSize} onChange={setPopSize} type="number" />
            <Field label="HGA gen" value={generations} onChange={setGenerations} type="number" />
          </div>
        </ConfigGroup>

        <ConfigGroup label="Baselines">
          <div className="flex flex-wrap gap-2">
            {Object.keys(includeBaselines).map((b) => (
              <Toggle
                key={b}
                label={METHOD_LABEL[b] || b.toUpperCase()}
                on={includeBaselines[b]}
                onClick={() =>
                  setIncludeBaselines((prev) => ({ ...prev, [b]: !prev[b] }))
                }
              />
            ))}
            <Toggle
              label="B&B"
              on={includeBnb}
              onClick={() => setIncludeBnb((v) => !v)}
            />
            <Toggle
              label="include my solver"
              on={includeCandidate}
              onClick={() => setIncludeCandidate((v) => !v)}
            />
          </div>
        </ConfigGroup>

        <ConfigGroup label="Filters">
          <Field
            label="Max instances"
            value={maxInstances}
            onChange={setMaxInstances}
            type="number"
          />
          <Field
            label="Seeds per (n,m)"
            value={seedsPerInstance}
            onChange={setSeedsPerInstance}
            type="number"
          />
        </ConfigGroup>

        <div className="rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] p-2.5 text-[12px] text-[var(--text-dim)]">
          This run exercises{" "}
          <span className="font-mono text-[var(--text)]">{planned.toLocaleString()}</span> solves.
          HGA on small ≈ 100 ms/instance · medium ≈ seconds · large ≈ minutes.
        </div>
      </form>

      <ErrorBanner error={error} />
      {result && <PaperResults result={result} chartTheme={chartTheme} />}
      {!result && !error && <EmptyReport />}
    </>
  );
}

function PaperResults({ result, chartTheme }) {
  const summary = result.summary || [];
  const byRatio = result.byRatio || [];
  const byNode = result.byNodeCount || [];
  const stats = result.statistics || {};
  const candidate = summary.find((r) => r.method === "candidate");
  const hga = summary.find((r) => r.method === "hga");
  const bestWeight = useMemo(() => {
    const ws = summary
      .filter((r) => r.weight !== null && r.weight !== undefined)
      .map((r) => r.weight);
    return ws.length ? Math.min(...ws) : null;
  }, [summary]);

  return (
    <div className="px-[22px] pb-6 pt-2">
      <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel)] p-4">
        <div className="flex items-baseline justify-between border-b border-[var(--rule)] pb-2.5">
          <div>
            <p className="eyebrow">Run · {result.label}</p>
            <p className="m-0 mt-1 font-mono text-[11px] text-[var(--text-muted)]">
              {result.instanceCount} instances · pop {result.popSize} · gen {result.generations}
            </p>
          </div>
          <span className="chip ok">methods · {summary.length}</span>
        </div>
        <div className="mt-3.5 grid grid-cols-3 gap-3.5">
          {hga && (
            <Stat
              label="HGA Σw mean"
              value={formatNumber(hga.weight)}
              sub="reference (paper)"
            />
          )}
          {candidate && (
            <Stat
              label="Your Σw mean"
              value={formatNumber(candidate.weight)}
              sub={
                candidate.gapPct === null
                  ? ""
                  : `vs HGA ${candidate.gapPct >= 0 ? "+" : ""}${candidate.gapPct.toFixed(2)} %`
              }
              tone={candidate.gapPct !== null && candidate.gapPct < 0 ? "ok" : "dim"}
            />
          )}
          {candidate && (
            <Stat
              label="Your time mean"
              value={`${formatNumber(candidate.timeMs)} ms`}
              sub=""
            />
          )}
        </div>
      </div>

      <h3 className="mt-6 font-serif text-[16px]">Per-method summary</h3>
      <p className="mb-3 mt-1 text-[12px] text-[var(--text-muted)]">
        Tier · gap measured against HGA mean weight.
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Method</th>
            <th className="num">Σw mean</th>
            <th className="num">|C| mean</th>
            <th className="num">Time (ms)</th>
            <th className="num">Gap %</th>
            <th>Validity</th>
          </tr>
        </thead>
        <tbody>
          {summary.map((row) => {
            const isBest = row.weight !== null && row.weight === bestWeight;
            const isCand = row.method === "candidate";
            return (
              <tr key={row.method} className={isCand ? "you" : ""}>
                <td className="label">
                  <span
                    className="swatch"
                    style={{ background: METHOD_SERIES[row.method] || "var(--text-muted)" }}
                  />
                  {isCand ? "you · submission" : METHOD_LABEL[row.method] || row.method}
                </td>
                <td className={`num ${isBest ? "best" : ""}`}>{formatNumber(row.weight)}</td>
                <td className="num">
                  {row.coverSize !== null ? row.coverSize.toFixed(1) : "—"}
                </td>
                <td className="num">
                  {row.timeMs !== null ? row.timeMs.toFixed(1) : "—"}
                </td>
                <td className="num">
                  {row.gapPct === null
                    ? "—"
                    : row.gapPct === 0
                    ? "  0.00"
                    : `${row.gapPct >= 0 ? "+" : ""} ${row.gapPct.toFixed(2)}`}
                </td>
                <td className="font-mono text-[11px] text-[var(--text-dim)]">{row.valid}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {byRatio.length > 1 && (
        <BreakdownTable
          title="Per-ratio breakdown"
          subtitle="Mean Σw, grouped by m/n."
          rows={byRatio}
          rowKey="ratio"
          rowLabel={(r) => `m/n = ${r.ratio}`}
          summary={summary}
        />
      )}
      {byNode.length > 1 && (
        <BreakdownTable
          title="Per-|V| breakdown"
          subtitle="Mean Σw, grouped by node count."
          rows={byNode}
          rowKey="n"
          rowLabel={(r) => `|V| = ${r.n}`}
          summary={summary}
        />
      )}

      <h3 className="mt-6 font-serif text-[16px]">Statistics</h3>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <StatBlock title="Wilcoxon signed-rank (paired)">
          {(stats.wilcoxon || []).map((row) => (
            <KV
              key={row.baseline}
              k={`(you, ${METHOD_LABEL[row.baseline] || row.baseline})`}
              v={`n = ${row.n} · z = ${row.z?.toFixed(3)} · p = ${row.pValue?.toFixed(4)}`}
            />
          ))}
          {(stats.wilcoxon || []).length === 0 && (
            <span className="text-[11.5px] text-[var(--text-muted)]">
              Need ≥ 2 instances and a candidate solver.
            </span>
          )}
        </StatBlock>
        <StatBlock title="Friedman + ranks">
          {stats.friedman ? (
            <>
              <KV k="χ²" v={stats.friedman.chi2?.toFixed(3)} />
              <KV k="df" v={stats.friedman.df} />
              <KV k="p" v={stats.friedman.pValue?.toFixed(4)} />
              {Object.entries(stats.friedman.averageRanks)
                .sort(([, a], [, b]) => a - b)
                .map(([n, r]) => (
                  <KV key={n} k={METHOD_LABEL[n] || n} v={`rank ${r.toFixed(2)}`} />
                ))}
            </>
          ) : (
            <span className="text-[11.5px] text-[var(--text-muted)]">
              Need ≥ 2 instances to run Friedman.
            </span>
          )}
        </StatBlock>
      </div>

      {stats.performanceProfile && (
        <PerformanceProfileChart profile={stats.performanceProfile} chartTheme={chartTheme} />
      )}
    </div>
  );
}

function BreakdownTable({ title, subtitle, rows, rowKey, rowLabel, summary }) {
  const methods = (summary || []).map((row) => row.method);
  const max = useMemo(() => {
    let mx = 0;
    for (const row of rows) {
      for (const m of methods) {
        const v = row.weights?.[m];
        if (v !== null && v !== undefined && v > mx) mx = v;
      }
    }
    return mx || 1;
  }, [rows, methods]);

  return (
    <div className="mt-6">
      <h3 className="font-serif text-[16px]">{title}</h3>
      <p className="mb-3 mt-1 text-[12px] text-[var(--text-muted)]">{subtitle}</p>
      <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-3">
        <table className="tbl" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Bin</th>
              {methods.map((m) => (
                <th
                  key={m}
                  className="num"
                  style={{ color: m === "candidate" ? "var(--accent)" : undefined }}
                >
                  {METHOD_LABEL[m] || m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[rowKey]}>
                <td className="label">{rowLabel(row)}</td>
                {methods.map((m) => {
                  const v = row.weights?.[m];
                  const valid = v !== null && v !== undefined;
                  const pct = valid ? Math.max(0.04, v / max) : 0;
                  return (
                    <td key={m} className="num">
                      <div className="flex items-center justify-end gap-2">
                        <div
                          className="relative h-1 rounded-[2px]"
                          style={{
                            width: 64,
                            background: "var(--panel-strong)",
                          }}
                        >
                          <div
                            className="absolute right-0 top-0 bottom-0 rounded-[2px]"
                            style={{
                              width: `${pct * 100}%`,
                              background: METHOD_SERIES[m] || "var(--text-muted)",
                            }}
                          />
                        </div>
                        <span
                          style={{
                            width: 56,
                            textAlign: "right",
                            color: m === "candidate" ? "var(--accent)" : undefined,
                          }}
                        >
                          {valid ? v.toFixed(1) : "—"}
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PerformanceProfileChart({ profile, chartTheme }) {
  const sample = Object.values(profile)[0] || [];
  const series = sample.map((point, idx) => {
    const row = { tau: Number(point.tau).toFixed(2) };
    for (const [name, points] of Object.entries(profile)) {
      const pt = points[idx];
      if (pt) row[name] = Number(pt.rho);
    }
    return row;
  });
  const keys = Object.keys(profile);
  return (
    <div className="mt-6">
      <h3 className="font-serif text-[16px]">Performance profile</h3>
      <p className="mb-3 mt-1 text-[12px] text-[var(--text-muted)]">
        x = τ (performance ratio) · y = ρ(τ) (fraction within τ of best).
      </p>
      <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-2">
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={series} margin={{ top: 8, right: 12, left: -8, bottom: 6 }}>
            <CartesianGrid stroke={chartTheme?.grid || "var(--grid)"} strokeDasharray="3 4" />
            <XAxis dataKey="tau" tick={{ fill: chartTheme?.axis || "var(--text-muted)", fontSize: 11 }} />
            <YAxis
              tick={{ fill: chartTheme?.axis || "var(--text-muted)", fontSize: 11 }}
              domain={[0, 1]}
              width={40}
            />
            <Tooltip
              contentStyle={{
                background: "var(--panel)",
                border: "1px solid var(--border)",
                borderRadius: 6,
              }}
            />
            <Legend />
            {keys.map((name) => (
              <Line
                key={name}
                type="monotone"
                dataKey={name}
                stroke={METHOD_SERIES[name] || "var(--accent)"}
                strokeWidth={name === "candidate" ? 2.4 : 1.4}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ── Archive replay ───────────────────────────────────────────── */
function ArchiveConfig({ solverSource, solverParams, chartTheme, setRunBar }) {
  const [archives, setArchives] = useState([]);
  const [archiveId, setArchiveId] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    listBenchArchives()
      .then((d) => {
        setArchives(d.archives || []);
        if (d.archives?.length) setArchiveId(d.archives[0].id);
      })
      .catch((err) => setError(friendlyError(err)));
  }, []);

  const handleRun = async () => {
    setError(null);
    setResult(null);
    if (!archiveId) {
      setError({ message: "Pick an archive." });
      return;
    }
    if (!solverSource.trim()) {
      setError({ message: "Solver code is empty." });
      return;
    }
    const params = parseSolverParams(solverParams);
    if (!params.ok) {
      setError({ message: params.error });
      return;
    }
    setRunning(true);
    try {
      const data = await runBench({
        archiveId,
        seeds: [42],
        solverSource,
        solverParams: params.value,
      });
      setResult(data);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setRunning(false);
    }
  };

  const lastSummaryArchive = result
    ? `last replay · ${result.runs?.length || 0} runs`
    : "no replay yet";

  const handleRunRefArchive = useRef(handleRun);
  handleRunRefArchive.current = handleRun;
  useEffect(() => {
    setRunBar?.({
      busy: running,
      lastSummary: lastSummaryArchive,
      label: "Render archive →",
      onRun: () => handleRunRefArchive.current(),
      onCancel: () => {},
    });
  }, [running, lastSummaryArchive, setRunBar]);

  return (
    <>
      <form className="flex flex-col gap-3.5 px-[22px] py-[18px]">
        <ConfigGroup label="Archive">
          <table className="tbl">
            <thead>
              <tr>
                <th>Archive</th>
                <th className="num">Instances</th>
              </tr>
            </thead>
            <tbody>
              {archives.map((a) => (
                <tr
                  key={a.id}
                  className={a.id === archiveId ? "you" : ""}
                  style={{ cursor: "pointer" }}
                  onClick={() => setArchiveId(a.id)}
                >
                  <td className="label">{a.id}</td>
                  <td className="num">{a.instanceCount}</td>
                </tr>
              ))}
              {archives.length === 0 && (
                <tr>
                  <td colSpan={2} className="text-[var(--text-muted)]">
                    No stored archives.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ConfigGroup>
      </form>

      <ErrorBanner error={error} />
      {result && (
        <div className="px-[22px] pb-6 pt-2 font-mono text-[12px] text-[var(--text-dim)]">
          Replay produced {result.runs?.length || 0} runs across {result.instances?.length || 0}{" "}
          instances.
        </div>
      )}
      {!result && !error && <EmptyReport />}
    </>
  );
}

/* ── Tiny shared bits ────────────────────────────────────────────── */
function Stat({ label, value, sub, tone }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="m-0 mt-1 font-mono text-[22px] tracking-[-0.02em] text-[var(--text)]">{value}</p>
      <p
        className="m-0 mt-0.5 font-mono text-[11px]"
        style={{ color: tone === "ok" ? "var(--ok)" : "var(--text-muted)" }}
      >
        {sub}
      </p>
    </div>
  );
}

function StatBlock({ title, children }) {
  return (
    <div className="rounded-[6px] border border-[var(--border)] bg-[var(--panel)] p-3.5">
      <p className="eyebrow mb-2">{title}</p>
      <div className="flex flex-col">{children}</div>
    </div>
  );
}

function KV({ k, v }) {
  return (
    <div className="flex justify-between border-b border-dotted border-[var(--border)] py-1.5 font-mono text-[11.5px]">
      <span className="text-[var(--text-muted)]">{k}</span>
      <span className="text-[var(--text)]">{v}</span>
    </div>
  );
}

function EmptyReport() {
  return (
    <div className="px-[22px] py-12 text-center text-[13px] text-[var(--text-muted)]">
      Pick a mode and run. Results render here as a structured report.
    </div>
  );
}

function ErrorBanner({ error }) {
  if (!error) return null;
  return (
    <div className="mx-[22px] my-3 flex items-start gap-2 rounded-[6px] border border-[color-mix(in_srgb,var(--err)_45%,var(--border))] bg-[color-mix(in_srgb,var(--err)_8%,var(--panel))] p-3 text-[12px]">
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--err)]" />
      <div className="font-mono text-[11.5px] text-[var(--text-dim)]">{error.message}</div>
    </div>
  );
}

function parseSolverParams(raw) {
  if (!raw || !raw.trim()) return { ok: true, value: {} };
  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Solver params must be a JSON object." };
    }
    return { ok: true, value: parsed };
  } catch (err) {
    return { ok: false, error: `Solver params JSON: ${err.message}` };
  }
}

function friendlyError(err) {
  const message =
    err?.message ||
    (typeof err === "string" ? err : "The server didn't respond. Try again, or reduce time budget.");
  return { message };
}

function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return Number(value).toFixed(digits);
}

function formatPct(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return "";
  return `${(value * 100).toFixed(digits)}%`;
}
