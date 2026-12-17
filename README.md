# HydroVision

Click a spot in **Lokoja** or **Makurdi**, Nigeria, and see its modelled flood probability. The model learns from terrain and a Sentinel-1 radar map of the October 2022 floods, and the app shows how often each place flooded between 2018 and 2024.

**Live demo:** <!-- TODO: your stable Vercel address --> &nbsp;|&nbsp; The first visit can take up to a minute while the free-tier server wakes up.

<!-- TODO: add two screenshots (desktop and phone) to docs/screenshots/ and link them here -->
<!-- ![HydroVision on desktop](docs/screenshots/desktop.png) -->

> **A historical risk estimate, not a forecast.** Not for evacuation or planning decisions.

## Why this exists

Flooding hits Nigeria every rainy season. Ground surveys are slow and often impossible during a flood, and radar satellites see through cloud, so they can map floods when ordinary imagery cannot. HydroVision asks a narrow question: given terrain and one radar-mapped flood, can a model say which other places are likely to flood, including in a city it has never seen?

## What it does

1. **Flood risk map.** A model scores every 90 m cell for flood probability.
2. **Click to check.** Click any spot for its probability, height above the river, elevation and, in Lokoja, how many of 7 years (2018 to 2024) it flooded.
3. **Past floods.** A map of how often each area flooded, 0 to 7 years.
4. **Buildings.** OpenStreetMap footprints in Lokoja that are low-lying or were inside the October 2022 flood.
5. **A city the model never saw.** The model is trained on Lokoja only and tested on Makurdi without retraining.

## How it works

**The flood labels are a radar threshold, not a neural network.** A pixel counts as flooded when its Sentinel-1 VV backscatter in October 2022 is below −18 dB **and** at least 3 dB darker than the same place in a dry-season image. Permanent water changes little between the two scenes, so it is not labelled as flooded. This produced **131.6 km²** of newly flooded land around Lokoja. These labels are a proxy for flooding, not field-verified.

**The model predicts those labels from terrain.** It is a calibrated blend of a gradient-boosting model and an ExtraTrees model, using 10 features at about 90 m resolution: height above the nearest river (HAND), height above the local valley floor, distance to the channel, the smallest HAND nearby, HAND slope, slope, local relief, a smoothed dry-season radar image, and the share of nearby cells that sit low above the river. Raw elevation is deliberately not an input.

**Risk levels come from the probability only:** High at 47.4% or more (the cut-off that gave the best F1 in cross-validation), Moderate at 25% or more, Low below that.

**The 2018 to 2024 history** is a raster of how many of 7 years each area flooded, at about 150 m. The app resamples it with nearest-neighbour so counts stay whole numbers.

## Results

| What | Result | Where to see it |
| --- | --- | --- |
| Lokoja, cross-validated ROC-AUC | **0.949** | `notebooks/04_ml_flood_susceptibility.ipynb` |
| Lokoja, cross-validated PR-AUC | **0.649** | same |
| Makurdi, zero-shot ROC-AUC | **0.932** | `notebooks/05_transfer_and_recurrence.ipynb` |
| Makurdi, zero-shot PR-AUC | **0.553** | same |
| Makurdi, naive "elevation ≤ 38 m" rule, share of flooded pixels it catches | **0.0%** | same |
| Mean model risk, never-flooded land | 7.7% | same |
| Mean model risk, flooded 1 to 3 of 7 years | 50.2% | same |
| Mean model risk, flooded 4 to 6 of 7 years | 66.5% | same |
| OSM buildings in the Lokoja box | 35,064 (6,669 low-lying or hit, 206 hit in 2022) | `notebooks/03_vector_exposure.ipynb` |

Cross-validation uses 4 spatial strips, so a cell is never tested next to cells the model trained on. PR-AUC is the stricter number because floods are a small share of the map.

### Model history, including what did not work

