"""HTTP routes for the CCVC-Bench framework.

Endpoints:

* `GET  /api/bench/archives`                          — list experiment archives.
* `GET  /api/bench/archives/{archive_id}/instances`   — list instances + K.
* `GET  /api/bench/archives/{archive_id}/methods`     — list baseline methods.
* `POST /api/bench/run`                               — run a user solver (Python code) against an archive.
* `GET  /api/bench/example/{name}`                    — fetch packaged example solver source.

The run endpoint executes user-supplied Python in-process. **This is unsafe to
expose to the public internet.** Deployments meant for external submissions
must wrap this with a sandboxed runner (subprocess + cgroup / Docker exec).
"""

from __future__ import annotations

import inspect
import json
import textwrap
import traceback
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import os
import sys

_THIS_FILE = Path(__file__).resolve()


def _resolve_backend_dir() -> Path:
    candidate = _THIS_FILE.parents[1]
    if (candidate / "ccvc_bench").is_dir():
        return candidate
    repo_root = _THIS_FILE.parents[2]
    return repo_root / "backend" if (repo_root / "backend").is_dir() else candidate


BACKEND_DIR = _resolve_backend_dir()
DEFAULT_DATASET_DIR = Path(
    os.getenv("CCVC_DATASET_DIR") or BACKEND_DIR / "data" / "DagdevirenDataset"
)


def _resolve_experiments_dir() -> Path:
    override = os.getenv("CCVC_EXPERIMENTS_DIR")
    if override:
        return Path(override)
    container_path = Path("/app/experiments")
    if container_path.is_dir():
        return container_path
    return BACKEND_DIR.parent / "experiments"


EXPERIMENTS_DIR = _resolve_experiments_dir()

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ccvc_bench import (
    BaselineArchive,
    BaseSolver,
    BenchmarkConfig,
    GeneticSolver,
    Problem,
    Solution,
    SolverContext,
    run_benchmark,
)
from ccvc_bench.stats import friedman_test, performance_profile, wilcoxon_signed_rank


router = APIRouter(prefix="/api/bench", tags=["bench"])


class RunRequest(BaseModel):
    archive_id: str = Field(..., alias="archiveId")
    solver_source: str = Field(..., alias="solverSource")
    solver_class: Optional[str] = Field(default=None, alias="solverClass")
    solver_params: Dict[str, Any] = Field(default_factory=dict, alias="solverParams")
    seeds: List[int] = Field(default_factory=lambda: [42])
    time_budget_s: Optional[float] = Field(default=None, alias="timeBudgetS")
    max_instances: Optional[int] = Field(default=10, alias="maxInstances")
    scale_bucket: Optional[str] = Field(default=None, alias="scaleBucket")
    name_contains: Optional[str] = Field(default=None, alias="nameContains")
    capacity_override: Optional[int] = Field(default=None, alias="capacityOverride")
    dataset_dir: Optional[str] = Field(default=None, alias="datasetDir")

    class Config:
        populate_by_name = True


class RunSingleRequest(BaseModel):
    """Run user solver + all built-in baselines on one .txt instance.

    Source of the instance is either:
      * `datasetFile` — relative filename inside the dataset directory, OR
      * `fileName` + `fileContent` — uploaded content.
    """

    file_name: Optional[str] = Field(default=None, alias="fileName")
    file_content: Optional[str] = Field(default=None, alias="fileContent")
    dataset_file: Optional[str] = Field(default=None, alias="datasetFile")
    capacity_k: Optional[int] = Field(default=None, alias="capacityK")
    auto_capacity: bool = Field(default=False, alias="autoCapacity")
    solver_source: Optional[str] = Field(default=None, alias="solverSource")
    solver_class: Optional[str] = Field(default=None, alias="solverClass")
    solver_params: Dict[str, Any] = Field(default_factory=dict, alias="solverParams")
    seeds: List[int] = Field(default_factory=lambda: [42])
    time_budget_s: Optional[float] = Field(default=None, alias="timeBudgetS")
    baselines: Optional[List[str]] = Field(default=None)
    pop_size: int = Field(default=40, alias="popSize", ge=4, le=300)
    generations: int = Field(default=60, alias="generations", ge=5, le=500)

    class Config:
        populate_by_name = True


