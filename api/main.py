from __future__ import annotations

from contextlib import asynccontextmanager
from functools import lru_cache
import io
import json
import os
from pathlib import Path
import sys
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response
import matplotlib.cm as cm
import numpy as np
from PIL import Image
from pydantic import BaseModel, Field
import rasterio
from rasterio.enums import Resampling

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from hydrovision import align_band_to_grid, load_model_artifact, score_point

DATA_DIR = ROOT / "data" / "processed"
MODELS_DIR = ROOT / "models"

# The recurrence raster counts flooded years out of 2018-2024.
YEARS_TOTAL = 7

STATE: dict = {}


def recurrence_groups(prob: np.ndarray, freq: np.ndarray) -> dict:
    """Mean model probability by how many of the 7 years a cell flooded.

    Cells flooded in all 7 years are permanent water and are left out.
    """
    ok = (prob >= 0) & np.isfinite(freq)
    years = np.rint(freq[ok] * YEARS_TOTAL).astype(int)
    p = prob[ok]
    spec = [
        ("Never flooded", years == 0),
        ("Flooded 1 to 3 of 7 years", (years >= 1) & (years <= 3)),
        ("Flooded 4 to 6 of 7 years", (years >= 4) & (years <= 6)),
    ]
    groups = []
    for label, mask in spec:
        n = int(mask.sum())
        groups.append(
            {
                "label": label,
                "mean_prob": round(float(p[mask].mean()), 3) if n else None,
                "cells": n,
            }
        )
    return {"years_total": YEARS_TOTAL, "groups": groups}


@asynccontextmanager
async def lifespan(app: FastAPI):
    artifact = load_model_artifact(MODELS_DIR / "lokoja_hgb_flood.joblib")
    STATE["artifact"] = artifact

    # Preload vector GeoJSONs into memory once at startup
    bld_path = DATA_DIR / "lokoja_exposed_buildings.geojson"
    fld_path = DATA_DIR / "lokoja_flood_2022.geojson"
    STATE["buildings_geojson"] = (
        json.loads(bld_path.read_text(encoding="utf-8")) if bld_path.exists() else None
    )
    STATE["flood_2022_geojson"] = (
        json.loads(fld_path.read_text(encoding="utf-8")) if fld_path.exists() else None
    )

    buildings = (STATE["buildings_geojson"] or {}).get("features", [])
    city_metadata = {
        "lokoja": {
            "name": "Lokoja (Niger–Benue Confluence)",
            "roc_auc": round(float(artifact["cv_roc_auc"]), 3),
            "pr_auc": round(float(artifact["cv_pr_auc"]), 3),
            "median_riverbed_m": 35.0,
            "flooded_2022_km2": 131.6,
            "exposed_buildings_total": len(buildings),
            "buildings_hit_2022": sum(
                1 for f in buildings if f.get("properties", {}).get("flooded_2022")
            ),
            "recurrence_check": None,
        },
        "makurdi": {
            "name": "Makurdi (Benue River — Zero-Shot Transfer)",
            "roc_auc": 0.932,
            "pr_auc": 0.553,
            "median_riverbed_m": 70.0,
            "flooded_2022_km2": None,
            "exposed_buildings_total": None,
            "buildings_hit_2022": None,
            "recurrence_check": None,
        },
    }

    cities = {}
    for city, terrain_name, prob_name in [
        ("lokoja", "lokoja_terrain.tif", "lokoja_flood_prob.tif"),
        ("makurdi", "makurdi_terrain.tif", "makurdi_flood_prob.tif"),
    ]:
        t_path = DATA_DIR / terrain_name
        p_path = DATA_DIR / prob_name
        if t_path.exists() and p_path.exists():
            with rasterio.open(t_path) as src_t:
                bounds = src_t.bounds
                t_transform = src_t.transform
                t_crs = src_t.crs
                dem = src_t.read(1)
                hand = src_t.read(2)
            with rasterio.open(p_path) as src_p:
                prob = src_p.read(1)

            freq_aligned = None
            freq_path = DATA_DIR / "lokoja_flood_freq_2018_2024.tif"
            if city == "lokoja" and freq_path.exists():
                with rasterio.open(freq_path) as src_f:
                    # Nearest neighbour: the raster is a count of years and must not be blurred.
                    freq_aligned = align_band_to_grid(
                        rasterio.band(src_f, 1),
                        src_f.transform,
                        src_f.crs,
                        prob.shape,
                        t_transform,
                        t_crs,
                        resampling=Resampling.nearest,
                    )
                city_metadata[city]["recurrence_check"] = recurrence_groups(prob, freq_aligned)

            west, south = round(bounds.left, 5), round(bounds.bottom, 5)
            east, north = round(bounds.right, 5), round(bounds.top, 5)

            cities[city] = {
                "terrain_path": t_path,
                "prob_grid": prob,
                "dem": dem,
                "hand": hand,
                "freq_7yr": freq_aligned,
                "bounds": {"west": west, "south": south, "east": east, "north": north},
                "leaflet_bounds": [[south, west], [north, east]],
                "center": [round((west + east) / 2, 5), round((south + north) / 2, 5)],
                "zero_shot": city != "lokoja",
                "stats": city_metadata[city],
            }
    STATE["cities"] = cities
    yield
    _overlay_png.cache_clear()
    STATE.clear()


