import math
import statistics

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from src.apiModel import apiModel
from src.BayCalculator import BayCalculator
from src.BayResult import BayResult
from src.DayProfile import DayProfile
from src.ForecastScenarios import (
    SCENARIOS,
    SimModel,
    _year_curve_overrides,
    _year_profile,
    build_scenarios,
    run_all_scenarios,
    run_investment_scenarios,
    weekly_recommendation,
)
from src.InvestmentCalculator import InvestmentCalculator
from src.PowerCalculator import PowerCalculator
from src.PowerResult import ChargerConfig, ChargerSimulationResult, PeakPowerNeeds
import uvicorn

MAX_SIMULATION_RUNS = 1000
MAX_INVESTMENT_SCENARIOS = 25

app = FastAPI(title="EV Charging Bay Calculator", version="1.0.0")

# Serve static files (HTML, CSS, JS)
app.mount("/static", StaticFiles(directory="static"), name="static")


class HourlyEditorConfig(BaseModel):
    mode: str
    linked: bool = True
    active_day: str = "Mon"
    days: dict[str, list[float]]


class ProfileConfig(BaseModel):
    total_sessions: int
    hourly_dist: list[float] | None = None
    hourly_editor: HourlyEditorConfig | None = None
    charge_curve_id: str = "dc_fast"
    curve_preset: dict[str, float] | None = None
    simulation_runs: int = 1


class ChargerConfigInput(BaseModel):
    num_chargers: int
    max_kw_per_charger: float
    bays_per_charger: int


class CalculationRequest(BaseModel):
    profile: ProfileConfig
    charger_config: ChargerConfigInput | None = None


class PowerSimulationRequest(BaseModel):
    profile: ProfileConfig
    charger_config: ChargerConfigInput


class InvestmentConfig(BaseModel):
    cost_per_bay: float
    gross_margin_per_kwh: float
    discount_rate_pct: float = 8.0
    opex_per_bay: float = 0.0
    horizon_years: int = 10
    bay_min: int | None = None
    bay_max: int | None = None
    bay_step: int = 1


class ForecastScenarioConfig(BaseModel):
    growth_phase_one_years: int
    growth_phase_one_rate_pct: float
    growth_phase_two_rate_pct: float
    charging_speed_uplift_pct: float
    dwell_time_variance: str
    clustering_factor: float


class InvestmentRequest(BaseModel):
    profile: ProfileConfig
    investment: InvestmentConfig
    scenario_configs: dict[str, ForecastScenarioConfig] | None = None


class ForecastRequest(BaseModel):
    profile: ProfileConfig
    bay_count: int
    simulation_runs: int = 10
    charger_config: ChargerConfigInput | None = None
    scenario_configs: dict[str, ForecastScenarioConfig] | None = None


class BayResultResponse(BaseModel):
    hour: int
    sessions: int
    total_time: float
    throughput: float
    bays_needed: int


# Global model instance
model = apiModel()


EDITOR_DAYS = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}
CHARGE_CURVES = {"dc_fast"}


def _validate_hour_values(values: list[float]) -> None:
    if len(values) != 24:
        raise HTTPException(
            status_code=400, detail="Hourly distribution must have 24 values"
        )
    if any((not isinstance(v, (int, float))) or v < 0 for v in values):
        raise HTTPException(
            status_code=400,
            detail="Hourly distribution values must be non-negative numbers",
        )


def _normalize(values: list[float]) -> list[float]:
    total = sum(values)
    if total <= 0:
        raise HTTPException(status_code=400, detail="Distribution cannot be all zeros")
    return [v / total for v in values]