class RunPaperRequest(BaseModel):
    """Run candidate solver + paper baselines across a paper benchmark tier."""

    tier: str = Field(..., description="small | medium | large")
    solver_source: Optional[str] = Field(default=None, alias="solverSource")
    solver_class: Optional[str] = Field(default=None, alias="solverClass")
    solver_params: Dict[str, Any] = Field(default_factory=dict, alias="solverParams")
    seeds: List[int] = Field(default_factory=lambda: [42])
    pop_size: Optional[int] = Field(default=None, alias="popSize")
    generations: Optional[int] = Field(default=None, alias="generations")
    include_baselines: List[str] = Field(
        default_factory=lambda: ["gd", "gr", "gw", "hga", "hga_v2"],
        alias="includeBaselines",
    )
    include_bnb: bool = Field(default=False, alias="includeBnb")
    bnb_time_budget_s: Optional[float] = Field(default=None, alias="bnbTimeBudgetS")
    ratios: Optional[List[float]] = None
    max_instances: Optional[int] = Field(default=None, alias="maxInstances")
    seeds_per_instance: int = Field(default=1, alias="seedsPerInstance", ge=1, le=10)
    time_budget_s: Optional[float] = Field(default=None, alias="timeBudgetS")
    capacity_mode: str = Field(default="auto-gr", alias="capacityMode")

    class Config:
        populate_by_name = True


@router.get("/archives")
def list_archives() -> Dict[str, Any]:
    archives: List[Dict[str, Any]] = []
    if EXPERIMENTS_DIR.is_dir():
        for path in sorted(EXPERIMENTS_DIR.iterdir()):
            if not path.is_dir():
                continue
            files_dir = path / "files"
            count = len(list(files_dir.glob("*.json"))) if files_dir.is_dir() else 0
            if count == 0:
                continue
            archives.append({"id": path.name, "path": str(path), "instanceCount": count})
    return {
        "archives": archives,
        "experimentsDir": str(EXPERIMENTS_DIR),
        "defaultDatasetDir": str(DEFAULT_DATASET_DIR),
    }


@router.get("/archives/{archive_id}/instances")
def list_instances(archive_id: str) -> Dict[str, Any]:
    archive = _open_archive(archive_id)
    return {
        "archiveId": archive_id,
        "instances": [
            {
                "file": ref.file_name,
                "capacityK": ref.capacity_k,
                "n": ref.n,
                "m": ref.m,
                "scaleBucket": ref.scale_bucket,
            }
            for ref in archive.instances()
        ],
    }


@router.get("/archives/{archive_id}/methods")
def list_methods(archive_id: str) -> Dict[str, Any]:
    archive = _open_archive(archive_id)
    return {"archiveId": archive_id, "methods": archive.methods()}


@router.post("/run")
def run_user_solver(payload: RunRequest) -> Dict[str, Any]:
    archive = _open_archive(payload.archive_id)
    dataset_dir = Path(payload.dataset_dir) if payload.dataset_dir else DEFAULT_DATASET_DIR
    if not dataset_dir.is_dir():
        raise HTTPException(status_code=400, detail=f"Dataset dir not found: {dataset_dir}")

    try:
        solver_cls = _compile_user_solver(payload.solver_source, payload.solver_class)
    except SolverCompileError as exc:
        raise HTTPException(status_code=400, detail=exc.detail) from exc

    try:
        solver = solver_cls(**payload.solver_params)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Solver constructor failed: {exc}") from exc

    progress: List[str] = []

    def instance_filter(ref: Any) -> bool:
        if payload.scale_bucket and ref.scale_bucket != payload.scale_bucket:
            return False
        if payload.name_contains and payload.name_contains not in ref.file_name:
            return False
        return True

    config = BenchmarkConfig(
        seeds=payload.seeds or [42],
        time_budget_s=payload.time_budget_s,
        max_instances=payload.max_instances,
        instance_filter=instance_filter,
        capacity_override=payload.capacity_override,
        progress=lambda msg: progress.append(msg),
    )
    try:
        report = run_benchmark(solver, archive, dataset_dir, config)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Run failed: {exc}\n{traceback.format_exc(limit=5)}")

    response = report.to_dict()
    response["progress"] = progress
    response["statistics"] = _compute_statistics(report)
    return response


