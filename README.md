# EV Charging Demand Model (MVP)

Lightweight EV charging bay sizing model with a FastAPI backend and static frontend.

## Documentation

- README.md: project overview and architecture
- WEB_FRONTEND_README.md: frontend usage and detailed API contract

## Purpose

This MVP estimates how many charging bays are required from:

- Expected charging sessions per day
- Hourly demand shape
- Average service time
- Per-session buffer sampled from a normal distribution with mean 4 minutes and standard deviation 1 minute
- Optional charge-curve parameters (`profile.curve_preset`)

Bays are sized to **peak concurrency**: each hour's arrivals are Poisson with the
profile's expected rate and uniform within the hour; every session occupies a bay
for its simulated DC charge time plus buffer; the bays needed in an hour is the
highest number of simultaneously occupied bays during it, including vehicles still
charging from earlier hours (sessions running past midnight wrap onto the start of
the day). Monte Carlo runs are aggregated into medians and 95% confidence intervals.
It is intended as a transparent baseline that can be extended with richer forecasting inputs later.

## Current Capabilities

- Plain-English site appraisal for non-technical users: three questions (site
  type, weekday and weekend sessions, optional budget) lead to a recommendation
  with a Strong / Marginal / Not viable verdict, upfront cost, payback, 10-year
  value, a demand what-if (±20%), Lean / Balanced / Future-proof options and a
  10-year outlook; the full model stays available under "Detailed workings"
- Saved sites: save an appraisal under a site name (kept in the browser's local
  storage), reopen it to re-run with the same inputs, and compare two to four
  sites side by side (verdict, cost, payback, 10-year value, value per £1
  invested, demand what-ifs and the assumptions used)
- FastAPI API for running bay calculations
- Static browser UI served by the backend
- Interactive hourly distribution editor with sessions and proportion modes
- Day tabs (Mon-Sun), linked or customized-by-day behavior
- Copy-day and compare-day tools
- Presets (9-to-5, Retail, Roadside, Overnight)
- Drag-to-edit bars plus numeric hour-by-hour inputs
- Unified four-step planning workflow: Demand & Capacity, Hardware & Power,
  Financial Evaluation, and Executive Summary
- A sticky Site Configuration bar that keeps installed bays, charger count,
  peak power, service level, IRR, and NPV visible throughout the workflow
- Shared client-side site configuration that propagates the demand recommendation
  into charger sizing, grid requirements, financial analysis, and the executive
  recommendation
- Investment sensitivity centred on the recommended bay count, with scenario-specific
  10-year IRR, discounted payback, and NPV
- Executive infrastructure summary distinguishes the Year 1 installed grid
  requirement from the Year 10 base-case grid capacity and additional power
  capacity likely to be needed
- Editable 10-year scenario assumptions for downside, base-case, and upside
  growth, dwell time, and peak-arrival clustering

## Repository Structure

Important files and folders:

- app.py: FastAPI app factory (mounts static files, routes, error handlers) and dev server entrypoint
- api/schemas.py: Pydantic request models and validation limits
- api/routes.py: REST endpoints
- api/services.py: request-to-profile resolution and Monte Carlo aggregation
- api/errors.py: error handlers (all errors return JSON with a string `detail`)
- api/auth.py: optional per-person logins for a hosted copy
- src/api_model.py: glue layer between profile and calculator
- src/day_profile.py: distribution validation and presets
- src/bay_calculator.py: charge-curve physics and peak-concurrency bay sizing
- src/bay_result.py: result container and summary helpers
- src/power_calculator.py: peak power needs and charger load-balancing simulation
- src/power_result.py: power result containers
- src/investment_calculator.py: loss simulation and IRR/payback analysis per bay count
- src/investment_result.py: investment scenario result container
- src/forecast_scenarios.py: ten-year growth scenarios
- static/index.html: frontend structure
- static/js/: frontend ES modules (`main.js` is the entry point; `appraisal.js` and `recommendation.js` for the site appraisal screens, `saved-sites.js` for saving and comparing sites, `views.js` for screen switching, `detailed.js` plus one module per tab for the detailed workings, and state, API client, charts and escaping helpers)
- static/style.css: frontend styling
- test/: unit and API tests (`pytest`)
- WEB_FRONTEND_README.md: frontend and API contract details

