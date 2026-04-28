import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { METHODS } from "../../constants/ui";
import WorkspacePanel from "./WorkspacePanel";

const DRAWER_TABS = [
  { value: "overview", label: "Overview" },
  { value: "insights", label: "Insights" },
  { value: "bars", label: "Bars" },
  { value: "convergence", label: "Convergence" },
  { value: "paper-figure", label: "Paper figure" },
  { value: "latex", label: "LaTeX" },
  { value: "raw", label: "Raw" },
];

const ASIDE_KEY = "ccvc.solverAside";
const DRAWER_KEY = "ccvc.solverDrawer";
const DRAWER_COLLAPSED_KEY = "ccvc.solverDrawerCollapsed";
const ASIDE_DEFAULT = 232;
const ASIDE_MIN = 200;
const ASIDE_MAX = 380;
const DRAWER_DEFAULT = 192;
const DRAWER_MIN = 120;
const DRAWER_MAX = 700;
const DRAWER_COLLAPSED_HEIGHT = 32;

function readNum(key, fallback) {
  if (typeof window === "undefined") return fallback;
  const raw = Number(window.localStorage.getItem(key));
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

function readBool(key, fallback) {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem(key) === "1";
}

export default function SolverPage(props) {
  const {
    source,
    fileRef,
    onLoadEmbedded,
    onUpload,
    uploadErr,
    capKInput,
    setCapKInput,
    kMode,
    setKMode,
    manualK,
    onStepK,
    optimizeGoal,
    setOptimizeGoal,
    popSize,
    onPopSizeChange,
    generations,
    onGenerationsChange,
    canSolve,
    running,
    onSolve,
    runErr,
    selectedMethod,
    setSelectedMethod,
    methodRows,
    activeMethod,
    activeK,
    graphStats,
    positionedGraph,
    displayEdges,
    vertexMap,
    coverSet,
    hoverNode,
    setHoverNode,
    selectedNode,
    setSelectedNode,
    workspaceTab,
    setWorkspaceTab,
    solverSummary,
    barsData,
    convergenceData,
    greedyBest,
    chartTheme,
    latexTab,
    setLatexTab,
    latexByTab,
    solveMeta,
    results,
    datasetAnalysis,
    presetScaleTests,
  } = props;

  const containerRef = useRef(null);
  const [asideW, setAsideW] = useState(() => readNum(ASIDE_KEY, ASIDE_DEFAULT));
  const [drawerH, setDrawerH] = useState(() => readNum(DRAWER_KEY, DRAWER_DEFAULT));
  const [drawerCollapsed, setDrawerCollapsed] = useState(() =>
    readBool(DRAWER_COLLAPSED_KEY, false),
  );

  useEffect(() => {
    if (typeof window !== "undefined") window.localStorage.setItem(ASIDE_KEY, String(asideW));
  }, [asideW]);
  useEffect(() => {
    if (typeof window !== "undefined") window.localStorage.setItem(DRAWER_KEY, String(drawerH));
  }, [drawerH]);
  useEffect(() => {
    if (typeof window !== "undefined")
      window.localStorage.setItem(DRAWER_COLLAPSED_KEY, drawerCollapsed ? "1" : "0");
  }, [drawerCollapsed]);

  // Backtick toggles drawer (per design spec); ignore inputs/textareas
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "`") return;
      const target = e.target;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      e.preventDefault();
      setDrawerCollapsed((c) => !c);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startVerticalDrag = (e) => {
    e.preventDefault();
    const onMove = (ev) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const next = ev.clientX - rect.left;
      setAsideW(Math.max(ASIDE_MIN, Math.min(ASIDE_MAX, next)));
    };
    const onUp = () => {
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

  const startHorizontalDrag = (e) => {
    if (drawerCollapsed) return;
    e.preventDefault();
    const onMove = (ev) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const next = rect.bottom - ev.clientY;
      setDrawerH(Math.max(DRAWER_MIN, Math.min(DRAWER_MAX, next)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  };

  const effectiveDrawerHeight = drawerCollapsed ? DRAWER_COLLAPSED_HEIGHT : drawerH;

  return (
    <div
      ref={containerRef}
      className="grid min-h-0 flex-1"
      style={{
        gridTemplateColumns: `${asideW}px 6px 1fr`,
        gridTemplateRows: `1fr 6px ${effectiveDrawerHeight}px`,
      }}
    >
      <aside
        className="flex min-h-0 flex-col bg-[var(--panel-soft)]"
        style={{ gridRow: "1 / span 3" }}
      >
        <SolverRail
          source={source}
          fileRef={fileRef}
          onLoadEmbedded={onLoadEmbedded}
          onUpload={onUpload}
          uploadErr={uploadErr}
          capKInput={capKInput}
          setCapKInput={setCapKInput}
          kMode={kMode}
          setKMode={setKMode}
          manualK={manualK}
          onStepK={onStepK}
          optimizeGoal={optimizeGoal}
          setOptimizeGoal={setOptimizeGoal}
          popSize={popSize}
          onPopSizeChange={onPopSizeChange}
          generations={generations}
          onGenerationsChange={onGenerationsChange}
          canSolve={canSolve}
          running={running}
          onSolve={onSolve}
          runErr={runErr}
          selectedMethod={selectedMethod}
          setSelectedMethod={setSelectedMethod}
          methodRows={methodRows}
          graphStats={graphStats}
          activeK={activeK}
        />
      </aside>

      {/* vertical splitter (aside ↔ main) */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize · double-click to reset"
        onMouseDown={startVerticalDrag}
        onDoubleClick={() => setAsideW(ASIDE_DEFAULT)}
        className="cursor-col-resize bg-[var(--border)] hover:bg-[var(--accent)]"
        style={{ gridRow: "1 / span 3", transition: "background 120ms" }}
      />

      <section
        className="relative min-w-0 overflow-hidden"
        style={{ gridColumn: 3, gridRow: 1 }}
      >
        <GraphViewport
          positionedGraph={positionedGraph}
          displayEdges={displayEdges}
          vertexMap={vertexMap}
          coverSet={coverSet}
          hoverNode={hoverNode}
          setHoverNode={setHoverNode}
          selectedNode={selectedNode}
          setSelectedNode={setSelectedNode}
          activeMethod={activeMethod}
        />
        <FloatingChips
          activeMethod={activeMethod}
          methodRows={methodRows}
          selectedMethod={selectedMethod}
          coverSize={coverSet.size}
          running={running}
        />
      </section>

      {/* horizontal splitter (viewport ↔ drawer) */}
      <div
        role="separator"
        aria-orientation="horizontal"
        title={
          drawerCollapsed
            ? "Drawer collapsed · press ` to expand"
            : "Drag to resize · double-click to reset"
        }
        onMouseDown={startHorizontalDrag}
        onDoubleClick={() => setDrawerH(DRAWER_DEFAULT)}
        className="bg-[var(--border)] hover:bg-[var(--accent)]"
        style={{
          gridColumn: 3,
          gridRow: 2,
          cursor: drawerCollapsed ? "default" : "row-resize",
          transition: "background 120ms",
        }}
      />

      <section
        className="flex min-h-0 flex-col bg-[var(--panel)]"
        style={{ gridColumn: 3, gridRow: 3 }}
      >
        <div className="flex items-center border-b border-[var(--border)] bg-[var(--panel-soft)]">
          {!drawerCollapsed &&
            DRAWER_TABS.map((tab) => {
              const isActive = workspaceTab === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setWorkspaceTab(tab.value)}
                  className="px-3.5 py-2 text-[11.5px] font-mono"
                  style={{
                    borderRight: "1px solid var(--border)",
                    borderBottom: `2px solid ${isActive ? "var(--accent)" : "transparent"}`,
                    color: isActive ? "var(--text)" : "var(--text-muted)",
                    background: "transparent",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          {drawerCollapsed && (
            <span className="px-3.5 py-2 font-mono text-[11px] text-[var(--text-muted)]">
              {DRAWER_TABS.find((t) => t.value === workspaceTab)?.label || "Drawer"}
              <span className="ml-2 text-[var(--text-muted)]">collapsed</span>
            </span>
          )}
          <span className="ml-auto flex items-center gap-3 px-3 font-mono text-[10.5px] text-[var(--text-muted)]">
            <span className="hidden md:inline">
              <span className="kbd">`</span> {drawerCollapsed ? "expand" : "collapse"}
            </span>
            <button
              type="button"
              onClick={() => setDrawerCollapsed((c) => !c)}
              className="btn-ghost"
              style={{ padding: "3px 7px" }}
              title={drawerCollapsed ? "Expand drawer" : "Collapse drawer"}
              aria-label={drawerCollapsed ? "Expand drawer" : "Collapse drawer"}
            >
              {drawerCollapsed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </span>
        </div>
        <div
          className="min-h-0 flex-1 overflow-auto"
          style={{ display: drawerCollapsed ? "none" : "block" }}
        >
          <WorkspacePanel
            workspaceTab={workspaceTab}
            setWorkspaceTab={setWorkspaceTab}
            methodRows={methodRows}
            selectedMethod={selectedMethod}
            setSelectedMethod={setSelectedMethod}
            solverSummary={solverSummary}
            activeMethod={activeMethod}
            barsData={barsData}
            convergenceData={convergenceData}
            greedyBest={greedyBest}
            chartTheme={chartTheme}
            graphStats={graphStats}
            activeK={activeK}
            latexTab={latexTab}
            setLatexTab={setLatexTab}
            latexByTab={latexByTab}
            solveMeta={solveMeta}
            results={results}
            datasetAnalysis={datasetAnalysis}
            presetScaleTests={presetScaleTests}
            embedded
          />
        </div>
      </section>
    </div>
  );
}

/* ── Slim left rail ─────────────────────────────────────────────── */
function SolverRail(props) {
  const {
    source,
    fileRef,
    onLoadEmbedded,
    onUpload,
    uploadErr,
    capKInput,
    setCapKInput,
    kMode,
    setKMode,
    manualK,
    onStepK,
    popSize,
    onPopSizeChange,
    generations,
    onGenerationsChange,
    canSolve,
    running,
    onSolve,
    runErr,
    selectedMethod,
    setSelectedMethod,
    methodRows,
    graphStats,
    activeK,
  } = props;

  const buttonLabel = useMemo(() => {
    const m = METHODS.find((x) => x.key === selectedMethod);
    return `Run ${m?.label || "solver"} →`;
  }, [selectedMethod]);

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <RailGroup label="Instance">
        <p className="m-0 font-mono text-[12px] text-[var(--text)]">{source || "—"}</p>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <RailKV k="n" v={graphStats?.n ?? "—"} />
          <RailKV k="m" v={graphStats?.m ?? "—"} />
          <RailKV
            k="m/n"
            v={graphStats?.n ? (graphStats.m / graphStats.n).toFixed(2) : "—"}
          />
        </div>
        <div className="mt-2.5 flex gap-2">
          <button type="button" className="btn-ghost flex-1" onClick={onLoadEmbedded}>
            Embedded
          </button>
          <label className="btn-ghost flex flex-1 cursor-pointer items-center justify-center">
            Upload
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.csv,.json"
              className="sr-only"
              onChange={onUpload}
            />
          </label>
        </div>
        {uploadErr && (
          <p className="mt-1.5 font-mono text-[11px] text-[var(--err)]">{uploadErr}</p>
        )}
      </RailGroup>

      <RailGroup label="Capacity K">
        <div className="flex gap-1.5">
          {[
            { id: "manual", label: "manual" },
            { id: "auto", label: "auto" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKMode(opt.id)}
              className="rounded-[3px] border px-2 py-1 font-mono text-[11px]"
              style={{
                borderColor: kMode === opt.id ? "var(--accent)" : "var(--border)",
                background: kMode === opt.id ? "var(--accent-soft)" : "transparent",
                color: kMode === opt.id ? "var(--text)" : "var(--text-muted)",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {kMode === "manual" && (
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStepK(-1)}
              className="btn-ghost"
              style={{ minWidth: 28, padding: "4px 6px" }}
            >
              −
            </button>
            <input
              value={capKInput}
              onChange={(e) => setCapKInput(e.target.value)}
              className="rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] px-2 py-1 text-center font-mono text-[12px] text-[var(--text)]"
              style={{ width: 56 }}
            />
            <button
              type="button"
              onClick={() => onStepK(1)}
              className="btn-ghost"
              style={{ minWidth: 28, padding: "4px 6px" }}
            >
              +
            </button>
          </div>
        )}
        <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">
          active K = <span className="text-[var(--text)]">{activeK ?? "—"}</span>
        </p>
      </RailGroup>

      <RailGroup label="Algorithm">
        <div className="flex flex-col gap-0.5">
          {METHODS.map((m) => {
            const isActive = m.key === selectedMethod;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMethod(m.key)}
                className="flex items-center gap-2 px-2 py-1 text-left font-mono text-[12px]"
                style={{
                  borderLeft: `2px solid ${isActive ? "var(--accent)" : "transparent"}`,
                  background: isActive ? "var(--accent-soft)" : "transparent",
                  color: isActive ? "var(--text)" : "var(--text-dim)",
                }}
              >
                <span
                  className="inline-block h-2 w-2 rounded-[2px]"
                  style={{
                    background: isActive ? m.color : "transparent",
                    border: `1px solid ${m.color}`,
                  }}
                />
                {m.label}
              </button>
            );
          })}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <RailField
            label="pop"
            value={popSize}
            onChange={onPopSizeChange}
          />
          <RailField
            label="gen"
            value={generations}
            onChange={onGenerationsChange}
          />
        </div>
      </RailGroup>

      <div className="mt-auto border-t border-[var(--border)] p-3.5">
        <button
          type="button"
          className="btn-primary w-full"
          disabled={!canSolve || running}
          onClick={onSolve}
        >
          {running ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" /> running…
            </span>
          ) : (
            buttonLabel
          )}
        </button>
        {runErr && (
          <p className="mt-2 font-mono text-[11px] text-[var(--err)]">{runErr}</p>
        )}
        <p className="mt-2 text-center font-mono text-[10.5px] text-[var(--text-muted)]">
          <span className="kbd">R</span> run · <span className="kbd">L</span> load
        </p>
      </div>
    </div>
  );
}

function RailGroup({ label, children }) {
  return (
    <div className="border-b border-[var(--border)] p-3.5">
      <p className="eyebrow mb-2">{label}</p>
      {children}
    </div>
  );
}

function RailKV({ k, v }) {
  return (
    <div className="rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] px-1.5 py-1">
      <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
        {k}
      </div>
      <div className="font-mono text-[12px] text-[var(--text)]">{v}</div>
    </div>
  );
}

function RailField({ label, value, onChange }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
        {label}
      </span>
      <input
        type="number"
        value={value ?? ""}
        onChange={(e) => onChange?.(e.target.value)}
        className="rounded-[4px] border border-[var(--border)] bg-[var(--panel-soft)] px-2 py-1 font-mono text-[12px]"
      />
    </label>
  );
}

/* ── Floating chips (top-left + top-right + bottom-left legend) ─── */
function FloatingChips({ activeMethod, methodRows, selectedMethod, coverSize, running }) {
  const summary = useMemo(() => {
    const m = methodRows.find((r) => r.key === selectedMethod);
    return m;
  }, [methodRows, selectedMethod]);
  return (
    <>
      {/* Top-left summary card */}
      <div className="pointer-events-none absolute left-4 top-4">
        <div className="rounded-[6px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--panel)_88%,transparent)] px-3 py-2 backdrop-blur-[8px]">
          {summary ? (
            <div className="flex items-baseline gap-3 font-mono text-[12px]">
              <span className="text-[var(--text-muted)]">
                |C|<span className="text-[var(--text)]">  {summary.coverSize ?? coverSize ?? "—"}</span>
              </span>
              <span className="text-[var(--text-muted)]">
                Σw
                <span className="text-[var(--text)]">
                  {"  "}
                  {summary.totalWeight !== undefined && summary.totalWeight !== null
                    ? Number(summary.totalWeight).toFixed(2)
                    : "—"}
                </span>
              </span>
              <span
                className="text-[10.5px]"
                style={{
                  color: summary.verification?.isValid
                    ? "var(--ok)"
                    : summary.verification
                    ? "var(--warn)"
                    : "var(--text-muted)",
                }}
              >
                {summary.verification?.isValid
                  ? "feasible"
                  : summary.verification
                  ? "infeasible"
                  : "—"}
              </span>
            </div>
          ) : (
            <div className="font-mono text-[12px] text-[var(--text-muted)]">no run yet</div>
          )}
        </div>
      </div>

      {/* Top-right method chip */}
      <div className="pointer-events-none absolute right-4 top-4">
        <div className="rounded-[6px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--panel)_88%,transparent)] px-3 py-2 backdrop-blur-[8px]">
          {running ? (
            <span className="font-mono text-[11.5px] text-[var(--accent)]">
              <span
                className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] align-middle"
                style={{ animation: "pulse 1.4s ease-in-out infinite" }}
              />
              running…
            </span>
          ) : summary && activeMethod ? (
            <div className="flex items-baseline gap-2 font-mono text-[11.5px]">
              <span className="inline-block h-2 w-2 rounded-[2px]" style={{ background: activeMethod.color }} />
              <span className="text-[var(--text)]">{activeMethod.label}</span>
              <span className="text-[var(--text-muted)]">
                gap{" "}
                <span className="text-[var(--text-dim)]">
                  {summary.gapPct !== undefined && summary.gapPct !== null
                    ? `${summary.gapPct >= 0 ? "+" : ""}${summary.gapPct.toFixed(2)} %`
                    : "—"}
                </span>
              </span>
            </div>
          ) : (
            <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
              pick a method ·
              <span className="ml-1 text-[var(--text-dim)]">{activeMethod?.label || "—"}</span>
            </span>
          )}
        </div>
      </div>

      {/* Bottom legend */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap gap-4 rounded-[6px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--panel)_88%,transparent)] px-3 py-2 backdrop-blur-[8px] font-mono text-[10.5px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
          monitor (in cover)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--warn)]" />
          capacity tight
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ border: "1px solid var(--border-strong)", background: "var(--bg)" }}
          />
          idle
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-[3px] w-4 rounded-[1px]"
            style={{ background: "var(--accent)" }}
          />
          backbone edge
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block w-4 align-middle"
            style={{ borderTop: "1px dashed var(--border-strong)", height: 0 }}
          />
          uncovered
        </span>
      </div>
    </>
  );
}

/* ── Chrome-less graph viewport ─────────────────────────────────── */
function GraphViewport({
  positionedGraph,
  displayEdges,
  vertexMap,
  coverSet,
  hoverNode,
  setHoverNode,
  selectedNode,
  setSelectedNode,
}) {
  if (!positionedGraph || !positionedGraph.vertices?.length) {
    return (
      <div className="grid h-full place-items-center bg-[var(--bg)]">
        <div className="text-center">
          <p className="m-0 font-serif text-[18px] text-[var(--text-dim)]">
            Pick an instance to begin
          </p>
          <p className="m-0 mt-1.5 font-mono text-[11.5px] text-[var(--text-muted)]">
            press <span className="kbd">L</span> or use the rail
          </p>
        </div>
      </div>
    );
  }

  const verts = positionedGraph.vertices;
  const xs = verts.map((v) => v.x);
  const ys = verts.map((v) => v.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  // Distance-based scale: bigger graphs → smaller node radii
  const baseR = Math.max(3.4, Math.min(8, 60 / Math.sqrt(verts.length)));
  const coverR = baseR * 1.7;
  const padX = (maxX - minX) * 0.07 + baseR * 4;
  const padY = (maxY - minY) * 0.07 + baseR * 4;
  const viewBox = `${minX - padX} ${minY - padY} ${maxX - minX + 2 * padX} ${
    maxY - minY + 2 * padY
  }`;

  return (
    <div className="relative h-full bg-[var(--bg)]">
      <svg
        width="100%"
        height="100%"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: "block" }}
      >
        <defs>
          <pattern
            id="graph-dots"
            width={Math.max(20, span / 18)}
            height={Math.max(20, span / 18)}
            patternUnits="userSpaceOnUse"
          >
            <circle cx="0.5" cy="0.5" r="0.5" fill="var(--grid)" />
          </pattern>
          <radialGradient id="bg-vignette" cx="50%" cy="50%" r="65%">
            <stop offset="0%" stopColor="var(--accent-soft)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--bg)" stopOpacity="0" />
          </radialGradient>
          <filter id="cover-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation={baseR * 0.55} result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect
          x={minX - padX}
          y={minY - padY}
          width={maxX - minX + 2 * padX}
          height={maxY - minY + 2 * padY}
          fill="url(#bg-vignette)"
        />
        <rect
          x={minX - padX}
          y={minY - padY}
          width={maxX - minX + 2 * padX}
          height={maxY - minY + 2 * padY}
          fill="url(#graph-dots)"
          opacity="0.55"
        />

        {/* Layer 1 — uncovered edges (very faint, dashed) */}
        <g>
          {displayEdges.map(([u, v], i) => {
            const a = vertexMap.get(u);
            const b = vertexMap.get(v);
            if (!a || !b) return null;
            const both = coverSet.has(u) && coverSet.has(v);
            const single = !both && (coverSet.has(u) || coverSet.has(v));
            if (both || single) return null;
            return (
              <line
                key={`u-${u}-${v}-${i}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--border-strong)"
                strokeWidth={0.6}
                strokeDasharray="2 4"
                opacity={0.35}
              />
            );
          })}
        </g>

        {/* Layer 2 — single-covered edges (one endpoint in cover) */}
        <g>
          {displayEdges.map(([u, v], i) => {
            const a = vertexMap.get(u);
            const b = vertexMap.get(v);
            if (!a || !b) return null;
            const both = coverSet.has(u) && coverSet.has(v);
            const single = !both && (coverSet.has(u) || coverSet.has(v));
            if (!single) return null;
            return (
              <line
                key={`s-${u}-${v}-${i}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--accent)"
                strokeWidth={1.1}
                opacity={0.45}
                strokeLinecap="round"
              />
            );
          })}
        </g>

        {/* Layer 3 — backbone (both endpoints in cover) — emphasised */}
        <g>
          {displayEdges.map(([u, v], i) => {
            const a = vertexMap.get(u);
            const b = vertexMap.get(v);
            if (!a || !b) return null;
            const both = coverSet.has(u) && coverSet.has(v);
            if (!both) return null;
            return (
              <g key={`b-${u}-${v}-${i}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="var(--accent)"
                  strokeWidth={2.6}
                  opacity={0.18}
                  strokeLinecap="round"
                />
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="var(--accent)"
                  strokeWidth={1.2}
                  opacity={0.95}
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </g>

        {/* Nodes — uncovered first (small dots), then cover with halo */}
        <g>
          {verts
            .filter((v) => !coverSet.has(v.id))
            .map((vertex) => {
              const isHover = hoverNode === vertex.id;
              const isSelected = selectedNode === vertex.id;
              return (
                <g key={`n-${vertex.id}`} transform={`translate(${vertex.x} ${vertex.y})`}>
                  <circle
                    r={baseR * 0.55 + (isHover || isSelected ? 1.5 : 0)}
                    fill="var(--bg)"
                    stroke="var(--border-strong)"
                    strokeWidth={1}
                    opacity={isHover || isSelected ? 1 : 0.65}
                    onMouseEnter={() => setHoverNode(vertex.id)}
                    onMouseLeave={() => setHoverNode(null)}
                    onClick={() =>
                      setSelectedNode((cur) => (cur === vertex.id ? null : vertex.id))
                    }
                    style={{ cursor: "pointer" }}
                  />
                  {(isHover || isSelected) && (
                    <NodeLabel id={vertex.id} dy={-(baseR + 6)} />
                  )}
                </g>
              );
            })}
        </g>
        <g>
          {verts
            .filter((v) => coverSet.has(v.id))
            .map((vertex) => {
              const isHover = hoverNode === vertex.id;
              const isSelected = selectedNode === vertex.id;
              return (
                <g key={`c-${vertex.id}`} transform={`translate(${vertex.x} ${vertex.y})`}>
                  {/* outer halo */}
                  <circle
                    r={coverR + 4}
                    fill="var(--accent)"
                    opacity={0.12}
                  />
                  <circle
                    r={coverR + (isHover || isSelected ? 2.5 : 0)}
                    fill="var(--accent)"
                    stroke="var(--bg)"
                    strokeWidth={1.4}
                    onMouseEnter={() => setHoverNode(vertex.id)}
                    onMouseLeave={() => setHoverNode(null)}
                    onClick={() =>
                      setSelectedNode((cur) => (cur === vertex.id ? null : vertex.id))
                    }
                    style={{ cursor: "pointer" }}
                  />
                  <NodeLabel id={vertex.id} dy={coverR + 11} muted />
                </g>
              );
            })}
        </g>

        {/* Selected highlight */}
        {selectedNode !== null &&
          verts.filter((v) => v.id === selectedNode).map((vertex) => (
            <g
              key={`sel-${vertex.id}`}
              transform={`translate(${vertex.x} ${vertex.y})`}
              pointerEvents="none"
            >
              <circle
                r={(coverSet.has(vertex.id) ? coverR : baseR * 0.55) + 5}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1.2}
                opacity={0.85}
                strokeDasharray="3 3"
              />
            </g>
          ))}
      </svg>
    </div>
  );
}

function NodeLabel({ id, dy = 0, muted = false }) {
  return (
    <text
      x={0}
      y={dy}
      textAnchor="middle"
      fontFamily="var(--font-mono)"
      fontSize="9"
      fill={muted ? "var(--text-muted)" : "var(--text-dim)"}
      style={{ paintOrder: "stroke", stroke: "var(--bg)", strokeWidth: 3, strokeLinejoin: "round" }}
    >
      v{id}
    </text>
  );
}