@router.post("/run-single")
def run_user_solver_single(payload: RunSingleRequest) -> Dict[str, Any]:
    """Run the user solver and built-in baselines on one uploaded instance."""

    from .algorithms import (
        solve_gccvc,
        solve_grccvc,
        solve_gwccvc,
        solve_hga,
        solve_hga_v2,
        verify_solution,
    )
    from .analysis_tools.datareader import read_graph_from_lines

    if payload.dataset_file:
        dataset_path = _resolve_dataset_file(payload.dataset_file)
        try:
            file_content = dataset_path.read_text(encoding="utf-8")
        except OSError as exc:
            raise HTTPException(status_code=400, detail=f"Could not read dataset file: {exc}") from exc
        safe_name = dataset_path.name
    else:
        if not (payload.file_content or "").strip():
            raise HTTPException(status_code=400, detail="File content is empty.")
        safe_name = (payload.file_name or "uploaded.txt").strip().replace("/", "_")
        file_content = payload.file_content
    try:
        parsed = read_graph_from_lines(file_content.splitlines(), safe_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse instance: {exc}") from exc

    vertices = parsed["vertices"]
    edges = parsed["edges"]
    if not vertices:
        raise HTTPException(status_code=400, detail="No vertices found in instance.")

    capacity_k = _resolve_capacity(payload, vertices, edges, solve_grccvc)
    if capacity_k is None or capacity_k <= 0:
        raise HTTPException(status_code=400, detail="Could not determine a feasible capacity K.")

    instance_path = _materialise_instance(safe_name, file_content)
    try:
        problem = Problem.from_file(instance_path, capacity_k=capacity_k)
    finally:
        try:
            instance_path.unlink(missing_ok=True)
        except OSError:
            pass

    baseline_names = payload.baselines or ["gccvc", "grccvc", "gwccvc", "hga", "hga_v2"]
    seed_for_baselines = int(payload.seeds[0]) if payload.seeds else 42
    pop_size = int(payload.pop_size)
    generations = int(payload.generations)

    def _run_baseline(method: str):
        if method == "gccvc":
            return solve_gccvc(vertices, edges, capacity_k, seed=seed_for_baselines)
        if method == "grccvc":
            return solve_grccvc(vertices, edges, capacity_k, seed=seed_for_baselines)
        if method == "gwccvc":
            return solve_gwccvc(vertices, edges, capacity_k, seed=seed_for_baselines)
        if method == "hga":
            return solve_hga(vertices, edges, capacity_k, pop_size, generations, seed=seed_for_baselines)
        if method == "hga_v2":
            return solve_hga_v2(vertices, edges, capacity_k, pop_size, generations, seed=seed_for_baselines)
        return None

    baseline_results: Dict[str, Dict[str, Any]] = {}
    for method in baseline_names:
        try:
            baseline_result = _run_baseline(method)
            if baseline_result is None:
                continue
            cover_list = sorted(int(x) for x in baseline_result.get("cover", []))
            verification = verify_solution(vertices, edges, cover_list, capacity_k)
            baseline_results[method] = {
                "totalWeight": float(verification.get("totalWeight") or 0.0),
                "coverSize": int(verification.get("coverSize") or 0),
                "feasible": bool(verification.get("isValid")),
                "isCover": bool(verification.get("isCover")),
                "isConnected": bool(verification.get("isConnected")),
                "capacityFeasible": bool(verification.get("capacityFeasible")),
                "timeMs": float(baseline_result.get("time_ms") or 0.0),
                "cover": cover_list,
            }
        except Exception as exc:
            baseline_results[method] = {
                "error": str(exc),
            }

    candidate_block: Optional[Dict[str, Any]] = None
    if payload.solver_source and payload.solver_source.strip():
        try:
            solver_cls = _compile_user_solver(payload.solver_source, payload.solver_class)
        except SolverCompileError as exc:
            raise HTTPException(status_code=400, detail=exc.detail) from exc
        try:
            solver = solver_cls(**payload.solver_params)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Solver constructor failed: {exc}") from exc

        runs = []
        for seed in payload.seeds or [42]:
            ctx = SolverContext(seed=int(seed), time_budget_s=payload.time_budget_s)
            t0 = _now()
            err: Optional[str] = None
            sol: Optional[Solution] = None
            try:
                sol = solver.solve(problem, ctx)
            except Exception as exc:
                err = f"{type(exc).__name__}: {exc}"
            elapsed_ms = (_now() - t0) * 1000.0
            verification = sol.verify(problem) if sol is not None else None
            runs.append(
                {
                    "seed": int(seed),
                    "feasible": bool(verification.feasible) if verification else False,
                    "totalWeight": float(verification.total_weight) if (verification and verification.feasible) else None,
                    "coverSize": int(verification.cover_size) if verification else 0,
                    "timeMs": round(elapsed_ms, 3),
                    "error": err,
                    "verification": verification.to_dict() if verification else None,
                    "cover": sorted(sol.cover) if sol is not None else [],
                }
            )
        feasible_runs = [r for r in runs if r["feasible"]]
        weights = [r["totalWeight"] for r in feasible_runs if r["totalWeight"] is not None]
        candidate_block = {
            "name": solver.name,
            "params": solver.describe().get("params", {}),
            "runs": runs,
            "bestWeight": min(weights) if weights else None,
            "meanWeight": sum(weights) / len(weights) if weights else None,
            "feasibleRuns": len(feasible_runs),
            "totalRuns": len(runs),
        }

    return {
        "instance": {
            "name": safe_name,
            "n": problem.n,
            "m": problem.m,
            "capacityK": capacity_k,
            "instanceHash": problem.instance_hash,
        },
        "candidate": candidate_block,
        "baselines": baseline_results,
    }


def _resolve_capacity(
    payload: RunSingleRequest,
    vertices: List[Dict[str, Any]],
    edges: List[Any],
    grccvc_fn,
) -> Optional[int]:
    if payload.capacity_k and payload.capacity_k > 0 and not payload.auto_capacity:
        return int(payload.capacity_k)
    if not edges:
        return 1
    n = len(vertices)
    m = len(edges)
    k_min = max(1, -(-m // max(1, n)))
    if not payload.auto_capacity:
        return int(payload.capacity_k or k_min)
    degree: Dict[int, int] = {int(v["id"]): 0 for v in vertices}
    for u, v in edges:
        degree[int(u)] = degree.get(int(u), 0) + 1
        degree[int(v)] = degree.get(int(v), 0) + 1
    k_max = max(degree.values()) if degree else k_min
    lo, hi = k_min, max(k_min, k_max)
    while lo < hi:
        mid = (lo + hi) // 2
        try:
            result = grccvc_fn(vertices, edges, mid, seed=42)
        except Exception:
            lo = mid + 1
            continue
        cover = set(int(x) for x in result.get("cover", []))
        if cover and _quick_capacity_check(edges, cover, mid):
            hi = mid
        else:
            lo = mid + 1
    return lo


def _quick_capacity_check(edges: List[Any], cover: set, capacity_k: int) -> bool:
    if not cover:
        return False
    usage: Dict[int, int] = {nid: 0 for nid in cover}
    for u, v in edges:
        u_in, v_in = int(u) in cover, int(v) in cover
        if not (u_in or v_in):
            return False
        chosen = int(u) if u_in else int(v)
        if usage[chosen] >= capacity_k:
            other = int(v) if u_in else int(u)
            if other in cover and usage[other] < capacity_k:
                chosen = other
            else:
                return False
        usage[chosen] += 1
    return True


def _materialise_instance(name: str, content: str) -> Path:
    import tempfile

    tmp_dir = Path(tempfile.gettempdir()) / "ccvc_bench_uploads"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    safe = name if name.endswith(".txt") else f"{name}.txt"
    path = tmp_dir / safe
    path.write_text(content, encoding="utf-8")
    return path


def _now() -> float:
    import time

    return time.perf_counter()


PAPER_TIER_CONFIG = {
    "small": {
        "node_counts": [10, 15, 20, 25],
        "default_ratios": [2, 4, 6, 8],
        "pop_size": 40,
        "generations": 60,
        "bnb_default_budget_s": 30.0,
        "label": "Small (paper Table 3)",
    },
    "medium": {
        "node_counts": [50, 100, 150, 200],
        "default_ratios": [2, 4, 6, 8],
        "pop_size": 40,
        "generations": 60,
        "bnb_default_budget_s": 60.0,
        "label": "Medium (paper Table 4)",
    },
    "large": {
        "node_counts": [250, 500, 750, 1000],
        "default_ratios": [2, 4, 6, 8, 10],
        "pop_size": 100,
        "generations": 100,
        "bnb_default_budget_s": None,
        "label": "Large (paper Table 5)",
    },
}


@router.get("/paper/tiers")
def list_paper_tiers() -> Dict[str, Any]:
    payload = {}
    for key, cfg in PAPER_TIER_CONFIG.items():
        payload[key] = {
            "label": cfg["label"],
            "nodeCounts": cfg["node_counts"],
            "defaultRatios": cfg["default_ratios"],
            "popSize": cfg["pop_size"],
            "generations": cfg["generations"],
            "bnbDefaultBudgetS": cfg["bnb_default_budget_s"],
            "instanceCount": _count_tier_instances(cfg["node_counts"], cfg["default_ratios"]),
        }
    return {"tiers": payload, "datasetDir": str(DEFAULT_DATASET_DIR)}


def _count_tier_instances(node_counts, ratios) -> int:
    if not DEFAULT_DATASET_DIR.is_dir():
        return 0
    total = 0
    for n in node_counts:
        for r in ratios:
            m = int(round(n * r))
            total += len(list(DEFAULT_DATASET_DIR.glob(f"n{n}_m{m}_s*.txt")))
    return total


@router.post("/run-paper")
def run_paper(payload: RunPaperRequest) -> Dict[str, Any]:
    """Reproduce the paper's tier-level comparison with the user's solver added."""

    cfg = PAPER_TIER_CONFIG.get(payload.tier)
    if cfg is None:
        raise HTTPException(status_code=400, detail=f"Unknown tier: {payload.tier}")

    from .algorithms import (
        solve_gccvc,
        solve_grccvc,
        solve_gwccvc,
        solve_hga,
        solve_hga_v2,
        solve_exact_time_limited,
        verify_solution,
    )
    from .analysis_tools.datareader import read_graph_from_file

    pop_size = int(payload.pop_size or cfg["pop_size"])
    generations = int(payload.generations or cfg["generations"])
    ratios = payload.ratios or cfg["default_ratios"]
    bnb_budget = (
        payload.bnb_time_budget_s
        if payload.bnb_time_budget_s is not None
        else cfg["bnb_default_budget_s"]
    )
    seeds_per_instance = max(1, payload.seeds_per_instance)

    instance_paths = _collect_tier_instances(cfg["node_counts"], ratios, seeds_per_instance)
    if payload.max_instances:
        instance_paths = instance_paths[: int(payload.max_instances)]
    if not instance_paths:
        raise HTTPException(status_code=400, detail="No dataset files matched the requested tier.")

    candidate_cls = None
    if payload.solver_source and payload.solver_source.strip():
        try:
            candidate_cls = _compile_user_solver(payload.solver_source, payload.solver_class)
        except SolverCompileError as exc:
            raise HTTPException(status_code=400, detail=exc.detail) from exc

    methods = _enabled_methods(payload.include_baselines, payload.include_bnb, candidate_cls is not None)
    per_instance_records: List[Dict[str, Any]] = []
    seed_for_baselines = int(payload.seeds[0]) if payload.seeds else 42

    for path in instance_paths:
        graph_dict = read_graph_from_file(path)
        vertices = graph_dict["vertices"]
        edges = graph_dict["edges"]
        n = len(vertices)
        m = len(edges)
        ratio = (m / n) if n else 0.0

        capacity_k = _binary_search_capacity(vertices, edges, solve_grccvc, seed_for_baselines)
        if capacity_k is None or capacity_k <= 0:
            continue

        problem = Problem.from_file(path, capacity_k=capacity_k)

        method_results: Dict[str, Dict[str, Any]] = {}
        for method in methods:
            if method == "candidate":
                continue
            outcome = _run_paper_baseline(
                method,
                vertices,
                edges,
                capacity_k,
                seed_for_baselines,
                pop_size,
                generations,
                bnb_budget,
                solve_gccvc,
                solve_grccvc,
                solve_gwccvc,
                solve_hga,
                solve_hga_v2,
                solve_exact_time_limited,
                verify_solution,
            )
            if outcome is not None:
                method_results[method] = outcome

        if candidate_cls is not None:
            method_results["candidate"] = _run_candidate_on_problem(
                candidate_cls,
                payload.solver_params,
                problem,
                payload.seeds or [42],
                payload.time_budget_s,
            )

        per_instance_records.append(
            {
                "file": path.name,
                "n": n,
                "m": m,
                "ratio": ratio,
                "capacityK": capacity_k,
                "methods": method_results,
            }
        )

    summary = _aggregate_paper_summary(per_instance_records, methods)
    by_ratio = _aggregate_by_ratio(per_instance_records, methods)
    by_node = _aggregate_by_node_count(per_instance_records, methods)
    statistics = _paper_statistics(per_instance_records, methods)

    return {
        "tier": payload.tier,
        "label": cfg["label"],
        "instanceCount": len(per_instance_records),
        "popSize": pop_size,
        "generations": generations,
        "ratios": ratios,
        "methods": methods,
        "summary": summary,
        "byRatio": by_ratio,
        "byNodeCount": by_node,
        "statistics": statistics,
        "perInstance": per_instance_records,
    }


def _collect_tier_instances(node_counts, ratios, seeds_per_instance: int) -> List[Path]:
    out: List[Path] = []
    if not DEFAULT_DATASET_DIR.is_dir():
        return out
    for n in node_counts:
        for r in ratios:
            m = int(round(n * float(r)))
            files = sorted(DEFAULT_DATASET_DIR.glob(f"n{n}_m{m}_s*.txt"))
            out.extend(files[:seeds_per_instance])
    return out


def _enabled_methods(baselines: List[str], include_bnb: bool, has_candidate: bool) -> List[str]:
    canonical = []
    seen = set()
    for raw in baselines:
        key = str(raw).strip().lower()
        if key in {"gd", "gccvc"}:
            key = "gd"
        elif key in {"gr", "grccvc"}:
            key = "gr"
        elif key in {"gw", "gwccvc"}:
            key = "gw"
        elif key in {"hga"}:
            key = "hga"
        elif key in {"hga_v2", "hga-v2", "hgav2"}:
            key = "hga_v2"
        else:
            continue
        if key not in seen:
            canonical.append(key)
            seen.add(key)
    if include_bnb and "bnb" not in seen:
        canonical.append("bnb")
        seen.add("bnb")
    if has_candidate:
        canonical.append("candidate")
    return canonical


def _binary_search_capacity(vertices, edges, grccvc_fn, seed: int) -> Optional[int]:
    if not edges:
        return 1
    n = len(vertices)
    m = len(edges)
    k_min = max(1, -(-m // max(1, n)))
    degree: Dict[int, int] = {int(v["id"]): 0 for v in vertices}
    for u, v in edges:
        degree[int(u)] = degree.get(int(u), 0) + 1
        degree[int(v)] = degree.get(int(v), 0) + 1
    k_max = max(degree.values()) if degree else k_min
    lo, hi = k_min, max(k_min, k_max)
    best_k: Optional[int] = None
    best_weight: Optional[float] = None
    for k in range(lo, hi + 1):
        try:
            result = grccvc_fn(vertices, edges, k, seed=seed)
        except Exception:
            continue
        cover = sorted(int(x) for x in result.get("cover", []))
        if not cover:
            continue
        if not _quick_capacity_check(edges, set(cover), k):
            continue
        weight = sum(float(v["weight"]) for v in vertices if int(v["id"]) in set(cover))
        if best_weight is None or weight < best_weight:
            best_weight = weight
            best_k = k
    return best_k


def _run_paper_baseline(
    method: str,
    vertices,
    edges,
    capacity_k: int,
    seed: int,
    pop_size: int,
    generations: int,
    bnb_budget: Optional[float],
    solve_gccvc,
    solve_grccvc,
    solve_gwccvc,
    solve_hga,
    solve_hga_v2,
    solve_exact_time_limited,
    verify_solution,
) -> Optional[Dict[str, Any]]:
    try:
        if method == "gd":
            result = solve_gccvc(vertices, edges, capacity_k, seed=seed)
        elif method == "gr":
            result = solve_grccvc(vertices, edges, capacity_k, seed=seed)
        elif method == "gw":
            result = solve_gwccvc(vertices, edges, capacity_k, seed=seed)
        elif method == "hga":
            result = solve_hga(vertices, edges, capacity_k, pop_size, generations, seed=seed)
        elif method == "hga_v2":
            result = solve_hga_v2(vertices, edges, capacity_k, pop_size, generations, seed=seed)
        elif method == "bnb":
            budget_ms = (bnb_budget or 0) * 1000.0 if bnb_budget else None
            if budget_ms is None or budget_ms <= 0:
                budget_ms = 30000.0
            result = solve_exact_time_limited(vertices, edges, capacity_k, time_limit_ms=budget_ms)
        else:
            return None
    except Exception as exc:
        return {"error": str(exc), "weight": None, "coverSize": None, "feasible": False}

    cover_list = sorted(int(x) for x in result.get("cover", []))
    verification = verify_solution(vertices, edges, cover_list, capacity_k)
    return {
        "weight": float(verification.get("totalWeight") or 0.0),
        "coverSize": int(verification.get("coverSize") or 0),
        "timeMs": float(result.get("time_ms") or 0.0),
        "feasible": bool(verification.get("isValid")),
    }


def _run_candidate_on_problem(
    candidate_cls,
    solver_params,
    problem: Problem,
    seeds: List[int],
    time_budget_s: Optional[float],
) -> Dict[str, Any]:
    runs = []
    for seed in seeds:
        try:
            solver = candidate_cls(**(solver_params or {}))
        except Exception as exc:
            runs.append({"error": f"constructor failed: {exc}", "feasible": False})
            continue
        ctx = SolverContext(seed=int(seed), time_budget_s=time_budget_s)
        t0 = _now()
        sol: Optional[Solution] = None
        err: Optional[str] = None
        try:
            sol = solver.solve(problem, ctx)
        except Exception as exc:
            err = f"{type(exc).__name__}: {exc}"
        elapsed_ms = (_now() - t0) * 1000.0
        if sol is None:
            runs.append({"error": err, "feasible": False, "timeMs": elapsed_ms})
            continue
        verification = sol.verify(problem)
        runs.append(
            {
                "feasible": bool(verification.feasible),
                "weight": float(verification.total_weight) if verification.feasible else None,
                "coverSize": int(verification.cover_size),
                "timeMs": elapsed_ms,
            }
        )
    feasible = [r for r in runs if r.get("feasible")]
    weights = [r["weight"] for r in feasible if r["weight"] is not None]
    return {
        "weight": min(weights) if weights else None,
        "coverSize": (
            min((r["coverSize"] for r in feasible if "coverSize" in r), default=None)
            if feasible
            else None
        ),
        "timeMs": (sum(r.get("timeMs") or 0 for r in runs) / len(runs)) if runs else 0.0,
        "feasible": bool(feasible),
        "runs": runs,
    }


def _aggregate_paper_summary(records: List[Dict[str, Any]], methods: List[str]) -> List[Dict[str, Any]]:
    rows = []
    hga_avg_weight: Optional[float] = None
    method_aggregates: Dict[str, Dict[str, Any]] = {}
    for method in methods:
        weights = []
        cover_sizes = []
        times = []
        valid = 0
        total = 0
        for record in records:
            payload = (record.get("methods") or {}).get(method)
            total += 1
            if not payload or payload.get("weight") is None or not payload.get("feasible"):
                continue
            weights.append(float(payload["weight"]))
            cover_sizes.append(int(payload.get("coverSize") or 0))
            if payload.get("timeMs") is not None:
                times.append(float(payload["timeMs"]))
            valid += 1
        avg_weight = sum(weights) / len(weights) if weights else None
        method_aggregates[method] = {
            "method": method,
            "weight": avg_weight,
            "coverSize": (sum(cover_sizes) / len(cover_sizes)) if cover_sizes else None,
            "timeMs": (sum(times) / len(times)) if times else None,
            "valid": f"{valid}/{total}",
            "validRate": (valid / total) if total else 0.0,
        }
        if method == "hga":
            hga_avg_weight = avg_weight

    for method in methods:
        agg = method_aggregates[method]
        gap_pct: Optional[float] = None
        if hga_avg_weight and agg["weight"] is not None and hga_avg_weight > 0:
            gap_pct = (agg["weight"] - hga_avg_weight) / hga_avg_weight * 100.0
        agg["gapPct"] = gap_pct
        rows.append(agg)
    return rows


def _aggregate_by_ratio(records: List[Dict[str, Any]], methods: List[str]) -> List[Dict[str, Any]]:
    buckets: Dict[float, Dict[str, List[float]]] = {}
    for record in records:
        ratio = round(float(record["ratio"]))
        bucket = buckets.setdefault(ratio, {m: [] for m in methods})
        for method in methods:
            payload = (record.get("methods") or {}).get(method)
            if payload and payload.get("weight") is not None and payload.get("feasible"):
                bucket[method].append(float(payload["weight"]))
    rows = []
    for ratio in sorted(buckets.keys()):
        row = {"ratio": ratio, "weights": {}}
        for method, weights in buckets[ratio].items():
            row["weights"][method] = (sum(weights) / len(weights)) if weights else None
        rows.append(row)
    return rows


def _aggregate_by_node_count(records: List[Dict[str, Any]], methods: List[str]) -> List[Dict[str, Any]]:
    buckets: Dict[int, Dict[str, List[float]]] = {}
    for record in records:
        n = int(record["n"])
        bucket = buckets.setdefault(n, {m: [] for m in methods})
        for method in methods:
            payload = (record.get("methods") or {}).get(method)
            if payload and payload.get("weight") is not None and payload.get("feasible"):
                bucket[method].append(float(payload["weight"]))
    rows = []
    for n in sorted(buckets.keys()):
        row = {"n": n, "weights": {}}
        for method, weights in buckets[n].items():
            row["weights"][method] = (sum(weights) / len(weights)) if weights else None
        rows.append(row)
    return rows


def _paper_statistics(records: List[Dict[str, Any]], methods: List[str]) -> Dict[str, Any]:
    if not records:
        return {}
    columns: Dict[str, List[float]] = {m: [] for m in methods}
    for record in records:
        for method in methods:
            payload = (record.get("methods") or {}).get(method)
            if payload and payload.get("weight") is not None:
                columns[method].append(float(payload["weight"]))
            else:
                columns[method].append(float("inf"))
    wilcoxon_rows = []
    if "candidate" in methods:
        for method in methods:
            if method == "candidate":
                continue
            try:
                res = wilcoxon_signed_rank(columns["candidate"], columns[method])
                wilcoxon_rows.append(
                    {
                        "baseline": method,
                        "n": res.n,
                        "z": round(res.z_score, 4),
                        "pValue": round(res.p_value, 6),
                    }
                )
            except ValueError:
                continue
    friedman_block = None
    try:
        fr = friedman_test(columns)
        friedman_block = {
            "chi2": round(fr.chi2, 4),
            "df": fr.df,
            "pValue": round(fr.p_value, 6),
            "averageRanks": {k: round(v, 4) for k, v in fr.average_ranks.items()},
        }
    except ValueError:
        friedman_block = None
    return {"wilcoxon": wilcoxon_rows, "friedman": friedman_block}


@router.get("/dataset")
def list_dataset_files() -> Dict[str, Any]:
    files: List[Dict[str, Any]] = []
    if DEFAULT_DATASET_DIR.is_dir():
        from .analysis_tools.datareader import parse_scale_from_filename

        for path in sorted(DEFAULT_DATASET_DIR.glob("*.txt")):
            scale = parse_scale_from_filename(path.name)
            files.append(
                {
                    "file": path.name,
                    "n": scale.get("n"),
                    "m": scale.get("m"),
                    "s": scale.get("s"),
                    "sizeBytes": path.stat().st_size,
                }
            )
    return {"datasetDir": str(DEFAULT_DATASET_DIR), "files": files}


def _resolve_dataset_file(name: str) -> Path:
    safe = Path(name).name
    candidate = DEFAULT_DATASET_DIR / safe
    if not candidate.is_file():
        raise HTTPException(status_code=404, detail=f"Dataset file not found: {safe}")
    return candidate


@router.get("/example/{name}")
def get_example(name: str) -> Dict[str, Any]:
    safe_names = {"random", "simple_ga", "simulated_annealing"}
    if name not in safe_names:
        raise HTTPException(status_code=404, detail="Example not found.")
    module_path = BACKEND_DIR / "ccvc_bench" / "examples" / f"{name}.py"
    if name == "random":
        module_path = BACKEND_DIR / "ccvc_bench" / "examples" / "random_solver.py"
    if not module_path.is_file():
        raise HTTPException(status_code=404, detail="Example file missing on disk.")
    return {"name": name, "source": module_path.read_text(encoding="utf-8")}


class SolverCompileError(Exception):
    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


def _open_archive(archive_id: str) -> BaselineArchive:
    if "/" in archive_id or ".." in archive_id:
        raise HTTPException(status_code=400, detail="Invalid archive id.")
    archive_path = EXPERIMENTS_DIR / archive_id
    if not archive_path.is_dir():
        raise HTTPException(status_code=404, detail=f"Archive not found: {archive_id}")
    return BaselineArchive(archive_path)


def _compile_user_solver(source: str, class_hint: Optional[str]) -> type:
    if not source.strip():
        raise SolverCompileError("Empty solver source.")
    namespace: Dict[str, Any] = {
        "__name__": "ccvc_bench_user_solver",
        "BaseSolver": BaseSolver,
        "GeneticSolver": GeneticSolver,
        "Problem": Problem,
        "Solution": Solution,
        "SolverContext": SolverContext,
    }
    try:
        compiled = compile(source, "<user-solver>", "exec")
        exec(compiled, namespace)  # noqa: S102 — intentional, gated by deployment
    except SyntaxError as exc:
        raise SolverCompileError(f"Syntax error: {exc}") from exc
    except Exception as exc:
        raise SolverCompileError(f"Import-time error: {exc}\n{traceback.format_exc(limit=4)}") from exc

    candidates: List[type] = []
    for value in namespace.values():
        if not inspect.isclass(value):
            continue
        if value is BaseSolver or value is GeneticSolver:
            continue
        if not issubclass(value, BaseSolver):
            continue
        candidates.append(value)

    if not candidates:
        raise SolverCompileError("No subclass of BaseSolver / GeneticSolver was defined.")
    if class_hint:
        for cls in candidates:
            if cls.__name__ == class_hint:
                return cls
        raise SolverCompileError(f"Class {class_hint!r} not found among candidates: {[c.__name__ for c in candidates]}")
    if len(candidates) > 1:
        names = [c.__name__ for c in candidates]
        raise SolverCompileError(
            f"Multiple solver classes found ({names}). Set 'solverClass' explicitly."
        )
    return candidates[0]


def _compute_statistics(report) -> Dict[str, Any]:
    rows = report.comparisons
    if not rows:
        return {}
    methods = sorted({m for row in rows for m in row.baselines.keys()})
    if not methods:
        return {}

    candidate_scores: List[float] = []
    baseline_scores: Dict[str, List[float]] = {m: [] for m in methods}
    for row in rows:
        candidate_scores.append(_inf_if_none(row.candidate_best_weight))
        for m in methods:
            payload = row.baselines.get(m, {})
            baseline_scores[m].append(_inf_if_none(payload.get("totalWeight")))

    wilcoxon_block = []
    for m in methods:
        try:
            res = wilcoxon_signed_rank(candidate_scores, baseline_scores[m])
            wilcoxon_block.append(
                {
                    "baseline": m,
                    "n": res.n,
                    "z": round(res.z_score, 4),
                    "pValue": round(res.p_value, 6),
                }
            )
        except ValueError:
            continue

    candidate_name = report.candidate_solver
    all_columns = {**{candidate_name: candidate_scores}, **baseline_scores}
    try:
        fr = friedman_test(all_columns)
        friedman_block = {
            "chi2": round(fr.chi2, 4),
            "df": fr.df,
            "pValue": round(fr.p_value, 6),
            "averageRanks": {k: round(v, 4) for k, v in fr.average_ranks.items()},
        }
    except ValueError:
        friedman_block = None

    profile = performance_profile(all_columns, tau_max=2.5, tau_steps=50)
    profile_serialised = {
        name: [{"tau": round(t, 4), "rho": round(r, 4)} for t, r in pts]
        for name, pts in profile.items()
    }
    return {
        "wilcoxon": wilcoxon_block,
        "friedman": friedman_block,
        "performanceProfile": profile_serialised,
    }


def _inf_if_none(value: Any) -> float:
    if value is None:
        return float("inf")
    try:
        return float(value)
    except (TypeError, ValueError):
        return float("inf")