| Version | Change | ROC-AUC | PR-AUC | What I learned |
| --- | --- | --- | --- | --- |
| v1 | Raw elevation, north/south split | 0.964 | 0.396 | Elevation carried 0.342 of the importance. A model that leans on elevation cannot transfer to a city at a different altitude. |
| v2 | Elevation removed, monotonic constraints | 0.893 | 0.206 | Accuracy dropped, but the model now relies on hydrology. |
| v3 | Valley-relative features, 4-strip spatial CV | 0.931 | 0.634 | Large jump from valley context. |
| v4 | Calibrated blend, sample weights, connectivity features | 0.949 | 0.649 | Final model. |

v1 and v2 use a different split and a different flood share from v3 and v4, so those rows are not strictly comparable. Model version and cut-offs were tuned on the same folds used for the final scores, so the numbers are somewhat optimistic.

## Limitations

- **Labels are a radar proxy, not ground truth.** Every score measures agreement with the threshold map of one event (October 2022). Nothing here is checked against UNOSAT or Copernicus flood products or field surveys.
- **Lokoja is in-sample.** The final model was fit on all of Lokoja, so the Lokoja map is not a held-out test. Makurdi is the genuine out-of-sample test.
- **The dry-season radar input overlaps with the labels.** The labels are defined using the dry-season image, and a smoothed copy of it is a model input. Part of the score may come from that overlap. An ablation without it has not been run yet.
- **A new area needs a radar image, not just terrain.** The model cannot score a place from terrain alone.
- **The consistency check is not validation.** The chart comparing model risk with flood history includes 2022, the year the model learned from. Cells flooded in all 7 years (the river) are left out.
- **The 2018 to 2024 history layer is not reproducible from this repo.** It was produced outside the repository and its method was not recorded. Treat it as supplied data.
- **Radar can miss floods** among dense buildings and under trees, and Sentinel-1 passes every 6 to 12 days, so some flood peaks fall between passes.
- **Cells are 90 m.** Neighbouring cells can differ a lot, so read a single cell as relative risk.
- **Buildings** are OpenStreetMap footprints, which are incomplete, on 90 m terrain, so treat exposure counts as indicative.

## Run it locally

```powershell
git clone https://github.com/davidojei/hydrovision.git
cd hydrovision

# API
python -m venv .venv-api
.\.venv-api\Scripts\Activate.ps1
pip install -r requirements-api.txt
python -m uvicorn api.main:app --port 8000

# Web app, in a second terminal
cd web
npm install
npm run dev        # http://localhost:3000
```

`web/.env.local`:

```
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
# optional: a free CARTO basemap key. Without it the map uses OpenStreetMap tiles.
# NEXT_PUBLIC_BASEMAP_KEY=
```

Notebooks need `requirements.txt` (geospatial and ML packages) and Jupyter.

## Deployment

- **API:** Docker (`Dockerfile`) on Render. Set `ALLOWED_ORIGINS` to the web app's address.
- **Web:** Next.js on Vercel with root directory `web`. Set `NEXT_PUBLIC_API_URL` to the API's https address. Both variables are baked in at build time, so changing them needs a redeploy.

## Repository layout

```
api/                FastAPI service (scoring, map images, buildings)
src/hydrovision/    features, model loading, scoring
notebooks/          02 GeoTIFF basics, 03 buildings, 04 model, 05 transfer and history
web/                Next.js and Leaflet front end
scripts/            helper scripts
data/processed/     rasters and GeoJSON used by the API
models/             trained model
docs/               notes, experiment log, model card
```

## Data and credits

- Sentinel-1 radar imagery (ESA, Copernicus).
- HAND from MERIT Hydro. <!-- TODO: confirm the DEM source and how the Sentinel-1 scenes were obtained -->
- Building footprints and the OpenStreetMap basemap: © OpenStreetMap contributors. Basemap tiles on the live site may be served by CARTO.

## License

<!-- TODO: choose a license, for example MIT, and add the LICENSE file -->
