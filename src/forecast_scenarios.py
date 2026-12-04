"""Ten-year demand forecast scenarios for EV charging bay sizing.

This module does not change the existing simulation logic in
`BayCalculator`, `DayProfile`, or `InvestmentCalculator`. Each year it derives
new arrival-rate and dwell-time parameter values from the scenario
assumptions and feeds them into those existing components unchanged.
"""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass

from .bay_calculator import BayCalculator
from .day_profile import DayProfile
from .investment_calculator import InvestmentCalculator

HORIZON_YEARS = 10

# Dwell-time variance level -> duration_jitter fed straight into BayCalculator's
# existing curve preset (higher = less predictable session length).
_DWELL_VARIANCE_JITTER = {
    "low": 0.06,
    "moderate": 0.12,
    "high": 0.22,
}


@dataclass(frozen=True)
class Scenario:
    """Ten-year demand-evolution assumptions for one forecast scenario."""

    name: str
    growth_schedule: tuple[
        tuple[int, float], ...
    ]  # (years_at_rate, annual peak-arrival growth rate)
    charging_speed_uplift: float  # annual fractional increase in vehicle charging speed
    dwell_time_variance: str  # "low" | "moderate" | "high"
    clustering_factor: float  # >1 concentrates arrivals more tightly on the peak hour
    soc_on_arrival_shift_pp: (
        float  # tracked metadata only; no lever exists in BayCalculator for this
    )
    service_level_target: float = 0.95
    charger_power_kw: float = 150.0
    bay_count: int = 10

    def growth_rate_for_year(self, year: int) -> float:
        """Annual peak-arrival growth rate applicable to the given year (1-10)."""
        remaining = year
        for years_at_rate, rate in self.growth_schedule:
            if remaining <= years_at_rate:
                return rate
            remaining -= years_at_rate
        return self.growth_schedule[-1][1]

    def compounded_growth_through_year(self, year: int) -> float:
        """Cumulative growth multiplier from year 0 to `year`, compounding each
        year at the rate applicable to it (correctly handles rate changes
        partway through the schedule, e.g. 7 years at one rate then 3 at another)."""
        multiplier = 1.0
        for y in range(1, year + 1):
            multiplier *= 1.0 + self.growth_rate_for_year(y)
        return multiplier


SCENARIOS: dict[str, Scenario] = {
    "government_policy_drift": Scenario(
        name="Government Policy Drift (downside)",
        growth_schedule=((10, 0.05),),
        charging_speed_uplift=1.0 / (1.0 - 0.015) - 1.0,
        dwell_time_variance="high",
        clustering_factor=1.0,
        soc_on_arrival_shift_pp=4.0,
    ),
    "steady_mandate": Scenario(
        name="Steady Mandate (base case)",
        growth_schedule=((7, 0.135), (3, 0.05)),
        charging_speed_uplift=1.0 / (1.0 - 0.05) - 1.0,
        dwell_time_variance="moderate",
        clustering_factor=1.15,
        soc_on_arrival_shift_pp=-2.0,
    ),
    "accelerated_adoption": Scenario(
        name="Accelerated Adoption (upside)",
        growth_schedule=((5, 0.19), (5, 0.11)),
        charging_speed_uplift=1.0 / (1.0 - 0.08) - 1.0,
        dwell_time_variance="low",
        clustering_factor=1.35,
        soc_on_arrival_shift_pp=-6.0,
    ),
}


