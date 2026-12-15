# Web Frontend Setup Guide

This project includes a FastAPI backend plus a static web UI for configuring demand patterns and calculating required EV charging bays.

For the high-level project overview and architecture notes, see README.md.

## Files

- app.py: FastAPI app entrypoint (routes live in api/routes.py, request models in api/schemas.py)
- static/index.html: frontend markup
- static/style.css: frontend styles
- static/js/: ES modules (main.js entry point; editor logic, validation and API calls split per tab)

## Quick Start

1. Install dependencies.

```bash
pip install -r requirements.txt
```

2. Start the app.

```bash
python app.py
```

Or:

```bash
uvicorn app:app --reload
```

3. Open http://localhost:8000

## Frontend Features

The app opens on a **site appraisal** screen written for non-technical users
(for example a real estate manager assessing a site). It asks three questions:
site name, site type (Retail park, Office / business park, Roadside / forecourt,
Residential / overnight, each setting an hourly arrival pattern) and expected
sessions per day for weekdays and weekends, plus an optional budget cap. An
"Advanced assumptions" section holds cost per bay (default £120,000), profit per
kWh, running cost per bay, cost of money, charger power and bays per charger.

**Get recommendation** runs, in order: the demand calculation, the 10-year
forecast, the power simulation and the base-case investment analysis (10
simulated days, fixed seed, so the same inputs give the same answer; about 25
seconds). The **recommendation** screen then shows:

- A verdict: Strong (discounted payback within 5 years and positive 10-year
  NPV), Marginal (pays back within 10 years) or Not viable.
- Bays and chargers to install, peak site load, upfront cost, payback, 10-year
  value (NPV) and drivers who find a free bay, with a plain-English summary.
- A demand what-if toggle (20% lower / as expected / 20% higher) that re-runs
  the base-case investment for the recommended bays.
- Lean / Balanced / Future-proof options (one charger fewer, the design, and the
  Year 10 base-case need).
- A 10-year outlook chart of bays needed under slow, expected and fast growth.
- A print view for saving the summary as PDF.
- **Save appraisal**, which stores the inputs and headline results under a site
  name (the 20% lower / higher what-ifs are run first so they can be compared).
  Saving a reopened appraisal updates its saved copy.

**Saved sites** lists saved appraisals with their verdict, bays, cost, payback
and 10-year value. **Open** fills the appraisal form with the saved inputs and
re-runs it (the fixed seed gives the same figures). Selecting two to four sites
and choosing **Compare selected** shows them side by side: verdict, sessions,
bays, upfront cost, payback, 10-year value, value per £1 invested, drivers who
find a free bay, peak site load, when more bays are needed, the ±20% demand
what-ifs, budget and cost assumptions. "Best" marks the strongest site on each
comparable row, and a notice appears when the sites used different cost
assumptions. The comparison prints like the recommendation.

Saved sites live in the browser's `localStorage` (key
`ev-site-appraisal.saved-sites.v1`), so they are per browser and device: they
are not shared with colleagues and are lost if browser data is cleared.

