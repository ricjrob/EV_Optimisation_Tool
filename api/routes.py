import math
from typing import Any

from fastapi import APIRouter
from fastapi.responses import FileResponse

from src.api_model import ApiModel
from src.bay_calculator import BayCalculator
from src.day_profile import DayProfile
from src.forecast_scenarios import (
    SimModel,
    build_year_curve_overrides,
    build_year_profile,
    run_all_scenarios,
    run_investment_scenarios,
    weekly_recommendation,
)
from src.investment_calculator import InvestmentCalculator
from src.power_calculator import PowerCalculator
from src.power_result import ChargerConfig

from .paths import STATIC_DIR
from .schemas import (
    CalculationRequest,
    ChargerConfigInput,
    ForecastRequest,
    InvestmentRequest,
    PowerSimulationRequest,
)
from .services import (
    aggregate_day_result,
    make_calculator,
    normalize_distribution,
    resolve_forecast_scenarios,
    resolve_profile_distributions,
    weekly_day_weights,
)

router = APIRouter()

PRESET_SESSIONS = {
    "office": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
    "retail": [0, 0, 0, 0, 0, 0, 1, 2, 4, 7, 9, 11, 12, 12, 11, 12, 13, 12, 10, 7, 4, 2, 1, 0],
    "roadside": [2, 1, 1, 1, 1, 2, 4, 7, 8, 7, 6, 6, 7, 6, 6, 7, 8, 9, 8, 6, 5, 4, 3, 2],
    "overnight": [10, 9, 8, 7, 6, 4, 3, 2, 2, 3, 4, 5, 5, 5, 5, 5, 5, 6, 7, 8, 9, 10, 11, 11],
}  # fmt: skip

EXAMPLE_HOURLY_DIST = [
    0.02, 0.02, 0.02, 0.02, 0.03,  # Hours 0-4 (night/early morning)
    0.05, 0.06, 0.07, 0.08, 0.08,  # Hours 5-9 (morning rush)
    0.08, 0.08, 0.07, 0.06, 0.05,  # Hours 10-14 (midday)
    0.06, 0.07, 0.08, 0.08, 0.07,  # Hours 15-19 (afternoon/evening)
    0.06, 0.04, 0.03, 0.02,  # Hours 20-23 (night)
]  # fmt: skip


def _to_charger_config(config: ChargerConfigInput) -> ChargerConfig:
    return ChargerConfig(
        num_chargers=config.num_chargers,
        max_kw_per_charger=config.max_kw_per_charger,
        bays_per_charger=config.bays_per_charger,
    )


# Simulation endpoints are plain `def` so FastAPI runs them in its threadpool;
# the CPU-bound Monte Carlo work would otherwise block the event loop. Each
# request builds its own model/calculator, so no state is shared between calls.
@router.get("/")
async def serve_root():
    """Serve the main HTML page"""
    return FileResponse(
        STATIC_DIR / "index.html",
        headers={"Cache-Control": "no-store, max-age=0"},
    )


@router.post("/api/calculate")
def calculate(request: CalculationRequest):
    """Calculate required bays based on profile and calculator settings"""
    profile = request.profile
    active_day, day_inputs, day_order = resolve_profile_distributions(profile)
    simulation_runs = profile.simulation_runs

    model = ApiModel()
    model.set_calculator(profile.curve_preset, seed=profile.seed)

    day_results = {}
    overall_peak_bays = -1
    peak_day = active_day

    for day in day_order:
        total_sessions, hourly_dist = day_inputs[day]

        model.set_profile(total_sessions, hourly_dist)

        runs = [model.run() for _ in range(simulation_runs)]
        payload = aggregate_day_result(runs, total_sessions, hourly_dist)
        payload["charge_curve_id"] = profile.charge_curve_id
        day_results[day] = payload

        if payload["peak_bays"] > overall_peak_bays:
            overall_peak_bays = payload["peak_bays"]
            peak_day = day

    selected_result = day_results[active_day]

    peak_bays_eval = max(
        1,
        overall_peak_bays if overall_peak_bays > 0 else selected_result["peak_bays"],
    )
    peak_power_needs = model.get_peak_power_needs(
        concurrent_bays=peak_bays_eval
    ).to_dict()

    charger_simulation_data = None
    if request.charger_config is not None:
        # The day loop leaves the model on the last day; simulate the active
        # day so results match /api/power-simulation.
        model.set_profile(*day_inputs[active_day])
        sim_res = model.run_power_simulation(
            _to_charger_config(request.charger_config),
            simulation_runs=simulation_runs,
        )
        charger_simulation_data = sim_res.to_dict()

    return {
        "results": selected_result["results"],
        "peak_bays": selected_result["peak_bays"],
        "peak_hour": selected_result["peak_hour"],
        "summary": selected_result["summary"],
        "active_day": active_day,
        "day_order": day_order,
        "day_results": day_results,
        "overall_peak_bays": overall_peak_bays,
        "peak_day": peak_day,
        "charge_curve_id": profile.charge_curve_id,
        "simulation_runs": simulation_runs,
        "peak_power_needs": peak_power_needs,
        "charger_simulation": charger_simulation_data,
    }


