"""Read stored experiment JSONs and expose baseline records to the runner.

The framework treats the on-disk experiment archive
(`experiments/<run>/files/<idx>_<file>.txt.json`) as the source of truth for
baseline algorithm performance. Each archive entry contains, for one instance:

* The instance identity (`file`, `scale`, declared K)
* The selected `capacityK` (auto-optimised or fixed)
* Per-method results: `cover`, `verification`, time, etc.

`BaselineArchive` indexes such an archive and answers two questions for the
runner:

1. "What instances are in this archive, and what K was used for each?"
2. "How did baseline X perform on instance Y?"
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, Iterator, List, Mapping, Optional, Sequence


@dataclass(frozen=True)
class BaselineRecord:
    """One baseline algorithm's result on one instance."""

    method: str
    instance_file: str
    capacity_k: int
    cover: List[int]
    cover_size: Optional[int]
    total_weight: Optional[float]
    time_ms: Optional[float]
    is_cover: Optional[bool]
    is_connected: Optional[bool]
    capacity_feasible: Optional[bool]
    raw: Mapping[str, Any] = field(default_factory=dict)

    @property
    def feasible(self) -> bool:
        return bool(self.is_cover and self.is_connected and self.capacity_feasible)


@dataclass(frozen=True)
class InstanceRef:
    """Pointer to a single instance referenced by an archive."""

    file_name: str
    capacity_k: int
    n: Optional[int] = None
    m: Optional[int] = None
    scale_bucket: Optional[str] = None
    archive_path: Optional[str] = None


class BaselineArchive:
    """Iterable view over all per-instance JSONs under an archive directory."""

    def __init__(self, archive_dir: str | Path) -> None:
        self.archive_dir = Path(archive_dir)
        if not self.archive_dir.is_dir():
            raise FileNotFoundError(f"Archive directory not found: {self.archive_dir}")
        self._files_dir = self.archive_dir / "files"
        if not self._files_dir.is_dir():
            self._files_dir = self.archive_dir
        self._index: Dict[str, Path] = {}
        self._reindex()

    def _reindex(self) -> None:
        self._index.clear()
        for path in sorted(self._files_dir.glob("*.json")):
            instance_file = _instance_file_from_archive_name(path.name)
            if instance_file:
                self._index[instance_file] = path

    def instances(self) -> List[InstanceRef]:
        out: List[InstanceRef] = []
        for instance_file, path in self._index.items():
            payload = _safe_load_json(path)
            if not payload:
                continue
            graphs = _graphs_from_payload(payload)
            if not graphs:
                continue
            graph = graphs[0]
            stats = graph.get("stats") or {}
            out.append(
                InstanceRef(
                    file_name=instance_file,
                    capacity_k=int(graph.get("capacityK") or 0),
                    n=_safe_int(stats.get("n")),
                    m=_safe_int(stats.get("m")),
                    scale_bucket=graph.get("scaleBucket"),
                    archive_path=str(path),
                )
            )
        return out

    def __contains__(self, instance_file: str) -> bool:
        return instance_file in self._index

    def __iter__(self) -> Iterator[InstanceRef]:
        return iter(self.instances())

    def get_records(self, instance_file: str) -> List[BaselineRecord]:
        path = self._index.get(instance_file)
        if path is None:
            return []
        payload = _safe_load_json(path)
        if not payload:
            return []
        graphs = _graphs_from_payload(payload)
        if not graphs:
            return []
        graph = graphs[0]
        capacity_k = int(graph.get("capacityK") or 0)
        results = graph.get("results") or {}
        out: List[BaselineRecord] = []
        for method_name, method_payload in results.items():
            verification = method_payload.get("verification") or {}
            cover = list(method_payload.get("cover") or [])
            time_ms = method_payload.get("timeMs")
            if time_ms is None:
                time_ms = method_payload.get("time_ms")
            if time_ms is None:
                time_ms = method_payload.get("time")
            out.append(
                BaselineRecord(
                    method=str(method_name),
                    instance_file=instance_file,
                    capacity_k=capacity_k,
                    cover=cover,
                    cover_size=_safe_int(verification.get("coverSize")),
                    total_weight=_safe_float(verification.get("totalWeight")),
                    time_ms=_safe_float(time_ms),
                    is_cover=_safe_bool(verification.get("isCover")),
                    is_connected=_safe_bool(verification.get("isConnected")),
                    capacity_feasible=_safe_bool(verification.get("capacityFeasible")),
                    raw=method_payload,
                )
            )
        return out

    def methods(self) -> List[str]:
        seen: List[str] = []
        seen_set: set[str] = set()
        for instance_file in self._index:
            for record in self.get_records(instance_file):
                if record.method not in seen_set:
                    seen.append(record.method)
                    seen_set.add(record.method)
        return seen


def _instance_file_from_archive_name(archive_name: str) -> Optional[str]:
    if not archive_name.endswith(".json"):
        return None
    stem = archive_name[: -len(".json")]
    if "_" in stem and stem.split("_", 1)[0].isdigit():
        stem = stem.split("_", 1)[1]
    return stem if stem.endswith(".txt") else None


def _graphs_from_payload(payload: Mapping[str, Any]) -> Sequence[Mapping[str, Any]]:
    response = payload.get("response") or {}
    graph_analysis = response.get("graphAnalysis") or {}
    graphs = graph_analysis.get("graphs") or []
    return graphs if isinstance(graphs, list) else []


def _safe_load_json(path: Path) -> Optional[Mapping[str, Any]]:
    try:
        with path.open(encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else None
    except (OSError, json.JSONDecodeError):
        return None


def _safe_int(value: Any) -> Optional[int]:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _safe_float(value: Any) -> Optional[float]:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _safe_bool(value: Any) -> Optional[bool]:
    if value is None:
        return None
    return bool(value)