def _resolve_profile_distribution(profile: ProfileConfig) -> tuple[int, list[float]]:
    total_sessions = profile.total_sessions

    if profile.hourly_editor is not None:
        editor = profile.hourly_editor
        if editor.active_day not in EDITOR_DAYS:
            raise HTTPException(
                status_code=400, detail="Invalid active_day in hourly editor"
            )
        if editor.active_day not in editor.days:
            raise HTTPException(
                status_code=400,
                detail=f"Missing day values for active_day '{editor.active_day}'",
            )

        for day, values in editor.days.items():
            if day not in EDITOR_DAYS:
                raise HTTPException(
                    status_code=400, detail=f"Invalid day key '{day}' in hourly editor"
                )
            _validate_hour_values(values)

        selected = editor.days[editor.active_day]
        hourly_dist = _normalize(selected)

        mode = editor.mode.lower()
        if mode not in {"sessions", "proportion"}:
            raise HTTPException(
                status_code=400,
                detail="hourly_editor.mode must be either 'sessions' or 'proportion'",
            )

        if mode == "sessions":
            inferred_total = int(round(sum(selected)))
            if inferred_total <= 0:
                raise HTTPException(
                    status_code=400,
                    detail="Total sessions inferred from hourly editor must be positive",
                )
            total_sessions = inferred_total

        if total_sessions < 1:
            raise HTTPException(
                status_code=400, detail="Total sessions must be positive"
            )

        return total_sessions, hourly_dist

    if profile.hourly_dist is None:
        raise HTTPException(
            status_code=400,
            detail="Provide either profile.hourly_dist or profile.hourly_editor",
        )

    _validate_hour_values(profile.hourly_dist)
    hourly_dist = _normalize(profile.hourly_dist)
    if total_sessions < 1:
        raise HTTPException(status_code=400, detail="Total sessions must be positive")

    return total_sessions, hourly_dist


def _resolve_profile_distributions(
    profile: ProfileConfig,
) -> tuple[str, dict[str, tuple[int, list[float]]], list[str]]:
    if profile.hourly_editor is not None:
        editor = profile.hourly_editor
        active_day = editor.active_day

        if active_day not in EDITOR_DAYS:
            raise HTTPException(
                status_code=400, detail="Invalid active_day in hourly editor"
            )
        if active_day not in editor.days:
            raise HTTPException(
                status_code=400,
                detail=f"Missing day values for active_day '{active_day}'",
            )

        mode = editor.mode.lower()
        if mode not in {"sessions", "proportion"}:
            raise HTTPException(
                status_code=400,
                detail="hourly_editor.mode must be either 'sessions' or 'proportion'",
            )

        resolved_days: dict[str, tuple[int, list[float]]] = {}
        day_order = [
            day
            for day in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            if day in editor.days
        ]

        for day, values in editor.days.items():
            if day not in EDITOR_DAYS:
                raise HTTPException(
                    status_code=400, detail=f"Invalid day key '{day}' in hourly editor"
                )

            _validate_hour_values(values)
            hourly_dist = _normalize(values)

            if mode == "sessions":
                total_sessions = int(round(sum(values)))
                if total_sessions <= 0:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Total sessions inferred from '{day}' must be positive",
                    )
            else:
                total_sessions = profile.total_sessions
                if total_sessions < 1:
                    raise HTTPException(
                        status_code=400, detail="Total sessions must be positive"
                    )

            resolved_days[day] = (total_sessions, hourly_dist)

        return active_day, resolved_days, day_order

    total_sessions, hourly_dist = _resolve_profile_distribution(profile)
    return "Mon", {"Mon": (total_sessions, hourly_dist)}, ["Mon"]


def _resolve_charge_curve_config(
    profile: ProfileConfig,
) -> str:
    curve_id = (profile.charge_curve_id or "dc_fast").strip().lower()
    if curve_id not in CHARGE_CURVES:
        raise HTTPException(
            status_code=400,
            detail="Only 'dc_fast' is supported in the DC-only model",
        )
    return curve_id


def _resolve_curve_preset(profile: ProfileConfig) -> dict[str, float] | None:
    if profile.curve_preset is None:
        return None
    try:
        return {key: float(value) for key, value in profile.curve_preset.items()}
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=400, detail="Curve preset values must be numbers"
        )


def _resolve_simulation_runs(profile: ProfileConfig) -> int:
    runs = int(round(profile.simulation_runs))
    return max(1, min(MAX_SIMULATION_RUNS, runs))


