import copy
import threading
import unittest

from fastapi.testclient import TestClient

from app import app

client = TestClient(app)

FLAT_DIST = [1 / 24] * 24


def profile(**overrides):
    base = {
        "total_sessions": 24,
        "hourly_dist": FLAT_DIST,
        "simulation_runs": 2,
        "seed": 11,
    }
    base.update(overrides)
    return base


def investment(**overrides):
    base = {"cost_per_bay": 50000, "gross_margin_per_kwh": 0.3, "horizon_years": 10}
    base.update(overrides)
    return base


class CalculateTests(unittest.TestCase):
    def test_returns_24_hourly_results_and_peak(self):
        response = client.post("/api/calculate", json={"profile": profile()})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(len(body["results"]), 24)
        self.assertGreaterEqual(body["peak_bays"], 1)
        self.assertIn("peak_power_needs", body)
        self.assertIsNone(body["charger_simulation"])

    def test_same_seed_gives_identical_results(self):
        first = client.post("/api/calculate", json={"profile": profile()}).json()
        second = client.post("/api/calculate", json={"profile": profile()}).json()
        self.assertEqual(first, second)

    def test_different_seed_changes_samples(self):
        first = client.post("/api/calculate", json={"profile": profile(seed=1)}).json()
        second = client.post("/api/calculate", json={"profile": profile(seed=2)}).json()
        self.assertNotEqual(first["day_results"], second["day_results"])

    def test_charger_config_adds_simulation(self):
        response = client.post(
            "/api/calculate",
            json={
                "profile": profile(),
                "charger_config": {
                    "num_chargers": 2,
                    "max_kw_per_charger": 300,
                    "bays_per_charger": 2,
                },
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["charger_simulation"]["total_bays"], 4)

    def test_charger_simulation_uses_active_day(self):
        # Sun is last in day order and busier; the simulation must use Mon.
        response = client.post(
            "/api/calculate",
            json={
                "profile": {
                    "total_sessions": 24,
                    "hourly_editor": {
                        "mode": "sessions",
                        "active_day": "Mon",
                        "days": {"Mon": [1.0] * 24, "Sun": [10.0] * 24},
                    },
                    "simulation_runs": 2,
                    "seed": 11,
                },
                "charger_config": {
                    "num_chargers": 2,
                    "max_kw_per_charger": 300,
                    "bays_per_charger": 2,
                },
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["charger_simulation"]["total_sessions"], 24)

    def test_hourly_editor_returns_all_days(self):
        days = {day: [0.0, 2.0] + [1.0] * 22 for day in ("Mon", "Tue", "Wed")}
        response = client.post(
            "/api/calculate",
            json={
                "profile": {
                    "total_sessions": 24,
                    "hourly_editor": {
                        "mode": "Sessions",
                        "active_day": "Tue",
                        "days": days,
                    },
                    "simulation_runs": 1,
                    "seed": 3,
                }
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["active_day"], "Tue")
        self.assertEqual(body["day_order"], ["Mon", "Tue", "Wed"])
        self.assertEqual(body["day_results"]["Tue"]["total_sessions"], 24)


class ValidationTests(unittest.TestCase):
    def assert_rejected(self, path, payload, fragment=None):
        response = client.post(path, json=payload)
        self.assertEqual(response.status_code, 400, response.text)
        detail = response.json()["detail"]
        self.assertIsInstance(detail, str)
        if fragment:
            self.assertIn(fragment, detail)

    def test_wrong_length_distribution(self):
        self.assert_rejected(
            "/api/calculate", {"profile": profile(hourly_dist=[0.5, 0.5])}
        )

    def test_negative_distribution_value(self):
        dist = copy.copy(FLAT_DIST)
        dist[3] = -0.1
        self.assert_rejected("/api/calculate", {"profile": profile(hourly_dist=dist)})

    def test_all_zero_distribution(self):
        self.assert_rejected(
            "/api/calculate",
            {"profile": profile(hourly_dist=[0.0] * 24)},
            "all zeros",
        )

    def test_missing_distribution(self):
        self.assert_rejected(
            "/api/calculate",
            {"profile": {"total_sessions": 10}},
            "hourly_dist",
        )

    def test_non_positive_sessions(self):
        self.assert_rejected(
            "/api/calculate", {"profile": profile(total_sessions=0)}, "positive"
        )

    def test_simulation_run_and_session_limits(self):
        self.assert_rejected(
            "/api/calculate", {"profile": profile(simulation_runs=100000)}
        )
        self.assert_rejected(
            "/api/calculate", {"profile": profile(total_sessions=10**9)}
        )

    def test_unsupported_charge_curve(self):
        self.assert_rejected(
            "/api/calculate", {"profile": profile(charge_curve_id="ac_slow")}
        )

    def test_unknown_curve_preset_parameter(self):
        self.assert_rejected(
            "/api/calculate",
            {"profile": profile(curve_preset={"nonsense": 1.0})},
            "Unknown curve preset",
        )

    def test_invalid_editor_mode_and_active_day(self):
        days = {"Mon": FLAT_DIST}
        base = {"total_sessions": 24, "simulation_runs": 1}
        self.assert_rejected(
            "/api/calculate",
            {"profile": {**base, "hourly_editor": {"mode": "x", "days": days}}},
        )
        self.assert_rejected(
            "/api/calculate",
            {
                "profile": {
                    **base,
                    "hourly_editor": {
                        "mode": "proportion",
                        "active_day": "Fri",
                        "days": days,
                    },
                }
            },
            "active_day",
        )

    def test_invalid_charger_config(self):
        self.assert_rejected(
            "/api/power-simulation",
            {
                "profile": profile(),
                "charger_config": {
                    "num_chargers": 0,
                    "max_kw_per_charger": 300,
                    "bays_per_charger": 2,
                },
            },
        )

    def test_invalid_investment_inputs(self):
        self.assert_rejected(
            "/api/investment",
            {"profile": profile(), "investment": investment(cost_per_bay=0)},
        )
        self.assert_rejected(
            "/api/investment",
            {"profile": profile(), "investment": investment(bay_min=3)},
            "bay_min and bay_max",
        )
        self.assert_rejected(
            "/api/investment",
            {
                "profile": profile(),
                "investment": investment(bay_min=5, bay_max=2),
            },
        )
        self.assert_rejected(
            "/api/investment",
            {
                "profile": profile(),
                "investment": investment(bay_min=1, bay_max=200),
            },
            "scenarios",
        )

    def test_unknown_investment_scenario_id(self):
        self.assert_rejected(
            "/api/investment",
            {
                "profile": profile(),
                "investment": investment(),
                "scenario_ids": ["not_a_scenario"],
            },
        )

    def test_forecast_requires_positive_bay_count(self):
        self.assert_rejected(
            "/api/forecast-scenarios", {"profile": profile(), "bay_count": 0}
        )

    def test_incomplete_scenario_configs(self):
        config = {
            "growth_phase_one_years": 5,
            "growth_phase_one_rate_pct": 10,
            "growth_phase_two_rate_pct": 5,
            "charging_speed_uplift_pct": 5,
            "dwell_time_variance": "moderate",
            "clustering_factor": 1.1,
        }
        self.assert_rejected(
            "/api/forecast-scenarios",
            {
                "profile": profile(),
                "bay_count": 4,
                "scenario_configs": {"steady_mandate": config},
            },
            "all three",
        )


class OtherEndpointTests(unittest.TestCase):
    def test_power_simulation(self):
        response = client.post(
            "/api/power-simulation",
            json={
                "profile": profile(),
                "charger_config": {
                    "num_chargers": 2,
                    "max_kw_per_charger": 300,
                    "bays_per_charger": 2,
                },
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["charger_simulation"]["total_bays"], 4)
        self.assertEqual(body["peak_power_needs"]["concurrent_bays"], 4)

    def test_investment_with_explicit_bay_range(self):
        response = client.post(
            "/api/investment",
            json={
                "profile": profile(simulation_runs=1),
                "investment": investment(bay_min=2, bay_max=3),
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(len(body["scenario_groups"]), 3)
        for group in body["scenario_groups"]:
            self.assertEqual([s["bays"] for s in group["scenarios"]], [2, 3])

    def test_investment_scenario_subset(self):
        response = client.post(
            "/api/investment",
            json={
                "profile": profile(simulation_runs=1),
                "investment": investment(bay_min=2, bay_max=2),
                "scenario_ids": ["steady_mandate"],
            },
        )
        self.assertEqual(response.status_code, 200)
        groups = response.json()["scenario_groups"]
        self.assertEqual(
            [g["scenario_name"] for g in groups], ["Steady Mandate (base case)"]
        )

    def test_seeded_scenario_results_do_not_depend_on_subset(self):
        def steady_mandate(scenario_ids):
            payload = {
                "profile": profile(simulation_runs=1),
                "investment": investment(bay_min=2, bay_max=3),
            }
            if scenario_ids is not None:
                payload["scenario_ids"] = scenario_ids
            body = client.post("/api/investment", json=payload).json()
            return next(
                g
                for g in body["scenario_groups"]
                if g["scenario_name"] == "Steady Mandate (base case)"
            )

        self.assertEqual(steady_mandate(None), steady_mandate(["steady_mandate"]))

    def test_investment_whole_week_blends_weekday_and_weekend(self):
        weekday = [1.0] * 24
        weekend = [3.0] * 24
        days = {day: weekday for day in ("Mon", "Tue", "Wed", "Thu", "Fri")}
        days.update({"Sat": weekend, "Sun": weekend})
        week_profile = profile(
            hourly_editor={
                "mode": "sessions",
                "linked": False,
                "active_day": "Mon",
                "days": days,
            },
            simulation_runs=1,
        )
        response = client.post(
            "/api/investment",
            json={
                "profile": week_profile,
                "investment": investment(bay_min=2, bay_max=2, whole_week=True),
                "scenario_ids": ["steady_mandate"],
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["day"], "Week")
        # (5 x 24 + 2 x 72) / 7 sessions on an average day
        self.assertAlmostEqual(body["total_sessions"], 37.7)

    def test_forecast_scenarios(self):
        response = client.post(
            "/api/forecast-scenarios",
            json={
                "profile": profile(),
                "bay_count": 4,
                "simulation_runs": 3,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(len(body["scenarios"]), 30)
        self.assertGreaterEqual(body["recommended_bays"], 1)
        self.assertIsNone(body["peak_site_loads"])

    def test_static_routes_and_metadata_endpoints(self):
        self.assertEqual(client.get("/").status_code, 200)
        self.assertEqual(client.get("/api/example").status_code, 200)
        self.assertEqual(client.get("/api/presets").status_code, 200)
        self.assertEqual(client.get("/api/charge-curves").status_code, 200)
        self.assertEqual(client.get("/static/js/main.js").status_code, 200)

    def test_unexpected_errors_return_generic_500(self):
        from unittest.mock import patch

        quiet_client = TestClient(app, raise_server_exceptions=False)
        with patch("api.routes.ApiModel", side_effect=RuntimeError("secret internals")):
            response = quiet_client.post("/api/calculate", json={"profile": profile()})
        self.assertEqual(response.status_code, 500)
        self.assertNotIn("secret", response.text)


class ConcurrencyTests(unittest.TestCase):
    def test_concurrent_requests_do_not_share_state(self):
        payloads = [
            {"profile": profile(total_sessions=n, seed=n)} for n in (6, 12, 18, 24)
        ]
        expected = [
            client.post("/api/calculate", json=p).json()["day_results"]["Mon"]
            for p in payloads
        ]
        actual = [None] * len(payloads)

        def worker(index):
            local_client = TestClient(app)
            response = local_client.post("/api/calculate", json=payloads[index])
            actual[index] = response.json()["day_results"]["Mon"]

        threads = [
            threading.Thread(target=worker, args=(i,)) for i in range(len(payloads))
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(actual, expected)


if __name__ == "__main__":
    unittest.main()