def build_scenarios(
    scenario_configs: dict[str, dict[str, float | int | str]] | None = None,
) -> dict[str, Scenario]:
    """Apply validated UI overrides to the three default forecast scenarios."""
    if scenario_configs is None:
        return SCENARIOS

    if set(scenario_configs) != set(SCENARIOS):
        raise ValueError("Provide settings for all three forecast scenarios")

    scenarios: dict[str, Scenario] = {}
    for scenario_id, default in SCENARIOS.items():
        config = scenario_configs[scenario_id]
        first_phase_years = int(config["growth_phase_one_years"])
        first_phase_rate = float(config["growth_phase_one_rate_pct"]) / 100.0
        second_phase_rate = float(config["growth_phase_two_rate_pct"]) / 100.0
        charging_speed_uplift = float(config["charging_speed_uplift_pct"]) / 100.0
        dwell_variance = str(config["dwell_time_variance"]).lower()
        clustering_factor = float(config["clustering_factor"])

        if not 1 <= first_phase_years <= HORIZON_YEARS:
            raise ValueError("Growth phase one must last between 1 and 10 years")
        if first_phase_rate <= -1.0 or second_phase_rate <= -1.0:
            raise ValueError("Annual growth rates must be greater than -100%")
        if not 0.0 <= charging_speed_uplift <= 10.0:
            raise ValueError(
                "Annual charging-speed uplift must be between 0% and 1000%"
            )
        if dwell_variance not in _DWELL_VARIANCE_JITTER:
            raise ValueError("Dwell-time variance must be low, moderate, or high")
        if clustering_factor <= 0.0:
            raise ValueError("Arrival clustering factor must be positive")

        scenarios[scenario_id] = Scenario(
            name=default.name,
            growth_schedule=(
                (first_phase_years, first_phase_rate),
                (HORIZON_YEARS - first_phase_years, second_phase_rate),
            ),
            charging_speed_uplift=charging_speed_uplift,
            dwell_time_variance=dwell_variance,
            clustering_factor=clustering_factor,
            soc_on_arrival_shift_pp=default.soc_on_arrival_shift_pp,
            service_level_target=default.service_level_target,
            charger_power_kw=default.charger_power_kw,
            bay_count=default.bay_count,
        )
    return scenarios


@dataclass
class SimModel:
    """Wraps the existing simulation components for a single site/profile."""

    base_profile: DayProfile
    calculator: BayCalculator
    bay_count: int
    simulation_runs: int = 30


def _apply_clustering(
    hourly_distribution: list[float], clustering_factor: float
) -> list[float]:
    """Reshapes the hourly distribution fed into DayProfile to concentrate mass
    around the peak hour; does not touch DayProfile's own validation/logic."""
    if clustering_factor == 1.0:
        return list(hourly_distribution)
    reshaped = [p ** (1.0 / clustering_factor) for p in hourly_distribution]
    total = sum(reshaped)
    return [p / total for p in reshaped]


def _ramped_clustering_factor(clustering_factor: float, year: int) -> float:
    """Ramps from no distortion at Year 1 (matching today's baseline distribution)
    up to the scenario's full clustering_factor by Year 10."""
    if HORIZON_YEARS <= 1:
        return clustering_factor
    progress = (year - 1) / (HORIZON_YEARS - 1)
    return 1.0 + (clustering_factor - 1.0) * progress


def build_year_profile(
    base_profile: DayProfile, scenario: Scenario, year: int
) -> DayProfile:
    # Year 1 has zero elapsed growth years, so it matches today's baseline profile.
    compounded_growth = scenario.compounded_growth_through_year(year - 1)
    total_sessions = round(
        base_profile.get_total_sessions_per_day() * compounded_growth
    )
    effective_clustering_factor = _ramped_clustering_factor(
        scenario.clustering_factor, year
    )
    clustered_dist = _apply_clustering(
        base_profile.get_day_profile(), effective_clustering_factor
    )
    return DayProfile(clustered_dist, total_sessions)


def build_year_curve_overrides(
    base_calculator: BayCalculator, scenario: Scenario, year: int
) -> dict[str, float]:
    # Year 1 matches today's curve. Later years increase every absolute
    # vehicle-power parameter so charging duration falls through the charging physics.
    speed_multiplier = (1.0 + scenario.charging_speed_uplift) ** (year - 1)
    overrides = dict(base_calculator.curve_preset)
    for parameter in (
        "peak_kw_intercept",
        "peak_kw_slope",
        "peak_kw_std",
        "peak_kw_min",
        "peak_kw_max",
    ):
        overrides[parameter] = overrides[parameter] * speed_multiplier
    overrides["duration_jitter"] = _DWELL_VARIANCE_JITTER[scenario.dwell_time_variance]
    return overrides


