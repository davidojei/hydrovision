from pathlib import Path
import sys
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from hydrovision import (
    FEATURES_V4,
    build_v4_features,
    load_model_artifact,
    predict_probability_grid,
    run_raster_inference,
    score_point,
)


def _synthetic_basin(base_elev: float = 40.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Create a 40x40 synthetic river valley with central channel and rising banks."""
    h, w = 40, 40
    cols = np.arange(w, dtype="float32")
    dist_from_center = np.abs(cols - 20.0)
    hand = np.broadcast_to(np.maximum(dist_from_center * 1.5 - 2.0, 0.0), (h, w)).copy()
    dem = base_elev + hand
    vv_dry = np.where(hand == 0.0, -16.0, -9.0).astype("float32")
    return dem, hand, vv_dry


def test_build_v4_features_shape_and_invariance():
    dem_low, hand, vv_dry = _synthetic_basin(base_elev=35.0)
    dem_high, _, _ = _synthetic_basin(base_elev=535.0)  # +500m higher city

    feats_low = build_v4_features(dem_low, hand, vv_dry)
    feats_high = build_v4_features(dem_high, hand, vv_dry)

    assert feats_low.shape == (40, 40, len(FEATURES_V4))
    assert feats_low.dtype == np.float32
    assert np.isfinite(feats_low).all()
    # Adding +500m to sea-level DEM must not change scale-invariant v4 features
    np.testing.assert_allclose(feats_low, feats_high, rtol=1e-5, atol=1e-4)


@pytest.mark.skipif(
    not (ROOT / "models" / "lokoja_hgb_flood.joblib").exists(),
    reason="Trained model artifact not present",
)
def test_model_altitude_invariance_and_channel_risk():
    artifact = load_model_artifact(ROOT / "models" / "lokoja_hgb_flood.joblib")
    dem_low, hand, vv_dry = _synthetic_basin(base_elev=35.0)
    dem_high, _, _ = _synthetic_basin(base_elev=535.0)

    prob_low = predict_probability_grid(artifact, build_v4_features(dem_low, hand, vv_dry))
    prob_high = predict_probability_grid(artifact, build_v4_features(dem_high, hand, vv_dry))

    # Identical predictions regardless of sea-level altitude
    np.testing.assert_allclose(prob_low, prob_high, rtol=1e-5, atol=1e-5)
    # River channel center (col 20, HAND=0) must have much higher flood risk than high ridge (col 0)
    assert prob_low[:, 20].mean() > prob_low[:, 0].mean() + 0.3


@pytest.mark.skipif(
    not (ROOT / "data" / "processed" / "lokoja_terrain.tif").exists(),
    reason="Processed Lokoja rasters not present",
)
def test_lokoja_end_to_end_scoring():
    terrain_path = ROOT / "data" / "processed" / "lokoja_terrain.tif"
    s1_path = ROOT / "data" / "processed" / "lokoja_s1_flood_2022.tif"
    model_path = ROOT / "models" / "lokoja_hgb_flood.joblib"

    prob_grid, artifact = run_raster_inference(terrain_path, s1_path, model_path)
    thresh = artifact["optimal_threshold"]

    ganaja = score_point(6.76, 7.78, prob_grid, terrain_path, threshold=thresh)
    patti = score_point(6.72, 7.82, prob_grid, terrain_path, threshold=thresh)
    outside = score_point(3.38, 6.52, prob_grid, terrain_path, threshold=thresh)  # Lagos

    assert ganaja["risk_level"] == "HIGH"
    assert ganaja["flood_probability"] > 0.5
    assert patti["risk_level"] == "LOW"
    assert patti["flood_probability"] < 0.05
    assert "error" in outside