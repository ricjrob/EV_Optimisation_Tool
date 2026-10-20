import unittest
from unittest.mock import patch

from src.BayCalculator import BayCalculator
from src.DayProfile import DayProfile
from src.ForecastScenarios import (
    SCENARIOS,
    _year_curve_overrides,
    build_scenarios,
    weekly_recommendation,
)


def _scenario_configs() -> dict[str, dict[str, float | int | str]]:
    return {
        "government_policy_drift": {
            "growth_phase_one_years": 10,
            "growth_phase_one_rate_pct": 5.0,
            "growth_phase_two_rate_pct": 5.0,
            "charging_speed_uplift_pct": 1.52,
            "dwell_time_variance": "high",
            "clustering_factor": 1.0,
        },
        "steady_mandate": {
            "growth_phase_one_years": 7,
            "growth_phase_one_rate_pct": 13.5,
            "growth_phase_two_rate_pct": 5.0,
            "charging_speed_uplift_pct": 5.26,
            "dwell_time_variance": "moderate",
            "clustering_factor": 1.15,
        },
        "accelerated_adoption": {
            "growth_phase_one_years": 5,
            "growth_phase_one_rate_pct": 19.0,
            "growth_phase_two_rate_pct": 11.0,
            "charging_speed_uplift_pct": 8.70,
            "dwell_time_variance": "low",
            "clustering_factor": 1.35,
        },
    }


class ForecastScenarioConfigurationTests(unittest.TestCase):
    def test_build_scenarios_applies_custom_base_case_parameters(self):
        configs = _scenario_configs()
        configs["steady_mandate"].update(
            {
                "growth_phase_one_years": 4,
                "growth_phase_one_rate_pct": 20.0,
                "growth_phase_two_rate_pct": 2.0,
                "charging_speed_uplift_pct": 7.5,
                "dwell_time_variance": "low",
                "clustering_factor": 1.3,
            }
        )

        scenarios = build_scenarios(configs)
        base_case = scenarios["steady_mandate"]

        self.assertEqual(base_case.name, SCENARIOS["steady_mandate"].name)
        self.assertEqual(base_case.growth_schedule, ((4, 0.2), (6, 0.02)))
        self.assertEqual(base_case.charging_speed_uplift, 0.075)
        self.assertEqual(base_case.dwell_time_variance, "low")
        self.assertEqual(base_case.clustering_factor, 1.3)

    def test_build_scenarios_requires_all_three_scenarios(self):
        configs = _scenario_configs()
        configs.pop("accelerated_adoption")

        with self.assertRaisesRegex(ValueError, "all three forecast scenarios"):
            build_scenarios(configs)

    def test_build_scenarios_rejects_invalid_variability(self):
        configs = _scenario_configs()
        configs["government_policy_drift"]["dwell_time_variance"] = "unknown"

        with self.assertRaisesRegex(ValueError, "Dwell-time variance"):
            build_scenarios(configs)

    def test_charging_speed_uplift_scales_peak_power_curve(self):
        configs = _scenario_configs()
        configs["steady_mandate"]["charging_speed_uplift_pct"] = 10.0
        scenario = build_scenarios(configs)["steady_mandate"]
        calculator = BayCalculator()

        overrides = _year_curve_overrides(calculator, scenario, year=2)

        self.assertEqual(overrides["duration_scale"], calculator.curve_preset["duration_scale"])
        self.assertAlmostEqual(
            overrides["peak_kw_slope"], calculator.curve_preset["peak_kw_slope"] * 1.1
        )
        self.assertAlmostEqual(
            overrides["peak_kw_max"], calculator.curve_preset["peak_kw_max"] * 1.1
        )
        baseline_duration, _ = calculator._simulate_soc_session(
            calculator.curve_preset,
            initial_soc=0.2,
            target_soc=0.8,
            battery_kwh=72.0,
            peak_kw=150.0,
            apply_jitter=False,
        )
        uplifted_duration, _ = calculator._simulate_soc_session(
            overrides,
            initial_soc=0.2,
            target_soc=0.8,
            battery_kwh=72.0,
            peak_kw=165.0,
            apply_jitter=False,
        )
        self.assertAlmostEqual(uplifted_duration, baseline_duration / 1.1, places=5)

    def test_weekly_recommendation_reuses_identical_day_profiles(self):
        profile = DayProfile.flat(24)
        day_profiles = {
            day: DayProfile.flat(24)
            for day in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
        }
        records = [
            {"required_bays": 3},
            {"required_bays": 5},
        ]

        with patch(
            "src.ForecastScenarios.run_scenario", return_value=records
        ) as run_scenario:
            recommendation = weekly_recommendation(
                BayCalculator(), day_profiles, bay_count=5, simulation_runs=3
            )

        run_scenario.assert_called_once()
        self.assertEqual(recommendation["year1_bays"], 3)
        self.assertEqual(recommendation["year10_bays"], 5)


if __name__ == "__main__":
    unittest.main()