def _resolve_forecast_scenarios(
    scenario_configs: dict[str, ForecastScenarioConfig] | None,
):
    if scenario_configs is None:
        return SCENARIOS
    return build_scenarios(
        {
            scenario_id: config.model_dump()
            for scenario_id, config in scenario_configs.items()
        }
    )


def _mean_ci95(values: list[float]) -> tuple[float, float, float]:
    """Returns (mean, ci_low, ci_high) for a 95% confidence interval around the mean."""
    mean_val = statistics.mean(values)
    if len(values) < 2:
        return mean_val, mean_val, mean_val
    stdev = statistics.stdev(values)
    margin = 1.96 * stdev / math.sqrt(len(values))
    return mean_val, mean_val - margin, mean_val + margin


def _aggregate_day_result(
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
        mean_bays, ci_low, ci_high = _mean_ci95(bays_values)
        results.append({
            "hour": hour,
            "sessions": int(hourly_dist[hour] * total_sessions),
            "utilisation": statistics.median(util_values),
            "bays_needed": statistics.median(bays_values),
            "bays_mean": mean_bays,
            "bays_ci_low": max(0.0, ci_low),
            "bays_ci_high": ci_high,
        })

    median_bays_by_hour = [row["bays_needed"] for row in results]
    peak_hour = max(range(24), key=lambda h: median_bays_by_hour[h])
    peak_bays = math.ceil(statistics.median(peak_bays_samples))
    peak_mean, peak_ci_low, peak_ci_high = _mean_ci95(peak_bays_samples)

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


@app.get("/")
async def serve_root():
    """Serve the main HTML page"""
    return FileResponse(
        "static/index.html",
        headers={"Cache-Control": "no-store, max-age=0"},
    )


# not used in app
@app.post("/api/calculate")
async def calculate(request: CalculationRequest):
    """Calculate required bays based on profile and calculator settings"""
    try:
        active_day, day_inputs, day_order = _resolve_profile_distributions(
            request.profile
        )
        charge_curve_id = _resolve_charge_curve_config(request.profile)
        curve_preset = _resolve_curve_preset(request.profile)
        simulation_runs = _resolve_simulation_runs(request.profile)

        day_results = {}
        overall_peak_bays = -1
        peak_day = active_day

        for day in day_order:
            total_sessions, hourly_dist = day_inputs[day]

            model.set_profile(total_sessions, hourly_dist)
            model.profile.set_total_sessions(total_sessions)
            model.set_calculator(charge_curve_id, curve_preset)

            runs = [model.run() for _ in range(simulation_runs)]
            payload = _aggregate_day_result(runs, total_sessions, hourly_dist)
            payload["charge_curve_id"] = charge_curve_id
            day_results[day] = payload

            if payload["peak_bays"] > overall_peak_bays:
                overall_peak_bays = payload["peak_bays"]
                peak_day = day

        selected_result = day_results[active_day]

        peak_bays_eval = max(
            1,
            overall_peak_bays
            if overall_peak_bays > 0
            else selected_result["peak_bays"],
        )
        model.set_calculator(charge_curve_id, curve_preset)
        peak_power_needs = model.get_peak_power_needs(
            concurrent_bays=peak_bays_eval
        ).to_dict()

        charger_simulation_data = None
        if request.charger_config is not None:
            c_cfg = ChargerConfig(
                num_chargers=request.charger_config.num_chargers,
                max_kw_per_charger=request.charger_config.max_kw_per_charger,
                bays_per_charger=request.charger_config.bays_per_charger,
            )
            sim_res = model.run_power_simulation(c_cfg, simulation_runs=simulation_runs)
            charger_simulation_data = sim_res.to_dict()

        response_data = {
            "results": selected_result["results"],
            "peak_bays": selected_result["peak_bays"],
            "peak_hour": selected_result["peak_hour"],
            "summary": selected_result["summary"],
            "active_day": active_day,
            "day_order": day_order,
            "day_results": day_results,
            "overall_peak_bays": overall_peak_bays,
            "peak_day": peak_day,
            "charge_curve_id": charge_curve_id,
            "simulation_runs": simulation_runs,
            "peak_power_needs": peak_power_needs,
            "charger_simulation": charger_simulation_data,
        }

        return response_data

    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Calculation failed: {str(e)}")


@app.post("/api/power-simulation")
async def power_simulation(request: PowerSimulationRequest):
    """Simulate charger configuration with dynamic load balancing and dwell time impact"""
    try:
        active_day, day_inputs, _ = _resolve_profile_distributions(request.profile)
        charge_curve_id = _resolve_charge_curve_config(request.profile)
        curve_preset = _resolve_curve_preset(request.profile)
        simulation_runs = _resolve_simulation_runs(request.profile)
        total_sessions, hourly_dist = day_inputs[active_day]

        model.set_profile(total_sessions, hourly_dist)
        model.set_calculator(charge_curve_id, curve_preset)

        charger_config = ChargerConfig(
            num_chargers=request.charger_config.num_chargers,
            max_kw_per_charger=request.charger_config.max_kw_per_charger,
            bays_per_charger=request.charger_config.bays_per_charger,
        )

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

    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Power simulation failed: {str(e)}"
        )


