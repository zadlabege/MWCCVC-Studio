import React from "react";
import { ArrowRight } from "lucide-react";

const SAMPLE_BASIC = `# All five names below are pre-imported in the bench runtime.
# You do not need any \`import\` statements.

class MySolver(BaseSolver):
    name = "my-solver"               # required, must be unique per submission
    description = "greedy + 2-opt"    # optional, shown in reports

    def solve(self, problem, context):
        # 1. read the graph
        edges = problem.edges                # list[(u, v)]
        weight_of = problem.weight_of        # dict[int, float]
        K = problem.capacity_k               # int

        # 2. build a feasible cover
        cover = set()
        for u, v in edges:
            if u in cover or v in cover:
                continue
            cover.add(u if weight_of[u] <= weight_of[v] else v)

        # 3. (optional) keep an eye on the time budget
        if context.time_up():
            return Solution(cover=cover)

        # 4. always return a Solution; cover may be a set, list or tuple
        return Solution(cover=cover, metadata={"notes": "vanilla greedy"})
`;

const SAMPLE_GA = `class MyGA(GeneticSolver):
    """Reuses the framework's GA loop; override only what you need."""
    name = "my-ga"
    population_size = 60
    generations = 80
    mutation_rate = 0.03

    # Override any of: init_population, fitness, select, crossover,
    # mutate, local_search, repair, on_generation_end.
    def crossover(self, parent_a, parent_b, problem, rnd):
        weight_of = problem.weight_of
        keep_a = sum(weight_of[n] for n in parent_b) / max(
            1.0, sum(weight_of[n] for n in parent_a) + sum(weight_of[n] for n in parent_b)
        )
        child = set()
        for nid in problem.vertex_ids:
            if nid in parent_a and nid in parent_b:
                child.add(nid)
            elif nid in parent_a and rnd.random() < keep_a:
                child.add(nid)
            elif nid in parent_b and rnd.random() < (1.0 - keep_a):
                child.add(nid)
        return child
`;

