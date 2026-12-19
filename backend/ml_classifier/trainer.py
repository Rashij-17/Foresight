"""
Consent-gated, group-validated scikit-learn mistake classifier trainer (Phase 12).

Enforces:
1. Strict opt-in consent (`UserProfile.allow_ml_training_consent == True`).
2. GroupKFold splitting grouped by `problem_id` to prevent cross-split leakage.
3. Evaluation gate against a deterministic majority baseline before promotion.
"""

from __future__ import annotations

import hashlib
import hmac
import io
import os
from pathlib import Path
from typing import Any

from django.conf import settings

from accounts.models import UserProfile
from analysis.models import SubmissionAnalysis, SubmissionMistake

from .features import FEATURE_NAMES, extract_submission_features
from .models import MLModelRun

ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
FEATURE_SCHEMA_VERSION = "v1"
MAX_MODEL_BLOB_BYTES = 2 * 1024 * 1024  # 2 MB cap (typical models are 1.5 KB - 35 KB)
MIN_SAMPLES = 6
MIN_DISTINCT_PROBLEMS = 3


def _artifact_hmac_key() -> bytes:
    """Derive signing key for model artifact integrity verification."""
    raw = os.getenv("FIELD_ENCRYPTION_KEY", "").strip() or settings.SECRET_KEY
    return hashlib.sha256(f"foresight-ml-hmac::{raw}".encode("utf-8")).digest()


def _compute_artifact_digests(blob: bytes) -> tuple[str, str]:
    sha256 = hashlib.sha256(blob).hexdigest()
    mac = hmac.new(_artifact_hmac_key(), blob, hashlib.sha256).hexdigest()
    return sha256, mac


class ConsentRequiredError(Exception):
    """Raised when ML training is attempted without explicit user consent."""


class InsufficientTrainingDataError(Exception):
    """Raised when fewer than MIN_SAMPLES or MIN_DISTINCT_PROBLEMS labeled records exist."""


def is_sklearn_available() -> bool:
    try:
        import sklearn  # noqa: F401
        return True
    except ImportError:
        return False


def has_ml_consent(user) -> bool:
    consent = (
        UserProfile.objects.filter(user=user)
        .values_list("allow_ml_training_consent", flat=True)
        .first()
    )
    return bool(consent)


def collect_labeled_dataset(user) -> tuple[list[list[float]], list[str], list[int]]:
    """
    Collect static features, confirmed/reclassified labels, and problem_id groups
    exclusively from the consenting user's own reviewed SubmissionMistake rows.
    """
    qs = (
        SubmissionMistake.objects.filter(
            submission__user=user,
            user_feedback_status__in=["confirmed", "reclassified"],
        )
        .select_related("submission__problem", "category", "reclassified_category")
        .order_by("id")
    )

    # Deduplicate to 1 primary label per submission for clean classification
    seen_sub_ids: set[int] = set()
    rows: list[SubmissionMistake] = []
    for f in qs:
        if f.submission_id not in seen_sub_ids:
            seen_sub_ids.add(f.submission_id)
            rows.append(f)

    analyses_by_sub = {
        a.submission_id: a
        for a in SubmissionAnalysis.objects.filter(submission_id__in=seen_sub_ids)
    }

    X: list[list[float]] = []
    y: list[str] = []
    groups: list[int] = []

    for f in rows:
        label = (
            f.reclassified_category.code
            if f.user_feedback_status == "reclassified" and f.reclassified_category_id
            else f.category.code
        )
        X.append(
            extract_submission_features(
                f.submission,
                analyses_by_sub.get(f.submission_id),
            )
        )
        y.append(label)
        groups.append(f.submission.problem_id)

    return X, y, groups


