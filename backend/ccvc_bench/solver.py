"""Solver abstractions for the CCVC benchmark framework.

Two levels are exposed:

* `BaseSolver` — single contract `solve(problem, seed, time_budget_s) -> Solution`.
  This is the canonical plug-in point for any metaheuristic (GA, SA, tabu, ACO,
  hybrids, exact, etc.). Most users only need this.

* `GeneticSolver` — opt-in subclass with hookable population/operator methods
  for users who want to author a GA by swapping individual operators while
  reusing a common evolutionary loop.
"""

from __future__ import annotations

import random
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from .problem import Problem, Solution


@dataclass
class SolverContext:
    """Per-run context the runner gives to a solver.

    Solvers may inspect `time_budget_s` to self-terminate, and write progress
    notes into `metadata` which the runner persists in the result record.
    """

    seed: int
    time_budget_s: Optional[float]
    started_at: float = field(default_factory=time.perf_counter)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def elapsed(self) -> float:
        return time.perf_counter() - self.started_at

    def remaining(self) -> Optional[float]:
        if self.time_budget_s is None:
            return None
        return max(0.0, self.time_budget_s - self.elapsed())

    def time_up(self) -> bool:
        remaining = self.remaining()
        return remaining is not None and remaining <= 0.0


class BaseSolver(ABC):
    """Abstract solver interface. Subclass and implement `solve`.

    Subclasses MUST set a unique `name`. They SHOULD honour `context.time_budget_s`
    when set, returning the best solution found so far rather than overrunning.
    """

    name: str = ""
    description: str = ""

    def __init__(self, **params: Any) -> None:
        self.params: Dict[str, Any] = dict(params)
        if not self.name:
            self.name = self.__class__.__name__

    @abstractmethod
    def solve(self, problem: Problem, context: SolverContext) -> Solution:
        ...

    def describe(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "class": f"{self.__class__.__module__}:{self.__class__.__qualname__}",
            "description": self.description,
            "params": dict(self.params),
        }


class GeneticSolver(BaseSolver):
    """Opt-in GA scaffold with override points for population/operators.

    Sub-classing this is purely optional. Users who want to write a custom GA
    by swapping operators get a working evolutionary loop for free; users with
    a non-GA approach should subclass `BaseSolver` directly instead.

    Default operators are intentionally simple (random init, tournament select,
    uniform crossover, bit-flip mutation, no local search). They produce a
    feasible-or-near-feasible cover thanks to a default `repair` step that
    extends the cover until it covers all edges.
    """

    population_size: int = 50
    generations: int = 100
    crossover_rate: float = 0.9
    mutation_rate: float = 0.02
    tournament_k: int = 3
    elitism: int = 2

    def __init__(self, **params: Any) -> None:
        super().__init__(**params)
        for key in (
            "population_size",
            "generations",
            "crossover_rate",
            "mutation_rate",
            "tournament_k",
            "elitism",
        ):
            if key in params:
                setattr(self, key, params[key])

    def solve(self, problem: Problem, context: SolverContext) -> Solution:
        rnd = random.Random(context.seed)
        population: List[Set[int]] = self.init_population(problem, rnd)
        if not population:
            return Solution(cover=set())
        fitnesses = [self.fitness(problem, ind) for ind in population]
        best_idx = self._best_index(fitnesses)
        best = (set(population[best_idx]), fitnesses[best_idx])

        for gen in range(self.generations):
            if context.time_up():
                break
            ranked = sorted(
                range(len(population)),
                key=lambda i: fitnesses[i],
                reverse=True,
            )
            new_pop: List[Set[int]] = [
                set(population[ranked[i]]) for i in range(min(self.elitism, len(ranked)))
            ]
            while len(new_pop) < self.population_size:
                parent_a = self.select(population, fitnesses, rnd)
                parent_b = self.select(population, fitnesses, rnd)
                if rnd.random() < self.crossover_rate:
                    child = self.crossover(parent_a, parent_b, problem, rnd)
                else:
                    child = set(parent_a)
                child = self.mutate(child, problem, rnd)
                child = self.local_search(child, problem, rnd, context)
                child = self.repair(child, problem, rnd)
                new_pop.append(child)
                if context.time_up():
                    break
            population = new_pop[: self.population_size]
            fitnesses = [self.fitness(problem, ind) for ind in population]
            top_idx = self._best_index(fitnesses)
            if fitnesses[top_idx] > best[1]:
                best = (set(population[top_idx]), fitnesses[top_idx])
            self.on_generation_end(gen, population, fitnesses, context)

        context.metadata.setdefault("generations_completed", gen + 1 if population else 0)
        context.metadata.setdefault("final_fitness", best[1])
        return Solution(cover=best[0], metadata={"finalFitness": best[1]})

    def init_population(self, problem: Problem, rnd: random.Random) -> List[Set[int]]:
        population: List[Set[int]] = []
        ids = list(problem.vertex_ids)
        for _ in range(self.population_size):
            pick_p = rnd.uniform(0.3, 0.7)
            individual = {nid for nid in ids if rnd.random() < pick_p}
            individual = self.repair(individual, problem, rnd)
            population.append(individual)
        return population

    def fitness(self, problem: Problem, individual: Set[int]) -> float:
        verification = Solution(cover=set(individual)).verify(problem)
        if not verification.feasible:
            penalty = (
                verification.uncovered_count * 1e6
                + max(0, verification.num_components - 1) * 1e5
                + (0 if verification.capacity_feasible else 1e7)
            )
            return -(verification.total_weight + penalty)
        return -verification.total_weight

    def select(
        self,
        population: Sequence[Set[int]],
        fitnesses: Sequence[float],
        rnd: random.Random,
    ) -> Set[int]:
        k = max(2, min(self.tournament_k, len(population)))
        idxs = rnd.sample(range(len(population)), k)
        winner = max(idxs, key=lambda i: fitnesses[i])
        return set(population[winner])

    def crossover(
        self,
        parent_a: Set[int],
        parent_b: Set[int],
        problem: Problem,
        rnd: random.Random,
    ) -> Set[int]:
        child: Set[int] = set()
        for nid in problem.vertex_ids:
            in_a = nid in parent_a
            in_b = nid in parent_b
            if in_a and in_b:
                child.add(nid)
            elif in_a or in_b:
                if rnd.random() < 0.5:
                    child.add(nid)
        return child

    def mutate(self, individual: Set[int], problem: Problem, rnd: random.Random) -> Set[int]:
        if self.mutation_rate <= 0.0:
            return individual
        flipped = set(individual)
        for nid in problem.vertex_ids:
            if rnd.random() < self.mutation_rate:
                if nid in flipped:
                    flipped.remove(nid)
                else:
                    flipped.add(nid)
        return flipped

    def local_search(
        self,
        individual: Set[int],
        problem: Problem,
        rnd: random.Random,
        context: SolverContext,
    ) -> Set[int]:
        return individual

    def repair(self, individual: Set[int], problem: Problem, rnd: random.Random) -> Set[int]:
        cover = set(individual)
        adjacency = problem.adjacency
        weight_of = problem.weight_of
        uncovered = [
            (u, v) for u, v in problem.edges if u not in cover and v not in cover
        ]
        rnd.shuffle(uncovered)
        for u, v in uncovered:
            if u in cover or v in cover:
                continue
            cover.add(u if weight_of[u] <= weight_of[v] else v)
        if cover and not _is_connected(cover, adjacency):
            cover = _connect_components(cover, adjacency, weight_of, rnd)
        return cover

    def on_generation_end(
        self,
        generation: int,
        population: Sequence[Set[int]],
        fitnesses: Sequence[float],
        context: SolverContext,
    ) -> None:
        return None

    @staticmethod
    def _best_index(fitnesses: Sequence[float]) -> int:
        return max(range(len(fitnesses)), key=lambda i: fitnesses[i])