# not used in app
@app.post("/api/investment")
async def investment_analysis(request: InvestmentRequest):
    """Estimate IRR, discounted payback and lost sessions for a range of bay counts"""
    try:
        active_day, day_inputs, _ = _resolve_profile_distributions(request.profile)
        simulation_runs = _resolve_simulation_runs(request.profile)
        curve_preset = _resolve_curve_preset(request.profile)
        total_sessions, hourly_dist = day_inputs[active_day]

        inv = request.investment
        scenarios = _resolve_forecast_scenarios(request.scenario_configs)
        calculator = InvestmentCalculator(
            cost_per_bay=inv.cost_per_bay,
            gross_margin_per_kwh=inv.gross_margin_per_kwh,
            discount_rate_pct=inv.discount_rate_pct,
            opex_per_bay=inv.opex_per_bay,
            horizon_years=inv.horizon_years,
            curve_preset=curve_preset,
        )

        profile = DayProfile(hourly_dist, total_sessions)

        if inv.bay_min is not None or inv.bay_max is not None:
            if inv.bay_min is None or inv.bay_max is None:
                raise HTTPException(
                    status_code=400, detail="Provide both bay_min and bay_max"
                )
            bay_min, bay_max = inv.bay_min, inv.bay_max
        else:
            peak_estimate = calculator.estimate_peak_bays(profile)
            bay_min, bay_max = max(1, peak_estimate - 2), peak_estimate + 3

        if (
            bay_min < 1
            or bay_max < bay_min
            or inv.bay_step < 1
            or (bay_max - bay_min) // inv.bay_step >= MAX_INVESTMENT_SCENARIOS
        ):
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Bay range must satisfy 1 <= bay_min <= bay_max with at most "
                    f"{MAX_INVESTMENT_SCENARIOS} scenarios"
                ),
            )

        forecast_simulation_runs = max(3, simulation_runs)
        scenario_groups = run_investment_scenarios(
            SimModel(
                base_profile=profile,
                calculator=BayCalculator(curve_preset=curve_preset),
                bay_count=bay_min,
                simulation_runs=forecast_simulation_runs,
            ),
            calculator,
            list(range(bay_min, bay_max + 1, inv.bay_step)),
            scenarios,
        )

        return {
            "day": active_day,
            "total_sessions": total_sessions,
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

    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Investment analysis failed: {str(e)}"
        )


