from typing import Annotated, Literal, get_args

from pydantic import BaseModel, Field, field_validator, model_validator

MAX_SIMULATION_RUNS = 1000
MAX_INVESTMENT_SCENARIOS = 25
MAX_SESSIONS_PER_DAY = 10_000
MAX_BAYS = 1000

Day = Literal["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
DAY_ORDER: tuple[Day, ...] = get_args(Day)

ScenarioId = Literal[
    "government_policy_drift", "steady_mandate", "accelerated_adoption"
]

HourlyValues = Annotated[
    list[Annotated[float, Field(ge=0)]], Field(min_length=24, max_length=24)
]


def _lowercase(value):
    return value.strip().lower() if isinstance(value, str) else value


class HourlyEditorConfig(BaseModel):
    mode: Literal["sessions", "proportion"]
    linked: bool = True
    active_day: Day = "Mon"
    days: dict[Day, HourlyValues]

    _lowercase_mode = field_validator("mode", mode="before")(_lowercase)

    @model_validator(mode="after")
    def _active_day_present(self):
        if self.active_day not in self.days:
            raise ValueError(f"Missing day values for active_day '{self.active_day}'")
        return self


class ProfileConfig(BaseModel):
    total_sessions: int = Field(ge=0, le=MAX_SESSIONS_PER_DAY)
    hourly_dist: HourlyValues | None = None
    hourly_editor: HourlyEditorConfig | None = None
    charge_curve_id: Literal["dc_fast"] = "dc_fast"
    curve_preset: dict[str, float] | None = None
    simulation_runs: int = Field(default=1, ge=1, le=MAX_SIMULATION_RUNS)
    # Optional RNG seed: the same inputs and seed give identical results.
    seed: int | None = None

    _lowercase_curve = field_validator("charge_curve_id", mode="before")(_lowercase)

    @model_validator(mode="after")
    def _has_distribution(self):
        if self.hourly_dist is None and self.hourly_editor is None:
            raise ValueError(
                "Provide either profile.hourly_dist or profile.hourly_editor"
            )
        return self


class ChargerConfigInput(BaseModel):
    num_chargers: int = Field(ge=1, le=MAX_BAYS)
    max_kw_per_charger: float = Field(gt=0)
    bays_per_charger: int = Field(ge=1, le=MAX_BAYS)


class CalculationRequest(BaseModel):
    profile: ProfileConfig
    charger_config: ChargerConfigInput | None = None


class PowerSimulationRequest(BaseModel):
    profile: ProfileConfig
    charger_config: ChargerConfigInput


class InvestmentConfig(BaseModel):
    cost_per_bay: float = Field(gt=0)
    gross_margin_per_kwh: float = Field(ge=0)
    discount_rate_pct: float = Field(default=8.0, ge=0, le=50)
    opex_per_bay: float = Field(default=0.0, ge=0)
    horizon_years: int = Field(default=10, ge=1, le=30)
    bay_min: int | None = Field(default=None, ge=1, le=MAX_BAYS)
    bay_max: int | None = Field(default=None, ge=1, le=MAX_BAYS)
    bay_step: int = Field(default=1, ge=1)
    # Blend every day in the profile (weighted by how often each distinct day
    # occurs) instead of analysing only the active day.
    whole_week: bool = False

    @model_validator(mode="after")
    def _bay_range(self):
        if (self.bay_min is None) != (self.bay_max is None):
            raise ValueError("Provide both bay_min and bay_max")
        if self.bay_min is not None and self.bay_max is not None:
            if self.bay_max < self.bay_min:
                raise ValueError("bay_max must be at least bay_min")
            scenario_count = (self.bay_max - self.bay_min) // self.bay_step
            if scenario_count >= MAX_INVESTMENT_SCENARIOS:
                raise ValueError(
                    f"Bay range must produce at most {MAX_INVESTMENT_SCENARIOS} scenarios"
                )
        return self


class ForecastScenarioConfig(BaseModel):
    growth_phase_one_years: int = Field(ge=1, le=10)
    growth_phase_one_rate_pct: float = Field(gt=-100)
    growth_phase_two_rate_pct: float = Field(gt=-100)
    charging_speed_uplift_pct: float = Field(ge=0, le=1000)
    dwell_time_variance: Literal["low", "moderate", "high"]
    clustering_factor: float = Field(gt=0)

    _lowercase_variance = field_validator("dwell_time_variance", mode="before")(
        _lowercase
    )


class InvestmentRequest(BaseModel):
    profile: ProfileConfig
    investment: InvestmentConfig
    scenario_configs: dict[str, ForecastScenarioConfig] | None = None
    # Optional subset of forecast scenarios to evaluate (default: all three).
    scenario_ids: list[ScenarioId] | None = Field(default=None, min_length=1)


class ForecastRequest(BaseModel):
    profile: ProfileConfig
    bay_count: int = Field(ge=1, le=MAX_BAYS)
    simulation_runs: int = Field(default=10, ge=1, le=MAX_SIMULATION_RUNS)
    charger_config: ChargerConfigInput | None = None
    scenario_configs: dict[str, ForecastScenarioConfig] | None = None
