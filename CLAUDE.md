# CLAUDE.md

Guidance for Claude Code when working in this repository. See also `AGENTS.md`,
`README.md` (overview, architecture) and `WEB_FRONTEND_README.md` (UI behaviour and
full API request/response contract).

## What this is

An MVP EV charging site planning tool. A FastAPI backend runs Monte Carlo
simulations that size DC charging bays to **peak concurrency**, then derives power
(charger/grid) requirements, investment returns (IRR, NPV, payback) and 10-year
demand forecasts. A no-build static frontend (vanilla ES modules) has three screens:

1. **Site appraisal** — the landing screen, written for a non-technical real estate
   manager: site type, weekday/weekend sessions, optional budget and assumptions.
2. **Recommendation** — verdict, headline figures, demand what-if, Lean / Balanced /
   Future-proof options and a 10-year outlook, all in plain English.
3. **Detailed workings** — the original four-step model (Demand & Capacity →
   Hardware & Power → Financial Evaluation → Executive Summary).

Keep user-facing copy on the first two screens free of jargon (no "NPV", "IRR",
"service level", scenario code names); the detailed view may use technical terms.

## Commands

```bash
pip install -r requirements-dev.txt      # runtime + pytest, ruff, mypy, httpx
python app.py                            # serves http://127.0.0.1:8000 (HOST/PORT env vars override)
uvicorn app:app --reload                 # dev server with reload

python -m pytest                         # all tests (testpaths = test/)
python -m pytest test/test_api.py -k Calculate   # a single file / test
ruff check .                             # lint
ruff format app.py api src test          # format (CI runs with --check)
mypy                                     # type check (files configured in pyproject.toml)
```

CI (`.github/workflows/tests.yml`, Python 3.13) runs ruff check, ruff format
--check, mypy and pytest. Run all four before considering a change done. Target
Python is 3.10+ (ruff/mypy config), so avoid newer-only syntax.

## Architecture

```
static/ (ES modules)  --fetch JSON-->  api/routes.py  -->  api/services.py  -->  src/ (simulation core)
```

- `app.py` — app factory: mounts `static/`, includes the router, registers error handlers.
- `api/schemas.py` — Pydantic request models; **all validation and limits live here**
  (10,000 sessions/day, 1,000 simulation runs, 1,000 bays, 24-value hourly arrays).
- `api/routes.py` — endpoints: `POST /api/calculate`, `/api/power-simulation`,
  `/api/investment`, `/api/forecast-scenarios`; `GET /api/presets`,
  `/api/charge-curves`, `/api/example`, and `/` (index.html).
- `api/services.py` — resolves a profile (legacy `hourly_dist` or day-based
  `hourly_editor`) into `{day: (total_sessions, normalized_dist)}`, builds
  calculators, and aggregates Monte Carlo runs into medians / mean / 95% CI.
- `api/errors.py` — every error is JSON `{"detail": "<string>"}`; validation
  errors are **HTTP 400 (not 422)**; unexpected errors are 500 with a generic message.
- `api/auth.py` — optional HTTP Basic logins from the `TESTER_LOGINS` env var, covering
  every route and static file; open when unset, but refuses to start on Render unset.
- `src/bay_calculator.py` — core physics: samples battery size, peak kW, arrival/target
  SOC, integrates a tapered charge curve to get session duration, adds a buffer
  (normal, mean 4 min, sd 1 min, clamped ≥ 0), draws Poisson arrivals per hour
  (uniform within the hour) and computes peak concurrent occupancy per hour,
  carrying sessions across hours and wrapping past midnight.
- `src/api_model.py` — thin glue wiring `DayProfile` to `BayCalculator`/`PowerCalculator`.
- `src/day_profile.py` — 24-hour distribution (must sum ≈ 1.0) plus built-in presets.
- `src/power_calculator.py` — peak power needs and charger load-balancing simulation.
- `src/investment_calculator.py` — finite-capacity loss simulation (arrivals finding
  all bays busy are lost) and cash-flow metrics per candidate bay count.