app = FastAPI(
    title="HydroVision Geospatial Flood Intelligence API",
    description="Calibrated v4 spatial ML flood susceptibility, multi-year SAR recurrence, and urban building exposure API.",
    version="1.0.0",
    lifespan=lifespan,
)

allowed_origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class ScoreRequest(BaseModel):
    city: Literal["lokoja", "makurdi"] = "lokoja"
    lon: float = Field(..., examples=[6.76])
    lat: float = Field(..., examples=[7.78])


class ScoreResponse(BaseModel):
    city: str
    lon: float
    lat: float
    elevation_m: float
    hand_m: float
    flood_probability: float | None
    risk_level: Literal["HIGH", "MODERATE", "LOW", "UNKNOWN"]
    recurrence_7yr_pct: float | None = None
    model_version: str
    zero_shot_transfer: bool
    on_river_channel: bool = False
    years_flooded: int | None = None
    years_total: int | None = None


@app.get("/")
def root() -> dict:
    return {
        "service": "HydroVision Geospatial Flood Intelligence API",
        "docs": "/docs",
        "health": "/api/v1/health",
        "cities": "/api/v1/cities",
    }


@app.get("/api/v1/health")
def health() -> dict:
    artifact = STATE["artifact"]
    return {
        "status": "ok",
        "model_version": artifact.get("model_version", "v4"),
        "lokoja_cv_roc_auc": round(float(artifact["cv_roc_auc"]), 3),
        "lokoja_cv_pr_auc": round(float(artifact["cv_pr_auc"]), 3),
        "makurdi_zero_shot_roc_auc": 0.932,
        "optimal_threshold": round(float(artifact["optimal_threshold"]), 3),
        "loaded_cities": list(STATE["cities"].keys()),
    }


@app.get("/api/v1/cities")
def list_cities() -> dict:
    return {
        city: {
            "bounds": cfg["bounds"],
            "leaflet_bounds": cfg["leaflet_bounds"],
            "center": cfg["center"],
            "zero_shot": cfg["zero_shot"],
            "has_7yr_recurrence": cfg["freq_7yr"] is not None,
            "stats": cfg["stats"],
        }
        for city, cfg in STATE["cities"].items()
    }


@app.post("/api/v1/score", response_model=ScoreResponse)
def score_coordinate(req: ScoreRequest) -> ScoreResponse:
    city_cfg = STATE["cities"].get(req.city)
    if not city_cfg:
        raise HTTPException(status_code=404, detail=f"City '{req.city}' not loaded.")

    artifact = STATE["artifact"]
    res = score_point(
        lon=req.lon,
        lat=req.lat,
        prob_grid=city_cfg["prob_grid"],
        terrain_path=city_cfg["terrain_path"],
        threshold=float(artifact["optimal_threshold"]),
    )
    if "error" in res:
        raise HTTPException(status_code=400, detail=res["error"])

    recurrence_pct = None
    years_flooded = None
    if city_cfg["freq_7yr"] is not None:
        with rasterio.open(city_cfg["terrain_path"]) as src_t:
            r, c = src_t.index(req.lon, req.lat)
        freq_val = float(city_cfg["freq_7yr"][r, c])
        if np.isfinite(freq_val):
            years_flooded = int(round(freq_val * YEARS_TOTAL))
            recurrence_pct = round(years_flooded / YEARS_TOTAL * 100.0, 1)

    hand_m = res["hand_m"]
    on_channel = (hand_m is not None and hand_m <= 0.1) or years_flooded == YEARS_TOTAL

    return ScoreResponse(
        city=req.city,
        lon=res["lon"],
        lat=res["lat"],
        elevation_m=res["elevation_m"],
        hand_m=res["hand_m"],
        flood_probability=res["flood_probability"],
        risk_level=res["risk_level"],
        recurrence_7yr_pct=recurrence_pct,
        model_version=artifact.get("model_version", "v4"),
        zero_shot_transfer=city_cfg["zero_shot"],
        on_river_channel=on_channel,
        years_flooded=years_flooded,
        years_total=YEARS_TOTAL if years_flooded is not None else None,
    )


