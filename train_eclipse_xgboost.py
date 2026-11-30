
# ============================================================
# ECLIPSE BASKETBALL FALL 2026
# NBA SHOT MAKE PREDICTION
#
# Model: XGBoost
# Goal: Predict the probability that an NBA field-goal attempt
#       is made, using shot context, player history, and
#       previous-season player statistics.
#
# Methodology:
# 1. Load cleaned shot-level dataset
# 2. Add previous-season player statistics
# 3. Compare 27-feature and expanded feature sets
# 4. Compare multiple XGBoost configurations
# 5. Select using validation log loss
# 6. Retrain selected model on train + validation
# 7. Evaluate once on the untouched test set
# 8. Save model, predictions, metrics, and feature importance
# ============================================================


# ============================================================
# 1. IMPORT LIBRARIES
# ============================================================

import json
import warnings
from pathlib import Path

import duckdb
import joblib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    log_loss,
    brier_score_loss,
)

from xgboost import XGBClassifier


warnings.filterwarnings("ignore")


# ============================================================
# 2. PROJECT CONFIGURATION
# ============================================================

PROJECT_DIR = Path(__file__).resolve().parent

DATA_PATH = (
    PROJECT_DIR
    / "data"
    / "processed"
    / "nba_shots_model_ready.parquet"
)

OUTPUT_DIR = PROJECT_DIR / "model_outputs"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

RANDOM_STATE = 42
N_JOBS = 4

# Chronological split boundaries.
TRAIN_END = pd.Timestamp("2026-01-13")
VALIDATION_END = pd.Timestamp("2026-03-23")

# Player-season database.
PLAYER_STATS_DATABASE = (
    "https://basketball-data.billmill.org/nba/nba.duckdb"
)


# ============================================================
# 3. ORIGINAL 27 DOCUMENTED FEATURES
# ============================================================

CORE_FEATURES = [
    # Shot location and game context
    "shot_distance",
    "x_ft",
    "y_ft",
    "period",
    "seconds_remaining_period",
    "is_home",
    "is_overtime",
    "is_playoffs",
    "is_late_fourth",
    "is_final_5_seconds_period",

    # Shot classification
    "shot_type",
    "shot_zone_basic",
    "shot_zone_area",
    "season",

    # Offensive historical performance
    "player_prior_fg_pct_smoothed",
    "player_zone_prior_fg_pct_smoothed",
    "player_prior_three_point_share",
    "player_prior_attempts",
    "player_zone_prior_attempts",
    "player_has_history",
    "player_zone_has_history",

    # Team defensive historical performance
    "opponent_prior_fg_pct_smoothed",
    "opponent_zone_prior_fg_pct_smoothed",
    "opponent_prior_attempts",
    "opponent_zone_prior_attempts",
    "opponent_has_history",
    "opponent_zone_has_history",
]


# Previous-season player statistics.
PLAYER_SEASON_FEATURES = [
    "prior_season_gp",
    "prior_season_pts",
    "prior_season_fgm",
    "prior_season_fga",
    "prior_season_fg3m",
    "prior_season_fg3a",
    "prior_season_fg_pct",
    "prior_season_fg3_pct",
    "prior_season_ts_pct",
    "prior_season_usg_pct",
    "prior_season_off_rating",
]


# ============================================================
# 4. HELPER FUNCTIONS
# ============================================================

def print_section(title):
    print("\n" + "=" * 70)
    print(title)
    print("=" * 70)


def expected_calibration_error(y_true, probabilities, n_bins=10):
    """
    Calculate Expected Calibration Error (ECE).

    ECE measures the difference between predicted probabilities
    and actual observed make rates across probability bins.
    """

    y_true = np.asarray(y_true)
    probabilities = np.asarray(probabilities)

    bin_edges = np.linspace(0, 1, n_bins + 1)

    ece = 0.0

    for i in range(n_bins):
        lower = bin_edges[i]
        upper = bin_edges[i + 1]

        if i == n_bins - 1:
            mask = (
                (probabilities >= lower)
                & (probabilities <= upper)
            )
        else:
            mask = (
                (probabilities >= lower)
                & (probabilities < upper)
            )

        if mask.sum() == 0:
            continue

        bin_accuracy = y_true[mask].mean()
        bin_confidence = probabilities[mask].mean()

        bin_weight = mask.mean()

        ece += bin_weight * abs(
            bin_accuracy - bin_confidence
        )

    return float(ece)