@app.post("/api/forecast-scenarios")
async def forecast_scenarios(request: ForecastRequest):
    """Run the current demand profile (as Year 1) through three 10-year EV
    adoption scenarios using the existing bay-sizing and queueing simulation."""
    try:
        active_day, day_inputs, _ = _resolve_profile_distributions(request.profile)
        curve_preset = _resolve_curve_preset(request.profile)
        total_sessions, hourly_dist = day_inputs[active_day]

        if request.bay_count < 1:
            raise HTTPException(status_code=400, detail="bay_count must be positive")

        simulation_runs = max(3, min(30, int(round(request.simulation_runs))))
        scenarios = _resolve_forecast_scenarios(request.scenario_configs)

        sim_model = SimModel(
            base_profile=DayProfile(hourly_dist, total_sessions),
            calculator=BayCalculator(curve_preset=curve_preset),
            bay_count=request.bay_count,
            simulation_runs=simulation_runs,
        )
        scenario_records = run_all_scenarios(sim_model, scenarios).to_dict(orient="records")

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
            year1_charger_config = ChargerConfig(
                num_chargers=request.charger_config.num_chargers,
                max_kw_per_charger=request.charger_config.max_kw_per_charger,
                bays_per_charger=request.charger_config.bays_per_charger,
            )
            year1_power = PowerCalculator.simulate_charger_config(
                sim_model.base_profile,
                year1_charger_config,
                simulation_runs=simulation_runs,
                calculator=sim_model.calculator,
            )

            base_scenario = scenarios["steady_mandate"]
            year10_profile = _year_profile(
                sim_model.base_profile, base_scenario, year=10
            )
            year10_curve = _year_curve_overrides(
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
                calculator=BayCalculator(curve_preset=year10_curve),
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

    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Forecast scenario run failed: {str(e)}"
        )


# not used in app
@app.get("/api/presets")
async def get_presets(total_sessions: int = 100):
    """Return available preset distributions from DayProfile class methods"""
    try:
        # Call the DayProfile class methods to get actual distributions
        flat_profile = DayProfile.flat(total_sessions)
        flat_profile.set_hourly_distribution_proportional()

        morning_profile = DayProfile.morning_peak(total_sessions)
        morning_profile.set_hourly_distribution_proportional()

        commuter_profile = DayProfile.commuter_double_peak(total_sessions)
        commuter_profile.set_hourly_distribution_proportional()

        office_sessions = [
            0,
            0,
            0,
            0,
            0,
            1,
            3,
            8,
            13,
            10,
            11,
            9,
            7,
            7,
            8,
            10,
            7,
            9,
            5,
            2,
            1,
            0,
            0,
            0,
        ]
        retail_sessions = [
            0,
            0,
            0,
            0,
            0,
            0,
            1,
            2,
            4,
            7,
            9,
            11,
            12,
            12,
            11,
            12,
            13,
            12,
            10,
            7,
            4,
            2,
            1,
            0,
        ]
        overnight_sessions = [
            10,
            9,
            8,
            7,
            6,
            4,
            3,
            2,
            2,
            3,
            4,
            5,
            5,
            5,
            5,
            5,
            5,
            6,
            7,
            8,
            9,
            10,
            11,
            11,
        ]

        return {
            "flat": flat_profile.hourly_distribution,
            "morning_peak": morning_profile.hourly_distribution,
            "commuter_double_peak": commuter_profile.hourly_distribution,
            "office": {
                "sessions": office_sessions,
                "proportion": _normalize(office_sessions),
            },
            "retail": {
                "sessions": retail_sessions,
                "proportion": _normalize(retail_sessions),
            },
            "overnight": {
                "sessions": overnight_sessions,
                "proportion": _normalize(overnight_sessions),
            },
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load presets: {str(e)}")


@app.get("/api/charge-curves")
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


# not used in app
@app.get("/api/example")
async def get_example():
    """Return example configuration for testing"""
    return {
        "profile": {
            "total_sessions": 100,
            "charge_curve_id": "dc_fast",
            "hourly_dist": [
                0.02,
                0.02,
                0.02,
                0.02,
                0.03,  # Hours 0-4 (night/early morning)
                0.05,
                0.06,
                0.07,
                0.08,
                0.08,  # Hours 5-9 (morning rush)
                0.08,
                0.08,
                0.07,
                0.06,
                0.05,  # Hours 10-14 (midday)
                0.06,
                0.07,
                0.08,
                0.08,
                0.07,  # Hours 15-19 (afternoon/evening)
                0.06,
                0.04,
                0.03,
                0.02,  # Hours 20-23 (night)
            ],
        },
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