def run_scenario(sim_model: SimModel, scenario_params: Scenario) -> list[dict]:
    """Runs the existing peak-hour queue/loss simulation for years 1-10 under a
    scenario. charger_power_kw and bay_count are held fixed for the horizon;
    arrival rate and vehicle charging speed evolve year over year.
    """
    results: list[dict] = []

    for year in range(1, HORIZON_YEARS + 1):
        year_profile = build_year_profile(sim_model.base_profile, scenario_params, year)
        curve_overrides = build_year_curve_overrides(
            sim_model.calculator, scenario_params, year
        )

        year_calculator = BayCalculator(
            buffer_mean_minutes=sim_model.calculator.buffer_mean_minutes,
            buffer_stddev_minutes=sim_model.calculator.buffer_stddev_minutes,
            curve_preset=curve_overrides,
            rng=sim_model.calculator.rng,
        )
        dwell_samples = [year_calculator.sample_session()[0] for _ in range(200)]
        mean_dwell_time = sum(dwell_samples) / len(dwell_samples)

        # Recommended provision: median peak bays from the existing bay-sizing
        # simulation (BayCalculator.calc_all_hours), independent of bay_count.
        bay_sizing_runs = [
            year_calculator.calc_all_hours(year_profile)
            for _ in range(sim_model.simulation_runs)
        ]
        required_bays = statistics.median(r.peak_bays for r in bay_sizing_runs)

        investment_calc = InvestmentCalculator(
            cost_per_bay=1.0,
            gross_margin_per_kwh=0.0,
            curve_preset=curve_overrides,
            rng=sim_model.calculator.rng,
        )
        loss_result = investment_calc.simulate_scenarios(
            year_profile, [sim_model.bay_count], sim_model.simulation_runs
        )[0]

        served = loss_result.served_sessions_per_day
        lost = loss_result.lost_sessions_per_day
        total = served + lost
        service_level = served / total if total > 0 else 1.0

        peak_hour = year_profile.get_peak_hour()
        peak_arrival_rate = (
            year_profile.get_day_profile()[peak_hour]
            * year_profile.get_total_sessions_per_day()
        )

        results.append(
            {
                "year": year,
                "scenario_name": scenario_params.name,
                "total_sessions": year_profile.get_total_sessions_per_day(),
                "peak_arrival_rate": peak_arrival_rate,
                "mean_dwell_time": mean_dwell_time,
                "required_bays": required_bays,
                "service_level": service_level,
                "queue_length": lost,
                "charger_power_kw": scenario_params.charger_power_kw,
                "bay_count": sim_model.bay_count,
            }
        )

    return results


def run_all_scenarios(
    sim_model: SimModel, scenarios: dict[str, Scenario] | None = None
) -> list[dict]:
    """Runs all three scenarios through the existing simulation and returns a
    combined list of per-year, per-scenario result records."""
    all_results: list[dict] = []
    for scenario in (scenarios or SCENARIOS).values():
        all_results.extend(run_scenario(sim_model, scenario))
    return all_results


