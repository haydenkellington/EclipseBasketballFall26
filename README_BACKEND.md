# SHOT LAB: Python model API starter

This backend imports the existing `shot_model` package from Hayden's repository. It does not copy, retrain, or modify the saved classifier.

## Expected project layout

Run the API from the root of the `EclipseBasketballFall26` repository. The `shot_model/` folder must be at the same level as `backend/`.

```text
EclipseBasketballFall26/
├── .venv/
├── shot_model/
│   ├── __init__.py
│   ├── matchup_model.joblib
│   └── snapshot.json.gz
├── backend/
│   ├── __init__.py
│   └── main.py
└── requirements-backend.txt
```

## Install API dependencies (PowerShell)

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-backend.txt
```

## Start the API

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Keep that terminal open while using the frontend.

## Verify it

Open these URLs in a browser:

- `http://127.0.0.1:8000/api/health`
- `http://127.0.0.1:8000/api/catalog`
- `http://127.0.0.1:8000/docs`

`/api/health` should report 49 features and the pinned model version. `/api/catalog` returns the model's historical teams, players, and supported shot actions.

## API endpoints

- `GET /api/health`: model and snapshot status.
- `GET /api/catalog`: teams, players, and model-supported action types.
- `POST /api/predict`: one shot probability.
- `POST /api/compare`: ranks eligible players under one identical shot context.
- `POST /api/heatmap`: predicts all supplied court coordinates in a batch. Unsupported action/zone combinations return `available: false` instead of invented values.

## Important modelling choices

- Comparison predictions require a common shot location and action. A single default or hidden location would make the ranking hard to interpret, so the frontend should send the selected location/action explicitly.
- The comparison endpoint returns `zone_fg_pct` for the x-axis. This is the player's smoothed historical shooting percentage in the selected shot zone, not the old illustrative `creationIndex` or a fabricated TSA metric.
- The neutral venue setting averages the model's home and away predictions, matching Hayden's `ShotModel.predict()` behavior.
- Supported action strings must match the model catalog exactly: `jump shot`, `pullup`, `fadeaway`, `layup`, `dunk`, `turnaround`, `alley oop`, `hook`, `floating`, `step back` (actual list is returned by `/api/catalog`). There is no `All Actions` or `Catch & Shoot` output in this model.
- A heatmap cell is marked unavailable if the model has no training support for that action/zone combination. Do not fill unsupported cells with illustrative values.
- The snapshot is historical and frozen. The API does not provide live rosters or current-season information beyond its documented data-through date.

## Development CORS

The API permits local Vite development origins on ports 3000 and 5173. For deployment, configure allowed origins explicitly for the final frontend host.
