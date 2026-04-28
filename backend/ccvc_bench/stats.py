"""Statistical tests for metaheuristic comparison.

All tests are implemented in pure Python (no scipy dependency) to keep the
framework lightweight. Where a closed-form normal/chi-square approximation is
used, the module documents the assumption.

Tests provided:

* `wilcoxon_signed_rank` — paired test for "is solver A better than solver B
  on the same instances?"
* `friedman_test` — non-parametric ANOVA across K solvers on N instances.
* `performance_profile` — Dolan-Moré performance profile points
  (ratio τ → fraction of instances where the solver is within τ of the best).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Dict, List, Mapping, Sequence, Tuple


@dataclass(frozen=True)
class WilcoxonResult:
    n: int
    statistic: float
    z_score: float
    p_value: float
    method: str


def wilcoxon_signed_rank(
    a: Sequence[float],
    b: Sequence[float],
    *,
    zero_method: str = "wilcox",
) -> WilcoxonResult:
    """Two-sided Wilcoxon signed-rank test on paired samples a, b.

    `zero_method`:
      * "wilcox" (default) — drop pairs where a == b before ranking.
      * "pratt" — keep zeros and rank them as zeros (less commonly used).
    """

    if len(a) != len(b):
        raise ValueError("a and b must have the same length.")
    diffs = [float(ai) - float(bi) for ai, bi in zip(a, b)]
    if zero_method == "wilcox":
        diffs = [d for d in diffs if d != 0.0]
    elif zero_method != "pratt":
        raise ValueError("zero_method must be 'wilcox' or 'pratt'.")
    n = len(diffs)
    if n == 0:
        return WilcoxonResult(n=0, statistic=0.0, z_score=0.0, p_value=1.0, method="wilcoxon")
    abs_diffs = sorted(((abs(d), 1 if d > 0 else -1) for d in diffs), key=lambda x: x[0])
    ranks = _average_ranks([d for d, _ in abs_diffs])
    pos_sum = 0.0
    neg_sum = 0.0
    for (mag, sign), rank in zip(abs_diffs, ranks):
        if mag == 0.0 and zero_method == "pratt":
            continue
        if sign > 0:
            pos_sum += rank
        else:
            neg_sum += rank
    statistic = min(pos_sum, neg_sum)
    mean = n * (n + 1) / 4.0
    var = n * (n + 1) * (2 * n + 1) / 24.0
    tie_correction = _tie_correction([mag for mag, _ in abs_diffs])
    var -= tie_correction / 48.0
    if var <= 0.0:
        return WilcoxonResult(
            n=n, statistic=statistic, z_score=0.0, p_value=1.0, method="wilcoxon"
        )
    z = (statistic - mean) / math.sqrt(var)
    p = 2.0 * _normal_sf(abs(z))
    return WilcoxonResult(n=n, statistic=statistic, z_score=z, p_value=p, method="wilcoxon")


@dataclass(frozen=True)
class FriedmanResult:
    n: int
    k: int
    chi2: float
    df: int
    p_value: float
    average_ranks: Dict[str, float]


def friedman_test(per_solver_scores: Mapping[str, Sequence[float]]) -> FriedmanResult:
    """Friedman test (lower = better convention).

    Inputs: per_solver_scores[name] = scores across N matched instances.
    All sequences must have the same length.
    """

    names = list(per_solver_scores.keys())
    if len(names) < 2:
        raise ValueError("Friedman test needs at least 2 solvers.")
    columns = [list(per_solver_scores[name]) for name in names]
    n = len(columns[0])
    if any(len(col) != n for col in columns):
        raise ValueError("All solver score lists must have the same length.")
    if n < 1:
        raise ValueError("Need at least 1 instance.")
    k = len(names)
    rank_sums = {name: 0.0 for name in names}
    for i in range(n):
        row = [columns[j][i] for j in range(k)]
        ranks = _average_ranks(row)
        for j, name in enumerate(names):
            rank_sums[name] += ranks[j]
    average_ranks = {name: rank_sums[name] / n for name in names}
    chi2 = (12.0 / (n * k * (k + 1))) * sum(
        rank_sums[name] ** 2 for name in names
    ) - 3.0 * n * (k + 1)
    df = k - 1
    p_value = _chi2_sf(chi2, df)
    return FriedmanResult(
        n=n, k=k, chi2=chi2, df=df, p_value=p_value, average_ranks=average_ranks
    )


def performance_profile(
    per_solver_scores: Mapping[str, Sequence[float]],
    *,
    tau_max: float = 4.0,
    tau_steps: int = 200,
) -> Dict[str, List[Tuple[float, float]]]:
    """Dolan-Moré performance profile for "lower is better" scores.

    Returns, per solver, a list of (tau, fraction_of_instances_within_tau).
    Instances where the solver failed (score is +inf) are penalised with
    ratio = +inf and never enter ρ(τ).
    """

    names = list(per_solver_scores.keys())
    columns = [list(per_solver_scores[name]) for name in names]
    n = len(columns[0])
    ratios: Dict[str, List[float]] = {name: [] for name in names}
    for i in range(n):
        row = [columns[j][i] for j in range(len(names))]
        finite = [v for v in row if math.isfinite(v) and v > 0.0]
        if not finite:
            for name in names:
                ratios[name].append(float("inf"))
            continue
        best = min(finite)
        for name, value in zip(names, row):
            if not math.isfinite(value) or value <= 0.0:
                ratios[name].append(float("inf"))
            else:
                ratios[name].append(value / best)
    taus = [1.0 + (tau_max - 1.0) * t / tau_steps for t in range(tau_steps + 1)]
    profile: Dict[str, List[Tuple[float, float]]] = {}
    for name in names:
        rs = ratios[name]
        points: List[Tuple[float, float]] = []
        for tau in taus:
            covered = sum(1 for r in rs if r <= tau)
            points.append((tau, covered / max(1, n)))
        profile[name] = points
    return profile


def _average_ranks(values: Sequence[float]) -> List[float]:
    indexed = sorted(enumerate(values), key=lambda pair: pair[1])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(indexed):
        j = i
        while j + 1 < len(indexed) and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        avg_rank = (i + j) / 2.0 + 1.0
        for k in range(i, j + 1):
            ranks[indexed[k][0]] = avg_rank
        i = j + 1
    return ranks


def _tie_correction(values: Sequence[float]) -> float:
    if not values:
        return 0.0
    sorted_vals = sorted(values)
    correction = 0.0
    i = 0
    while i < len(sorted_vals):
        j = i
        while j + 1 < len(sorted_vals) and sorted_vals[j + 1] == sorted_vals[i]:
            j += 1
        run = j - i + 1
        if run > 1:
            correction += run ** 3 - run
        i = j + 1
    return correction


def _normal_sf(x: float) -> float:
    return 0.5 * math.erfc(x / math.sqrt(2.0))


def _chi2_sf(x: float, df: int) -> float:
    if x <= 0.0:
        return 1.0
    if df <= 0:
        return 1.0
    return _regularised_upper_gamma(df / 2.0, x / 2.0)


def _regularised_upper_gamma(a: float, x: float) -> float:
    if x < a + 1.0:
        return 1.0 - _regularised_lower_gamma_series(a, x)
    return _regularised_upper_gamma_continued_fraction(a, x)


def _regularised_lower_gamma_series(a: float, x: float, max_iter: int = 200) -> float:
    if x == 0.0:
        return 0.0
    term = 1.0 / a
    total = term
    ai = a
    for _ in range(max_iter):
        ai += 1.0
        term *= x / ai
        total += term
        if abs(term) < abs(total) * 1e-12:
            break
    return total * math.exp(-x + a * math.log(x) - math.lgamma(a))


def _regularised_upper_gamma_continued_fraction(
    a: float, x: float, max_iter: int = 200
) -> float:
    if x == 0.0:
        return 1.0
    fpmin = 1e-300
    b = x + 1.0 - a
    c = 1.0 / fpmin
    d = 1.0 / b
    h = d
    for i in range(1, max_iter + 1):
        an = -i * (i - a)
        b += 2.0
        d = an * d + b
        if abs(d) < fpmin:
            d = fpmin
        c = b + an / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < 1e-12:
            break
    return math.exp(-x + a * math.log(x) - math.lgamma(a)) * h
