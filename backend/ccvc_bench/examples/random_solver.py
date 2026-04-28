"""Trivial baseline: pick a random feasible cover.

Useful as a smoke test and as a worst-case baseline. Picks vertices
greedily until every edge is covered, then trims redundant vertices,
and finally connects components by adding cheap bridge nodes.
"""

from __future__ import annotations

import random
from typing import Set

from ccvc_bench import BaseSolver, Problem, Solution, SolverContext
from ccvc_bench.solver import _connect_components, _is_connected


class RandomGreedySolver(BaseSolver):
    name = "random-greedy"
    description = "Random vertex order, greedy edge coverage, then connectivity repair."

    def solve(self, problem: Problem, context: SolverContext) -> Solution:
        rnd = random.Random(context.seed)
        adjacency = {k: set(v) for k, v in problem.adjacency.items()}
        weight_of = problem.weight_of
        cover: Set[int] = set()
        edges = list(problem.edges)
        rnd.shuffle(edges)
        for u, v in edges:
            if u in cover or v in cover:
                continue
            cover.add(u if rnd.random() < 0.5 else v)
        # Trim: drop vertices whose removal still leaves all incident edges covered.
        for node in sorted(cover, key=lambda nid: -weight_of[nid]):
            if all(
                neighbor in cover or any(
                    other in cover and other != node
                    for other in adjacency[neighbor]
                )
                for neighbor in adjacency[node]
            ):
                trial = cover - {node}
                if _covers_all(trial, problem.edges):
                    cover = trial
        if cover and not _is_connected(cover, adjacency):
            cover = _connect_components(cover, adjacency, weight_of, rnd)
        return Solution(cover=cover)


def _covers_all(cover: Set[int], edges) -> bool:
    return all(u in cover or v in cover for u, v in edges)
