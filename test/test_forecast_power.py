import unittest
from types import SimpleNamespace
from unittest.mock import patch

from api.routes import forecast_scenarios
from api.schemas import ChargerConfigInput, ForecastRequest, ProfileConfig
from src.bay_calculator import BayCalculator
from src.day_profile import DayProfile
from src.power_calculator import PowerCalculator
from src.power_result import ChargerConfig


class ForecastPowerTests(unittest.TestCase):
    def test_forecast_returns_comparable_year_one_and_year_ten_peak_loads(self):
        request = ForecastRequest(
            profile=ProfileConfig(
                total_sessions=24,
                hourly_dist=[1.0] + [0.0] * 23,
            ),
            bay_count=8,
            simulation_runs=3,
            charger_config=ChargerConfigInput(
                num_chargers=4,
                max_kw_per_charger=400,
                bays_per_charger=2,
            ),
        )

        with (
            patch("api.routes.run_all_scenarios", return_value=[]),
            patch(
                "api.routes.weekly_recommendation",
                return_value={"year1_bays": 6, "year10_bays": 9},
            ),
            patch(
                "api.routes.PowerCalculator.simulate_charger_config",
                side_effect=[
                    SimpleNamespace(peak_power_kw=802.7),
                    SimpleNamespace(peak_power_kw=1175.2),
                ],
            ) as simulate_power,
        ):
            result = forecast_scenarios(request)

        self.assertEqual(
            result["peak_site_loads"],
            {
                "year1_peak_kw": 802.7,
                "year10_peak_kw": 1175.2,
                "additional_peak_kw": 372.5,
            },
        )
        year10_charger_config = simulate_power.call_args_list[1].args[1]
        self.assertEqual(year10_charger_config.num_chargers, 5)

    def test_power_simulation_uses_the_calculator_curve_preset(self):
        profile = DayProfile([1.0] + [0.0] * 23, 1)
        calculator = BayCalculator(curve_preset={"peak_kw_max": 250.0})
        sampled_curves = []

        with patch.object(
            calculator,
            "_sample_battery_kwh",
            side_effect=lambda curve: sampled_curves.append(curve) or 72.0,
        ):
            PowerCalculator._simulate_one_day(
                profile, ChargerConfig(1, 400, 1), calculator
            )

        self.assertTrue(sampled_curves)
        self.assertIs(sampled_curves[0], calculator.curve_preset)


if __name__ == "__main__":
    unittest.main()
