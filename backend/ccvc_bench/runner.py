"""Benchmark runner: executes a solver across instances × seeds and compares
results against a baseline archive.
"""

from __future__ import annotations

import importlib
import time
import traceback
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

from .baselines import BaselineArchive, BaselineRecord, InstanceRef
from .problem import Problem, Solution, Verification
from .solver import BaseSolver, SolverContext


@dataclass
class RunResult:
    """One (solver, instance, seed) triple's measured outcome."""

    solver: str
    instance_file: str
    seed: int
    capacity_k: int
    feasible: bool
    cover_size: int
    total_weight: float
    time_ms: float
    error: Optional[str] = None
    verification: Optional[Verification] = None
    cover: List[int] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "solver": self.solver,
            "instanceFile": self.instance_file,
            "seed": self.seed,
            "capacityK": self.capacity_k,
            "feasible": self.feasible,
            "coverSize": self.cover_size,
            "totalWeight": round(self.total_weight, 6),
            "timeMs": round(self.time_ms, 3),
            "error": self.error,
            "verification": self.verification.to_dict() if self.verification else None,
            "cover": list(self.cover),
            "metadata": dict(self.metadata),
        }


@dataclass
class ComparisonRow:
    """Aggregated per-instance comparison: candidate solver vs each baseline."""

    instance_file: str
    capacity_k: int
    candidate_best_weight: Optional[float]
    candidate_best_cover_size: Optional[int]
    candidate_mean_weight: Optional[float]
    candidate_mean_time_ms: Optional[float]
    candidate_feasible_runs: int
    candidate_total_runs: int
    baselines: Dict[str, Dict[str, Any]] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "instanceFile": self.instance_file,
            "capacityK": self.capacity_k,
            "candidate": {
                "bestWeight": _round_or_none(self.candidate_best_weight),
                "bestCoverSize": self.candidate_best_cover_size,
                "meanWeight": _round_or_none(self.candidate_mean_weight),
                "meanTimeMs": _round_or_none(self.candidate_mean_time_ms, ndigits=3),
                "feasibleRuns": self.candidate_feasible_runs,
                "totalRuns": self.candidate_total_runs,
            },
            "baselines": self.baselines,
        }


@dataclass
class BenchmarkReport:
    candidate_solver: str
    archive_dir: Optional[str]
    instances: List[InstanceRef]
    runs: List[RunResult]
    comparisons: List[ComparisonRow]
    config: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "candidateSolver": self.candidate_solver,
            "archiveDir": self.archive_dir,
            "config": dict(self.config),
            "instances": [
                {
                    "file": ref.file_name,
                    "capacityK": ref.capacity_k,
                    "n": ref.n,
                    "m": ref.m,
                    "scaleBucket": ref.scale_bucket,
                }
                for ref in self.instances
            ],
            "runs": [run.to_dict() for run in self.runs],
            "comparisons": [row.to_dict() for row in self.comparisons],
        }


@dataclass
class BenchmarkConfig:
    seeds: Sequence[int] = (42,)
    time_budget_s: Optional[float] = None
    max_instances: Optional[int] = None
    instance_filter: Optional[Callable[[InstanceRef], bool]] = None
    capacity_override: Optional[int] = None
    progress: Optional[Callable[[str], None]] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "seeds": list(self.seeds),
            "timeBudgetSeconds": self.time_budget_s,
            "maxInstances": self.max_instances,
            "capacityOverride": self.capacity_override,
        }


def load_solver(spec: str, **params: Any) -> BaseSolver:
    """Resolve `module.path:ClassName` (or `module.path.ClassName`) to a solver."""

    module_path: str
    class_name: str
    if ":" in spec:
        module_path, class_name = spec.split(":", 1)
    elif "." in spec:
        module_path, class_name = spec.rsplit(".", 1)
    else:
        raise ValueError(
            f"Solver spec must be 'module:Class' or 'module.Class', got '{spec}'."
        )
    module = importlib.import_module(module_path)
    solver_cls = getattr(module, class_name, None)
    if solver_cls is None:
        raise AttributeError(f"{module_path} has no attribute {class_name}.")
    if not isinstance(solver_cls, type) or not issubclass(solver_cls, BaseSolver):
        raise TypeError(f"{spec} is not a BaseSolver subclass.")
    return solver_cls(**params)


