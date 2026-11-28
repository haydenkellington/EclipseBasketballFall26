"""Portable smoke tests: python -m unittest shot_model.test_shot_model."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from shot_model import _read_verified
from shot_model import ShotModel

class ShotModelTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = ShotModel()
        cls.shot = dict(shooter_id='201939', opponent_team_id='1610612747', defender_id='2544',
                        x_ft=0, y_ft=24, period=1, clock='06:30', action_type='jump shot')

    def test_known_probability(self):
        result = self.model.predict(**self.shot)
        self.assertAlmostEqual(result['make_probability'], 0.40868612861655607, places=12)
        self.assertEqual(result['model_version'], '81ae706a7a30')
        self.assertEqual(result['data_through'], '2026-03-22')

    def test_neutral_averages_away_and_home(self):
        neutral = self.model.predict(**self.shot)['make_probability']
        away = self.model.predict(**self.shot, venue='away')['make_probability']
        home = self.model.predict(**self.shot, venue='home')['make_probability']
        self.assertAlmostEqual(neutral, (away + home) / 2, places=14)

    def test_overtime_grouping(self):
        shot = dict(self.shot, period=5, clock='03:00')
        one = self.model.build_features(**shot)
        shot['period'] = 7
        other = self.model.build_features(**shot)
        self.assertTrue(one.equals(other))

    def test_missing_defender(self):
        shot = dict(self.shot, defender_id=None)
        frame = self.model.build_features(**shot)
        self.assertTrue((frame.defender_prior_attempts == 0).all())
        self.assertTrue((frame.defender_has_history == 0).all())
        self.assertTrue(frame.notna().all().all())

    def test_corrupted_snapshot_rejected(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'snapshot.json.gz'
            path.write_bytes(b'corrupt')
            with self.assertRaisesRegex(ValueError, 'Snapshot hash'):
                _read_verified(path, '0' * 64, 'Snapshot')

    def test_invalid_inputs(self):
        for changes in ({'opponent_team_id': '1610612744'}, {'defender_id':'201939'},
                        {'clock':'12:99'}, {'period': 5, 'clock':'06:00'},
                        {'x_ft': 100}, {'action_type': 'dunk'}, {'venue': 'upstairs'}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.model.predict(**dict(self.shot, **changes))

if __name__ == '__main__':
    unittest.main()