def run_investment_scenarios(
    sim_model: SimModel,
    investment_calculator: InvestmentCalculator,
    bay_counts: list[int],
    scenarios: dict[str, Scenario] | None = None,
    weighted_profiles: list[tuple[DayProfile, float]] | None = None,
) -> list[dict]:
    """Evaluate each candidate bay count against every ten-year forecast.

    Capex is incurred upfront. Revenue and opex are then evaluated from the
    simulated operating results for each individual forecast year.

    `weighted_profiles` blends several day profiles (e.g. weekday and weekend)
    into one average day: lost and served sessions are weight-averaged and
    energy per session is averaged over served sessions. Weights should sum
    to 1. Defaults to the single `sim_model.base_profile`.
    """
    profiles = weighted_profiles or [(sim_model.base_profile, 1.0)]
    # Every scenario starts from the same random state, so a scenario's
    # results do not depend on which other scenarios are evaluated with it
    # (and scenarios are compared on common random numbers).
    rng = sim_model.calculator.rng
    start_state = rng.getstate()
    scenario_groups: list[dict] = []
    for scenario in (scenarios or SCENARIOS).values():
        rng.setstate(start_state)
        annual_operations: dict[int, list[tuple[float, float, float]]] = {
            bays: [] for bays in bay_counts
        }

        for year in range(1, HORIZON_YEARS + 1):
            year_curve = build_year_curve_overrides(
                sim_model.calculator, scenario, year
            )
            year_calculator = InvestmentCalculator(
                cost_per_bay=investment_calculator.cost_per_bay,
                gross_margin_per_kwh=investment_calculator.gross_margin_per_kwh,
                discount_rate_pct=investment_calculator.discount_rate * 100.0,
                opex_per_bay=investment_calculator.opex_per_bay,
                horizon_years=investment_calculator.horizon_years,
                curve_preset=year_curve,
                rng=sim_model.calculator.rng,
            )
            # bays -> [weighted lost, weighted served, weighted served energy]
            blended = {bays: [0.0, 0.0, 0.0] for bays in bay_counts}
            for profile, weight in profiles:
                year_profile = build_year_profile(profile, scenario, year)
                for result in year_calculator.simulate_scenarios(
                    year_profile, bay_counts, sim_model.simulation_runs
                ):
                    totals = blended[result.bays]
                    totals[0] += weight * result.lost_sessions_per_day
                    totals[1] += weight * result.served_sessions_per_day
                    totals[2] += (
                        weight
                        * result.served_sessions_per_day
                        * result.avg_energy_per_session_kwh
                    )
            for bays, (lost, served, served_energy) in blended.items():
                energy = served_energy / served if served > 0 else 0.0
                annual_operations[bays].append((lost, served, energy))

        scenario_groups.append(
            {
                "scenario_name": scenario.name,
                "scenarios": [
                    investment_calculator.evaluate_forecast_cashflows(
                        bays, annual_operations[bays]
                    ).to_dict()
                    for bays in bay_counts
                ],
            }
        )

    return scenario_groups


def recommended_bays(
    scenario_records: list[dict], scenarios: dict[str, Scenario] | None = None
) -> int:
    """The single "recommended bays" figure used consistently across the
    Bays Needed, Investment, and Power & Chargers modules: the Steady Mandate
    (base-case) scenario's Year 1 required bays, which now equals today's
    baseline bay-sizing recommendation since scenario effects ramp in from
    Year 1 rather than being applied immediately."""
    steady_mandate_name = (scenarios or SCENARIOS)["steady_mandate"].name
    year1 = next(
        record
        for record in scenario_records
        if record["scenario_name"] == steady_mandate_name and record["year"] == 1
    )
    return math.ceil(year1["required_bays"])


def weekly_recommendation(
    calculator: BayCalculator,
    day_profiles: dict[str, DayProfile],
    bay_count: int,
    simulation_runs: int,
    precomputed: dict[str, list[dict]] | None = None,
    scenarios: dict[str, Scenario] | None = None,
) -> dict:
    """Steady Mandate bays for the whole week: for each day, the rounded-up
    median required bays; the recommendation is the busiest day's value.
    Reports Year 1 (invest today) and Year 10 (steady-state growth) figures.
    `precomputed` maps day -> already-run Steady Mandate records to avoid reruns."""
    scenario = (scenarios or SCENARIOS)["steady_mandate"]
    per_day: dict[str, dict] = {}
    records_by_profile: dict[tuple[int, tuple[float, ...]], list[dict]] = {}
    for day, profile in day_profiles.items():
        profile_key = (
            profile.get_total_sessions_per_day(),
            tuple(profile.get_day_profile()),
        )
        records = (precomputed or {}).get(day)
        if records is None:
            records = records_by_profile.get(profile_key)
            if records is None:
                records = run_scenario(
                    SimModel(profile, calculator, bay_count, simulation_runs), scenario
                )
        records_by_profile[profile_key] = records
        per_day[day] = {
            "year1_bays": math.ceil(records[0]["required_bays"]),
            "year10_bays": math.ceil(records[-1]["required_bays"]),
        }
    return {
        "per_day": per_day,
        "year1_bays": max(d["year1_bays"] for d in per_day.values()),
        "year10_bays": max(d["year10_bays"] for d in per_day.values()),
        "horizon_years": HORIZON_YEARS,
    }


if __name__ == "__main__":
    base_profile = DayProfile.commuter_double_peak(total_sessions=80)
    base_calculator = BayCalculator()
    sim_model = SimModel(
        base_profile=base_profile, calculator=base_calculator, bay_count=10
    )

    forecast_records = run_all_scenarios(sim_model)
    for record in forecast_records:
        print(record)
