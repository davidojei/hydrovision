import sys
sys.path.insert(0, "src")
import numpy as np
import rasterio
from rasterio.transform import xy, rowcol
from hydrovision import align_band_to_grid

D = "data/processed/"
rng = np.random.default_rng(0)

PRESETS = {
    "lokoja": [("Ganaja Floodplain", 6.76, 7.78), ("River Confluence", 6.775, 7.805), ("Mount Patti Hill", 6.72, 7.82)],
    "makurdi": [("Benue South Bank", 8.54, 7.735), ("Wadata Lowland", 8.51, 7.742), ("High-Level Upland", 8.53, 7.705)],
}

def at(arr, tr, lon, lat):
    r, c = rowcol(tr, lon, lat)
    if 0 <= r < arr.shape[0] and 0 <= c < arr.shape[1]:
        return float(arr[r, c])
    return float("nan")

def pick(mask, tr, name, n=3):
    rows, cols = np.where(mask)
    print(f"  {name}: {len(rows)} cells")
    if len(rows) == 0:
        return
    for i in rng.choice(len(rows), size=min(n, len(rows)), replace=False):
        lon, lat = xy(tr, rows[i], cols[i])
        print(f"    lon={lon:.4f}, lat={lat:.4f}")

for city in ["lokoja", "makurdi"]:
    with rasterio.open(D + f"{city}_terrain.tif") as t:
        hand, tr, crs = t.read(2), t.transform, t.crs
    with rasterio.open(D + f"{city}_flood_prob.tif") as p:
        prob = p.read(1)
    freq = None
    if city == "lokoja":
        with rasterio.open(D + "lokoja_flood_freq_2018_2024.tif") as f:
            freq = align_band_to_grid(rasterio.band(f, 1), f.transform, f.crs, prob.shape, tr, crs)
    print(city.upper())
    print("  current presets:")
    for label, lon, lat in PRESETS[city]:
        fq = f"{at(freq, tr, lon, lat):.2f}" if freq is not None else "n/a"
        print(f"    {label}: HAND={at(hand, tr, lon, lat):.1f} m, prob={at(prob, tr, lon, lat):.3f}, freq={fq}")
    print("  candidates:")
    pick(hand <= 0.1, tr, "river channel")
    fp = (hand > 0.5) & (hand < 4) & (prob > 0.474)
    if freq is not None:
        fp = fp & (freq < 0.9)
    pick(fp, tr, "floodplain")
    pick((hand > 15) & (prob < 0.05), tr, "high ground")