def calculate_metrics(y_true, probabilities):
    """
    Evaluate both probability quality and classification performance.
    """

    y_true = np.asarray(y_true)
    probabilities = np.asarray(probabilities)

    predictions = (probabilities >= 0.5).astype(int)

    return {
        "log_loss": log_loss(
            y_true,
            probabilities,
            labels=[0, 1]
        ),

        "brier_score": brier_score_loss(
            y_true,
            probabilities
        ),

        "roc_auc": roc_auc_score(
            y_true,
            probabilities
        ),

        "ece": expected_calibration_error(
            y_true,
            probabilities
        ),

        "accuracy": accuracy_score(
            y_true,
            predictions
        ),

        "precision": precision_score(
            y_true,
            predictions,
            zero_division=0
        ),

        "recall": recall_score(
            y_true,
            predictions,
            zero_division=0
        ),

        "f1": f1_score(
            y_true,
            predictions,
            zero_division=0
        ),
    }


def create_preprocessor(X):
    """
    Automatically separate numerical and categorical features.

    Numerical:
        Median imputation.

    Categorical:
        Most-frequent imputation and one-hot encoding.
    """

    categorical_features = X.select_dtypes(
        include=["object", "category", "string"]
    ).columns.tolist()

    numeric_features = [
        column
        for column in X.columns
        if column not in categorical_features
    ]

    numeric_transformer = Pipeline(
        steps=[
            (
                "imputer",
                SimpleImputer(strategy="median")
            )
        ]
    )

    categorical_transformer = Pipeline(
        steps=[
            (
                "imputer",
                SimpleImputer(strategy="most_frequent")
            ),
            (
                "onehot",
                OneHotEncoder(
                    handle_unknown="ignore",
                    sparse_output=True
                )
            )
        ]
    )

    preprocessor = ColumnTransformer(
        transformers=[
            (
                "numeric",
                numeric_transformer,
                numeric_features
            ),
            (
                "categorical",
                categorical_transformer,
                categorical_features
            )
        ],
        remainder="drop",
        sparse_threshold=1.0
    )

    return preprocessor


