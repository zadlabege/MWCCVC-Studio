"""CCVC-Bench: a reproducible framework for metaheuristic comparison
on the Connected Capacitated Vertex Cover problem.

Public API:

    from ccvc_bench import (
        Problem, Solution, Verification,
        BaseSolver, GeneticSolver, SolverContext,
        BaselineArchive, BaselineRecord, InstanceRef,
        BenchmarkConfig, run_benchmark, load_solver,
    )

CLI: `python -m ccvc_bench compare --solver mod:Cls --archive ... --dataset ... --out out`
"""

from .baselines import BaselineArchive, BaselineRecord, InstanceRef
from .problem import Problem, Solution, Verification, Vertex
from .runner import (
    BenchmarkConfig,
    BenchmarkReport,
    ComparisonRow,
    RunResult,
    load_solver,
    run_benchmark,
)
from .solver import BaseSolver, GeneticSolver, SolverContext

__all__ = [
    "BaselineArchive",
    "BaselineRecord",
    "BaseSolver",
    "BenchmarkConfig",
    "BenchmarkReport",
    "ComparisonRow",
    "GeneticSolver",
    "InstanceRef",
    "Problem",
    "RunResult",
    "Solution",
    "SolverContext",
    "Verification",
    "Vertex",
    "load_solver",
    "run_benchmark",
]
