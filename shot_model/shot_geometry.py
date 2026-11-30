"""Deterministic spatial features for custom court locations.

Coordinates are feet relative to the basket: x is lateral and positive y runs
toward the opposite basket. Source shot coordinates have 0.1-foot precision.
These empirical provider-compatible boundaries reproduce the available
train/validation distance, basic-zone and area labels; they are not an official
court/officiating specification, nor a promise of exact labels for unseen points.

In particular, provider shot-type anomalies cannot be reconstructed by ordinary
geometry. Recorded-shot replay must retain the recorded shot_type and zones.
Custom input uses the documented geometric convention and does not silently
look up provider exceptions. Boundary inclusion here is a model-input convention,
not a claim about whether a player's foot touches a three-point line.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path

GEOMETRY_VERSION = "provider-compatible-geometry-v1"
COORDINATE_BOUNDS = {"x_ft": [-25.0, 25.0], "y_ft": [-5.25, 88.75]}
THREE_POINT_ZONES = {"Left Corner 3", "Right Corner 3", "Above the Break 3", "Backcourt"}
EPSILON = 1e-9


def _coordinate(value, name):
    if isinstance(value, bool):
        raise ValueError(f"{name} must be a finite coordinate in feet.")
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(f"{name} must be a finite coordinate in feet.") from exc
    low, high = COORDINATE_BOUNDS[name]
    if not math.isfinite(result) or not low <= result <= high:
        raise ValueError(f"{name} must be finite and in [{low}, {high}] feet.")
    return result


def derive_shot_geometry(x_ft, y_ft):
    """Return distance, shot type, basic zone and area for one custom location.

    Input coordinates are not rounded or snapped. The result has exactly the
    four spatial model fields. For historical replay, use stored provider fields.
    """
    x = _coordinate(x_ft, "x_ft")
    y = _coordinate(y_ft, "y_ft")
    radius = math.hypot(x, y)
    angle = abs(math.degrees(math.atan2(x, y)))
    side = "Left Side(L)" if x < 0 else "Right Side(R)"
    side_center = "Left Side Center(LC)" if x < 0 else "Right Side Center(RC)"

    if y >= 42:
        basic = "Backcourt"
    elif radius < 4:
        basic = "Restricted Area"
    elif abs(x) <= 8 and y <= 13.8:
        basic = "In The Paint (Non-RA)"
    elif y < 8.8 and x <= -22:
        basic = "Left Corner 3"
    elif y < 8.8 and x >= 22:
        basic = "Right Corner 3"
    elif radius >= 23.75:
        basic = "Above the Break 3"
    else:
        basic = "Mid-Range"

    # Provider area "Back Court(BC)" starts below the basic-zone Backcourt.
    # Preserve this observed distinction instead of forcing the labels to agree.
    if y >= 39.8:
        area = "Back Court(BC)"
    elif radius <= 8 + EPSILON:
        area = "Center(C)"
    elif radius <= 16 + EPSILON:
        area = "Center(C)" if angle <= 30 + EPSILON else side
    elif basic in {"Left Corner 3", "Right Corner 3"}:
        area = side
    elif radius >= 23.75:
        area = "Center(C)" if angle <= 18 + EPSILON else side_center
    elif angle <= 18 + EPSILON:
        area = "Center(C)"
    elif angle <= 54 + EPSILON:
        area = side_center
    else:
        area = side
    return {
        "shot_distance": math.floor(radius + EPSILON),
        "shot_type": "3PT Field Goal" if basic in THREE_POINT_ZONES else "2PT Field Goal",
        "shot_zone_basic": basic,
        "shot_zone_area": area,
    }


def audit_geometry(root):
    """Audit against existing development rows only, without reading outcomes."""
    import pandas as pd
    root = Path(root).resolve()
    if root.name != "EclipseHaydenPersonal":
        raise ValueError("Audit output belongs only in EclipseHaydenPersonal.")
    fields = ["shot_distance", "shot_type", "shot_zone_basic", "shot_zone_area"]
    columns = [
        "game_id", "game_event_id", "game_date", "split", "loc_x", "loc_y", "x_ft", "y_ft",
        *fields, "period", "minutes_remaining", "seconds_remaining", "seconds_remaining_period",
        "is_overtime", "is_late_fourth", "is_final_5_seconds_period", "shot_type_zone_mismatch",
    ]
    frame = pd.read_parquet(root / "data/processed/nba_shots_clean.parquet", columns=columns,
                            filters=[("split", "in", ["train", "validation"])])
    derived = pd.DataFrame([derive_shot_geometry(x, y) for x, y in
                            frame[["x_ft", "y_ft"]].itertuples(index=False, name=None)],
                           index=frame.index)
    mismatch = {field: derived[field].ne(frame[field]) for field in fields}
    ambiguous = {}
    for field in ["shot_type", "shot_zone_basic", "shot_zone_area"]:
        counts = frame.groupby(["loc_x", "loc_y"])[field].nunique()
        ambiguous[field] = int(counts.gt(1).sum())
    clock = frame.minutes_remaining * 60 + frame.seconds_remaining
    situation_checks = {
        "seconds_remaining_period": int(clock.ne(frame.seconds_remaining_period).sum()),
        "is_overtime": int(frame.period.gt(4).astype(int).ne(frame.is_overtime).sum()),
        "is_late_fourth": int((frame.period.eq(4) & clock.le(120)).astype(int).ne(frame.is_late_fourth).sum()),
        "is_final_5_seconds_period": int(clock.le(5).astype(int).ne(frame.is_final_5_seconds_period).sum()),
    }
    anomalies = frame.loc[mismatch["shot_type"],
                          ["game_id", "game_event_id", "split", "x_ft", "y_ft", "shot_type", "shot_zone_basic"]].copy()
    anomalies["geometry_shot_type"] = derived.loc[anomalies.index, "shot_type"]
    report = {
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "geometry_version": GEOMETRY_VERSION,
        "script_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "rows_audited": len(frame),
        "rows_by_split": {str(key): int(value) for key, value in frame.groupby("split").size().items()},
        "test_rows_read": 0,
        "outcome_columns_read": [],
        "unique_observed_coordinate_pairs": int(frame.groupby(["loc_x", "loc_y"]).ngroups),
        "ambiguous_provider_labels_at_identical_observed_coordinates": ambiguous,
        "mismatches": {field: int(mask.sum()) for field, mask in mismatch.items()},
        "shot_type_mismatches_by_split": {str(key): int(value) for key, value in
                                         frame.loc[mismatch["shot_type"]].groupby("split").size().items()},
        "shot_type_mismatches_equal_existing_type_zone_flags": bool(
            mismatch["shot_type"].equals(frame.shot_type_zone_mismatch)),
        "period_clock_and_derived_situation_mismatches": situation_checks,
        "provider_area_backcourt_but_basic_above_break_rows": int(
            (frame.shot_zone_area.eq("Back Court(BC)") & frame.shot_zone_basic.eq("Above the Break 3")).sum()),
        "custom_coordinate_bounds_ft": COORDINATE_BOUNDS,
        "custom_inputs_are_rounded": False,
        "recorded_replay_policy": "Keep the provider's distance, shot_type, basic zone and area, including anomalies.",
        "custom_policy": "Derive documented empirical geometric categories; do not silently reproduce provider exceptions.",
        "limitations": [
            "Rules were checked on existing training/validation data; no test-period geometry was inspected.",
            "Zero observed conflicting coordinate labels does not establish exact reconstruction for unseen coordinates.",
            "Custom coordinates can imply a different shot type near source anomalies or boundaries.",
            "Location alone does not establish actual foot position or an officiated shot value.",
            "Coordinates alone do not determine home/away, playoff status, season or player/opponent histories.",
        ],
        "provider_type_anomalies": anomalies.to_dict(orient="records"),
    }
    if any(report["mismatches"][field] for field in ["shot_distance", "shot_zone_basic", "shot_zone_area"]):
        raise AssertionError("Geometry unexpectedly disagrees with a development distance/zone/area label.")
    if any(situation_checks.values()):
        raise AssertionError("Period-clock situation reconstruction disagrees with source data.")
    if not report["shot_type_mismatches_equal_existing_type_zone_flags"]:
        raise AssertionError("Geometric shot-type differences are not the recorded provider flags.")
    output = root / "reports/shot_service/geometry_audit.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Audit custom spatial rules against development data only.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    result = audit_geometry(args.root)
    print(json.dumps({key: result[key] for key in [
        "rows_audited", "rows_by_split", "mismatches", "shot_type_mismatches_by_split",
        "period_clock_and_derived_situation_mismatches", "test_rows_read"]}, indent=2))