export default function DocsPanel({ onNavigate }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-14 pb-[72px] pt-10">
        <p className="eyebrow">§7 Docs · framework reference</p>
        <h1 className="mt-2.5 max-w-[26ch] font-serif text-[36px] leading-[1.1] tracking-[-0.015em]">
          How the bench framework runs your solver.
        </h1>
        <p className="mt-[18px] max-w-[64ch] text-[15px] leading-[1.6] text-[var(--text-dim)]">
          Submitting a metaheuristic to the bench is two things: write a Python class with a{" "}
          <code className="rounded bg-[var(--panel-soft)] px-1 py-0.5 font-mono text-[12.5px]">solve()</code>{" "}
          method, and choose a run mode in §3 Bench. The framework loads the same instances and
          capacity K used in the paper, pins the seed, validates feasibility (cover ∧ connectivity ∧
          capacity max-flow), then compares your weight against every reference algorithm.
        </p>

        <Section label="Lifecycle">
          <ol className="m-0 list-decimal space-y-2 pl-5 text-[14px] text-[var(--text-dim)]">
            <li>
              You author <code className="font-mono text-[12.5px]">class MySolver(BaseSolver)</code>{" "}
              in the editor.
            </li>
            <li>
              The bench compiles the source in a sandbox namespace where{" "}
              <Code>BaseSolver</Code> · <Code>GeneticSolver</Code> · <Code>Problem</Code> ·{" "}
              <Code>Solution</Code> · <Code>SolverContext</Code> are pre-imported.
            </li>
            <li>
              For each instance, the framework constructs a <Code>Problem</Code>, builds a{" "}
              <Code>SolverContext</Code> (seed, time budget), and calls{" "}
              <Code>solver.solve(problem, context)</Code>.
            </li>
            <li>
              The returned <Code>Solution</Code> is verified. Infeasible solutions are still
              recorded but disqualified from the weight ranking.
            </li>
            <li>
              Per-method aggregates land in the report on the right column of §3 Bench.
            </li>
          </ol>
        </Section>

        <Section label="The solver contract">
          <p className="m-0 text-[14px] text-[var(--text-dim)]">
            The minimal subclass exposes one method:{" "}
            <Code>solve(self, problem, context) → Solution</Code>. Everything else is convention.
          </p>
          <pre className="mt-3 overflow-auto rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-4 font-mono text-[12px] leading-[1.6] text-[var(--text-dim)]">
{SAMPLE_BASIC}
          </pre>
          <p className="mt-3 text-[13px] text-[var(--text-dim)]">
            <strong className="font-semibold text-[var(--text)]">Return type.</strong> Always
            return <Code>Solution(cover=...)</Code>. <Code>cover</Code> may be a set, a list, or
            any iterable of vertex ids. Optional <Code>metadata</Code> is recorded but does not
            affect ranking.
          </p>
        </Section>

        <Section label="Problem object" hint="Read-only view passed in at solve()">
          <table className="tbl">
            <thead>
              <tr>
                <th>Attribute</th>
                <th>Type</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["problem.vertices", "tuple[Vertex, ...]", "id and weight per vertex"],
                ["problem.vertex_ids", "tuple[int, ...]", "shorthand for vertex ids"],
                ["problem.edges", "tuple[(int, int), ...]", "undirected, each pair u<v"],
                ["problem.weight_of", "dict[int, float]", "vertex_id → weight"],
                ["problem.adjacency", "dict[int, frozenset[int]]", "vertex_id → neighbours"],
                ["problem.degree", "dict[int, int]", "vertex_id → degree"],
                ["problem.capacity_k", "int", "uniform capacity K"],
                ["problem.n / problem.m", "int", "|V|, |E|"],
                ["problem.name", "str", "instance file name"],
                ["problem.instance_hash", "str", "16-char SHA hash, used for reproducibility"],
              ].map(([attr, type, note]) => (
                <tr key={attr}>
                  <td className="label">
                    <code className="font-mono">{attr}</code>
                  </td>
                  <td>{type}</td>
                  <td>{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section label="SolverContext" hint="Per-run helpers">
          <table className="tbl">
            <thead>
              <tr>
                <th>Attribute</th>
                <th>Type</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["context.seed", "int", "deterministic seed for the run"],
                ["context.time_budget_s", "float | None", "hard wall-clock cap; None = unlimited"],
                ["context.elapsed()", "float", "seconds since solve started"],
                ["context.remaining()", "float | None", "max(0, budget − elapsed)"],
                ["context.time_up()", "bool", "True after the budget expires"],
                ["context.metadata", "dict", "you can write progress notes here"],
              ].map(([attr, type, note]) => (
                <tr key={attr}>
                  <td className="label">
                    <code className="font-mono">{attr}</code>
                  </td>
                  <td>{type}</td>
                  <td>{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section label="Solution" hint="Returned from solve()">
          <pre className="overflow-auto rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-4 font-mono text-[12px] leading-[1.6] text-[var(--text-dim)]">
{`Solution(cover={3, 7, 12}, metadata={"iters": 412})`}
          </pre>
          <p className="mt-3 text-[13px] text-[var(--text-dim)]">
            The framework calls <Code>solution.verify(problem)</Code> automatically. The verification
            runs three checks: every edge is covered, the induced subgraph is connected, and a
            max-flow assignment of edges to vertices respects K. You do not need to call this
            yourself.
          </p>
        </Section>

        <Section label="GeneticSolver hook scaffold" hint="Optional · only if your method is a GA">
          <p className="m-0 text-[14px] text-[var(--text-dim)]">
            If you want a working evolutionary loop without writing one, subclass{" "}
            <Code>GeneticSolver</Code> instead of <Code>BaseSolver</Code>. Override only the
            operators you care about; the loop, repair, and feasibility-aware fitness are inherited.
          </p>
          <pre className="mt-3 overflow-auto rounded-[6px] border border-[var(--border)] bg-[var(--panel-soft)] p-4 font-mono text-[12px] leading-[1.6] text-[var(--text-dim)]">
{SAMPLE_GA}
          </pre>
          <p className="mt-3 text-[13px] text-[var(--text-dim)]">
            Available hooks: <Code>init_population</Code> · <Code>fitness</Code> ·{" "}
            <Code>select</Code> · <Code>crossover</Code> · <Code>mutate</Code> ·{" "}
            <Code>local_search</Code> · <Code>repair</Code> · <Code>on_generation_end</Code>.
            Class-level params: <Code>population_size</Code>, <Code>generations</Code>,{" "}
            <Code>crossover_rate</Code>, <Code>mutation_rate</Code>, <Code>tournament_k</Code>,{" "}
            <Code>elitism</Code>.
          </p>
        </Section>

        <Section label="Run modes" hint="Three ways to evaluate your solver">
          <ModeRow
            title="Single instance"
            sub="Smoke-test on one .txt file or upload. Returns weight, |C|, time, feasibility, ranking strip and a cover preview."
            time="~5 s"
          />
          <ModeRow
            title="Paper tier comparison"
            sub="Re-runs the paper experiment with your solver added as an extra row. Returns per-method aggregate, per-ratio breakdown, per-|V| breakdown, Wilcoxon, Friedman and a Dolan-Moré performance profile."
            time="small ~30 s · medium ~3 min · large ~25 min"
          />
          <ModeRow
            title="Stored archive replay"
            sub="Re-render an earlier bench run without recomputing. Pulls cover and verification from the archive json."
            time="< 1 s"
          />
        </Section>

        <Section label="Three ready-made examples">
          <ul className="m-0 list-disc space-y-1.5 pl-5 text-[14px] text-[var(--text-dim)]">
            <li>
              <strong className="font-semibold text-[var(--text)]">Random greedy</strong> — picks
              edges in random order, adds the cheaper endpoint. Sanity baseline.
            </li>
            <li>
              <strong className="font-semibold text-[var(--text)]">Weight-aware GA</strong>{" "}
              (<Code>GeneticSolver</Code> subclass) — uniform crossover biased toward lighter
              parents, cheap-vertex-biased init, default repair to ensure connectivity.
            </li>
            <li>
              <strong className="font-semibold text-[var(--text)]">Simulated annealing</strong> —
              swap-based moves on a cover-set bit vector, accepts uphill moves with cooling
              schedule. Non-GA metaheuristic; subclasses <Code>BaseSolver</Code> directly.
            </li>
          </ul>
          <p className="mt-3 text-[13px] text-[var(--text-dim)]">
            All three are loadable from the editor header in §3 Bench. Use them as starting points
            and modify in place.
          </p>
        </Section>

        <Section label="Common pitfalls">
          <ul className="m-0 list-disc space-y-1.5 pl-5 text-[14px] text-[var(--text-dim)]">
            <li>
              <strong className="font-semibold text-[var(--text)]">Returning a list of edges</strong>{" "}
              instead of a set of vertex ids. The framework returns "infeasible · 0 edges
              uncovered" with a confused error.
            </li>
            <li>
              <strong className="font-semibold text-[var(--text)]">Forgetting connectivity.</strong>{" "}
              Pure vertex-cover heuristics often produce disconnected covers; the framework will
              flag this. The default <Code>GeneticSolver.repair</Code> patches connectivity for
              you.
            </li>
            <li>
              <strong className="font-semibold text-[var(--text)]">Ignoring K.</strong> A cover can
              be feasible as a vertex cover but exceed capacity. The verifier solves a max-flow on
              an edge-to-monitor bipartite graph; if it fails, the run is reported as infeasible.
            </li>
            <li>
              <strong className="font-semibold text-[var(--text)]">Honoring time budget.</strong>{" "}
              Long runs are killed by the runtime, not by you; <em>always</em> return the best cover
              found so far when <Code>context.time_up()</Code> trips, do not raise.
            </li>
          </ul>
        </Section>

        <div className="mt-14 flex items-center justify-between border-t border-[var(--border)] pt-5">
          <p className="m-0 max-w-[52ch] text-[13.5px] text-[var(--text-dim)]">
            Ready to write one? The Bench editor is preloaded with the basic template.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNavigate?.("bench")}
          >
            Open the bench editor <ArrowRight size={12} className="ml-1.5 inline" />
          </button>
        </div>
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

function Code({ children }) {
  return (
    <code className="rounded bg-[var(--panel-soft)] px-1 py-0.5 font-mono text-[12.5px] text-[var(--text)]">
      {children}
    </code>
  );
}

function ModeRow({ title, sub, time }) {
  return (
    <div className="grid items-baseline gap-3 border-b border-dotted border-[var(--border-strong)] py-2 last:border-b-0" style={{ gridTemplateColumns: "200px 1fr 110px" }}>
      <div className="font-serif text-[15px] text-[var(--text)]">{title}</div>
      <div className="text-[12.5px] text-[var(--text-dim)]">{sub}</div>
      <div className="text-right font-mono text-[11px] text-[var(--text-muted)]">{time}</div>
    </div>
  );
}
