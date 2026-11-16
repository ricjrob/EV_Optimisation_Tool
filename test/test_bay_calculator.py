import statistics
import unittest

from src.bay_calculator import BayCalculator
from src.day_profile import DayProfile


class HourlyOccupancyTests(unittest.TestCase):
    def test_carry_over_counts_in_following_hour(self):
        # One session starting at 00:30 for 90 minutes spans hours 0 and 1.
        peak, mean = BayCalculator._hourly_occupancy([(30.0, 90.0)])
        self.assertEqual(peak[0], 1)
        self.assertEqual(peak[1], 1)
        self.assertEqual(peak[2], 0)
        self.assertAlmostEqual(mean[0], 0.5)
        self.assertAlmostEqual(mean[1], 1.0)

    def test_session_past_midnight_wraps_to_start_of_day(self):
        peak, mean = BayCalculator._hourly_occupancy([(23 * 60 + 30.0, 60.0)])
        self.assertEqual(peak[23], 1)
        self.assertEqual(peak[0], 1)
        self.assertAlmostEqual(mean[0], 0.5)
        self.assertEqual(peak[1], 0)

    def test_overlapping_sessions_report_peak_concurrency(self):
        sessions = [(10.0, 30.0), (20.0, 30.0), (45.0, 5.0)]
        peak, _ = BayCalculator._hourly_occupancy(sessions)
        self.assertEqual(peak[0], 2)

    def test_back_to_back_sessions_share_one_bay(self):
        peak, _ = BayCalculator._hourly_occupancy([(0.0, 30.0), (30.0, 30.0)])
        self.assertEqual(peak[0], 1)

    def test_no_sessions(self):
        peak, mean = BayCalculator._hourly_occupancy([])
        self.assertEqual(peak, [0] * 24)
        self.assertEqual(mean, [0.0] * 24)


class PoissonTests(unittest.TestCase):
    def test_means_match_for_small_and_large_rates(self):
        calc = BayCalculator(seed=5)
        for mean in (0.5, 4.0, 80.0):
            draws = [calc._poisson(mean) for _ in range(4000)]
            self.assertAlmostEqual(statistics.mean(draws), mean, delta=mean * 0.1 + 0.1)

    def test_non_positive_mean_gives_zero(self):
        self.assertEqual(BayCalculator(seed=1)._poisson(0.0), 0)


class BaySizingTests(unittest.TestCase):
    def test_seed_makes_calc_all_hours_reproducible(self):
        profile = DayProfile.flat(48)
        first = BayCalculator(seed=9).calc_all_hours(profile)
        second = BayCalculator(seed=9).calc_all_hours(DayProfile.flat(48))
        self.assertEqual(first, second)

    def test_result_is_consistent(self):
        result = BayCalculator(seed=3).calc_all_hours(DayProfile.flat(96))
        self.assertEqual(len(result.bays_per_hour), 24)
        self.assertEqual(result.peak_bays, max(result.bays_per_hour))
        self.assertEqual(result.bays_per_hour[result.peak_hour], result.peak_bays)
        self.assertTrue(all(0.0 <= u <= 1.0 for u in result.util_by_hour))
        self.assertEqual(len(result.soc_samples), len(result.duration_samples))

    def test_zero_demand_needs_no_bays(self):
        result = BayCalculator(seed=3).calc_all_hours(DayProfile.flat(0))
        self.assertEqual(result.peak_bays, 0)

    def test_more_sessions_need_at_least_as_many_bays(self):
        def median_peak(total):
            return statistics.median(
                BayCalculator(seed=s).calc_all_hours(DayProfile.flat(total)).peak_bays
                for s in range(15)
            )

        self.assertGreater(median_peak(240), median_peak(24))

    def test_burst_spills_into_following_hour(self):
        dist = [0.0] * 24
        dist[10] = 1.0
        result = BayCalculator(seed=2).calc_all_hours(DayProfile(dist, 40))
        self.assertEqual(result.bays_per_hour[9], 0)
        self.assertGreater(result.bays_per_hour[10], 0)
        self.assertGreater(result.bays_per_hour[11], 0)

    def test_curve_preset_validates_new_soc_parameters(self):
        with self.assertRaises(ValueError):
            BayCalculator(curve_preset={"arrival_soc_max": 1.5})
        with self.assertRaises(ValueError):
            BayCalculator(curve_preset={"target_soc_min": 0.9, "target_soc_max": 0.5})
        with self.assertRaises(ValueError):
            BayCalculator(curve_preset={"min_session_minutes": -1.0})


if __name__ == "__main__":
    unittest.main()
