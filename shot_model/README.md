# Shot probability model

Predict an NBA shot's make probability from the shooter, opponent, defender, shot location, period, clock, and shot action. The package builds the model's features automatically.

## Setup

From the repository root, use Python 3.13:

```bash
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r shot_model/requirements.txt
```

On Windows, create the environment with `py -3.13 -m venv .venv` and activate it with `.venv\Scripts\activate`.

## Predict

```python
from shot_model import ShotModel

model = ShotModel()
result = model.predict(
    shooter_id="201939",           # Stephen Curry
    opponent_team_id="1610612747", # Los Angeles Lakers
    defender_id="2544",            # LeBron James
    x_ft=0,
    y_ft=24,
    period=1,
    clock="06:30",
    action_type="jump shot",
    venue="neutral",
)
print(result["make_probability"])
```

`result` also includes the model version, data-through date, shot details, and supporting history. Use `model.catalog()` to find player and team IDs. Coordinates are feet from the basket: negative `x_ft` is left, positive `y_ft` points toward the opposite basket. The clock is the period clock.

This is a frozen development snapshot **as of March 23, 2026**, using earlier-date histories and 2025–26 roster appearances through March 22. Predictions represent hypothetical regular-season matchups. It is not a live roster or current-season prediction service. The model has not been calibrated or evaluated on the reserved test period.

See [PROVENANCE.md](PROVENANCE.md) for how the model was built, its data sources, and validation results.
