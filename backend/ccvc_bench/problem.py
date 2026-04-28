"""CCVC problem and solution data classes for the benchmark framework.

A `Problem` is an immutable description of a single CCVC instance:
weighted vertices, undirected edges, and per-vertex capacity K.
A `Solution` is a candidate cover set with a `verify` method that
checks all CCVC feasibility conditions and returns a structured report.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, FrozenSet, Iterable, List, Mapping, Optional, Sequence, Set, Tuple

from app.algorithms import (
    create_graph,
    is_connected_cover,
    is_vertex_cover,
    check_capacity_feasibility,
)
from app.analysis_tools.datareader import read_graph_from_file


@dataclass(frozen=True)
class Vertex:
    id: int
    weight: float


@dataclass(frozen=True)
class Problem:
    """Read-only view of a CCVC instance handed to user solvers."""

    name: str
    vertices: Tuple[Vertex, ...]
    edges: Tuple[Tuple[int, int], ...]
    capacity_k: int
    source_path: Optional[str] = None
    instance_hash: str = ""

    @property
    def n(self) -> int:
        return len(self.vertices)

    @property
    def m(self) -> int:
        return len(self.edges)

    @property
    def vertex_ids(self) -> Tuple[int, ...]:
        return tuple(v.id for v in self.vertices)

    @property
    def weight_of(self) -> Dict[int, float]:
        return {v.id: v.weight for v in self.vertices}

    @property
    def adjacency(self) -> Dict[int, FrozenSet[int]]:
        adj: Dict[int, Set[int]] = {v.id: set() for v in self.vertices}
        for u, v in self.edges:
            adj[u].add(v)
            adj[v].add(u)
        return {k: frozenset(v) for k, v in adj.items()}

    @property
    def degree(self) -> Dict[int, int]:
        return {k: len(v) for k, v in self.adjacency.items()}

    @classmethod
    def from_file(cls, path: str | Path, capacity_k: int) -> "Problem":
        if capacity_k <= 0:
            raise ValueError("capacity_k must be a positive integer.")
        graph_dict = read_graph_from_file(Path(path))
        vertices = tuple(
            Vertex(id=int(v["id"]), weight=float(v["weight"]))
            for v in graph_dict["vertices"]
        )
        edges = tuple(
            (int(u), int(v)) if int(u) < int(v) else (int(v), int(u))
            for u, v in graph_dict["edges"]
        )
        return cls(
            name=graph_dict.get("name", Path(path).name),
            vertices=vertices,
            edges=edges,
            capacity_k=int(capacity_k),
            source_path=str(path),
            instance_hash=_hash_instance(vertices, edges, capacity_k),
        )

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "n": self.n,
            "m": self.m,
            "capacityK": self.capacity_k,
            "sourcePath": self.source_path,
            "instanceHash": self.instance_hash,
        }


@dataclass(frozen=True)
class Verification:
    is_cover: bool
    is_connected: bool
    capacity_feasible: bool
    uncovered_count: int
    num_components: int
    cover_size: int
    total_weight: float

    @property
    def feasible(self) -> bool:
        return self.is_cover and self.is_connected and self.capacity_feasible

    def to_dict(self) -> Dict[str, Any]:
        return {
            "isCover": self.is_cover,
            "isConnected": self.is_connected,
            "capacityFeasible": self.capacity_feasible,
            "feasible": self.feasible,
            "uncoveredCount": self.uncovered_count,
            "numComponents": self.num_components,
            "coverSize": self.cover_size,
            "totalWeight": round(self.total_weight, 6),
        }


@dataclass
class Solution:
    """User-returned candidate cover set."""

    cover: Set[int] = field(default_factory=set)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.cover = {int(node_id) for node_id in self.cover}

    def total_weight(self, problem: Problem) -> float:
        weight_of = problem.weight_of
        return float(sum(weight_of[node_id] for node_id in self.cover if node_id in weight_of))

    def verify(self, problem: Problem) -> Verification:
        graph = create_graph(
            [{"id": v.id, "weight": v.weight} for v in problem.vertices],
            list(problem.edges),
            problem.capacity_k,
        )
        unknown = self.cover - set(graph.nodes.keys())
        cover_set = self.cover - unknown
        is_cover = is_vertex_cover(graph, cover_set)
        is_connected = is_connected_cover(graph, cover_set)
        capacity_ok = check_capacity_feasibility(graph, cover_set)
        uncovered = sum(
            1
            for edge in graph.edges.values()
            if edge.u not in cover_set and edge.v not in cover_set
        )
        components = _count_components(cover_set, problem.adjacency)
        weight_of = problem.weight_of
        weight = float(sum(weight_of[node_id] for node_id in cover_set))
        return Verification(
            is_cover=is_cover,
            is_connected=is_connected,
            capacity_feasible=capacity_ok,
            uncovered_count=uncovered,
            num_components=components,
            cover_size=len(cover_set),
            total_weight=weight,
        )

    def to_dict(self) -> Dict[str, Any]:
        return {
            "cover": sorted(self.cover),
            "metadata": dict(self.metadata),
        }


def _count_components(cover_set: Set[int], adjacency: Mapping[int, Iterable[int]]) -> int:
    if not cover_set:
        return 0
    seen: Set[int] = set()
    components = 0
    cover_list = list(cover_set)
    for start in cover_list:
        if start in seen:
            continue
        components += 1
        stack = [start]
        while stack:
            node = stack.pop()
            if node in seen:
                continue
            seen.add(node)
            for neighbor in adjacency.get(node, ()):
                if neighbor in cover_set and neighbor not in seen:
                    stack.append(neighbor)
    return components


def _hash_instance(
    vertices: Sequence[Vertex],
    edges: Sequence[Tuple[int, int]],
    capacity_k: int,
) -> str:
    payload = {
        "vertices": [(v.id, round(v.weight, 6)) for v in vertices],
        "edges": list(edges),
        "capacityK": int(capacity_k),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()[:16]