## Quick Start

1. Install dependencies

```bash
pip install -r requirements.txt
```

2. Run the app

```bash
python app.py
```

The server binds to `127.0.0.1:8000` by default; set `HOST` and `PORT` to change
this (for example `HOST=0.0.0.0` to expose it on the network).

Alternative dev server:

```bash
uvicorn app:app --reload
```

3. Open in browser

http://localhost:8000

## Sharing with testers

Set `TESTER_LOGINS` to give each person their own login. The browser then asks for a
name and password before showing anything, including the API. Separate logins with
commas or new lines; passwords need at least 12 characters and cannot contain commas:

```bash
TESTER_LOGINS="alice:<password>,bob:<password>" python app.py
```

Without `TESTER_LOGINS` the app is open, which is fine on your own computer. Only use
logins over HTTPS (hosting services provide it), and never commit passwords.

To host on [Render](https://render.com), create a Web Service from this repository:

- Build command: `pip install -r requirements.txt`
- Start command: `HOST=0.0.0.0 python app.py`
- Environment variable: `TESTER_LOGINS` (the app refuses to start on Render without it)

To add or remove someone, edit `TESTER_LOGINS` and redeploy. Appraisals are
CPU-heavy, so use a plan with at least one full CPU.

## Development

```bash
pip install -r requirements-dev.txt
python -m pytest        # tests
ruff check . && ruff format app.py api src test   # lint and format
mypy                    # type check
```

CI (`.github/workflows/tests.yml`) runs the same checks. Reference papers placed in
`docs/*.pdf` are git-ignored.

## API Overview

### POST /api/calculate

Calculates hourly and peak bay demand.

Accepted profile formats:

- Legacy: profile.hourly_dist as 24-value distribution
- New: profile.hourly_editor with day-based editor data
- Optional fields:
	- profile.charge_curve_id (only `dc_fast` is supported)
	- profile.curve_preset (overrides of the charge-curve parameters)
	- profile.simulation_runs (1-1000)
	- profile.seed (integer; the same inputs and seed give identical results)

Returns:

- results: 24 hourly rows with sessions, utilisation, bays_needed
- peak_bays
- peak_hour
- summary object
- active_day, day_order, day_results
- overall_peak_bays, peak_day
- charge_curve_id

### GET /api/presets

Returns built-in profile presets, including:

- flat
- morning_peak
- commuter_double_peak
- office (sessions and proportion)
- retail (sessions and proportion)
- overnight (sessions and proportion)

### GET /api/charge-curves

Returns available charge-curve options for frontend selector binding:

- dc_fast (the only supported curve)

### GET /api/example

Returns an example profile and calculator payload.

For complete request and response examples, see WEB_FRONTEND_README.md.

## Notes

- Hourly arrays must contain exactly 24 non-negative values.
- Any input hourly values are normalized before calculation.
- In sessions editor mode, total sessions are inferred from the selected active day.
- The calculator samples one buffer value per session from a truncated normal distribution with mean 4 minutes and standard deviation 1 minute.
- Request validation is declarative (Pydantic); any invalid request returns HTTP 400 with a string `detail`. Unexpected failures return HTTP 500 with a generic message and are logged server-side.
- Limits: up to 10,000 sessions per day, 1,000 simulation runs, 1,000 bays.
- The calculator uses a fixed DC-only model with an internal per-session buffer distribution. Arrival SOC, target SOC and minimum session length are part of the curve preset.
- Simulation endpoints run in the server threadpool and keep no shared state between requests.

## Next Steps

- Add CSV export for hourly results

## Contributing

Contributions and suggestions are welcome.