def _is_connected(cover: Set[int], adjacency: Dict[int, Iterable[int]]) -> bool:
    if len(cover) <= 1:
        return True
    start = next(iter(cover))
    seen = {start}
    stack = [start]
    while stack:
        node = stack.pop()
        for neighbor in adjacency.get(node, ()):
            if neighbor in cover and neighbor not in seen:
                seen.add(neighbor)
                stack.append(neighbor)
    return seen == cover


def _connect_components(
    cover: Set[int],
    adjacency: Dict[int, Iterable[int]],
    weight_of: Dict[int, float],
    rnd: random.Random,
) -> Set[int]:
    """Greedily add cheap bridge vertices until the cover is connected."""

    components = _components_in_cover(cover, adjacency)
    while len(components) > 1:
        components.sort(key=len, reverse=True)
        anchor = components[0]
        target = components[1]
        path = _shortest_path(anchor, target, adjacency, weight_of)
        if not path:
            break
        cover.update(path)
        components = _components_in_cover(cover, adjacency)
    return cover


def _components_in_cover(
    cover: Set[int], adjacency: Dict[int, Iterable[int]]
) -> List[Set[int]]:
    seen: Set[int] = set()
    out: List[Set[int]] = []
    for node in cover:
        if node in seen:
            continue
        component: Set[int] = set()
        stack = [node]
        while stack:
            current = stack.pop()
            if current in component:
                continue
            component.add(current)
            seen.add(current)
            for neighbor in adjacency.get(current, ()):
                if neighbor in cover and neighbor not in component:
                    stack.append(neighbor)
        out.append(component)
    return out


def _shortest_path(
    src_set: Set[int],
    dst_set: Set[int],
    adjacency: Dict[int, Iterable[int]],
    weight_of: Dict[int, float],
) -> List[int]:
    """BFS from src_set toward any node in dst_set; return interior nodes (exclusive)."""

    from collections import deque

    parent: Dict[int, int] = {}
    visited: Set[int] = set(src_set)
    queue = deque(src_set)
    found: Optional[int] = None
    while queue:
        node = queue.popleft()
        if node in dst_set and node not in src_set:
            found = node
            break
        for neighbor in adjacency.get(node, ()):
            if neighbor in visited:
                continue
            if neighbor in dst_set:
                parent[neighbor] = node
                found = neighbor
                queue.clear()
                break
            visited.add(neighbor)
            parent[neighbor] = node
            queue.append(neighbor)
    if found is None:
        return []
    path: List[int] = []
    current = found
    while current not in src_set:
        path.append(current)
        if current not in parent:
            break
        current = parent[current]
    path.reverse()
    if path and path[-1] in dst_set:
        path = path[:-1]
    return path
