# CCVC-Bench

A reproducible framework for **metaheuristic comparison on the Connected
Capacitated Vertex Cover (CCVC) problem**. External researchers plug in their
own genetic algorithm, hybrid GA, simulated annealing, tabu search, ACO — any
metaheuristic — and get a head-to-head comparison against the reference
algorithms (GCCVC, GRCCVC, GWCCVC, HGA, HGA-v2, exact B&B) on the same
instances, with the same K, the same seeds, and the same feasibility checks.

## Why this exists

A paper that says "my new metaheuristic beats X on benchmark Y" needs:

1. A locked-down problem definition, dataset, and feasibility verifier.
2. Identical capacity K and seed assignment per instance.
3. Statistical tests (Wilcoxon, Friedman) with proper tie handling.
4. A way for reviewers and follow-up authors to re-run the comparison.

CCVC-Bench provides all of these as a tiny library.

## The contract

A solver is a class:

```python
from ccvc_bench import BaseSolver, Problem, Solution, SolverContext

class MySolver(BaseSolver):
    name = "my-tabu"
    description = "My tabu search variant"

    def solve(self, problem: Problem, context: SolverContext) -> Solution:
        # problem.vertices, problem.edges, problem.capacity_k, problem.adjacency,
        # problem.weight_of, problem.degree
        # context.seed, context.time_budget_s, context.time_up(), context.elapsed()
        cover = ...
        return Solution(cover=cover)
```

That's the minimum requirement. The framework will:

* Load each instance with the exact K used in the baseline run.
* Pin `context.seed` per run.
* Verify the returned `Solution` (vertex cover ✓, connected ✓, capacity K ✓).
* Time the run; truncate if the user honours `context.time_budget_s`.

## Optional: GA scaffold

If you are writing a GA and want to swap operators rather than the whole loop:

```python
from ccvc_bench import GeneticSolver

class MyGA(GeneticSolver):
    name = "my-ga"
    population_size = 50
    generations = 100
    mutation_rate = 0.02

    def crossover(self, parent_a, parent_b, problem, rnd):
        ...  # your operator

    def local_search(self, individual, problem, rnd, context):
        ...  # optional Lamarckian step
```

Default hooks are provided for `init_population`, `select`, `crossover`,
`mutate`, `local_search`, `repair`, `fitness`. Override only what you need.

## Running a comparison

From inside the `backend/` directory:

```bash
python -m ccvc_bench compare \
    --solver mymodule.path:MySolver \
    --archive ../experiments/large_resume_ade4e52492c363fa \
    --dataset data/DagdevirenDataset \
    --seeds 42,43,44,45,46 \
    --time-budget 30 \
    --max-instances 20 \
    --out results/my_solver
```

Outputs:

* `my_solver.json` — full structured report.
* `my_solver.runs.csv` — one row per `(solver, instance, seed)`.
* `my_solver.compare.csv` — one row per instance; columns per baseline.
* `my_solver.md` — human-readable summary table with ✓/✗ markers.
* `my_solver.tex` — paper-ready longtable.

Statistical tests on top of a report:

```bash
python -m ccvc_bench stats --report results/my_solver.json
```

This prints, for the candidate solver:

* Wilcoxon signed-rank vs each baseline (paired, lower-weight = better).
* Friedman test across all solvers (chi², df, p, average ranks).
* Dolan-Moré performance profile snapshot at τ ∈ {1.0, 1.1, 1.5, 2.0}.

## CLI reference

* `compare` — run a candidate solver against an archive.
* `list   --what instances` — print every instance the archive knows about.
* `list   --what methods`   — print every baseline algorithm in the archive.
* `stats  --report <json>`  — print Wilcoxon / Friedman / performance profile.

`--solver-param KEY=VALUE` is repeatable and forwards to the solver
constructor (e.g. `--solver-param iterations=5000 --solver-param tau=0.95`).

## Programmatic API

```python
from ccvc_bench import (
    BaselineArchive, BenchmarkConfig, run_benchmark, load_solver,
)

solver = load_solver("ccvc_bench.examples.simple_ga:WeightAwareGA")
archive = BaselineArchive("../experiments/large_resume_ade4e52492c363fa")
report = run_benchmark(
    solver,
    archive,
    "data/DagdevirenDataset",
    BenchmarkConfig(seeds=[42, 43, 44], time_budget_s=30, max_instances=20),
)
print(report.comparisons[0].to_dict())
```

## Reproducibility checklist

For every paper submission we recommend recording:

| Field            | How to capture                                              |
|------------------|-------------------------------------------------------------|
| Problem hash     | `Problem.from_file(...).instance_hash`                      |
| Capacity K       | from the archive (`InstanceRef.capacity_k`)                 |
| Seeds            | `BenchmarkConfig.seeds`                                     |
| Time budget      | `BenchmarkConfig.time_budget_s`                             |
| Solver params    | `solver.describe()`                                         |
| Framework commit | `git rev-parse HEAD` of this repository                     |

All six are written to the comparison JSON's `config` block.

## Examples

`ccvc_bench/examples/`:

* `random_solver.py` — random vertex order + connectivity repair (sanity baseline).
* `simple_ga.py` — `WeightAwareGA`: cheap-vertex-biased init + weight-aware crossover.
* `simulated_annealing.py` — `SimulatedAnnealingSolver`: bit-flip SA.

## Limitations / roadmap

* The framework currently runs solvers in-process. A sandboxed runner
  (subprocess + cgroups timeout/memory cap) is planned for accepting
  third-party submissions safely.
* Statistical tests are pure-Python (no SciPy). For very large N (>1000
  instances × >20 solvers) consider switching to SciPy externally.
* Pip packaging requires a small refactor to vendor the `app.algorithms`
  helpers used for verification; for now run from the `backend/` directory.
