import math
import statistics
from collections.abc import Sequence

from src.bay_calculator import BayCalculator
from src.bay_result import BayResult
from src.forecast_scenarios import SCENARIOS, Scenario, build_scenarios

from .schemas import (
    DAY_ORDER,
    MAX_SESSIONS_PER_DAY,
    Day,
    ForecastScenarioConfig,
    ProfileConfig,
)


def normalize_distribution(values: Sequence[float]) -> list[float]:
    total = sum(values)
    if total <= 0:
        raise ValueError("Distribution cannot be all zeros")
    return [v / total for v in values]


def resolve_profile_distributions(
    profile: ProfileConfig,
) -> tuple[str, dict[str, tuple[int, list[float]]], Sequence[str]]:
    """Returns (active_day, {day: (total_sessions, hourly_dist)}, day_order)."""
    editor = profile.hourly_editor
    if editor is None:
        if profile.total_sessions < 1:
            raise ValueError("Total sessions must be positive")
        dist = normalize_distribution(profile.hourly_dist or [])
        return "Mon", {"Mon": (profile.total_sessions, dist)}, ["Mon"]

    day_order: list[Day] = [day for day in DAY_ORDER if day in editor.days]
    resolved_days: dict[str, tuple[int, list[float]]] = {}
    for day in day_order:
        values = editor.days[day]
        hourly_dist = normalize_distribution(values)

        if editor.mode == "sessions":
            total_sessions = int(round(sum(values)))
            if total_sessions <= 0:
                raise ValueError(
                    f"Total sessions inferred from '{day}' must be positive"
                )
        else:
            total_sessions = profile.total_sessions
            if total_sessions < 1:
                raise ValueError("Total sessions must be positive")
        if total_sessions > MAX_SESSIONS_PER_DAY:
            raise ValueError(
                f"Total sessions for '{day}' cannot exceed {MAX_SESSIONS_PER_DAY}"
            )

        resolved_days[day] = (total_sessions, hourly_dist)

    return editor.active_day, resolved_days, day_order


def weekly_day_weights(
    day_inputs: dict[str, tuple[int, list[float]]],
) -> list[tuple[int, list[float], float]]:
    """Groups identical days so each distinct profile is simulated once.

    Returns (total_sessions, hourly_dist, weight) where weight is the share of
    the supplied days that use that profile (weights sum to 1).
    """
    counts: dict[tuple[int, tuple[float, ...]], int] = {}
    for total_sessions, hourly_dist in day_inputs.values():
        key = (total_sessions, tuple(hourly_dist))
        counts[key] = counts.get(key, 0) + 1
    day_count = len(day_inputs)
    return [
        (total_sessions, list(hourly_dist), count / day_count)
        for (total_sessions, hourly_dist), count in counts.items()
    ]


def make_calculator(profile: ProfileConfig) -> BayCalculator:
    return BayCalculator(curve_preset=profile.curve_preset, seed=profile.seed)


def resolve_forecast_scenarios(
    scenario_configs: dict[str, ForecastScenarioConfig] | None,
) -> dict[str, Scenario]:
    if scenario_configs is None:
        return SCENARIOS
    return build_scenarios(
        {
            scenario_id: config.model_dump()
            for scenario_id, config in scenario_configs.items()
        }
    )


def mean_ci95(values: Sequence[float]) -> tuple[float, float, float]:
    """Returns (mean, ci_low, ci_high) for a 95% confidence interval around the mean."""
    mean_val = statistics.mean(values)
    if len(values) < 2:
        return mean_val, mean_val, mean_val
    stdev = statistics.stdev(values)
    margin = 1.96 * stdev / math.sqrt(len(values))
    return mean_val, mean_val - margin, mean_val + margin


def aggregate_day_result(
    runs: list[BayResult], total_sessions: int, hourly_dist: list[float]
) -> dict:
    """Combines multiple Monte Carlo run results into per-hour median/mean/95% CI stats."""
    hourly_bays = list(zip(*[r.bays_per_hour for r in runs]))
    hourly_util = list(zip(*[r.util_by_hour for r in runs]))
    peak_bays_samples = [r.peak_bays for r in runs]

    results = []
    for hour in range(24):
        bays_values = hourly_bays[hour]
        util_values = hourly_util[hour]
        mean_bays, ci_low, ci_high = mean_ci95(bays_values)
        results.append(
            {
                "hour": hour,
                "sessions": int(hourly_dist[hour] * total_sessions),
                "utilisation": statistics.median(util_values),
                "bays_needed": statistics.median(bays_values),
                "bays_mean": mean_bays,
                "bays_ci_low": max(0.0, ci_low),
                "bays_ci_high": ci_high,
            }
        )

    median_bays_by_hour = [row["bays_needed"] for row in results]
    peak_hour = max(range(24), key=lambda h: median_bays_by_hour[h])
    peak_bays = math.ceil(statistics.median(peak_bays_samples))
    peak_mean, peak_ci_low, peak_ci_high = mean_ci95(peak_bays_samples)

    summary = (
        f"Peak demand (median) of {results[peak_hour]['bays_needed']:.1f} bays at "
        f"{peak_hour:02d}:00. Recommended provision: {peak_bays} bays "
        f"(95% CI around the mean: {max(0.0, peak_ci_low):.1f}-{peak_ci_high:.1f} bays, "
        f"n={len(runs)} runs)."
    )

    soc_samples = [s for r in runs for s in r.soc_samples]
    duration_samples = [d for r in runs for d in r.duration_samples]

    return {
        "results": results,
        "peak_bays": peak_bays,
        "peak_hour": peak_hour,
        "peak_bays_mean": peak_mean,
        "peak_bays_ci_low": max(0.0, peak_ci_low),
        "peak_bays_ci_high": peak_ci_high,
        "summary": summary,
        "total_sessions": total_sessions,
        "simulation_runs": len(runs),
        "soc_samples": soc_samples,
        "duration_samples": duration_samples,
    }