def run_benchmark(
    solver: BaseSolver,
    archive: BaselineArchive,
    dataset_dir: str | Path,
    config: BenchmarkConfig,
) -> BenchmarkReport:
    """Run the candidate solver against all instances in `archive`.

    For each instance we use the K stored in the archive (so comparison is
    apples-to-apples) unless `config.capacity_override` is provided.
    """

    dataset_dir = Path(dataset_dir)
    refs = archive.instances()
    if config.instance_filter is not None:
        refs = [r for r in refs if config.instance_filter(r)]
    if config.max_instances is not None:
        refs = refs[: config.max_instances]

    runs: List[RunResult] = []
    comparisons: List[ComparisonRow] = []
    for ref in refs:
        instance_path = dataset_dir / ref.file_name
        if not instance_path.is_file():
            _emit(config, f"skip {ref.file_name}: dataset file missing")
            continue
        capacity_k = (
            config.capacity_override
            if config.capacity_override is not None
            else ref.capacity_k
        )
        if capacity_k <= 0:
            _emit(config, f"skip {ref.file_name}: invalid capacityK={capacity_k}")
            continue
        problem = Problem.from_file(instance_path, capacity_k=capacity_k)
        per_instance_runs: List[RunResult] = []
        for seed in config.seeds:
            _emit(config, f"running {solver.name} on {ref.file_name} seed={seed} K={capacity_k}")
            run = _run_single(solver, problem, seed, config.time_budget_s)
            runs.append(run)
            per_instance_runs.append(run)
        baseline_records = archive.get_records(ref.file_name)
        comparisons.append(_build_comparison(ref, capacity_k, per_instance_runs, baseline_records))

    return BenchmarkReport(
        candidate_solver=solver.name,
        archive_dir=str(archive.archive_dir),
        instances=refs,
        runs=runs,
        comparisons=comparisons,
        config={**config.to_dict(), "solver": solver.describe()},
    )


def _run_single(
    solver: BaseSolver,
    problem: Problem,
    seed: int,
    time_budget_s: Optional[float],
) -> RunResult:
    context = SolverContext(seed=seed, time_budget_s=time_budget_s)
    started = time.perf_counter()
    error: Optional[str] = None
    solution: Optional[Solution] = None
    try:
        solution = solver.solve(problem, context)
    except Exception:
        error = traceback.format_exc(limit=10)
    elapsed_ms = (time.perf_counter() - started) * 1000.0

    if solution is None:
        return RunResult(
            solver=solver.name,
            instance_file=problem.name,
            seed=seed,
            capacity_k=problem.capacity_k,
            feasible=False,
            cover_size=0,
            total_weight=float("inf"),
            time_ms=elapsed_ms,
            error=error,
            metadata=dict(context.metadata),
        )

    verification = solution.verify(problem)
    return RunResult(
        solver=solver.name,
        instance_file=problem.name,
        seed=seed,
        capacity_k=problem.capacity_k,
        feasible=verification.feasible,
        cover_size=verification.cover_size,
        total_weight=verification.total_weight if verification.feasible else float("inf"),
        time_ms=elapsed_ms,
        error=error,
        verification=verification,
        cover=sorted(solution.cover),
        metadata={**dict(context.metadata), **dict(solution.metadata)},
    )


def _build_comparison(
    ref: InstanceRef,
    capacity_k: int,
    candidate_runs: Sequence[RunResult],
    baseline_records: Sequence[BaselineRecord],
) -> ComparisonRow:
    feasible_runs = [r for r in candidate_runs if r.feasible]
    weights = [r.total_weight for r in feasible_runs]
    times = [r.time_ms for r in candidate_runs]
    best_weight = min(weights) if weights else None
    mean_weight = (sum(weights) / len(weights)) if weights else None
    mean_time = (sum(times) / len(times)) if times else None
    best_cover_size = (
        min(r.cover_size for r in feasible_runs) if feasible_runs else None
    )
    baselines: Dict[str, Dict[str, Any]] = {}
    for record in baseline_records:
        delta_weight = (
            best_weight - record.total_weight
            if best_weight is not None and record.total_weight is not None
            else None
        )
        relative = (
            delta_weight / record.total_weight
            if delta_weight is not None and record.total_weight
            else None
        )
        baselines[record.method] = {
            "totalWeight": _round_or_none(record.total_weight),
            "coverSize": record.cover_size,
            "feasible": record.feasible,
            "timeMs": _round_or_none(record.time_ms, ndigits=3),
            "deltaWeight": _round_or_none(delta_weight),
            "relativeImprovement": _round_or_none(relative, ndigits=4),
        }
    return ComparisonRow(
        instance_file=ref.file_name,
        capacity_k=capacity_k,
        candidate_best_weight=best_weight,
        candidate_best_cover_size=best_cover_size,
        candidate_mean_weight=mean_weight,
        candidate_mean_time_ms=mean_time,
        candidate_feasible_runs=len(feasible_runs),
        candidate_total_runs=len(candidate_runs),
        baselines=baselines,
    )


def _emit(config: BenchmarkConfig, message: str) -> None:
    if config.progress is not None:
        config.progress(message)


def _round_or_none(value: Optional[float], ndigits: int = 6) -> Optional[float]:
    if value is None:
        return None
    if value == float("inf") or value == float("-inf"):
        return None
    return round(float(value), ndigits)
