import unittest
from unittest.mock import patch

from src.bay_calculator import BayCalculator
from src.day_profile import DayProfile
from src.forecast_scenarios import (
    SCENARIOS,
    SimModel,
    build_scenarios,
    build_year_curve_overrides,
    run_investment_scenarios,
    weekly_recommendation,
)
from src.investment_calculator import InvestmentCalculator
from src.investment_result import InvestmentScenario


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

        overrides = build_year_curve_overrides(calculator, scenario, year=2)

        self.assertEqual(
            overrides["duration_scale"], calculator.curve_preset["duration_scale"]
        )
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
        day_profiles = {
            day: DayProfile.flat(24)
            for day in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
        }
        records = [
            {"required_bays": 3},
            {"required_bays": 5},
        ]

        with patch(
            "src.forecast_scenarios.run_scenario", return_value=records
        ) as run_scenario:
            recommendation = weekly_recommendation(
                BayCalculator(), day_profiles, bay_count=5, simulation_runs=3
            )

        run_scenario.assert_called_once()
        self.assertEqual(recommendation["year1_bays"], 3)
        self.assertEqual(recommendation["year10_bays"], 5)


if __name__ == "__main__":
    unittest.main()


class WeightedInvestmentTests(unittest.TestCase):
    def test_weighted_profiles_blend_operations(self):
        quiet = DayProfile([1 / 24] * 24, 10)
        busy = DayProfile([1 / 24] * 24, 30)

        def fake_simulate(self, profile, bay_counts, simulation_runs=25):
            # Busy days lose more sessions and use more energy per session.
            is_busy = profile.get_total_sessions_per_day() >= 30
            return [
                InvestmentScenario(
                    bays=bays,
                    capex=0.0,
                    lost_sessions_per_day=4.0 if is_busy else 0.0,
                    served_sessions_per_day=20.0 if is_busy else 10.0,
                    avg_energy_per_session_kwh=40.0 if is_busy else 30.0,
                    annual_gross_margin=0.0,
                    annual_opex=0.0,
                    annual_net_cashflow=0.0,
                    simple_payback_years=None,
                    irr_pct=None,
                    discounted_payback_years=None,
                    npv=0.0,
                )
                for bays in bay_counts
            ]

        calculator = BayCalculator(seed=1)
        investment = InvestmentCalculator(
            cost_per_bay=1000.0, gross_margin_per_kwh=0.1, rng=calculator.rng
        )
        # No growth so every forecast year sees the same profiles
        flat = {
            key: {**value, "growth_phase_one_rate_pct": 0.0}
            for key, value in _scenario_configs().items()
        }
        for value in flat.values():
            value["growth_phase_two_rate_pct"] = 0.0
        scenarios = {"steady_mandate": build_scenarios(flat)["steady_mandate"]}
        with patch.object(InvestmentCalculator, "simulate_scenarios", fake_simulate):
            groups = run_investment_scenarios(
                SimModel(quiet, calculator, bay_count=2, simulation_runs=1),
                investment,
                [2],
                scenarios,
                weighted_profiles=[(quiet, 5 / 7), (busy, 2 / 7)],
            )

        result = groups[0]["scenarios"][0]
        self.assertAlmostEqual(result["lost_sessions_per_day"], 4.0 * 2 / 7)
        served = 10.0 * 5 / 7 + 20.0 * 2 / 7
        self.assertAlmostEqual(result["served_sessions_per_day"], served)
        energy = (10.0 * 5 / 7 * 30.0 + 20.0 * 2 / 7 * 40.0) / served
        self.assertAlmostEqual(result["avg_energy_per_session_kwh"], energy)