def normalize_season_end_year(value):
    """
    Convert a season label into its ending year.

    Examples:
        '2024-25' -> 2025
        '2025-26' -> 2026
        2025      -> 2025

    The shot dataset's season year is derived separately
    from game_date, avoiding ambiguity in numeric labels.
    """

    if pd.isna(value):
        return np.nan

    value_string = str(value).strip()

    # Season format such as 2024-25.
    if "-" in value_string:
        parts = value_string.split("-")

        if len(parts) == 2:
            start_year = int(parts[0])
            ending_year = int(parts[1])

            if ending_year < 100:
                ending_year += (
                    (start_year // 100) * 100
                )

                if ending_year < start_year:
                    ending_year += 100

            return ending_year

    # Numeric year format.
    try:
        return int(float(value_string))
    except ValueError:
        return np.nan


# ============================================================
# 5. LOAD SHOT DATA
# ============================================================

print_section("LOADING NBA SHOT DATA")

if not DATA_PATH.exists():
    raise FileNotFoundError(
        f"Dataset not found: {DATA_PATH}\n"
        "Check the actual Parquet filename in data/processed."
    )

df = pd.read_parquet(DATA_PATH)

print("Dataset shape:", df.shape)
print("Columns:", df.columns.tolist())

required_columns = [
    "game_date",
    "player_id",
    "shot_made_flag",
]

missing_required = [
    column
    for column in required_columns
    if column not in df.columns
]

if missing_required:
    raise ValueError(
        f"Missing required columns: {missing_required}"
    )


# Parse dates and target.
df["game_date"] = pd.to_datetime(
    df["game_date"],
    errors="coerce"
)

df["shot_made_flag"] = pd.to_numeric(
    df["shot_made_flag"],
    errors="coerce"
)

# Remove rows without usable target/date.
df = df.dropna(
    subset=[
        "game_date",
        "shot_made_flag"
    ]
).copy()

# Keep only binary targets.
df = df[
    df["shot_made_flag"].isin([0, 1])
].copy()

df["shot_made_flag"] = (
    df["shot_made_flag"].astype(int)
)

# IDs are identifiers, not continuous measurements.
df["player_id"] = df["player_id"].astype(str)

print("Usable rows:", len(df))

print(
    "Overall make rate:",
    round(df["shot_made_flag"].mean(), 4)
)


# ============================================================
# 6. LOAD PREVIOUS-SEASON PLAYER STATISTICS
# ============================================================

print_section("LOADING PLAYER-SEASON STATISTICS")

player_stats = None

try:
    connection = duckdb.connect()

    connection.execute("INSTALL httpfs")
    connection.execute("LOAD httpfs")

    connection.execute(
        f"""
        ATTACH '{PLAYER_STATS_DATABASE}'
        AS nba_db (READ_ONLY)
        """
    )

    player_stats = connection.execute(
        """
        SELECT
            player_id,
            season,
            season_type,
            gp,
            pts,
            fgm,
            fga,
            fg3m,
            fg3a,
            fg_pct,
            fg3_pct,
            ts_pct,
            usg_pct,
            off_rating

        FROM nba_db.nba.player_season_stats
        """
    ).df()

    connection.close()

    print(
        "Player-season rows:",
        len(player_stats)
    )

except Exception as error:

    print(
        "WARNING: Could not retrieve player-season data."
    )

    print("Reason:", error)

    print(
        "Continuing with the original 27 documented features."
    )

    player_stats = None


# ============================================================
# 7. JOIN PREVIOUS-SEASON PLAYER STATISTICS
# ============================================================

if player_stats is not None:

    required_player_columns = [
        "player_id",
        "season",
        "gp",
        "pts",
        "fgm",
        "fga",
        "fg3m",
        "fg3a",
        "fg_pct",
        "fg3_pct",
        "ts_pct",
        "usg_pct",
        "off_rating",
    ]

    missing_player_columns = [
        column
        for column in required_player_columns
        if column not in player_stats.columns
    ]

    if missing_player_columns:

        print(
            "WARNING: Player statistics are missing columns:",
            missing_player_columns
        )

        player_stats = None


if player_stats is not None:

    player_stats["player_id"] = (
        player_stats["player_id"].astype(str)
    )

    # Keep regular-season statistics.
    if "season_type" in player_stats.columns:

        season_types = (
            player_stats["season_type"]
            .dropna()
            .astype(str)
            .unique()
        )

        print(
            "Available season types:",
            season_types
        )

        regular_season_mask = (
            player_stats["season_type"]
            .astype(str)
            .str.contains(
                "regular",
                case=False,
                na=False
            )
        )

        if regular_season_mask.any():

            player_stats = player_stats[
                regular_season_mask
            ].copy()

    # Normalize season labels.
    player_stats["season_end_year"] = (
        player_stats["season"]
        .apply(normalize_season_end_year)
    )

    player_stats = player_stats.dropna(
        subset=[
            "player_id",
            "season_end_year"
        ]
    ).copy()

    player_stats["season_end_year"] = (
        player_stats["season_end_year"].astype(int)
    )

    # Derive the ending year of each shot's season
    # from the actual game date.
    #
    # NBA regular seasons generally begin in the second
    # half of the calendar year and end the following year.
    #
    # October 2024 -> season ending 2025
    # February 2025 -> season ending 2025

    df["season_end_year"] = np.where(
        df["game_date"].dt.month >= 7,
        df["game_date"].dt.year + 1,
        df["game_date"].dt.year
    ).astype(int)

    # The required player statistics must come from
    # the season immediately before the shot's season.
    df["previous_season_end_year"] = (
        df["season_end_year"] - 1
    )

    player_stats = player_stats.rename(
        columns={
            "season_end_year": "previous_season_end_year",
            "gp": "prior_season_gp",
            "pts": "prior_season_pts",
            "fgm": "prior_season_fgm",
            "fga": "prior_season_fga",
            "fg3m": "prior_season_fg3m",
            "fg3a": "prior_season_fg3a",
            "fg_pct": "prior_season_fg_pct",
            "fg3_pct": "prior_season_fg3_pct",
            "ts_pct": "prior_season_ts_pct",
            "usg_pct": "prior_season_usg_pct",
            "off_rating": "prior_season_off_rating",
        }
    )

    player_stats = player_stats[
        [
            "player_id",
            "previous_season_end_year",
        ] + PLAYER_SEASON_FEATURES
    ].copy()

    # Avoid accidental duplicate join keys.
    player_stats = player_stats.drop_duplicates(
        subset=[
            "player_id",
            "previous_season_end_year"
        ],
        keep="last"
    )

    df = df.merge(
        player_stats,
        on=[
            "player_id",
            "previous_season_end_year"
        ],
        how="left",
        validate="many_to_one"
    )

    rows_with_player_stats = (
        df["prior_season_gp"].notna().sum()
    )

    print(
        "Rows with previous-season player information:",
        rows_with_player_stats
    )

    print(
        "Coverage:",
        round(
            rows_with_player_stats / len(df) * 100,
            2
        ),
        "%"
    )

else:

    print(
        "Previous-season player statistics were not added."
    )


# ============================================================
# 8. SELECT FEATURE SETS
# ============================================================

print_section("SELECTING MODEL FEATURES")

available_core_features = [
    feature
    for feature in CORE_FEATURES
    if feature in df.columns
]

available_player_features = [
    feature
    for feature in PLAYER_SEASON_FEATURES
    if feature in df.columns
]

if len(available_core_features) == 0:
    raise ValueError(
        "None of the documented core features were found."
    )

CORE_FEATURES_AVAILABLE = available_core_features

EXPANDED_FEATURES = (
    available_core_features
    + available_player_features
)

print(
    "Available core features:",
    len(CORE_FEATURES_AVAILABLE)
)

print(
    "Available expanded features:",
    len(EXPANDED_FEATURES)
)

print("\nExpanded feature list:")

for feature in EXPANDED_FEATURES:
    print(" -", feature)


# ============================================================
# 9. CHRONOLOGICAL TRAIN / VALIDATION / TEST SPLIT
# ============================================================

print_section("CREATING CHRONOLOGICAL DATA SPLITS")

train_mask = (
    df["game_date"] <= TRAIN_END
)

validation_mask = (
    (df["game_date"] > TRAIN_END)
    & (df["game_date"] <= VALIDATION_END)
)

test_mask = (
    df["game_date"] > VALIDATION_END
)

train_df = df.loc[train_mask].copy()

validation_df = df.loc[
    validation_mask
].copy()

test_df = df.loc[test_mask].copy()

print("Training:", len(train_df))
print("Validation:", len(validation_df))
print("Testing:", len(test_df))

if (
    len(train_df) == 0
    or len(validation_df) == 0
    or len(test_df) == 0
):
    raise ValueError(
        "One or more chronological splits are empty."
    )

print("\nDate ranges:")

print(
    "Training:",
    train_df["game_date"].min(),
    "to",
    train_df["game_date"].max()
)

print(
    "Validation:",
    validation_df["game_date"].min(),
    "to",
    validation_df["game_date"].max()
)

print(
    "Testing:",
    test_df["game_date"].min(),
    "to",
    test_df["game_date"].max()
)


# ============================================================
# 10. PREPARE TARGET VARIABLES
# ============================================================

y_train = train_df["shot_made_flag"]

y_validation = validation_df["shot_made_flag"]

y_test = test_df["shot_made_flag"]


# ============================================================
# 11. DEFINE XGBOOST CONFIGURATIONS
# ============================================================

print_section("DEFINING XGBOOST EXPERIMENTS")

# Each configuration tests a different balance between
# model complexity and regularization.

MODEL_CONFIGURATIONS = {

    "regularized": {
        "n_estimators": 1000,
        "max_depth": 4,
        "learning_rate": 0.04,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "min_child_weight": 8,
        "reg_lambda": 8,
        "reg_alpha": 0.1,
        "gamma": 0.1,
    },

    "balanced": {
        "n_estimators": 1200,
        "max_depth": 5,
        "learning_rate": 0.035,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "min_child_weight": 5,
        "reg_lambda": 5,
        "reg_alpha": 0.05,
        "gamma": 0,
    },

    "higher_capacity": {
        "n_estimators": 1400,
        "max_depth": 6,
        "learning_rate": 0.03,
        "subsample": 0.85,
        "colsample_bytree": 0.9,
        "min_child_weight": 3,
        "reg_lambda": 4,
        "reg_alpha": 0,
        "gamma": 0,
    },
}


# ============================================================
# 12. RUN MODEL EXPERIMENTS
# ============================================================

print_section("RUNNING MODEL EXPERIMENTS")

experiments = []

# We compare:
#
# 1. Original core features + regularized XGBoost
# 2. Expanded features + regularized XGBoost
# 3. Expanded features + balanced XGBoost
# 4. Expanded features + higher-capacity XGBoost
#
# The validation set determines the winning experiment.
# The test set is not used during this process.

EXPERIMENTS = [
    {
        "name": "core_regularized",
        "features": CORE_FEATURES_AVAILABLE,
        "config": "regularized",
    },
    {
        "name": "expanded_regularized",
        "features": EXPANDED_FEATURES,
        "config": "regularized",
    },
    {
        "name": "expanded_balanced",
        "features": EXPANDED_FEATURES,
        "config": "balanced",
    },
    {
        "name": "expanded_higher_capacity",
        "features": EXPANDED_FEATURES,
        "config": "higher_capacity",
    },
]


for experiment in EXPERIMENTS:

    experiment_name = experiment["name"]

    feature_columns = experiment["features"]

    config_name = experiment["config"]

    config = MODEL_CONFIGURATIONS[
        config_name
    ].copy()

    print_section(
        f"EXPERIMENT: {experiment_name}"
    )

    print(
        "Feature count:",
        len(feature_columns)
    )

    print(
        "XGBoost configuration:",
        config
    )

    X_train = train_df[
        feature_columns
    ].copy()

    X_validation = validation_df[
        feature_columns
    ].copy()

    # Fit preprocessing only on training data.
    preprocessor = create_preprocessor(
        X_train
    )

    X_train_processed = (
        preprocessor.fit_transform(X_train)
    )

    X_validation_processed = (
        preprocessor.transform(X_validation)
    )

    print(
        "Processed training shape:",
        X_train_processed.shape
    )

    print(
        "Processed validation shape:",
        X_validation_processed.shape
    )

    model = XGBClassifier(
        **config,

        objective="binary:logistic",

        eval_metric="logloss",

        tree_method="hist",

        random_state=RANDOM_STATE,

        n_jobs=N_JOBS,

        early_stopping_rounds=60,
    )

    print("\nTraining XGBoost...")

    model.fit(
        X_train_processed,
        y_train,

        eval_set=[
            (
                X_validation_processed,
                y_validation
            )
        ],

        verbose=False
    )

    validation_probabilities = (
        model.predict_proba(
            X_validation_processed
        )[:, 1]
    )

    metrics = calculate_metrics(
        y_validation,
        validation_probabilities
    )

    best_iteration = getattr(
        model,
        "best_iteration",
        config["n_estimators"] - 1
    )

    experiment_result = {
        "experiment": experiment_name,
        "feature_count": len(feature_columns),
        "configuration": config_name,
        "best_iteration": int(best_iteration),
        **metrics,
    }

    experiments.append(
        experiment_result
    )

    print("\nValidation results:")

    for metric, value in metrics.items():
        print(
            f"{metric}: {value:.6f}"
        )

    print(
        "Best iteration:",
        best_iteration
    )


# ============================================================
# 13. COMPARE EXPERIMENTS
# ============================================================

print_section("MODEL COMPARISON")

experiment_results = pd.DataFrame(
    experiments
)

experiment_results = (
    experiment_results.sort_values(
        by="log_loss",
        ascending=True
    )
)

print(
    experiment_results.to_string(
        index=False
    )
)

experiment_results.to_csv(
    OUTPUT_DIR / "validation_model_comparison.csv",
    index=False
)

# Log loss is the primary selection metric because
# our product needs meaningful probability estimates.

best_experiment = (
    experiment_results.iloc[0]
)

best_experiment_name = (
    best_experiment["experiment"]
)

selected_experiment = next(
    experiment
    for experiment in EXPERIMENTS
    if experiment["name"] == best_experiment_name
)

selected_features = (
    selected_experiment["features"]
)

selected_config_name = (
    selected_experiment["config"]
)

selected_config = (
    MODEL_CONFIGURATIONS[
        selected_config_name
    ].copy()
)

selected_n_estimators = (
    int(best_experiment["best_iteration"]) + 1
)

print("\nSELECTED MODEL")

print(
    "Experiment:",
    best_experiment_name
)

print(
    "Features:",
    len(selected_features)
)

print(
    "Configuration:",
    selected_config_name
)

print(
    "Number of trees:",
    selected_n_estimators
)


# ============================================================
# 14. RETRAIN SELECTED MODEL ON TRAIN + VALIDATION
# ============================================================

print_section("RETRAINING FINAL MODEL")

# Now that model selection is complete, combine training
# and validation data.
#
# The test set remains untouched.

development_df = pd.concat(
    [
        train_df,
        validation_df
    ],
    ignore_index=True
)

X_development = development_df[
    selected_features
].copy()

y_development = development_df[
    "shot_made_flag"
]

X_test = test_df[
    selected_features
].copy()

# Fit a fresh preprocessor on the combined development set.
final_preprocessor = create_preprocessor(
    X_development
)

X_development_processed = (
    final_preprocessor.fit_transform(
        X_development
    )
)

X_test_processed = (
    final_preprocessor.transform(
        X_test
    )
)

print(
    "Development matrix:",
    X_development_processed.shape
)

print(
    "Test matrix:",
    X_test_processed.shape
)

# Use the selected number of trees.
final_config = selected_config.copy()

final_config["n_estimators"] = (
    selected_n_estimators
)

# No early stopping here because we are now fitting
# on the full development set.

final_model = XGBClassifier(
    **final_config,

    objective="binary:logistic",

    eval_metric="logloss",

    tree_method="hist",

    random_state=RANDOM_STATE,

    n_jobs=N_JOBS,
)

print("\nFitting final XGBoost model...")

final_model.fit(
    X_development_processed,
    y_development,
    verbose=False
)

print("Final model training completed.")


# ============================================================
# 15. FINAL TEST EVALUATION
# ============================================================

print_section("FINAL TEST SET EVALUATION")

# This is the first time the selected final model
# evaluates the held-out test set.

test_probabilities = (
    final_model.predict_proba(
        X_test_processed
    )[:, 1]
)

test_metrics = calculate_metrics(
    y_test,
    test_probabilities
)

print("\nFINAL TEST METRICS")

for metric, value in test_metrics.items():

    print(
        f"{metric}: {value:.6f}"
    )

test_metrics_df = pd.DataFrame(
    [
        {
            "model": best_experiment_name,
            "feature_count": len(selected_features),
            "trees": selected_n_estimators,
            **test_metrics,
        }
    ]
)

test_metrics_df.to_csv(
    OUTPUT_DIR / "final_test_metrics.csv",
    index=False
)


# ============================================================
# 16. NAIVE BASELINE COMPARISON
# ============================================================

print_section("NAIVE BASELINE COMPARISON")

# A simple baseline predicts the training-set make rate
# for every shot. Our XGBoost model should improve upon it.

training_make_rate = (
    y_development.mean()
)

baseline_probabilities = np.full(
    len(y_test),
    training_make_rate
)

baseline_metrics = calculate_metrics(
    y_test,
    baseline_probabilities
)

baseline_comparison = pd.DataFrame(
    [
        {
            "model": "Naive training make-rate baseline",
            **baseline_metrics,
        },
        {
            "model": "Final XGBoost",
            **test_metrics,
        }
    ]
)

print(
    baseline_comparison.to_string(
        index=False
    )
)

baseline_comparison.to_csv(
    OUTPUT_DIR / "baseline_comparison.csv",
    index=False
)


# ============================================================
# 17. SAVE TEST PREDICTIONS
# ============================================================

print_section("SAVING TEST PREDICTIONS")

prediction_columns = [
    column
    for column in [
        "game_id",
        "game_event_id",
        "game_date",
        "player_id",
        "team_id",
        "opponent_team_id",
        "shot_distance",
        "x_ft",
        "y_ft",
        "period",
        "seconds_remaining_period",
        "shot_type",
        "shot_zone_basic",
        "shot_zone_area",
    ]
    if column in test_df.columns
]

test_predictions = test_df[
    prediction_columns
].copy()

test_predictions["actual_make"] = (
    y_test.to_numpy()
)

test_predictions["predicted_make_probability"] = (
    test_probabilities
)

test_predictions["predicted_make_at_50pct"] = (
    test_probabilities >= 0.5
).astype(int)

test_predictions.to_csv(
    OUTPUT_DIR / "test_predictions.csv",
    index=False
)

print(
    "Saved:",
    OUTPUT_DIR / "test_predictions.csv"
)


# ============================================================
# 18. FEATURE IMPORTANCE
# ============================================================

print_section("FEATURE IMPORTANCE")

try:

    transformed_feature_names = (
        final_preprocessor.get_feature_names_out()
    )

    importance_values = (
        final_model.feature_importances_
    )

    importance_df = pd.DataFrame(
        {
            "feature": transformed_feature_names,
            "importance": importance_values,
        }
    )

    importance_df = importance_df.sort_values(
        by="importance",
        ascending=False
    )

    importance_df.to_csv(
        OUTPUT_DIR / "feature_importance.csv",
        index=False
    )

    print("\nTop 25 features:")

    print(
        importance_df.head(25).to_string(
            index=False
        )
    )

    # Plot the top 25 features.
    top_features = importance_df.head(25).sort_values(
        by="importance",
        ascending=True
    )

    plt.figure(figsize=(12, 9))

    plt.barh(
        top_features["feature"],
        top_features["importance"]
    )

    plt.xlabel("XGBoost Feature Importance")

    plt.ylabel("Feature")

    plt.title(
        "Top 25 Features in NBA Shot Make Prediction"
    )

    plt.tight_layout()

    plt.savefig(
        OUTPUT_DIR / "feature_importance.png",
        dpi=300,
        bbox_inches="tight"
    )

    plt.close()

except Exception as error:

    print(
        "Could not generate feature importance:",
        error
    )


# ============================================================
# 19. CALIBRATION ANALYSIS
# ============================================================

print_section("CALIBRATION ANALYSIS")

calibration_data = pd.DataFrame(
    {
        "actual": np.asarray(y_test),
        "predicted_probability": test_probabilities,
    }
)

calibration_data["probability_bin"] = pd.cut(
    calibration_data["predicted_probability"],
    bins=np.linspace(0, 1, 11),
    include_lowest=True
)

calibration_table = (
    calibration_data
    .groupby(
        "probability_bin",
        observed=False
    )
    .agg(
        shots=("actual", "size"),
        average_predicted_probability=(
            "predicted_probability",
            "mean"
        ),
        actual_make_rate=("actual", "mean"),
    )
    .reset_index()
)

calibration_table.to_csv(
    OUTPUT_DIR / "calibration_table.csv",
    index=False
)

print(
    calibration_table.to_string(
        index=False
    )
)

# Calibration plot.
valid_calibration = calibration_table.dropna(
    subset=[
        "average_predicted_probability",
        "actual_make_rate"
    ]
)

plt.figure(figsize=(8, 8))

plt.plot(
    [0, 1],
    [0, 1],
    linestyle="--",
    label="Perfect calibration"
)

plt.plot(
    valid_calibration[
        "average_predicted_probability"
    ],
    valid_calibration[
        "actual_make_rate"
    ],
    marker="o",
    label="XGBoost"
)

plt.xlabel("Average Predicted Probability")

plt.ylabel("Actual Make Rate")

plt.title("XGBoost Probability Calibration")

plt.legend()

plt.tight_layout()

plt.savefig(
    OUTPUT_DIR / "calibration_plot.png",
    dpi=300,
    bbox_inches="tight"
)

plt.close()


# ============================================================
# 20. SAVE MODEL AND PREPROCESSOR
# ============================================================

print_section("SAVING FINAL MODEL")

final_model.save_model(
    OUTPUT_DIR / "eclipse_xgboost.json"
)

joblib.dump(
    final_preprocessor,
    OUTPUT_DIR / "eclipse_preprocessor.joblib"
)

# Save feature/configuration metadata.
metadata = {
    "model": "XGBoost",
    "selected_experiment": best_experiment_name,
    "selected_configuration": selected_config_name,
    "features": selected_features,
    "feature_count": len(selected_features),
    "n_estimators": selected_n_estimators,
    "random_state": RANDOM_STATE,
    "train_end": str(TRAIN_END.date()),
    "validation_end": str(VALIDATION_END.date()),
    "test_start": str(
        test_df["game_date"].min().date()
    ),
    "test_end": str(
        test_df["game_date"].max().date()
    ),
    "test_metrics": test_metrics,
}

with open(
    OUTPUT_DIR / "model_metadata.json",
    "w"
) as file:

    json.dump(
        metadata,
        file,
        indent=4
    )


# ============================================================
# 21. FINAL SUMMARY
# ============================================================

print_section("PROJECT MODELING COMPLETE")

print("Selected experiment:", best_experiment_name)

print("Selected feature count:", len(selected_features))

print("Number of trees:", selected_n_estimators)

print("\nFinal test performance:")

for metric, value in test_metrics.items():

    print(
        f"{metric}: {value:.6f}"
    )

print("\nFiles saved in:")

print(OUTPUT_DIR)

print("\nGenerated files:")

for output_file in sorted(OUTPUT_DIR.iterdir()):

    print(" -", output_file.name)

print("\nECLIPSE XGBOOST MODELING FINISHED.")
