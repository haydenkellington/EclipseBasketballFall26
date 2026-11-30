"""Portable inference for the frozen March 2026 Shot Lab model."""
from __future__ import annotations

import gzip
import hashlib
import json
import math
from pathlib import Path
import re

import joblib
import pandas as pd
from threadpoolctl import threadpool_limits

from .shot_actions import group_period
from .shot_geometry import derive_shot_geometry

_DIR = Path(__file__).resolve().parent
_MODEL_HASH = '81ae706a7a301f15bb8bc7c85d99d75e6c9246877e998da6b9cc10ef8651174d'
_SNAPSHOT_HASH = 'cf6600ce5377ffd96d42219d4cb68d3e1e1f9aca5569addc4a116fe72f5d1900'


def _read_verified(path, expected, label):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'{label} hash does not match the pinned package.')
    return data


def _id(value):
    if isinstance(value, bool):
        raise ValueError('IDs must be numeric.')
    text = str(value).strip()
    if isinstance(value, float) and math.isfinite(value) and value.is_integer():
        text = str(int(value))
    if not re.fullmatch(r'\d+', text):
        raise ValueError('IDs must be numeric.')
    return text


class ShotModel:
    """Make probabilities for the fixed historical roster and snapshot."""

    def __init__(self):
        raw = _read_verified(_DIR / 'snapshot.json.gz', _SNAPSHOT_HASH, 'Snapshot')
        self.snapshot = json.loads(gzip.decompress(raw))
        model_path = _DIR / 'matchup_model.joblib'
        _read_verified(model_path, _MODEL_HASH, 'Model')
        self.bundle = joblib.load(model_path)
        if self.bundle['features'] != self.snapshot['features'] or len(self.bundle['features']) != 49:
            raise ValueError('Model and snapshot feature schemas do not match.')
        self._support = {(r['action'], r['zone'], r['shot_type']): r['shots']
                         for r in self.snapshot['action_support']}

    def catalog(self):
        """Return the fixed roster and action categories, with NBA IDs."""
        return {
            'as_of': self.snapshot['as_of'],
            'data_through': self.snapshot['data_through'],
            'teams': [{'id': key, **value} for key, value in self.snapshot['teams'].items()],
            'players': sorted([{'id': key, **value} for key, value in self.snapshot['players'].items()],
                              key=lambda player: (-player['points'], player['name'])),
            'action_types': list(self.snapshot['action_types']),
        }

    def build_features(self, *, shooter_id, opponent_team_id, x_ft, y_ft, period, clock,
                       action_type, defender_id=None, venue='neutral'):
        """Return the exact 49 input columns; neutral returns away and home rows."""
        shooter_id, opponent_team_id = _id(shooter_id), _id(opponent_team_id)
        defender_id = _id(defender_id) if defender_id is not None else None
        players, teams = self.snapshot['players'], self.snapshot['teams']
        if shooter_id not in players or opponent_team_id not in teams:
            raise ValueError('Choose a shooter and opponent from the historical catalog.')
        if players[shooter_id]['team_id'] == opponent_team_id:
            raise ValueError('Offense and defense must be different teams.')
        if defender_id is not None and (defender_id not in players or
                                         players[defender_id]['team_id'] != opponent_team_id):
            raise ValueError('Defender must belong to the selected historical opponent roster.')
        if not isinstance(action_type, str):
            raise ValueError('Choose an available shot action.')
        action = action_type.strip().lower()
        if action not in self.snapshot['action_types']:
            raise ValueError('Choose an available shot action.')
        geometry = derive_shot_geometry(x_ft, y_ft)
        zone, kind = geometry['shot_zone_basic'], geometry['shot_type']
        if action in {'dunk', 'layup', 'hook', 'alley oop'} and kind == '3PT Field Goal':
            raise ValueError('Dunks, layups, hooks and alley oops cannot be in a three-point zone.')
        support = self._support.get((action, zone, kind), 0)
        if not support:
            raise ValueError('This action and shot zone have no training examples.')
        period = group_period(period)
        match = re.fullmatch(r'(\d{1,2}):(\d{2})', str(clock))
        if not match or int(match[2]) > 59:
            raise ValueError('clock must use MM:SS with seconds from 00 to 59.')
        seconds = int(match[1]) * 60 + int(match[2])
        if seconds > (300 if period > 4 else 720):
            raise ValueError('clock exceeds 12:00 in regulation or 05:00 in overtime.')
        if venue not in ('neutral', 'home', 'away'):
            raise ValueError('venue must be neutral, home or away.')
        state = self.snapshot
        row = {
            **geometry, 'x_ft': float(x_ft), 'y_ft': float(y_ft), 'period': period,
            'seconds_remaining_period': seconds, 'is_overtime': int(period > 4),
            'is_late_fourth': int(period == 4 and seconds <= 120),
            'is_final_5_seconds_period': int(seconds <= 5), 'is_playoffs': 0,
            'season': state['season'], 'action_type': action,
            **state['player_history'][shooter_id][zone],
            **state['opponent_history'][opponent_team_id][zone],
            **state['player_context'][shooter_id],
            **state['defender_history'][defender_id or '__missing__'][zone],
        }
        homes = (0, 1) if venue == 'neutral' else (int(venue == 'home'),)
        return pd.DataFrame([{**row, 'is_home': home} for home in homes])[self.bundle['features']]

    def predict(self, *, shooter_id, opponent_team_id, x_ft, y_ft, period, clock,
                action_type, defender_id=None, venue='neutral'):
        features = self.build_features(shooter_id=shooter_id, opponent_team_id=opponent_team_id,
                                       x_ft=x_ft, y_ft=y_ft, period=period, clock=clock,
                                       action_type=action_type, defender_id=defender_id, venue=venue)
        with threadpool_limits(limits=4):
            values = self.bundle['estimator'].predict_proba(features)[:, 1]
        row = features.iloc[0]
        return {
            'make_probability': float(values.mean()), 'model_version': _MODEL_HASH[:12],
            'as_of': self.snapshot['as_of'], 'data_through': self.snapshot['data_through'],
            'shot': {name: (int(row[name]) if name == 'shot_distance' else str(row[name]))
                     for name in ('shot_distance', 'shot_type', 'shot_zone_basic', 'shot_zone_area', 'action_type')},
            'history': {name: int(row[name]) for name in
                        ('player_prior_attempts', 'player_zone_prior_attempts',
                         'opponent_prior_attempts', 'opponent_zone_prior_attempts',
                         'defender_prior_attempts', 'defender_zone_prior_attempts')},
        }