def _channel_mask(city_cfg: dict) -> np.ndarray:
    """River-channel cells: at river level, or flooded in all 7 years. Same rule as /score."""
    hand = city_cfg["hand"]
    mask = np.isfinite(hand) & (np.round(hand, 1) <= 0.1)
    freq = city_cfg["freq_7yr"]
    if freq is not None:
        mask |= np.isfinite(freq) & (np.rint(freq * YEARS_TOTAL) == YEARS_TOTAL)
    return mask


@lru_cache(maxsize=128)
def _overlay_png(city: str, layer: str, min_prob: float) -> bytes:
    """Render (and cache) a transparent PNG heatmap. Only a handful of combinations exist."""
    city_cfg = STATE["cities"].get(city)
    if not city_cfg:
        raise HTTPException(status_code=404, detail=f"City '{city}' not loaded.")

    if layer == "flood_prob":
        arr = city_cfg["prob_grid"].copy()
        valid = (arr >= min_prob) & np.isfinite(arr)
        norm = np.clip(arr, 0.0, 1.0)
        rgba = (cm.RdYlBu_r(norm) * 255).astype(np.uint8)
        rgba[..., 3] = np.where(valid, 195, 0)
        # Permanent water is not scored, so do not paint it with risk colours.
        rgba[_channel_mask(city_cfg)] = (96, 165, 250, 170)
    elif layer == "freq_7yr":
        if city_cfg["freq_7yr"] is None:
            raise HTTPException(status_code=400, detail="7-year frequency only available for Lokoja.")
        arr = city_cfg["freq_7yr"].copy()
        valid = (arr > 0.05) & np.isfinite(arr)
        rgba = (cm.YlGnBu(np.clip(arr, 0.0, 1.0)) * 255).astype(np.uint8)
        rgba[..., 3] = np.where(valid, 200, 0)
    else:  # hand
        arr = city_cfg["hand"].copy()
        valid = (arr <= 15.0) & np.isfinite(arr)
        norm = 1.0 - np.clip(arr / 15.0, 0.0, 1.0)
        rgba = (cm.viridis(norm) * 255).astype(np.uint8)
        rgba[..., 3] = np.where(valid, 180, 0)

    img = Image.fromarray(rgba, mode="RGBA")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@app.get("/api/v1/layers/{city}/overlay.png")
def raster_overlay_png(
    city: Literal["lokoja", "makurdi"],
    layer: Literal["flood_prob", "freq_7yr", "hand"] = "flood_prob",
    min_prob: float = Query(0.15, ge=0.0, le=1.0),
) -> Response:
    """Transparent PNG heatmap overlay for the web map."""
    content = _overlay_png(city, layer, round(min_prob, 2))
    return Response(
        content=content,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.get("/api/v1/layers/lokoja/buildings")
def exposed_buildings_geojson(
    flooded_2022_only: bool = False,
    max_hand_m: float = Query(5.0, ge=0.0, le=50.0),
    limit: int = Query(3000, ge=1, le=7000),
) -> dict:
    """Serve filtered exposed building footprints as GeoJSON for the web map."""
    data = STATE.get("buildings_geojson")
    if data is None:
        raise HTTPException(status_code=404, detail="lokoja_exposed_buildings.geojson not found.")

    filtered = []
    for feat in data.get("features", []):
        props = feat.get("properties", {})
        if flooded_2022_only and not props.get("flooded_2022"):
            continue
        hand_val = props.get("hand_m")
        if hand_val is not None and hand_val > max_hand_m and not props.get("flooded_2022"):
            continue
        filtered.append(feat)
        if len(filtered) >= limit:
            break

    return {"type": "FeatureCollection", "count": len(filtered), "features": filtered}


@app.get("/api/v1/layers/lokoja/flood-2022")
def flood_2022_geojson() -> dict:
    data = STATE.get("flood_2022_geojson")
    if data is None:
        raise HTTPException(status_code=404, detail="lokoja_flood_2022.geojson not found.")
    return data
