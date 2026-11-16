# AGENTS

## Purpose
This repository is an MVP for an EV charging bay demand model. It provides a FastAPI backend with a static frontend, and core calculation logic in `src/` for estimating required EV charging bays based on daily session counts, hourly demand distribution, service time, utilisation, and buffer.

## Key workflows
- Install dependencies: `pip install -r requirements.txt` (dev tools: `pip install -r requirements-dev.txt`)
- Run backend locally: `python app.py` (binds to 127.0.0.1; override with `HOST`/`PORT`)
- Alternative dev server: `uvicorn app:app --reload`
- Tests: `python -m pytest`; lint/format: `ruff check .` and `ruff format app.py api src test`; types: `mypy` (config in `pyproject.toml`, all run in CI)
- Frontend is served from `static/` and the FastAPI app exposes API endpoints under `/api/`

## Important files
- `app.py` - FastAPI app wiring (static mount, router, error handlers) and dev server entrypoint
- `api/schemas.py` - Pydantic request models and validation limits
- `api/routes.py` - API endpoints (plain `def`, so they run in the threadpool; no shared state)
- `api/services.py` - request resolution (hourly editor to per-day profiles) and Monte Carlo aggregation
- `api/errors.py` - error handlers; every error is JSON with a string `detail`
- `src/api_model.py` - glue layer that wires `DayProfile` to `BayCalculator`
- `src/day_profile.py` - hourly distribution profile logic and built-in presets
- `src/bay_calculator.py` - charge-curve physics and peak-concurrency bay sizing
- `src/bay_result.py` - calculation result container
- `src/power_calculator.py`, `src/investment_calculator.py`, `src/forecast_scenarios.py` - power, financial and 10-year forecast simulations
- `static/index.html`, `static/js/` (ES modules, entry `main.js`), `static/style.css` - frontend UI
- `test/` - unit and API tests
- `README.md` and `WEB_FRONTEND_README.md` - primary documentation for repo usage and frontend behavior

## Notes for AI agents
- Prefer using the documented `README.md` and `WEB_FRONTEND_README.md` for higher-level project context.
- Request validation is declarative in `api/schemas.py`; validation failures are HTTP 400 (not 422) because the frontend reads `detail` as a string.
- The model expects 24 hourly distribution values that sum close to 1.0.
- All randomness goes through a per-calculator `random.Random` (`BayCalculator.rng`, shared with derived calculators); never use the global `random` module. `profile.seed` makes a request reproducible.
- Module files are snake_case; classes stay PascalCase.
