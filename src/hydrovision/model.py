from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import rasterio

from .features import FEATURES_V4, align_band_to_grid, build_v4_features

MODERATE_CUTOFF = 0.25

def load_model_artifact(model_path: str | Path) -> dict[str, Any]:
    """Load the serialized HydroVision flood susceptibility model artifact."""
    return joblib.load(Path(model_path))


def predict_probability_grid(
    artifact: dict[str, Any],
    X_features: np.ndarray,
    nodata_value: float = -9999.0,
) -> np.ndarray:
    """Predict calibrated flood probability across an (H, W, F) feature grid."""
    hgb_weight, et_weight = artifact.get("blend_weights", (0.65, 0.35))
    h, w, _ = X_features.shape
    valid_mask = np.isfinite(X_features).all(axis=-1)

    prob_grid = np.full((h, w), nodata_value, dtype="float32")
    if not np.any(valid_mask):
        return prob_grid

    X_valid = X_features[valid_mask]
    p_hgb = artifact["hgb_model"].predict_proba(X_valid)[:, 1]
    p_et = artifact["et_model"].predict_proba(X_valid)[:, 1]
    prob_grid[valid_mask] = (hgb_weight * p_hgb + et_weight * p_et).astype("float32")
    return prob_grid


def run_raster_inference(
    terrain_path: str | Path,
    s1_path: str | Path,
    model_path: str | Path,
    output_prob_path: str | Path | None = None,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Align terrain + Sentinel-1 rasters, compute v4 features, and predict flood probability."""
    with rasterio.open(terrain_path) as src_t:
        dem = src_t.read(1).astype("float32")
        hand = src_t.read(2).astype("float32")
        t_transform = src_t.transform
        t_crs = src_t.crs
        t_profile = src_t.profile.copy()

    with rasterio.open(s1_path) as src_s1:
        vv_dry_aligned = align_band_to_grid(
            src_band=rasterio.band(src_s1, 1),
            src_transform=src_s1.transform,
            src_crs=src_s1.crs,
            dst_shape=dem.shape,
            dst_transform=t_transform,
            dst_crs=t_crs,
        )

    X_v4 = build_v4_features(dem=dem, hand=hand, vv_dry_aligned=vv_dry_aligned)
    artifact = load_model_artifact(model_path)
    prob_grid = predict_probability_grid(artifact=artifact, X_features=X_v4, nodata_value=-9999.0)

    if output_prob_path is not None:
        out_path = Path(output_prob_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_profile = t_profile.copy()
        out_profile.update(count=1, dtype="float32", nodata=-9999.0)
        with rasterio.open(out_path, "w", **out_profile) as dst:
            dst.write(prob_grid, 1)

    return prob_grid, artifact


def score_point(
    lon: float,
    lat: float,
    prob_grid: np.ndarray,
    terrain_path: str | Path,
    threshold: float = 0.474,
) -> dict[str, Any]:
    """Return elevation, HAND, ML flood probability, and risk tier at (lon, lat)."""
    with rasterio.open(terrain_path) as src_t:
        bounds = src_t.bounds
        if not (bounds.left <= lon <= bounds.right and bounds.bottom <= lat <= bounds.top):
            return {"error": f"({lon}, {lat}) is outside terrain tile bounds."}
        row, col = src_t.index(lon, lat)
        elev = float(src_t.read(1)[row, col])
        hand = float(src_t.read(2)[row, col])

    prob = float(prob_grid[row, col])
    if prob < 0 or not np.isfinite(prob):
        risk = "UNKNOWN"
        prob_clean = None
    else:
        prob_clean = round(prob, 3)
        if prob >= threshold:
            risk = "HIGH"
        elif prob >= MODERATE_CUTOFF:
            risk = "MODERATE"
        else:
            risk = "LOW"

    return {
        "lon": lon,
        "lat": lat,
        "elevation_m": round(elev, 1),
        "hand_m": round(hand, 1),
        "flood_probability": prob_clean,
        "risk_level": risk,
        "feature_count": len(FEATURES_V4),
    }