"""Report serialisers for the CCVC benchmark framework.

Produces:
* JSON  — full structured dump of the BenchmarkReport.
* CSV   — one row per (instance, baseline) comparison + candidate-only summary.
* Markdown table — quick human-readable summary.
* LaTeX table   — paper-ready longtable with per-instance results.
"""

from __future__ import annotations

import csv
import io
import json
from pathlib import Path
from typing import Any, Dict, Iterable, List, Mapping, Sequence

from .runner import BenchmarkReport, ComparisonRow, RunResult


def write_json(report: BenchmarkReport, path: str | Path) -> None:
    payload = report.to_dict()
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with Path(path).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def write_runs_csv(report: BenchmarkReport, path: str | Path) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with Path(path).open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "solver",
                "instance",
                "seed",
                "capacityK",
                "feasible",
                "coverSize",
                "totalWeight",
                "timeMs",
                "error",
            ]
        )
        for run in report.runs:
            writer.writerow(
                [
                    run.solver,
                    run.instance_file,
                    run.seed,
                    run.capacity_k,
                    int(run.feasible),
                    run.cover_size,
                    f"{run.total_weight:.6f}" if run.total_weight != float("inf") else "",
                    f"{run.time_ms:.3f}",
                    (run.error or "").replace("\n", " ")[:300],
                ]
            )


def write_comparison_csv(report: BenchmarkReport, path: str | Path) -> None:
    methods = sorted({m for row in report.comparisons for m in row.baselines.keys()})
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with Path(path).open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        header = [
            "instance",
            "capacityK",
            "candidateBestWeight",
            "candidateMeanWeight",
            "candidateBestCoverSize",
            "candidateFeasibleRuns",
            "candidateTotalRuns",
        ]
        for method in methods:
            header.extend(
                [
                    f"{method}_weight",
                    f"{method}_coverSize",
                    f"{method}_relativeImprovement",
                ]
            )
        writer.writerow(header)
        for row in report.comparisons:
            line: List[Any] = [
                row.instance_file,
                row.capacity_k,
                _fmt(row.candidate_best_weight),
                _fmt(row.candidate_mean_weight),
                row.candidate_best_cover_size,
                row.candidate_feasible_runs,
                row.candidate_total_runs,
            ]
            for method in methods:
                bs = row.baselines.get(method, {})
                line.extend(
                    [
                        _fmt(bs.get("totalWeight")),
                        bs.get("coverSize"),
                        _fmt(bs.get("relativeImprovement"), digits=4),
                    ]
                )
            writer.writerow(line)


def render_markdown(report: BenchmarkReport) -> str:
    methods = sorted({m for row in report.comparisons for m in row.baselines.keys()})
    buf = io.StringIO()
    buf.write(f"# Benchmark report: {report.candidate_solver}\n\n")
    if report.archive_dir:
        buf.write(f"Archive: `{report.archive_dir}`\n\n")
    buf.write(
        f"Instances: **{len(report.instances)}** · "
        f"Runs: **{len(report.runs)}** · "
        f"Seeds: {report.config.get('seeds')}\n\n"
    )

    header = ["instance", "K", "candidateBest", "candidateMean"]
    for method in methods:
        header.append(method)
    buf.write("| " + " | ".join(header) + " |\n")
    buf.write("| " + " | ".join(["---"] * len(header)) + " |\n")
    for row in report.comparisons:
        cells = [
            row.instance_file,
            str(row.capacity_k),
            _fmt(row.candidate_best_weight),
            _fmt(row.candidate_mean_weight),
        ]
        for method in methods:
            bs = row.baselines.get(method, {})
            weight = bs.get("totalWeight")
            rel = bs.get("relativeImprovement")
            if weight is None:
                cells.append("—")
                continue
            marker = ""
            if rel is not None:
                if rel < 0:
                    marker = f" (✓ {abs(rel) * 100:.1f}%)"
                elif rel > 0:
                    marker = f" (✗ {rel * 100:.1f}%)"
            cells.append(f"{weight:.2f}{marker}")
        buf.write("| " + " | ".join(cells) + " |\n")
    return buf.getvalue()


def render_latex(report: BenchmarkReport) -> str:
    methods = sorted({m for row in report.comparisons for m in row.baselines.keys()})
    cols = "ll" + "r" * (2 + len(methods))
    buf = io.StringIO()
    buf.write("\\begin{longtable}{" + cols + "}\n")
    buf.write("\\toprule\n")
    headers = ["Instance", "K", "Cand.\\ best", "Cand.\\ mean"] + [_latex_escape(m) for m in methods]
    buf.write(" & ".join(headers) + " \\\\\n")
    buf.write("\\midrule\n")
    buf.write("\\endhead\n")
    for row in report.comparisons:
        cells = [
            _latex_escape(row.instance_file),
            str(row.capacity_k),
            _fmt(row.candidate_best_weight),
            _fmt(row.candidate_mean_weight),
        ]
        for method in methods:
            bs = row.baselines.get(method, {})
            weight = bs.get("totalWeight")
            cells.append("--" if weight is None else f"{weight:.2f}")
        buf.write(" & ".join(cells) + " \\\\\n")
    buf.write("\\bottomrule\n")
    buf.write("\\end{longtable}\n")
    return buf.getvalue()


def _fmt(value: Any, digits: int = 2) -> str:
    if value is None:
        return ""
    try:
        return f"{float(value):.{digits}f}"
    except (TypeError, ValueError):
        return str(value)


def _latex_escape(value: str) -> str:
    replacements = {
        "_": "\\_",
        "%": "\\%",
        "&": "\\&",
        "#": "\\#",
        "$": "\\$",
    }
    out = str(value)
    for src, dst in replacements.items():
        out = out.replace(src, dst)
    return out
