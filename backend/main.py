from __future__ import annotations

from typing import Any, Literal
import math
import os
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from threadpoolctl import threadpool_limits

from shot_model import ShotModel
from shot_model.shot_geometry import derive_shot_geometry


# Load the frozen model once when the API process starts.
model = ShotModel()
raw_catalog = model.catalog()


def _as_id(value: Any) -> str:
    return str(value).strip()


def _team_display(team: dict[str, Any], team_id: str) -> tuple[str, str]:
    name = (
        team.get("name")
        or team.get("full_name")
        or team.get("team_name")
        or team.get("nickname")
        or team.get("abbreviation")
        or f"Team {team_id}"
    )
    abbreviation = (
        team.get("abbreviation")
        or team.get("abbr")
        or team.get("tricode")
        or team.get("short_name")
        or str(name)[:3].upper()
    )
    return str(name), str(abbreviation)


_TEAMS_BY_ID: dict[str, dict[str, Any]] = {
    _as_id(team["id"]): team for team in raw_catalog.get("teams", [])
}


def _normalise_catalog() -> dict[str, Any]:
    teams: list[dict[str, str]] = []
    for team_id, team in _TEAMS_BY_ID.items():
        name, abbreviation = _team_display(team, team_id)
        teams.append({"id": team_id, "name": name, "abbreviation": abbreviation})
    teams.sort(key=lambda item: item["name"].casefold())

    players: list[dict[str, Any]] = []
    for player in raw_catalog.get("players", []):
        player_id = _as_id(player["id"])
        team_id = _as_id(player.get("team_id", ""))
        team = _TEAMS_BY_ID.get(team_id, {})
        team_name, team_abbreviation = _team_display(team, team_id) if team else ("Unknown team", "â€”")
        players.append(
            {
                "id": player_id,
                "name": str(player.get("name") or f"Player {player_id}"),
                "team_id": team_id,
                "team": team_name,
                "team_abbr": team_abbreviation,
                # The model snapshot does not guarantee jersey numbers or positions.
                "number": str(player.get("number") or player.get("jersey_number") or "â€”"),
                "position": str(player.get("position") or player.get("pos") or "â€”"),
            }
        )
    players.sort(key=lambda item: (item["name"].casefold(), item["id"]))

    return {
        "as_of": raw_catalog.get("as_of"),
        "data_through": raw_catalog.get("data_through"),
        "teams": teams,
        "players": players,
        "action_types": list(raw_catalog.get("action_types", [])),
    }


catalog = _normalise_catalog()
_PLAYERS_BY_ID = {player["id"]: player for player in catalog["players"]}


class PredictionInput(BaseModel):
    shooter_id: str
    opponent_team_id: str
    defender_id: str | None = None
    x_ft: float = Field(ge=-25.0, le=25.0)
    y_ft: float = Field(ge=-5.25, le=88.75)
    period: int = Field(ge=1, le=10)
    clock: str
    action_type: str
    venue: Literal["neutral", "home", "away"] = "neutral"


class ComparisonInput(BaseModel):
    offensive_team_id: str | None = None
    opponent_team_id: str
    defender_id: str | None = None
    x_ft: float = Field(ge=-25.0, le=25.0)
    y_ft: float = Field(ge=-5.25, le=88.75)
    period: int = Field(ge=1, le=10)
    clock: str
    action_type: str
    venue: Literal["neutral", "home", "away"] = "neutral"


class HeatmapLocation(BaseModel):
    id: str
    x_ft: float = Field(ge=-25.0, le=25.0)
    y_ft: float = Field(ge=-5.25, le=41.75)


class HeatmapInput(BaseModel):
    shooter_id: str
    opponent_team_id: str
    defender_id: str | None = None
    period: int = Field(ge=1, le=10)
    clock: str
    action_type: str
    venue: Literal["neutral", "home", "away"] = "neutral"
    locations: list[HeatmapLocation] = Field(min_length=1, max_length=500)


app = FastAPI(
    title="SHOT LAB Prediction API",
    description="Inference API for Hayden's frozen 49-feature NBA shot-make model.",
    version="1.0.0",
)