- `src/forecast_scenarios.py` — three 10-year scenarios (Government Policy Drift /
  Steady Mandate base case / Accelerated Adoption). It derives per-year profiles and
  curve overrides and feeds them into the existing calculators unchanged.
- `*_result.py` — result containers with `to_dict()` for JSON responses.

Frontend (`static/js/`, entry `main.js`): `views.js` (screen switching),
`appraisal.js` (form, validation, and the sequential appraisal run),
`recommendation.js` (recommendation screen, demand what-if, outlook SVG chart,
`buildAppraisalSnapshot` for saving), `saved-sites.js` (save dialog, saved-sites
list and side-by-side comparison; records in `localStorage` under
`ev-site-appraisal.saved-sites.v1`, so bump the key if the record shape changes
incompatibly),
`detailed.js` (completes skipped analyses when the detailed view opens); one module
per tab of the detailed view (`bays.js`, `power.js`,
`investment.js`, `forecast.js`, `executive.js`), `distribution.js` (hourly editor),
`state.js` (constants, defaults, shared `siteConfiguration` store),
`planning-services.js` (pub/sub store + derived metrics), `bus.js` (named actions so
tabs can trigger each other without circular imports), `api.js` (fetch helpers that
surface `detail` as the error message), `charts.js`, `dom.js`, `format.js`.

Each analysis module exposes a `request*`/`run*` function that throws (used by the
appraisal, awaited step by step) and a `handle*` wrapper that shows errors in its
tab (used by the detailed view's buttons and debounced background chain). The
appraisal runs only the base-case investment (`scenario_ids`) for speed; the result
is marked `state.investmentResultPartial` and the detailed view completes it.
The investment analysis always uses `whole_week: true` so weekday and weekend
demand both feed annual figures. Default assumptions (cost per bay £120,000 etc.)
live in the detailed view's inputs in `index.html`; the appraisal form copies them.

## Rules and conventions

- **Randomness:** never use the global `random` module. All draws go through the
  per-calculator `random.Random` (`BayCalculator.rng`); pass it (`rng=...`) to
  derived calculators so one request shares one stream. `profile.seed` must keep
  results reproducible — tests rely on this.
- **Statelessness:** simulation endpoints are plain `def` (run in the threadpool)
  and build their own model/calculator per request. Don't introduce module-level
  mutable state or make them `async def`.
- **Validation:** add new limits/rules declaratively in `api/schemas.py`. Keep error
  responses HTTP 400 with a string `detail`; the frontend displays it directly.
- **Front/back consistency:** some data is duplicated and must be changed in both
  places — editor presets (`PRESET_SESSIONS` in `api/routes.py` and `PRESETS` in
  `static/js/state.js`), charge-curve parameter defaults (`BayCalculator.CURVE_PRESETS`
  vs `CURVE_PARAMETERS` in `state.js`), and forecast scenario defaults
  (`forecast_scenarios.py` vs `FORECAST_SCENARIOS` in `state.js`).
- **Only `dc_fast`** is a supported charge curve.
- **Verdict rule** (`InvestmentVerdictService` in `planning-services.js`): Strong =
  discounted payback ≤ 5 years and NPV > 0; Marginal = pays back within 10 years;
  Not viable otherwise.
- When changing an API request/response shape, update `WEB_FRONTEND_README.md`
  (and `README.md` if user-facing) and the API tests in `test/test_api.py`.
- Python: snake_case modules, PascalCase classes, line length 88, ruff rules
  `E F I B UP N`. Tests are `unittest.TestCase` classes run via pytest, using
  FastAPI's `TestClient` with small `simulation_runs` and a fixed `seed`.
- Frontend: plain ES modules, no bundler or framework; escape any user/API text
  inserted into HTML with `escapeHtml` from `format.js`.
- Keep the MVP simple; avoid new dependencies or abstractions unless a feature needs them.
- `docs/*.pdf` is git-ignored (reference papers); `docs/charge_curve_explainer.ipynb`
  explains the charge-curve model and is excluded from ruff.
