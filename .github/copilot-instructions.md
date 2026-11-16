# Copilot Instructions

This repository is a lightweight EV charging bay demand model with a FastAPI backend and static frontend.

## Primary goals
- Help maintain and extend the bay-sizing logic in `src/`
- Preserve the main API flow in `app.py`
- Keep frontend UI and validation behavior in `static/` aligned with the model

## Recommended entrypoints
- `pip install -r requirements.txt`
- `python app.py`
- `uvicorn app:app --reload`

## Key files
- `app.py` — FastAPI app wiring (static files, router, error handlers) and dev server entrypoint
- `api/schemas.py` — Pydantic request models and limits; `api/routes.py` — REST endpoints; `api/services.py` — profile resolution and aggregation
- `src/api_model.py` — profile/calculator wiring and execution
- `src/day_profile.py` — hourly distribution validation and presets
- `src/bay_calculator.py` — charge-curve physics and peak-concurrency bay sizing
- `static/index.html`, `static/js/` (ES modules, entry `main.js`), `static/style.css` — frontend interface

## Behavior notes
- `DayProfile` expects 24 hourly values that sum close to 1.0
- `BayCalculator` draws Poisson arrivals per hour, simulates each session's charge time plus buffer, and sizes bays to peak concurrent occupancy (sessions carry over between hours and wrap past midnight)
- All randomness uses a per-calculator `random.Random`; pass `profile.seed` for reproducible runs
- `app.py` returns `peak_bays`, `peak_hour`, and a summary object

## When modifying
- Keep frontend and backend model expectations consistent
- Validation lives in `api/schemas.py`; errors must stay HTTP 400 with a string `detail`
- Run `python -m pytest`, `ruff check .`, `ruff format app.py api src test` and `mypy` (see `requirements-dev.txt`)
- Preserve the simple MVP design; avoid over-engineering unless adding explicit features

## Documentation links
- `README.md` — overall project description
- `WEB_FRONTEND_README.md` — frontend usage and API contract