def train_user_classifier(
    user,
    *,
    algorithm: str = "logistic_regression",
) -> MLModelRun:
    if not has_ml_consent(user):
        raise ConsentRequiredError(
            "Explicit ML training consent is required. Enable it in Settings first."
        )

    if not is_sklearn_available():
        raise RuntimeError("scikit-learn is not installed in the backend environment.")

    X, y, groups = collect_labeled_dataset(user)
    distinct_problems = len(set(groups))
    distinct_classes = len(set(y))

    if len(X) < MIN_SAMPLES or distinct_problems < MIN_DISTINCT_PROBLEMS or distinct_classes < 2:
        raise InsufficientTrainingDataError(
            f"Need at least {MIN_SAMPLES} confirmed/reclassified findings across "
            f"{MIN_DISTINCT_PROBLEMS} distinct problems and 2 categories "
            f"(found {len(X)} findings, {distinct_problems} problems, {distinct_classes} categories)."
        )

    import joblib
    import numpy as np
    from sklearn.dummy import DummyClassifier
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.metrics import accuracy_score, f1_score
    from sklearn.model_selection import GroupKFold
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler
    from sklearn.svm import LinearSVC
    from sklearn.tree import DecisionTreeClassifier

    estimators: dict[str, Any] = {
        "logistic_regression": Pipeline(
            [("scaler", StandardScaler()), ("clf", LogisticRegression(max_iter=500, random_state=42))]
        ),
        "decision_tree": DecisionTreeClassifier(max_depth=5, random_state=42),
        "random_forest": RandomForestClassifier(n_estimators=60, max_depth=6, random_state=42),
        "linear_svc": Pipeline(
            [("scaler", StandardScaler()), ("clf", LinearSVC(max_iter=1000, random_state=42))]
        ),
    }
    if algorithm not in estimators:
        algorithm = "logistic_regression"

    X_arr = np.asarray(X, dtype=float)
    y_arr = np.asarray(y)
    g_arr = np.asarray(groups)

    n_splits = min(5, distinct_problems)
    gkf = GroupKFold(n_splits=n_splits)

    y_true_all: list[str] = []
    y_pred_all: list[str] = []
    y_base_all: list[str] = []

    for train_idx, test_idx in gkf.split(X_arr, y_arr, g_arr):
        y_train = y_arr[train_idx]
        if len(set(y_train)) < 2:
            # Skip degenerate fold containing only 1 class
            continue
        model = estimators[algorithm]
        model.fit(X_arr[train_idx], y_train)
        preds = model.predict(X_arr[test_idx])

        baseline = DummyClassifier(strategy="most_frequent")
        baseline.fit(X_arr[train_idx], y_train)
        base_preds = baseline.predict(X_arr[test_idx])

        y_true_all.extend(y_arr[test_idx].tolist())
        y_pred_all.extend(preds.tolist())
        y_base_all.extend(base_preds.tolist())

    if not y_true_all:
        raise InsufficientTrainingDataError(
            "Unable to form a valid GroupKFold split with at least 2 classes per training fold."
        )

    macro_f1 = round(float(f1_score(y_true_all, y_pred_all, average="macro", zero_division=0)), 4)
    acc = round(float(accuracy_score(y_true_all, y_pred_all)), 4)
    baseline_f1 = round(float(f1_score(y_true_all, y_base_all, average="macro", zero_division=0)), 4)
    promoted = macro_f1 > baseline_f1

    artifact_blob: bytes | None = None
    artifact_sha256 = ""
    artifact_hmac = ""
    artifact_size_bytes = 0
    if promoted:
        final_model = estimators[algorithm]
        final_model.fit(X_arr, y_arr)
        buf = io.BytesIO()
        joblib.dump(
            {
                "model": final_model,
                "features": FEATURE_NAMES,
                "feature_schema_version": FEATURE_SCHEMA_VERSION,
                "user_id": user.id,
                "algorithm": algorithm,
            },
            buf,
            compress=3,
        )
        raw_blob = buf.getvalue()
        if len(raw_blob) > MAX_MODEL_BLOB_BYTES:
            raise RuntimeError(
                f"Serialized model artifact exceeds {MAX_MODEL_BLOB_BYTES} bytes limit."
            )
        artifact_blob = raw_blob
        artifact_size_bytes = len(raw_blob)
        artifact_sha256, artifact_hmac = _compute_artifact_digests(raw_blob)

    return MLModelRun.objects.create(
        user=user,
        algorithm=algorithm,
        sample_count=len(X),
        distinct_problems_count=distinct_problems,
        class_count=distinct_classes,
        consented_only=True,
        cv_scheme=f"GroupKFold({n_splits})",
        macro_f1=macro_f1,
        accuracy=acc,
        baseline_macro_f1=baseline_f1,
        promoted=promoted,
        metrics_json={
            "feature_count": len(FEATURE_NAMES),
            "evaluated_samples": len(y_true_all),
            "delta_macro_f1": round(macro_f1 - baseline_f1, 4),
            "storage_backend": "database_blob" if artifact_blob else "none",
        },
        artifact_path="",
        artifact_blob=artifact_blob,
        artifact_sha256=artifact_sha256,
        artifact_hmac=artifact_hmac,
        artifact_size_bytes=artifact_size_bytes,
        feature_schema_version=FEATURE_SCHEMA_VERSION,
    )


