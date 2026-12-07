from __future__ import annotations

import numpy as np
from rasterio.warp import Resampling, reproject
from scipy.ndimage import (
    distance_transform_edt,
    gaussian_filter,
    minimum_filter,
    uniform_filter,
)

FEATURES_V4: list[str] = [
    "hand_m",
    "height_above_valley",
    "dist_to_channel_m",
    "valley_hand_min_17",
    "hand_slope",
    "slope_deg",
    "relief_9",
    "vv_dry_smooth",
    "frac_low_hand_5",
    "frac_low_hand_15",
]

MONO_V4: list[int] = [-1, -1, -1, -1, 0, -1, 0, 0, 0, 0]


def align_band_to_grid(
    src_band,
    src_transform,
    src_crs,
    dst_shape: tuple[int, int],
    dst_transform,
    dst_crs,
    resampling: Resampling = Resampling.bilinear,
) -> np.ndarray:
    """Resample a raster band onto a target (height, width) grid."""
    aligned = np.empty(dst_shape, dtype="float32")
    reproject(
        source=src_band,
        destination=aligned,
        src_transform=src_transform,
        src_crs=src_crs,
        dst_transform=dst_transform,
        dst_crs=dst_crs,
        resampling=resampling,
    )
    return aligned


def build_v4_features(
    dem: np.ndarray,
    hand: np.ndarray,
    vv_dry_aligned: np.ndarray,
    pixel_size_m: float = 90.0,
) -> np.ndarray:
    """Build the 10-channel v4 scale-invariant hydrological feature stack.

    Returns an array of shape (H, W, 10) in float32.
    """
    dem_f = dem.astype("float32")
    hand_f = hand.astype("float32")
    vv_dry_f = vv_dry_aligned.astype("float32")

    dist_to_channel_m = distance_transform_edt(hand_f > 0.5) * pixel_size_m
    valley_hand_min_17 = minimum_filter(hand_f, size=17)
    valley_floor_27 = minimum_filter(dem_f, size=27)
    height_above_valley = np.maximum(dem_f - valley_floor_27, 0.0)

    hand_grad_y, hand_grad_x = np.gradient(hand_f, pixel_size_m, pixel_size_m)
    hand_slope = np.hypot(hand_grad_x, hand_grad_y)

    dy, dx = np.gradient(dem_f, pixel_size_m, pixel_size_m)
    slope_deg = np.degrees(np.arctan(np.hypot(dx, dy)))

    relief_9 = dem_f - uniform_filter(dem_f, size=9)
    vv_dry_smooth = gaussian_filter(vv_dry_f, sigma=1.5)

    low_hand_mask = (hand_f < 3.0).astype("float32")
    frac_low_hand_5 = uniform_filter(low_hand_mask, size=5)
    frac_low_hand_15 = uniform_filter(low_hand_mask, size=15)

    stack = np.stack(
        [
            hand_f,
            height_above_valley,
            dist_to_channel_m,
            valley_hand_min_17,
            hand_slope,
            slope_deg,
            relief_9,
            vv_dry_smooth,
            frac_low_hand_5,
            frac_low_hand_15,
        ],
        axis=-1,
    ).astype("float32")
    return stack