@router.post("/api/power-simulation")
def power_simulation(request: PowerSimulationRequest):
    """Simulate charger configuration with dynamic load balancing and dwell time impact"""
    profile = request.profile
    active_day, day_inputs, _ = resolve_profile_distributions(profile)
    simulation_runs = profile.simulation_runs
    total_sessions, hourly_dist = day_inputs[active_day]

    model = ApiModel()
    model.set_profile(total_sessions, hourly_dist)
    model.set_calculator(profile.curve_preset, seed=profile.seed)

    charger_config = _to_charger_config(request.charger_config)
    sim_result = model.run_power_simulation(
        charger_config, simulation_runs=simulation_runs
    )
    peak_power_needs = model.get_peak_power_needs(
        concurrent_bays=charger_config.total_bays
    )

    return {
        "day": active_day,
        "total_sessions": total_sessions,
        "simulation_runs": simulation_runs,
        "peak_power_needs": peak_power_needs.to_dict(),
        "charger_simulation": sim_result.to_dict(),
    }


@router.post("/api/investment")
def investment_analysis(request: InvestmentRequest):
    """Estimate IRR, discounted payback and lost sessions for a range of bay counts"""
    profile_config = request.profile
    active_day, day_inputs, _ = resolve_profile_distributions(profile_config)
    simulation_runs = profile_config.simulation_runs
    inv = request.investment

    weighted_profiles = None
    if inv.whole_week:
        week = weekly_day_weights(day_inputs)
        weighted_profiles = [
            (DayProfile(dist, sessions), weight) for sessions, dist, weight in week
        ]
        # The busiest day drives the default bay range; sessions are the
        # weighted average day.
        total_sessions, hourly_dist, _ = max(week, key=lambda item: item[0])
        reported_day = "Week"
        reported_sessions: float = round(
            sum(sessions * weight for sessions, _, weight in week), 1
        )
    else:
        total_sessions, hourly_dist = day_inputs[active_day]
        reported_day = active_day
        reported_sessions = total_sessions

    scenarios = resolve_forecast_scenarios(request.scenario_configs)
    if request.scenario_ids is not None:
        scenarios = {
            scenario_id: scenarios[scenario_id]
            for scenario_id in dict.fromkeys(request.scenario_ids)
        }
    bay_calculator = make_calculator(profile_config)
    calculator = InvestmentCalculator(
        cost_per_bay=inv.cost_per_bay,
        gross_margin_per_kwh=inv.gross_margin_per_kwh,
        discount_rate_pct=inv.discount_rate_pct,
        opex_per_bay=inv.opex_per_bay,
        horizon_years=inv.horizon_years,
        curve_preset=profile_config.curve_preset,
        rng=bay_calculator.rng,
    )

    profile = DayProfile(hourly_dist, total_sessions)

    if inv.bay_min is not None and inv.bay_max is not None:
        bay_min, bay_max = inv.bay_min, inv.bay_max
    else:
        peak_estimate = calculator.estimate_peak_bays(profile)
        bay_min, bay_max = max(1, peak_estimate - 2), peak_estimate + 3

    forecast_simulation_runs = max(3, simulation_runs)
    scenario_groups = run_investment_scenarios(
        SimModel(
            base_profile=profile,
            calculator=bay_calculator,
            bay_count=bay_min,
            simulation_runs=forecast_simulation_runs,
        ),
        calculator,
        list(range(bay_min, bay_max + 1, inv.bay_step)),
        scenarios,
        weighted_profiles,
    )

    return {
        "day": reported_day,
        "total_sessions": reported_sessions,
        "simulation_runs": forecast_simulation_runs,
        "inputs": {
            "cost_per_bay": calculator.cost_per_bay,
            "gross_margin_per_kwh": calculator.gross_margin_per_kwh,
            "discount_rate_pct": inv.discount_rate_pct,
            "opex_per_bay": calculator.opex_per_bay,
            "horizon_years": calculator.horizon_years,
            "bay_min": bay_min,
            "bay_max": bay_max,
        },
        "scenario_groups": scenario_groups,
    }


