# API and notebook patch

Do these four edits, then restart the API. The new front end works against the old API too
(it just shows fewer details), so you can do them in either order.

## 1. `src/hydrovision/model.py`: risk level from the model only

Today `score_point` lets HAND override the model (`hand < 3` forces HIGH, `hand < 8` forces
MODERATE). That is why a spot with a 0.2% probability was labelled MODERATE. Add a constant at the
top of the file:

```python
MODERATE_CUTOFF = 0.25   # shown in the web app as "Moderate risk from 25%"
```

and replace the risk block inside `score_point`:

```python
        if prob >= threshold:
            risk = "HIGH"
        elif prob >= MODERATE_CUTOFF:
            risk = "MODERATE"
        else:
            risk = "LOW"
```

HAND is still returned and shown on the card. It just no longer changes the label.
The 0.25 cut-off is an arbitrary choice I can't find a justification for in your notebooks, so
either justify it (for example from the precision/recall curve) or say it is a convenience cut-off.

## 2. `api/main.py`

**a) Imports** (top of file):

```python
from rasterio.enums import Resampling
```

**b) Constants and helper** (above `lifespan`):

```python
YEARS_TOTAL = 7


def recurrence_groups(prob: np.ndarray, freq: np.ndarray) -> dict:
    """Mean model probability by how many of the 7 years a cell flooded.
    Cells flooded in all 7 years are permanent water and are left out."""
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
            {"label": label, "mean_prob": round(float(p[mask].mean()), 3) if n else None, "cells": n}
        )
    return {"years_total": YEARS_TOTAL, "groups": groups}
```

**c) Inside `lifespan`:**

- In the `city_metadata` dict, add these two keys to **both** cities:

```python
            "buildings_hit_2022": sum(
                1 for f in (STATE["buildings_geojson"] or {}).get("features", [])
                if f.get("properties", {}).get("flooded_2022")
            ),                       # for Makurdi use: None
            "recurrence_check": None,
```

- Resample the recurrence raster with `nearest` (it is a count of years, so it must not be blurred):

```python
                    freq_aligned = align_band_to_grid(
                        rasterio.band(src_f, 1),
                        src_f.transform,
                        src_f.crs,
                        prob.shape,
                        t_transform,
                        t_crs,
                        resampling=Resampling.nearest,      # <- new
                    )
```

- Right after that `if city == "lokoja" and freq_path.exists():` block, add:

```python
            if freq_aligned is not None:
                city_metadata[city]["recurrence_check"] = recurrence_groups(prob, freq_aligned)
```

**d) `ScoreResponse`**: add two fields next to `on_river_channel`:

```python
    years_flooded: int | None = None
    years_total: int | None = None
```

**e) `score_coordinate`**: replace the recurrence block and the `on_channel` lines with:

```python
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
```

and add to the `ScoreResponse(...)` call:

```python
        years_flooded=years_flooded,
        years_total=YEARS_TOTAL if years_flooded is not None else None,
```

Why: your recurrence raster holds true counts of years (0, 1/7, 2/7 ... 1). The old bilinear
resampling blurred 5/7 = 71.4% into 73.7%. With `nearest` the card shows "5 of 7 years".

## 3. Notebook 05, section 3 (replace the cell that crashed)

```python
from rasterio.enums import Resampling

with rasterio.open(data_dir / "lokoja_terrain.tif") as src_t:
    t_transform, t_crs = src_t.transform, src_t.crs
with rasterio.open(data_dir / "lokoja_flood_prob.tif") as src_p:
    lokoja_prob = src_p.read(1)
with rasterio.open(data_dir / "lokoja_flood_freq_2018_2024.tif") as src_f:
    freq_7yr = align_band_to_grid(
        rasterio.band(src_f, 1), src_f.transform, src_f.crs,
        lokoja_prob.shape, t_transform, t_crs, resampling=Resampling.nearest,
    )

valid_l = (lokoja_prob >= 0) & np.isfinite(freq_7yr)
years = np.rint(freq_7yr[valid_l] * 7).astype(int)
p = lokoja_prob[valid_l]

print("=== LOKOJA 7-YEAR FLOOD HISTORY VS MODEL RISK (consistency check, not validation) ===")
for label, m in [
    ("Never flooded", years == 0),
    ("Flooded 1 to 3 of 7 years", (years >= 1) & (years <= 3)),
    ("Flooded 4 to 6 of 7 years", (years >= 4) & (years <= 6)),
]:
    print(f"{label:28s} cells={int(m.sum()):7d}  mean model prob={p[m].mean():.3f}")
print("Flooded all 7 years (permanent water, left out):", int((years == 7).sum()))
```

Then Kernel, Restart and Run All, and save. These numbers will differ from the old 71.5 / 47.7 / 4.6
bars: those included the river channel and used blurred values. The API now computes the same three
groups at start-up, so the page and the notebook agree.

## 4. Deploy settings

- Vercel: set `NEXT_PUBLIC_API_URL` to your API's https address **before** building.
  It is baked in at build time, so changing it later needs a redeploy.
- API host: set `ALLOWED_ORIGINS` to your Vercel URL (comma-separate more than one).
