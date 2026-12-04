import math
import random
from typing import ClassVar

from .bay_result import BayResult
from .day_profile import DayProfile

SOC_STEP = 0.01
MINUTES_PER_DAY = 1440.0
MINUTES_PER_HOUR = 60.0
# Above this mean, Poisson counts use a normal approximation (cheaper, accurate).
POISSON_NORMAL_THRESHOLD = 30.0
# If the drawn target SOC is not above the arrival SOC, top up by this much.
RETARGET_GAIN_RANGE = (0.08, 0.24)
TARGET_SOC_CAP = 0.98


class BayCalculator:
    CURVE_PRESETS: ClassVar[dict[str, dict]] = {
        "dc_fast": {
            "description": "DC fast profile with battery-size-correlated peak and taper",
            "battery_kwh_mean": 72.0,
            "battery_kwh_std": 16.0,
            "battery_kwh_min": 35.0,
            "battery_kwh_max": 130.0,
            "peak_kw_intercept": -30.0,
            "peak_kw_slope": 2.2,
            "peak_kw_std": 60.0,
            "peak_kw_min": 45.0,
            "peak_kw_max": 340.0,
            "low_soc_floor": 0.70,
            "low_soc_tau": 0.040,
            "taper_mid_soc": 0.64,
            "taper_width": 0.11,
            "min_power_fraction": 0.14,
            "efficiency": 0.94,
            "duration_scale": 1.00,
            "duration_jitter": 0.12,
            # Arrival SOC ~ Beta(a, b) capped at arrival_soc_max; target SOC ~ U(min, max).
            "arrival_soc_beta_a": 2.0,
            "arrival_soc_beta_b": 4.6,
            "arrival_soc_max": 0.78,
            "target_soc_min": 0.62,
            "target_soc_max": 0.88,
            "min_session_minutes": 4.0,
        },
    }

    def __init__(
        self,
        buffer_mean_minutes: float = 4.0,
        buffer_stddev_minutes: float = 1.0,
        curve_preset: dict[str, float] | None = None,
        rng: random.Random | None = None,
        seed: int | None = None,
    ):
        self.buffer_mean_minutes = buffer_mean_minutes
        self.buffer_stddev_minutes = buffer_stddev_minutes
        # Pass `rng` to share one random stream across derived calculators;
        # otherwise a private stream is created (deterministic when seeded).
        self.rng = rng if rng is not None else random.Random(seed)
        self.curve_preset = self._build_curve_preset(curve_preset)

    def _build_curve_preset(self, overrides: dict[str, float] | None) -> dict:
        curve = self.CURVE_PRESETS["dc_fast"].copy()
        if overrides:
            unknown_keys = set(overrides) - set(curve)
            if unknown_keys:
                raise ValueError(
                    f"Unknown curve preset parameters: {sorted(unknown_keys)}"
                )
            curve.update(overrides)

        if any(
            not isinstance(value, (int, float)) or not math.isfinite(value)
            for value in curve.values()
            if not isinstance(value, str)
        ):
            raise ValueError("Curve preset values must be finite numbers")
        if (
            curve["battery_kwh_min"] <= 0
            or curve["battery_kwh_max"] < curve["battery_kwh_min"]
        ):
            raise ValueError("Battery capacity bounds must be positive and ordered")
        if curve["peak_kw_min"] <= 0 or curve["peak_kw_max"] < curve["peak_kw_min"]:
            raise ValueError("Peak power bounds must be positive and ordered")
        if curve["low_soc_tau"] <= 0 or curve["taper_width"] <= 0:
            raise ValueError("SOC curve widths must be positive")
        if not 0 < curve["efficiency"] <= 1:
            raise ValueError("Efficiency must be greater than 0 and at most 1")
        if curve["duration_scale"] <= 0 or curve["duration_jitter"] < 0:
            raise ValueError(
                "Duration scale must be positive and jitter cannot be negative"
            )
        if not 0 <= curve["min_power_fraction"] <= 1:
            raise ValueError("Minimum power fraction must be between 0 and 1")
        if curve["arrival_soc_beta_a"] <= 0 or curve["arrival_soc_beta_b"] <= 0:
            raise ValueError("Arrival SOC beta parameters must be positive")
        if not 0 < curve["arrival_soc_max"] < 1:
            raise ValueError("Maximum arrival SOC must be between 0 and 1")
        if not 0 <= curve["target_soc_min"] <= curve["target_soc_max"] <= 1:
            raise ValueError("Target SOC bounds must be ordered within 0 and 1")
        if curve["min_session_minutes"] < 0:
            raise ValueError("Minimum session minutes cannot be negative")
        return curve

    # ------------------------------------------------------------------
    # Random draws
    # ------------------------------------------------------------------
    def _draw_buffer_minutes(self) -> float:
        buffer_minutes = self.rng.gauss(
            self.buffer_mean_minutes, self.buffer_stddev_minutes
        )
        return max(0.0, buffer_minutes)

    def draw_soc_pair(self) -> tuple[float, float]:
        """Returns (arrival_soc, target_soc) for one session."""
        curve = self.curve_preset
        initial_soc = min(
            curve["arrival_soc_max"],
            self.rng.betavariate(
                curve["arrival_soc_beta_a"], curve["arrival_soc_beta_b"]
            ),
        )
        target_soc = self.rng.uniform(curve["target_soc_min"], curve["target_soc_max"])

        if target_soc <= initial_soc:
            target_soc = min(
                TARGET_SOC_CAP, initial_soc + self.rng.uniform(*RETARGET_GAIN_RANGE)
            )
        return initial_soc, target_soc

    @staticmethod
    def _clip(value: float, low: float, high: float) -> float:
        return max(low, min(high, value))

    def _sample_battery_kwh(self, curve: dict) -> float:
        battery_kwh = self.rng.gauss(
            curve["battery_kwh_mean"], curve["battery_kwh_std"]
        )
        return self._clip(
            battery_kwh,
            curve["battery_kwh_min"],
            curve["battery_kwh_max"],
        )

    def _sample_peak_kw(self, curve: dict, battery_kwh: float) -> float:
        peak_kw = self.rng.gauss(
            curve["peak_kw_intercept"] + curve["peak_kw_slope"] * battery_kwh,
            curve["peak_kw_std"],
        )
        return self._clip(peak_kw, curve["peak_kw_min"], curve["peak_kw_max"])

    def _poisson(self, mean: float) -> int:
        if mean <= 0:
            return 0
        if mean > POISSON_NORMAL_THRESHOLD:
            return max(0, round(self.rng.gauss(mean, math.sqrt(mean))))
        threshold = math.exp(-mean)
        count = 0
        product = self.rng.random()
        while product > threshold:
            count += 1
            product *= self.rng.random()
        return count

    # ------------------------------------------------------------------
    # Charging physics
    # ------------------------------------------------------------------
    def _power_fraction_at_soc(self, curve: dict, soc: float) -> float:
        # Low SOC behavior ramps quickly to a plateau rather than linearly.
        low_soc_floor = curve["low_soc_floor"]
        low_soc_tau = max(1e-4, curve["low_soc_tau"])
        low_soc_factor = low_soc_floor + (1.0 - low_soc_floor) * (
            1.0 - math.exp(-soc / low_soc_tau)
        )

        taper_mid = curve["taper_mid_soc"]
        taper_width = max(1e-4, curve["taper_width"])
        taper_factor = 1.0 / (1.0 + math.exp((soc - taper_mid) / taper_width))

        min_fraction = curve["min_power_fraction"]
        fraction = low_soc_factor * taper_factor
        return self._clip(fraction, min_fraction, 1.0)

    def _charge_steps(
        self,
        curve: dict,
        battery_kwh: float,
        peak_kw: float,
        initial_soc: float,
        target_soc: float,
    ) -> list[tuple[float, float, float]]:
        """Walk the SOC taper in fixed steps; returns (hours, power_kw, energy_kwh)
        for each step. Shared by the session simulator and the instantaneous
        power sampler so both use identical charging physics."""
        efficiency = self._clip(curve["efficiency"], 0.75, 0.99)
        soc = self._clip(initial_soc, 0.0, 0.99)
        target = self._clip(target_soc, soc + 1e-4, 0.995)

        steps = []
        while soc < target:
            next_soc = min(target, soc + SOC_STEP)
            power_fraction = self._power_fraction_at_soc(curve, 0.5 * (soc + next_soc))
            power_kw = max(0.1, peak_kw * power_fraction)
            energy_kwh = battery_kwh * (next_soc - soc)
            steps.append((energy_kwh / (power_kw * efficiency), power_kw, energy_kwh))
            soc = next_soc
        return steps

    def _sample_time_weighted_power_kw(self, curve: dict) -> float:
        """Sample a vehicle's actual instantaneous draw (kW) at a random moment
        during its charging session, weighted by how long it spends at each SOC.

        A vehicle's real-time power depends on where it is in the SOC taper, not
        its theoretical peak_kw. Sampling proportionally to time-in-state means a
        fleet snapshot correctly reflects that most plugged-in vehicles are
        tapering rather than all drawing their maximum simultaneously.
        """
        battery_kwh = self._sample_battery_kwh(curve)
        peak_kw = self._sample_peak_kw(curve, battery_kwh)
        initial_soc, target_soc = self.draw_soc_pair()
        steps = self._charge_steps(curve, battery_kwh, peak_kw, initial_soc, target_soc)

        total_duration = sum(hours for hours, _, _ in steps)
        if total_duration <= 0:
            return peak_kw

        pick = self.rng.random() * total_duration
        cumulative = 0.0
        for hours, power_kw, _ in steps:
            cumulative += hours
            if pick <= cumulative:
                return power_kw
        return steps[-1][1]

    def sample_instantaneous_power_kw(self) -> float:
        """Public sampler for a single vehicle's realistic instantaneous power draw."""
        return self._sample_time_weighted_power_kw(self.curve_preset)

    def _simulate_soc_session(
        self,
        curve: dict,
        initial_soc: float,
        target_soc: float,
        battery_kwh: float | None = None,
        peak_kw: float | None = None,
        apply_jitter: bool = True,
    ) -> tuple[float, float]:
        """Simulate one session; returns (duration_minutes, energy_kwh_delivered).

        battery_kwh/peak_kw can be supplied so a baseline (unconstrained) run
        matches the exact vehicle used elsewhere for the same session, rather
        than an independently re-sampled vehicle. apply_jitter=False yields a
        pure physics-based duration comparable to a per-timestep simulation
        that has no random human-factor jitter of its own.
        """
        if battery_kwh is None:
            battery_kwh = self._sample_battery_kwh(curve)
        if peak_kw is None:
            peak_kw = self._sample_peak_kw(curve, battery_kwh)

        steps = self._charge_steps(curve, battery_kwh, peak_kw, initial_soc, target_soc)
        total_hours = sum(hours for hours, _, _ in steps)
        total_energy_kwh = sum(energy for _, _, energy in steps)

        scaled_minutes = total_hours * 60.0 * curve["duration_scale"]
        duration_jitter = (
            max(0.65, self.rng.gauss(1.0, curve["duration_jitter"]))
            if apply_jitter
            else 1.0
        )
        return (
            max(curve["min_session_minutes"], scaled_minutes * duration_jitter),
            total_energy_kwh,
        )

    def sample_session(self) -> tuple[float, float]:
        """Public sampler: (total_occupancy_minutes_incl_buffer, energy_kwh_delivered)
        for a single DC fast-charge session."""
        initial_soc, target_soc = self.draw_soc_pair()
        minutes, energy_kwh = self._simulate_soc_session(
            self.curve_preset, initial_soc, target_soc
        )
        return minutes + self._draw_buffer_minutes(), energy_kwh

    def _sample_with_soc(self) -> tuple[float, float]:
        """Returns (occupancy_minutes_incl_buffer, arrival_soc)."""
        initial_soc, target_soc = self.draw_soc_pair()
        minutes, _ = self._simulate_soc_session(
            self.curve_preset, initial_soc, target_soc
        )
        return minutes + self._draw_buffer_minutes(), initial_soc

    # ------------------------------------------------------------------
    # Bay sizing
    # ------------------------------------------------------------------
    @staticmethod
    def _hourly_occupancy(
        sessions: list[tuple[float, float]],
    ) -> tuple[list[int], list[float]]:
        """Sweep occupancy over a repeating 24h day.

        `sessions` holds (arrival_minute, duration_minutes). Sessions running
        past midnight wrap onto the start of the day, as the same demand
        pattern repeats daily. Returns (peak concurrent bays per hour, mean
        occupied bays per hour), counting vehicles carried over from earlier hours.
        """
        deltas: dict[float, int] = {}

        def add(start: float, end: float) -> None:
            deltas[start] = deltas.get(start, 0) + 1
            deltas[end] = deltas.get(end, 0) - 1

        for arrival, duration in sessions:
            start, remaining = arrival, duration
            while start + remaining > MINUTES_PER_DAY:
                add(start, MINUTES_PER_DAY)
                remaining -= MINUTES_PER_DAY - start
                start = 0.0
            add(start, start + remaining)

        # Hour boundaries are breakpoints so no segment spans two hours.
        boundaries = [hour * MINUTES_PER_HOUR for hour in range(25)]
        times = sorted(set(deltas) | set(boundaries))

        peak = [0] * 24
        busy_minutes = [0.0] * 24
        occupied = 0
        for index, moment in enumerate(times[:-1]):
            occupied += deltas.get(moment, 0)
            length = times[index + 1] - moment
            if length <= 0 or moment >= MINUTES_PER_DAY:
                continue
            hour = int(moment // MINUTES_PER_HOUR)
            if occupied > peak[hour]:
                peak[hour] = occupied
            busy_minutes[hour] += occupied * length

        return peak, [minutes / MINUTES_PER_HOUR for minutes in busy_minutes]

    def calc_all_hours(self, profile: DayProfile) -> BayResult:
        """Simulate one day of demand and size bays to peak concurrency.

        Arrivals in each hour are Poisson with the profile's expected rate and
        uniform within the hour. Each session occupies a bay for its simulated
        charge time plus buffer; bays needed in an hour is the highest number
        of simultaneously occupied bays during it (including spill-over from
        earlier hours), i.e. the bays required for no vehicle to wait.
        """
        profile.set_hourly_distribution_proportional()

        if not profile.validate_distribution():
            raise ValueError(
                "Hourly distribution must sum to 1.0 and contain 24 non-negative values"
            )

        total_sessions = profile.get_total_sessions_per_day()
        sessions: list[tuple[float, float]] = []
        soc_samples: list[float] = []
        duration_samples: list[float] = []

        for hour, proportion in enumerate(profile.get_day_profile()):
            for _ in range(self._poisson(proportion * total_sessions)):
                arrival = (hour + self.rng.random()) * MINUTES_PER_HOUR
                session_minutes, arrival_soc = self._sample_with_soc()
                sessions.append((arrival, session_minutes))
                soc_samples.append(round(arrival_soc, 4))
                duration_samples.append(round(session_minutes, 2))

        bays_per_hour, mean_occupied = self._hourly_occupancy(sessions)
        util_by_hour = [
            min(occupied / bays, 1.0) if bays > 0 else 0.0
            for occupied, bays in zip(mean_occupied, bays_per_hour)
        ]
        peak_bays = max(bays_per_hour)
        peak_hour = bays_per_hour.index(peak_bays)

        return BayResult(
            bays_per_hour=bays_per_hour,
            peak_bays=peak_bays,
            peak_hour=peak_hour,
            util_by_hour=util_by_hour,
            soc_samples=soc_samples,
            duration_samples=duration_samples,
        )