def _is_trusted_artifact_path(path: Path) -> bool:
    """Ensure legacy local model artifacts are loaded strictly from within ARTIFACT_DIR."""
    try:
        resolved = path.resolve(strict=False)
        root = ARTIFACT_DIR.resolve(strict=False)
        return resolved.is_relative_to(root) and resolved.suffix == ".joblib"
    except (OSError, ValueError):
        return False


def purge_user_ml_artifacts(user) -> int:
    """Delete DB blobs and any legacy local artifacts when consent is revoked."""
    removed = 0
    runs = MLModelRun.objects.filter(user=user)
    for run in runs:
        dirty_fields: list[str] = []
        if run.artifact_blob is not None:
            run.artifact_blob = None
            run.artifact_sha256 = ""
            run.artifact_hmac = ""
            run.artifact_size_bytes = 0
            dirty_fields.extend(
                ["artifact_blob", "artifact_sha256", "artifact_hmac", "artifact_size_bytes"]
            )
            removed += 1
        if run.artifact_path:
            artifact = Path(run.artifact_path)
            if _is_trusted_artifact_path(artifact) and artifact.exists():
                try:
                    artifact.unlink()
                    removed += 1
                except OSError:
                    pass
            run.artifact_path = ""
            dirty_fields.append("artifact_path")
        if dirty_fields:
            run.save(update_fields=dirty_fields)
    return removed


def _load_verified_bundle(latest: MLModelRun, user) -> dict[str, Any] | None:
    """Load and integrity-verify an ML model bundle from DB blob (or trusted legacy path)."""
    import joblib

    if latest.feature_schema_version and latest.feature_schema_version != FEATURE_SCHEMA_VERSION:
        return None

    blob_bytes: bytes | None = None
    if latest.artifact_blob is not None:
        raw = bytes(latest.artifact_blob)
        if not raw or len(raw) > MAX_MODEL_BLOB_BYTES:
            return None
        if not latest.artifact_sha256 or not latest.artifact_hmac:
            return None
        expected_sha, expected_mac = _compute_artifact_digests(raw)
        if not hmac.compare_digest(expected_sha, latest.artifact_sha256):
            return None
        if not hmac.compare_digest(expected_mac, latest.artifact_hmac):
            return None
        blob_bytes = raw
    elif latest.artifact_path:
        artifact = Path(latest.artifact_path)
        if not _is_trusted_artifact_path(artifact) or not artifact.exists():
            return None
        if not artifact.name.startswith(f"user_{user.id}_"):
            return None
        blob_bytes = artifact.read_bytes()
    else:
        return None

    try:
        bundle = joblib.load(io.BytesIO(blob_bytes))
    except Exception:
        return None

    if not isinstance(bundle, dict) or bundle.get("features") != FEATURE_NAMES:
        return None
    if "user_id" in bundle and bundle["user_id"] != user.id:
        return None
    if "feature_schema_version" in bundle and bundle["feature_schema_version"] != FEATURE_SCHEMA_VERSION:
        return None
    return bundle


def predict_submission_category(user, submission) -> dict[str, Any] | None:
    """Return advisory ML category prediction if consented and a verified model exists."""
    if not has_ml_consent(user):
        raise ConsentRequiredError(
            "ML training consent is required to serve personalized ML predictions."
        )

    latest = (
        MLModelRun.objects.filter(user=user, promoted=True)
        .exclude(artifact_blob__isnull=True, artifact_path="")
        .first()
    )
    if not latest:
        return None
    if not is_sklearn_available():
        return None

    bundle = _load_verified_bundle(latest, user)
    if not bundle:
        return None

    model = bundle.get("model")
    if model is None:
        return None
    analysis = SubmissionAnalysis.objects.filter(submission=submission).first()
    feats = [extract_submission_features(submission, analysis)]
    pred = str(model.predict(feats)[0])
    confidence: float | None = None
    if hasattr(model, "predict_proba"):
        probs = model.predict_proba(feats)[0]
        confidence = round(float(max(probs)), 3)

    return {
        "predicted_category": pred,
        "confidence": confidence,
        "algorithm": latest.algorithm,
        "model_run_id": latest.id,
        "storage_backend": "database_blob" if latest.artifact_blob is not None else "legacy_file",
        "epistemic_note": "Advisory ML hypothesis (never overrides confirmed verdicts or static rules).",
    }
