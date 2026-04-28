"""Example user-authored GA built on the GeneticSolver scaffold.

Demonstrates how a paper submitter would override only the operators
they care about (here: weight-biased initialisation and crossover that
prefers cheaper parents) while reusing the framework's evolutionary loop.
"""

from __future__ import annotations

import random
from typing import List, Set

from ccvc_bench import GeneticSolver, Problem


class WeightAwareGA(GeneticSolver):
    name = "weight-aware-ga"
    description = "Cheap-vertex-biased init + weight-aware uniform crossover."

    population_size = 40
    generations = 80
    crossover_rate = 0.9
    mutation_rate = 0.03
    tournament_k = 3
    elitism = 2

    def init_population(self, problem: Problem, rnd: random.Random) -> List[Set[int]]:
        weight_of = problem.weight_of
        if not weight_of:
            return []
        max_w = max(weight_of.values()) or 1.0
        ids = list(problem.vertex_ids)
        population: List[Set[int]] = []
        for _ in range(self.population_size):
            individual: Set[int] = set()
            for nid in ids:
                cheapness = 1.0 - (weight_of[nid] / max_w)
                if rnd.random() < 0.3 + 0.4 * cheapness:
                    individual.add(nid)
            population.append(self.repair(individual, problem, rnd))
        return population

    def crossover(
        self,
        parent_a: Set[int],
        parent_b: Set[int],
        problem: Problem,
        rnd: random.Random,
    ) -> Set[int]:
        weight_of = problem.weight_of
        wa = sum(weight_of[n] for n in parent_a)
        wb = sum(weight_of[n] for n in parent_b)
        keep_prob_a = 0.5
        if wa + wb > 0:
            keep_prob_a = wb / (wa + wb)
        child: Set[int] = set()
        for nid in problem.vertex_ids:
            in_a = nid in parent_a
            in_b = nid in parent_b
            if in_a and in_b:
                child.add(nid)
            elif in_a:
                if rnd.random() < keep_prob_a:
                    child.add(nid)
            elif in_b:
                if rnd.random() < (1.0 - keep_prob_a):
                    child.add(nid)
        return child
