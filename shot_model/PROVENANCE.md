# Model provenance

This is the fixed 49-feature gradient-boosted shot-make model used by Shot Lab, version `81ae706a7a30`. Its input features describe shot location and game situation (14), the shooter's previous shooting (7), the opposing team's previous shooting allowed (6), player free throws, minutes and usage (15), grouped shot action (1), and individual defender-attributed shot history (6).

## Data and features

- Shot records came from the project's original shot-detail archives; their original publisher was not independently verified. The original file names and SHA-256 hashes are recorded in `sources.json`.
- Player game logs and season summaries came from [llimllib/nba_data](https://github.com/llimllib/nba_data), snapshot commit `0b93eb3bca76f6f17d743e74da6c4c7b7216b8bd`. The source uses ending years: `2025` means 2024–25.
- Defender records came from [NBA Stats VideoDetailsAsset](https://github.com/swar/nba_api/blob/master/docs/nba_api/stats/endpoints/videodetailsasset.md) queries using `DEF_FGA`, matched to shots by game and event ID. Ambiguous matches were excluded. The NBA's attribution is not verified nearest-defender tracking or a causal measure of defender skill.

Shooting and defender histories use only earlier calendar dates, follow player IDs across trades, and smooth sparse rates toward earlier league rates. Current-season player context uses earlier games, previous-season or league fallbacks, and carries regular-season history into playoffs. Current-season usage is a possession-weighted average of game usage, not the provider's season formula. The portable snapshot is fixed as of **2026-03-23**; it is not a live roster or current-stat feed. Action labels are recorded retrospectively and their availability at shot release is unverified.

## Training and evaluation

The scikit-learn histogram gradient-boosted classifier uses 100 iterations, 15 maximum leaves, learning rate 0.08, minimum 100 samples per leaf, L2 regularization 10, no early stopping, and seed `20261102`. Its training environment used Python 3.13.1, scikit-learn 1.9.1, NumPy 2.5.4, pandas 3.1.0 and joblib 1.6.0.

Training used 340,288 shots through 2026-01-13. Validation used 85,110 shots from 480 games on 2026-01-14 through 2026-03-23: log loss **0.638454**, Brier score **0.224559**, and ROC AUC **0.663240**. Comparisons used 2,000 paired whole-game bootstrap draws. Adding defender histories gave a modest improvement; improved calibration was not established, and no calibration adjustment was fitted. The validation period was used for development and contains no playoff shots. The later test period remains reserved, although earlier exploratory analysis examined the full source dataset.

The original historical inference checks reconstructed all 85,110 validation predictions exactly. Snapshot records may include later source corrections, so evaluation is retrospective rather than a real-time data-vintage backtest.
