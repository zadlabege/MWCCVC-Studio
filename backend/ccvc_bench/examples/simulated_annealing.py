"""Example non-GA metaheuristic: Simulated Annealing.

Demonstrates that the framework supports any metaheuristic, not only GAs.
The user inherits BaseSolver directly — no genetic-loop scaffolding involved.
"""

from __future__ import annotations

import math
import random
from typing import Set

from ccvc_bench import BaseSolver, Problem, Solution, SolverContext
from ccvc_bench.solver import _connect_components, _is_connected


class SimulatedAnnealingSolver(BaseSolver):
    name = "sa"
    description = "Simulated annealing on cover-set bit flips with repair."

    def __init__(
        self,
        *,
        initial_temp: float = 1000.0,
        cooling: float = 0.995,
        iterations: int = 5000,
    ) -> None:
        super().__init__(initial_temp=initial_temp, cooling=cooling, iterations=iterations)
        self.initial_temp = float(initial_temp)
        self.cooling = float(cooling)
        self.iterations = int(iterations)

    def solve(self, problem: Problem, context: SolverContext) -> Solution:
        rnd = random.Random(context.seed)
        adjacency = {k: set(v) for k, v in problem.adjacency.items()}
        weight_of = problem.weight_of
        ids = list(problem.vertex_ids)

        current = self._seed_solution(problem, rnd)
        current_cost = self._cost(current, problem, adjacency, weight_of)
        best = set(current)
        best_cost = current_cost
        temp = self.initial_temp

        for step in range(self.iterations):
            if context.time_up():
                break
            candidate = set(current)
            target = rnd.choice(ids)
            if target in candidate:
                candidate.remove(target)
            else:
                candidate.add(target)
            cost = self._cost(candidate, problem, adjacency, weight_of)
            if cost < current_cost or rnd.random() < math.exp(-(cost - current_cost) / max(temp, 1e-9)):
                current = candidate
                current_cost = cost
                if cost < best_cost:
                    best = set(candidate)
                    best_cost = cost
            temp *= self.cooling

        repaired = self._repair(best, adjacency, weight_of, rnd)
        return Solution(cover=repaired, metadata={"finalCost": best_cost})

    def _seed_solution(self, problem: Problem, rnd: random.Random) -> Set[int]:
        cover: Set[int] = set()
        edges = list(problem.edges)
        rnd.shuffle(edges)
        for u, v in edges:
            if u in cover or v in cover:
                continue
            cover.add(u if rnd.random() < 0.5 else v)
        return cover

    def _cost(self, cover: Set[int], problem: Problem, adjacency, weight_of) -> float:
        uncovered = sum(1 for u, v in problem.edges if u not in cover and v not in cover)
        components = _component_count(cover, adjacency)
        component_penalty = max(0, components - 1)
        weight = sum(weight_of[n] for n in cover) if cover else 0.0
        return weight + 1e6 * uncovered + 5e5 * component_penalty

    def _repair(self, cover: Set[int], adjacency, weight_of, rnd) -> Set[int]:
        if not cover and not adjacency:
            return cover
        if cover and not _is_connected(cover, adjacency):
            cover = _connect_components(cover, adjacency, weight_of, rnd)
        return cover


def _component_count(cover: Set[int], adjacency) -> int:
    if not cover:
        return 0
    seen: Set[int] = set()
    components = 0
    for node in cover:
        if node in seen:
            continue
        components += 1
        stack = [node]
        while stack:
            current = stack.pop()
            if current in seen:
                continue
            seen.add(current)
            for neighbor in adjacency.get(current, ()):
                if neighbor in cover and neighbor not in seen:
                    stack.append(neighbor)
    return components
