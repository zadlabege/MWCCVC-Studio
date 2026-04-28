"""Command-line entrypoint: `python -m ccvc_bench ...`.

Subcommands:
* `compare` — run a candidate solver against a baseline archive.
* `list` — show instances or solvers in an archive.
* `stats` — compute Wilcoxon / Friedman / performance profile from a report JSON.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Mapping, Sequence

from .baselines import BaselineArchive
from .report import (
    render_latex,
    render_markdown,
    write_comparison_csv,
    write_json,
    write_runs_csv,
)
from .runner import BenchmarkConfig, load_solver, run_benchmark
from .stats import friedman_test, performance_profile, wilcoxon_signed_rank


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ccvc_bench", description="CCVC benchmark framework")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_compare = sub.add_parser("compare", help="Run a candidate solver against a baseline archive")
    p_compare.add_argument("--solver", required=True, help="module.path:ClassName")
    p_compare.add_argument("--archive", required=True, help="path to experiments/<run>/")
    p_compare.add_argument("--dataset", required=True, help="path to dataset directory")
    p_compare.add_argument("--seeds", default="42", help="comma-separated seed list")
    p_compare.add_argument("--time-budget", type=float, default=None, help="seconds per run")
    p_compare.add_argument("--max-instances", type=int, default=None)
    p_compare.add_argument("--scale", default=None, help="filter instances by scaleBucket (small|medium|large)")
    p_compare.add_argument("--name-contains", default=None, help="substring filter on instance file name")
    p_compare.add_argument("--capacity-k", type=int, default=None, help="override K instead of reusing archive K")
    p_compare.add_argument("--out", required=True, help="output path stem (writes .json/.csv/.md)")
    p_compare.add_argument(
        "--solver-param",
        action="append",
        default=[],
        metavar="KEY=VALUE",
        help="pass repeatable kwargs to the solver constructor",
    )
    p_compare.set_defaults(func=_cmd_compare)

    p_list = sub.add_parser("list", help="List instances or solvers in an archive")
    p_list.add_argument("--archive", required=True)
    p_list.add_argument("--what", choices=("instances", "methods"), default="instances")
    p_list.set_defaults(func=_cmd_list)

    p_stats = sub.add_parser("stats", help="Compute statistical tests from a comparison JSON")
    p_stats.add_argument("--report", required=True, help="JSON written by `compare`")
    p_stats.add_argument(
        "--against",
        default=None,
        help="single baseline name for paired Wilcoxon (defaults to all)",
    )
    p_stats.set_defaults(func=_cmd_stats)

    args = parser.parse_args(argv)
    return args.func(args)


def _cmd_compare(args: argparse.Namespace) -> int:
    params = _parse_kv_pairs(args.solver_param)
    solver = load_solver(args.solver, **params)
    archive = BaselineArchive(args.archive)

    seeds = [int(s) for s in str(args.seeds).split(",") if s.strip()]

    def instance_filter(ref: Any) -> bool:
        if args.scale and ref.scale_bucket != args.scale:
            return False
        if args.name_contains and args.name_contains not in ref.file_name:
            return False
        return True

    config = BenchmarkConfig(
        seeds=seeds,
        time_budget_s=args.time_budget,
        max_instances=args.max_instances,
        instance_filter=instance_filter,
        capacity_override=args.capacity_k,
        progress=lambda msg: print(f"[ccvc_bench] {msg}", flush=True),
    )
    report = run_benchmark(solver, archive, args.dataset, config)
    out_stem = Path(args.out)
    out_json = out_stem.with_suffix(".json")
    write_json(report, out_json)
    write_runs_csv(report, out_stem.with_suffix(".runs.csv"))
    write_comparison_csv(report, out_stem.with_suffix(".compare.csv"))
    out_stem.with_suffix(".md").write_text(render_markdown(report), encoding="utf-8")
    out_stem.with_suffix(".tex").write_text(render_latex(report), encoding="utf-8")
    print(f"\nWrote {out_json} (+ .runs.csv .compare.csv .md .tex)")
    return 0


def _cmd_list(args: argparse.Namespace) -> int:
    archive = BaselineArchive(args.archive)
    if args.what == "instances":
        for ref in archive.instances():
            print(
                f"{ref.file_name:30}  K={ref.capacity_k:>3}  "
                f"n={ref.n}  m={ref.m}  scale={ref.scale_bucket}"
            )
    else:
        for method in archive.methods():
            print(method)
    return 0


def _cmd_stats(args: argparse.Namespace) -> int:
    payload = json.loads(Path(args.report).read_text(encoding="utf-8"))
    candidate_name = payload.get("candidateSolver", "candidate")
    comparisons = payload.get("comparisons", [])
    if not comparisons:
        print("no comparison rows in report", file=sys.stderr)
        return 1

    methods = sorted(
        {m for row in comparisons for m in (row.get("baselines") or {}).keys()}
    )
    if not methods:
        print("no baselines in report", file=sys.stderr)
        return 1

    candidate_scores: List[float] = []
    baseline_scores: Dict[str, List[float]] = {m: [] for m in methods}
    for row in comparisons:
        cand = row.get("candidate") or {}
        weight = cand.get("bestWeight")
        candidate_scores.append(_inf_if_none(weight))
        for m in methods:
            bw = ((row.get("baselines") or {}).get(m) or {}).get("totalWeight")
            baseline_scores[m].append(_inf_if_none(bw))

    print(f"Candidate solver: {candidate_name}")
    print(f"Instances: {len(candidate_scores)}\n")

    print("Wilcoxon signed-rank (candidate vs baseline; lower weight is better):")
    targets = [args.against] if args.against else methods
    for m in targets:
        if m not in baseline_scores:
            print(f"  {m:25} (not present)")
            continue
        result = wilcoxon_signed_rank(candidate_scores, baseline_scores[m])
        print(
            f"  {m:25}  n={result.n:>3}  z={result.z_score:+.3f}  "
            f"p={result.p_value:.4g}"
        )

    print("\nFriedman test across all solvers:")
    all_columns = {**{candidate_name: candidate_scores}, **baseline_scores}
    fr = friedman_test(all_columns)
    print(f"  chi2={fr.chi2:.3f}  df={fr.df}  p={fr.p_value:.4g}")
    for name, rank in sorted(fr.average_ranks.items(), key=lambda kv: kv[1]):
        print(f"    {name:25}  avg-rank={rank:.3f}")

    print("\nPerformance profile (Dolan-Moré, ρ at τ=1.0, 1.1, 1.5, 2.0):")
    profile = performance_profile(all_columns, tau_max=2.0, tau_steps=200)
    interesting = [1.0, 1.1, 1.5, 2.0]
    for name, points in profile.items():
        snapshot = []
        for tau_target in interesting:
            closest = min(points, key=lambda p: abs(p[0] - tau_target))
            snapshot.append(f"τ={closest[0]:.2f}:{closest[1]:.2f}")
        print(f"  {name:25} {' '.join(snapshot)}")
    return 0


def _parse_kv_pairs(items: Sequence[str]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for item in items:
        if "=" not in item:
            raise SystemExit(f"--solver-param expects KEY=VALUE, got {item!r}")
        key, value = item.split("=", 1)
        out[key.strip()] = _coerce(value.strip())
    return out


def _coerce(value: str) -> Any:
    lowered = value.lower()
    if lowered in {"true", "false"}:
        return lowered == "true"
    if lowered in {"none", "null"}:
        return None
    try:
        if "." in value or "e" in lowered:
            return float(value)
        return int(value)
    except ValueError:
        return value


def _inf_if_none(value: Any) -> float:
    if value is None:
        return float("inf")
    try:
        return float(value)
    except (TypeError, ValueError):
        return float("inf")


if __name__ == "__main__":
    raise SystemExit(main())