allowed_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
for origin in os.getenv("FRONTEND_URL", "").split(","):
    origin = origin.strip().rstrip("/")
    if origin and origin not in allowed_origins:
        allowed_origins.append(origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def _check_action(action_type: str) -> str:
    action = action_type.strip().lower()
    if action not in raw_catalog.get("action_types", []):
        choices = ", ".join(raw_catalog.get("action_types", []))
        raise HTTPException(status_code=422, detail=f"Unsupported shot action. Use one of: {choices}")
    return action


def _check_period_clock(period: int, clock: str) -> None:
    # Let ShotModel enforce the exact MM:SS and regulation/overtime clock limits.
    if not isinstance(clock, str) or not clock.strip():
        raise HTTPException(status_code=422, detail="clock must be provided as MM:SS.")
    if not 1 <= period <= 10:
        raise HTTPException(status_code=422, detail="period must be between 1 and 10.")


def _build_features(
    *, shooter_id: str, opponent_team_id: str, defender_id: str | None,
    x_ft: float, y_ft: float, period: int, clock: str,
    action_type: str, venue: str,
) -> pd.DataFrame:
    try:
        return model.build_features(
            shooter_id=shooter_id,
            opponent_team_id=opponent_team_id,
            defender_id=defender_id,
            x_ft=x_ft,
            y_ft=y_ft,
            period=period,
            clock=clock,
            action_type=action_type,
            venue=venue,
        )
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _predict_feature_frames(frames: list[pd.DataFrame]) -> list[list[float]]:
    """Run multiple already-built feature rows through the same saved estimator."""
    if not frames:
        return []
    lengths = [len(frame) for frame in frames]
    batch = pd.concat(frames, ignore_index=True)
    # Respect the exact feature ordering saved with Hayden's estimator.
    batch = batch[model.bundle["features"]]
    with threadpool_limits(limits=4):
        flat_probabilities = model.bundle["estimator"].predict_proba(batch)[:, 1]
    grouped: list[list[float]] = []
    offset = 0
    for length in lengths:
        grouped.append([float(v) for v in flat_probabilities[offset:offset + length]])
        offset += length
    return grouped


def _probability_response(probabilities: list[float]) -> float:
    # Neutral venue creates two feature rows; the model's own predict() averages them.
    return float(sum(probabilities) / len(probabilities))


def _history_from_features(frame: pd.DataFrame) -> dict[str, int | float]:
    row = frame.iloc[0]
    fields = (
        "player_prior_attempts",
        "player_zone_prior_attempts",
        "opponent_prior_attempts",
        "opponent_zone_prior_attempts",
        "defender_prior_attempts",
        "defender_zone_prior_attempts",
    )
    output: dict[str, int | float] = {}
    for field in fields:
        if field in row.index:
            value = row[field]
            output[field] = int(value) if math.isfinite(float(value)) else 0
    return output


def _player_result(player_id: str, probability: float, frame: pd.DataFrame) -> dict[str, Any]:
    player = _PLAYERS_BY_ID[player_id]
    row = frame.iloc[0]
    zone_rate = float(row["player_zone_prior_fg_pct_smoothed"])
    return {
        **player,
        "make_probability": probability,
        "make_probability_pct": probability * 100.0,
        # This x-axis is a real model input, not the old illustrative creation score.
        "zone_fg_pct": zone_rate * 100.0,
        "zone_prior_attempts": int(row["player_zone_prior_attempts"]),
        "prior_attempts": int(row["player_prior_attempts"]),
        "history": _history_from_features(frame),
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model_version": "81ae706a7a30",
        "model_type": "scikit-learn HistGradientBoostingClassifier",
        "feature_count": len(model.bundle["features"]),
        "as_of": catalog.get("as_of"),
        "data_through": catalog.get("data_through"),
    }


@app.get("/api/catalog")
def get_catalog() -> dict[str, Any]:
    return catalog


@app.post("/api/predict")
def predict_one(payload: PredictionInput) -> dict[str, Any]:
    action = _check_action(payload.action_type)
    _check_period_clock(payload.period, payload.clock)
    try:
        result = model.predict(
            shooter_id=payload.shooter_id,
            opponent_team_id=payload.opponent_team_id,
            defender_id=payload.defender_id,
            x_ft=payload.x_ft,
            y_ft=payload.y_ft,
            period=payload.period,
            clock=payload.clock,
            action_type=action,
            venue=payload.venue,
        )
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return result


@app.post("/api/compare")
def compare_players(payload: ComparisonInput) -> dict[str, Any]:
    action = _check_action(payload.action_type)
    _check_period_clock(payload.period, payload.clock)

    if payload.opponent_team_id not in _TEAMS_BY_ID:
        raise HTTPException(status_code=422, detail="Choose a defensive team from the model catalog.")
    if payload.offensive_team_id and payload.offensive_team_id not in _TEAMS_BY_ID:
        raise HTTPException(status_code=422, detail="Choose an offensive team from the model catalog.")
    if payload.offensive_team_id == payload.opponent_team_id:
        raise HTTPException(status_code=422, detail="Offensive and defensive teams must be different.")
    if payload.defender_id is not None:
        defender = _PLAYERS_BY_ID.get(payload.defender_id)
        if defender is None:
            raise HTTPException(status_code=422, detail="Choose a defender from the model catalog.")
        if defender["team_id"] != payload.opponent_team_id:
            raise HTTPException(status_code=422, detail="The selected defender must belong to the defensive team.")

    candidates = [
        player for player in catalog["players"]
        if player["team_id"] != payload.opponent_team_id
        and (not payload.offensive_team_id or player["team_id"] == payload.offensive_team_id)
    ]
    if not candidates:
        raise HTTPException(status_code=422, detail="No eligible shooters were found for these teams.")

    feature_frames: list[pd.DataFrame] = []
    included_players: list[dict[str, Any]] = []
    skipped = 0
    for player in candidates:
        try:
            frame = model.build_features(
                shooter_id=player["id"],
                opponent_team_id=payload.opponent_team_id,
                defender_id=payload.defender_id,
                x_ft=payload.x_ft,
                y_ft=payload.y_ft,
                period=payload.period,
                clock=payload.clock,
                action_type=action,
                venue=payload.venue,
            )
            feature_frames.append(frame)
            included_players.append(player)
        except (ValueError, KeyError):
            # A player without the required historical context is not ranked.
            skipped += 1

    if not feature_frames:
        raise HTTPException(
            status_code=422,
            detail="The model has no supported historical records for this action and location.",
        )

    grouped_probabilities = _predict_feature_frames(feature_frames)
    ranked: list[dict[str, Any]] = []
    for player, frame, probabilities in zip(included_players, feature_frames, grouped_probabilities):
        result = _player_result(player["id"], _probability_response(probabilities), frame)
        ranked.append(result)

    ranked.sort(key=lambda item: item["make_probability"], reverse=True)
    return {
        "players": ranked,
        "evaluated_count": len(ranked),
        "skipped_count": skipped,
        "model_version": "81ae706a7a30",
        "as_of": catalog.get("as_of"),
        "data_through": catalog.get("data_through"),
        "comparison_context": {
            "opponent_team_id": payload.opponent_team_id,
            "defender_id": payload.defender_id,
            "x_ft": payload.x_ft,
            "y_ft": payload.y_ft,
            "period": payload.period,
            "clock": payload.clock,
            "action_type": action,
            "venue": payload.venue,
        },
    }


@app.post("/api/heatmap")
def heatmap(payload: HeatmapInput) -> dict[str, Any]:
    action = _check_action(payload.action_type)
    _check_period_clock(payload.period, payload.clock)
    if payload.shooter_id not in _PLAYERS_BY_ID:
        raise HTTPException(status_code=422, detail="Choose a shooter from the model catalog.")
    if payload.opponent_team_id not in _TEAMS_BY_ID:
        raise HTTPException(status_code=422, detail="Choose an opposing team from the model catalog.")
    if payload.shooter_id not in _PLAYERS_BY_ID:
        raise HTTPException(status_code=422, detail="Choose a shooter from the model catalog.")
    if _PLAYERS_BY_ID[payload.shooter_id]["team_id"] == payload.opponent_team_id:
        raise HTTPException(status_code=422, detail="Offense and defense must be different teams.")
    if payload.defender_id is not None:
        defender = _PLAYERS_BY_ID.get(payload.defender_id)
        if defender is None or defender["team_id"] != payload.opponent_team_id:
            raise HTTPException(status_code=422, detail="The selected defender must belong to the defensive team.")

    valid_frames: list[pd.DataFrame] = []
    valid_locations: list[HeatmapLocation] = []
    cells: dict[str, dict[str, Any]] = {}
    for location in payload.locations:
        geometry = derive_shot_geometry(location.x_ft, location.y_ft)
        display = {
            "id": location.id,
            "x_ft": location.x_ft,
            "y_ft": location.y_ft,
            "distance_ft": math.hypot(location.x_ft, location.y_ft),
            "shot_distance": geometry["shot_distance"],
            "shot_type": geometry["shot_type"],
            "zone": geometry["shot_zone_basic"],
            "shot_zone_area": geometry["shot_zone_area"],
            "make_probability": None,
            "make_probability_pct": None,
            "available": False,
            "unavailable_reason": None,
        }
        try:
            frame = model.build_features(
                shooter_id=payload.shooter_id,
                opponent_team_id=payload.opponent_team_id,
                defender_id=payload.defender_id,
                x_ft=location.x_ft,
                y_ft=location.y_ft,
                period=payload.period,
                clock=payload.clock,
                action_type=action,
                venue=payload.venue,
            )
            valid_frames.append(frame)
            valid_locations.append(location)
            cells[location.id] = display
        except ValueError as exc:
            message = str(exc)
            if "no training examples" in message.lower() or "cannot be in a three-point zone" in message.lower():
                display["unavailable_reason"] = "No training support for this action in this shot zone."
                cells[location.id] = display
            else:
                raise HTTPException(status_code=422, detail=message) from exc
        except KeyError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    if valid_frames:
        grouped_probabilities = _predict_feature_frames(valid_frames)
        for location, frame, probabilities in zip(valid_locations, valid_frames, grouped_probabilities):
            probability = _probability_response(probabilities)
            cells[location.id].update(
                {
                    "make_probability": probability,
                    "make_probability_pct": probability * 100.0,
                    "available": True,
                    "unavailable_reason": None,
                }
            )

    ordered_cells = [cells[location.id] for location in payload.locations]
    return {
        "cells": ordered_cells,
        "cell_count": len(ordered_cells),
        "available_count": sum(1 for cell in ordered_cells if cell["available"]),
        "model_version": "81ae706a7a30",
        "data_through": catalog.get("data_through"),
    }