**Detailed workings** contains the original full model described below. Opening
it completes the analyses the appraisal skipped (all three investment scenarios,
and the forecast's peak site loads for the final hardware). Changes made there
update the recommendation; recalculating demand there marks it out of date.
It uses the same components and `--app-*` design tokens (`static/style.css`) as
the other screens; chart colours live in `CHART_COLORS` and
`FORECAST_SERIES_STYLES` in `static/js/charts.js`.

The hourly distribution editor (in Detailed workings) supports:

- Sessions and Proportion (%) modes
- Day tabs (Mon-Sun)
- Linked profile mode (same curve every day)
- Unlinked mode (customized by day)
- Copy day to day
- Compare overlay between days
- Presets: 9-to-5, Retail, Roadside, Overnight
- Drag bars and numeric hour-by-hour editing
- Normalize to 100% in proportion mode

Calculator behavior is fixed to the backend model:

- Total daily sessions
- Charge curve strategy is handled internally by the app (DC fast only)

The results panel has three tabs:

- Bay Requirements: hourly table and bays-by-hour chart
- Charging Distributions: arrival SOC and duration histograms
- Investment Summary: per-bay-count financial analysis (IRR, discounted payback,
  lost sessions) driven by cost per bay, gross margin per kWh, discount rate
  (default 8%), and opex per bay inputs. Runs on demand via its own button and
  analyses the whole week (weekdays and weekends weighted by how often they
  occur).

The Executive Summary reports Year 1 and Year 10 base-case peak site load using
the same charger power simulation. The Year 10 simulation uses the forecast's
weekly Year 10 bay recommendation, configured bays per charger and charger
rating, plus the Year 10 base-case demand profile. Additional peak site load is
the difference between those simulated loads, not the difference in charger
nameplate capacity.

The **10-year scenarios** configuration tab contains separate downside,
base-case, and upside assumption blocks. Each block controls its initial and
later annual growth rates, the duration of the initial growth period, annual
charging-speed uplift, dwell-time variability, and arrival clustering. Charging
speed uplift proportionally increases the vehicle charging-power curve each
year, so the model derives lower dwell time from the faster curve. The same
settings are used by the forecast and investment analyses.

## API Overview

### Forecast peak site loads

`POST /api/forecast-scenarios` accepts an optional `charger_config` with
`num_chargers`, `max_kw_per_charger`, and `bays_per_charger`. When supplied, the
response includes `peak_site_loads` with simulated Year 1 and Year 10 base-case
peak loads and their difference in kW. The Year 10 charger count is sized from
the weekly Year 10 bay recommendation; both peak loads use the same selected-day
power simulation.

### POST /api/calculate

Calculates bay demand from profile config.

The endpoint accepts either legacy hourly_dist or the new hourly_editor payload.

Legacy request format:

```json
{
  "profile": {
    "total_sessions": 100,
    "charge_curve_id": "dc_fast",
    "simulation_runs": 10,
    "seed": 42,
    "hourly_dist": [0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.08]
  }
}
```

Note: the calculator samples a per-session buffer from a normal distribution with mean 4 minutes and standard deviation 1 minute, clamped at 0.

New editor-aware request format:

```json
{
  "profile": {
    "total_sessions": 100,
    "charge_curve_id": "dc_fast",
    "hourly_editor": {
      "mode": "sessions",
      "linked": false,
      "active_day": "Mon",
      "days": {
        "Mon": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
        "Tue": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
        "Wed": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
        "Thu": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
        "Fri": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
        "Sat": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0],
        "Sun": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0]
      }
    }
  }
}
```

Notes:

- When mode is sessions, total_sessions is inferred from the selected active_day values.
- When mode is proportion, total_sessions comes from profile.total_sessions.
- All hourly arrays must contain 24 non-negative values.
- Supported charge_curve_id value: dc_fast.
- simulation_runs is 1-1000 and seed is an optional integer for reproducible results.
- Limits: 10,000 sessions per day, 1,000 bays; violations return HTTP 400.
- Bays needed per hour is the peak number of simultaneously occupied bays in that hour (including vehicles carried over from earlier hours); results are the median across simulation runs.
- The calculator always uses the backend's fixed DC-only buffer model.

Successful response format:

```json
{
  "results": [
    {
      "hour": 0,
      "sessions": 4,
      "utilisation": 0.63,
      "bays_needed": 2
    }
  ],
  "peak_bays": 5,
  "peak_hour": 8,
  "active_day": "Mon",
  "day_order": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  "day_results": {
    "Mon": {
      "results": [
        {
          "hour": 0,
          "sessions": 4,
          "utilisation": 0.63,
          "bays_needed": 2
        }
      ],
      "peak_bays": 5,
      "peak_hour": 8,
      "summary": {
        "peak_bays": 5,
        "peak_hour": 8,
        "avg_utilisation": 0.44,
        "max_utilisation": 0.78
      },
      "total_sessions": 100,
      "charge_curve_id": "dc_fast"
    }
  },
  "overall_peak_bays": 6,
  "peak_day": "Tue",
  "charge_curve_id": "dc_fast",
  "summary": {
    "peak_bays": 5,
    "peak_hour": 8,
    "avg_utilisation": 0.44,
    "max_utilisation": 0.78
  }
}
```

Error response format (all validation failures are HTTP 400 with a string `detail`):

```json
{
  "detail": "profile.hourly_dist: List should have at least 24 items after validation, not 2"
}
```

### POST /api/investment

Estimates investment returns for a range of candidate bay counts under all
three 10-year demand forecasts: Government Policy Drift, Steady Mandate, and
Accelerated Adoption. Uses the same profile payload as /api/calculate plus an
investment block. For each bay count and forecast year, a finite-capacity loss
simulation (arrivals that find every bay occupied are turned away) estimates
lost/served sessions per day. The resulting annual gross margins, net of opex
per bay, form the scenario's 10-year cash-flow series.

Request format:

```json
{
  "profile": {
    "total_sessions": 100,
    "hourly_editor": {
      "mode": "sessions",
      "linked": false,
      "active_day": "Mon",
      "days": { "Mon": [0, 0, 0, 0, 0, 1, 3, 8, 13, 10, 11, 9, 7, 7, 8, 10, 7, 9, 5, 2, 1, 0, 0, 0] }
    },
    "charge_curve_id": "dc_fast",
    "simulation_runs": 25
  },
  "investment": {
    "cost_per_bay": 40000,
    "gross_margin_per_kwh": 0.35,
    "discount_rate_pct": 8.0,
    "opex_per_bay": 2000,
    "horizon_years": 10,
    "bay_min": 3,
    "bay_max": 8,
    "bay_step": 1,
    "whole_week": false
  },
  "scenario_ids": ["steady_mandate"]
}
```

Notes:

- By default only the profile's active_day is analysed. With
  `investment.whole_week: true` every day in `hourly_editor` is analysed and the
  results are blended into an average day, weighted by how often each distinct
  day occurs (identical days are simulated once); the response then reports
  `"day": "Week"` and the weighted average `total_sessions`. The frontend always
  sends `whole_week: true`.
- `scenario_ids` (optional) limits which forecast scenarios are evaluated:
  any of `government_policy_drift`, `steady_mandate`, `accelerated_adoption`.
  Every scenario starts from the same random state, so with a `seed` a
  scenario's results are the same whichever others are requested.
- bay_min/bay_max are optional; when omitted the backend estimates a range
  around a rough peak-bay estimate. The frontend defaults the range to
  floor(peak CI low) - 1 through ceil(peak CI high) + 2.
- cost_per_bay must be positive; gross_margin_per_kwh and opex_per_bay must be
  non-negative; discount_rate_pct must be between 0 and 50.
- Energy per session is derived from the DC charge-curve model (battery size x
  SOC delta), not entered by the user.

Successful response format:

```json
{
  "day": "Mon",
  "total_sessions": 100,
  "simulation_runs": 25,
  "inputs": {
    "cost_per_bay": 40000,
    "gross_margin_per_kwh": 0.35,
    "discount_rate_pct": 8.0,
    "opex_per_bay": 2000,
    "horizon_years": 10,
    "bay_min": 3,
    "bay_max": 8
  },
  "scenario_groups": [
    {
      "scenario_name": "Steady Mandate (base case)",
      "scenarios": [
        {
          "bays": 3,
          "capex": 120000,
          "lost_sessions_per_day": 9.0,
          "served_sessions_per_day": 87.0,
          "avg_energy_per_session_kwh": 31.7,
          "annual_gross_margin": 356368,
          "annual_opex": 6000,
          "annual_net_cashflow": 350368,
          "simple_payback_years": 0.35,
          "irr_pct": 288.6,
          "discounted_payback_years": 0.37,
          "npv": 2204157
        }
      ]
    }
  ]
}
```

- `annual_gross_margin`, `annual_opex`, and `annual_net_cashflow` describe
  Year 1. `simple_payback_years`, `irr_pct`, `discounted_payback_years`, and
  `npv` use the full scenario-specific forecast cash-flow series.
- Payback fields are null when the investment does not pay back within the
  forecast horizon.

### GET /api/presets

Returns preset distributions.

- Existing proportional presets: flat, morning_peak, commuter_double_peak
- New editor presets: office, retail, overnight (each includes sessions and proportion)

### GET /api/charge-curves

Returns curve selector options for the frontend. Each option includes:

- id
- label
- description

### GET /api/example

Returns an example profile payload that the UI can load, including charge_curve_id.

## Troubleshooting

Port 8000 already in use:

```bash
uvicorn app:app --port 8001
```

Module import issues:

```bash
cd <repo-root>
python app.py
```

Validation failures:

- Hourly arrays must be length 24
- Hourly values must be non-negative
- Distribution must not be all zeros