@router.post("/api/forecast-scenarios")
def forecast_scenarios(request: ForecastRequest):
    """Run the current demand profile (as Year 1) through three 10-year EV
    adoption scenarios using the existing bay-sizing and queueing simulation."""
    active_day, day_inputs, _ = resolve_profile_distributions(request.profile)
    total_sessions, hourly_dist = day_inputs[active_day]

    simulation_runs = max(3, min(30, request.simulation_runs))
    scenarios = resolve_forecast_scenarios(request.scenario_configs)

    sim_model = SimModel(
        base_profile=DayProfile(hourly_dist, total_sessions),
        calculator=make_calculator(request.profile),
        bay_count=request.bay_count,
        simulation_runs=simulation_runs,
    )
    scenario_records = run_all_scenarios(sim_model, scenarios)

    steady_name = scenarios["steady_mandate"].name
    weekly = weekly_recommendation(
        sim_model.calculator,
        {
            day: DayProfile(dist, sessions)
            for day, (sessions, dist) in day_inputs.items()
        },
        request.bay_count,
        simulation_runs,
        precomputed={
            active_day: [
                r for r in scenario_records if r["scenario_name"] == steady_name
            ]
        },
        scenarios=scenarios,
    )

    peak_site_loads = None
    if request.charger_config is not None:
        year1_power = PowerCalculator.simulate_charger_config(
            sim_model.base_profile,
            _to_charger_config(request.charger_config),
            simulation_runs=simulation_runs,
            calculator=sim_model.calculator,
        )

        base_scenario = scenarios["steady_mandate"]
        year10_profile = build_year_profile(
            sim_model.base_profile, base_scenario, year=10
        )
        year10_curve = build_year_curve_overrides(
            sim_model.calculator, base_scenario, year=10
        )
        year10_charger_config = ChargerConfig(
            num_chargers=math.ceil(
                weekly["year10_bays"] / request.charger_config.bays_per_charger
            ),
            max_kw_per_charger=request.charger_config.max_kw_per_charger,
            bays_per_charger=request.charger_config.bays_per_charger,
        )
        year10_power = PowerCalculator.simulate_charger_config(
            year10_profile,
            year10_charger_config,
            simulation_runs=simulation_runs,
            calculator=BayCalculator(
                curve_preset=year10_curve, rng=sim_model.calculator.rng
            ),
        )
        peak_site_loads = {
            "year1_peak_kw": year1_power.peak_power_kw,
            "year10_peak_kw": year10_power.peak_power_kw,
            "additional_peak_kw": round(
                year10_power.peak_power_kw - year1_power.peak_power_kw, 1
            ),
        }

    return {
        "weekly_recommendation": weekly,
        "day": active_day,
        "base_total_sessions": total_sessions,
        "bay_count": request.bay_count,
        "simulation_runs": simulation_runs,
        "scenarios": scenario_records,
        "recommended_bays": weekly["year1_bays"],
        "peak_site_loads": peak_site_loads,
    }


@router.get("/api/presets")
async def get_presets(total_sessions: int = 100):
    """Return available preset distributions from DayProfile class methods"""
    distributions: dict[str, Any] = {}
    for name, factory in (
        ("flat", DayProfile.flat),
        ("morning_peak", DayProfile.morning_peak),
        ("commuter_double_peak", DayProfile.commuter_double_peak),
    ):
        preset = factory(total_sessions)
        preset.set_hourly_distribution_proportional()
        distributions[name] = preset.hourly_distribution

    for name, sessions in PRESET_SESSIONS.items():
        distributions[name] = {
            "sessions": sessions,
            "proportion": normalize_distribution(sessions),
        }
    return distributions


@router.get("/api/charge-curves")
async def get_charge_curves():
    """Return available DC charging model options for session duration modeling."""
    return {
        "curves": [
            {
                "id": "dc_fast",
                "label": "DC fast charging curve",
                "description": "DC-only stochastic charging model with non-linear SOC taper and battery-size-correlated peak power.",
            },
        ]
    }


@router.get("/api/example")
async def get_example():
    """Return example configuration for testing"""
    return {
        "profile": {
            "total_sessions": 100,
            "charge_curve_id": "dc_fast",
            "hourly_dist": EXAMPLE_HOURLY_DIST,
        },
    }
