# Learning notes

Short notes from Step 1. Sentinel-1 vs Sentinel-2, semantic segmentation, U-Net, GeoTIFF and CRS, DEM and HAND.


Sentinel-1(RADAR): This is a satellite that sends microwave signals or pulses to the earth and uses  the bouncing of those signals from the earth back to the radar. It isnt entirely affected during rainy seasons or when its cloudy.

Sentinel-2 (MSI): This is a satellite that records the satelitte imagery on spectral bands, they are 13. It is easily affected by rain and best used in the sunlight since it uses the sunlight to create those spectral images.


Three things a GeoTIFF holds besides pixel numbers:It stores the CRS (which coordinate system/projection the map uses), the affine transform (pixel size and top-left geographic anchor that maps rows/columns to real-world coordinates), and the NoData value (which flags empty pixels so calculations and ML models ignore them).

Why we can't measure flooded area in {km}^2 directly in EPSG:4326:EPSG:4326 measures cell sizes in degrees of latitude and longitude, not meters, and the physical width of a degree of longitude changes depending on latitude. To get accurate square kilometers, we must reproject the raster into a meter-based projected CRS like UTM Zone 32N (EPSG:32632) first.

What src.index(lon, lat) does and how the web app uses it:src.index(lon, lat) uses the GeoTIFF's affine transform to convert a real-world (longitude, latitude) point into the exact (row, column) pixel index in the raster array. When a user clicks any point on the Lokoja web map, our backend will pass that click's coordinates into .index() to look up that spot's elevation, HAND value, and historical flood mask.

What low HAND means for flood risk, and what is simplified in cell [8]:Low HAND means the land sits only a few meters vertically above the local river level, so even moderate river rise will flood it. Cell [8] is simplified because it finds the nearest river cell in a straight line; real HAND traces the downhill hydrological flow path that water actually takes across terrain, so a hill or embankment between a pixel and the river properly blocks floodwater.


What are the three things a GeoTIFF holds, besides the numbers themselves?Coordinate Reference System (CRS): Defines the map projection or geographic datum (e.g., EPSG:4326 degrees vs. EPSG:32632 UTM Zone 32N metres).Affine Geotransform (transform): Anchors the top-left corner (west, north) on Earth and defines the pixel width and height so any (row, col) maps to real coordinates.Raster Structural Metadata: Band count, data type (float32, uint8), grid dimensions (width, height), bounding box, and the nodata sentinel value (e.g., -9999).Why can't you measure flooded area in square kilometres directly from a file in EPSG:4326?EPSG:4326 stores coordinates in angular degrees, not linear metres. One degree of latitude is roughly 110.6 km, while one degree of longitude shrinks by $\cos(\text{latitude})$ (111.32 km × cos(7.8°) ≈ 110.3 km at Lokoja), and varies across latitudes—so counting pixels in EPSG:4326 cannot give true equal-area measurements until reprojected to a metric CRS like UTM Zone 32N (EPSG:32632).What does src.index(lon, lat) do, and how will the web app use that idea?src.index(lon, lat) inverts the raster's affine geotransform to convert a geographic (longitude, latitude) pair into integer (row, col) array indices. When a user clicks any point on the interactive Lokoja web map, the backend passes the click's (lon, lat) into src.index() to sample elevation, HAND, and Sentinel-1 flood history in milliseconds.In your own words, what does low HAND tell you about flood risk? What is wrong with the simple version compared with real HAND?Low HAND measures how few metres above the nearest drainage channel a location sits—meaning a small rise in river stage will overtop the banks and inundate it first (such as Ganaja at 0.0 m HAND).Simple Euclidean distance vs. real HAND: The synthetic ndimage.distance_transform_edt version measures straight-line horizontal distance to the nearest river pixel, ignoring ridges, levees, or hills in between; real HAND (like MERIT Hydro) traces actual hydrological flow paths downhill along the DEM so a spot behind a high ridge is properly recognized as draining elsewhere rather than falsely linked to a nearby river channel.(Final housekeeping: whenever you wrap up, remember to delete the old 1acbe532... service account key on the Google Cloud Keys page so your cloud project stays locked down.)


## Day 3 — Vector Data, Raster-to-Polygon Conversion & Urban Flood Exposure (`notebooks/03_vector_exposure.ipynb`)

### 1. Core Geospatial Engineering Concepts
* **Raster-to-Vector Polygonization (`rasterio.features.shapes`):**
  * Converted the binary October 2022 Sentinel-1 inundation mask (`uint8`, `1 = flooded`, `0 = dry`) into `Shapely` geometries and a `GeoPandas` `GeoDataFrame` using `shapes(flood_mask, mask=(flood_mask == 1), transform=src.transform)`.
  * Passing the raster's affine `transform` ensures every pixel boundary maps accurately into world coordinates (`EPSG:4326`) before geometric operations.
* **Projected Metric CRS vs. Geographic CRS (`EPSG:32632` vs. `EPSG:4326`):**
  * Geographic coordinates (`degrees` of latitude/longitude) are non-linear across space and cannot be used directly for area, length, or buffer distances.
  * Reprojected flood polygons, OpenStreetMap road networks, and building footprints to **WGS 84 / UTM Zone 32N (`EPSG:32632`)**—the local metric projection for central Nigeria—before computing polygon areas (`m²`), road segment lengths (`m`), and spatial intersections (`gpd.clip`, `.intersects()`).
  * Reprojected final exposure layers back to `EPSG:4326` and simplified polygon tolerances (`0.0002°`, ~22 m) for lightweight GeoJSON rendering in web maps.
  * *Lesson Learned:* Computing `.centroid` on a geographic `GeoDataFrame` triggers a `UserWarning` because degree-based centroids distort slightly; best practice is to compute centroids in `EPSG:32632` first and then call `.to_crs("EPSG:4326")` before sampling rasters.
* **The Urban SAR Blind Spot vs. Hydrological Terrain Modeling (HAND):**
  * **Sentinel-1 C-band SAR (`VV < -18 dB` & `VV_flood - VV_dry < -3 dB`):** Excels at mapping open, unobstructed floodwater (`131.6 km²` across the Niger–Benue floodplain) because calm water acts as a specular reflector, bouncing radar pulses away from the satellite. However, in dense urban settlements, radar pulses bounce off building walls and roofs (**double-bounce backscatter**), masking shallow floodwater between structures.
  * **MERIT Flow-Path HAND (`< 5.0 m`):** Measures vertical elevation above the nearest hydrologically connected drainage channel along flow paths. Because HAND is derived from terrain topology rather than radar reflectance, it captures low-lying urban floodplains regardless of building density. Combining **SAR (`observed open water`) $\cup$ HAND (`terrain susceptibility`)** solves the single-sensor urban blind spot.

### 2. Quantitative Lokoja Exposure Results (Urban BBox: `6.70°E–6.80°E, 7.74°N–7.84°N`)
* **Total Vectorized October 2022 Open-Water Flood Area:** `131.6 km²`
* **OpenStreetMap Drive Network Analyzed:** `709.6 km` total road length; **`0.8 km` (`0.1%`)** directly intersected the open-water SAR mask.
* **OpenStreetMap Building Footprints Analyzed:** `35,064` total polygons:
  * **Intersecting Open-Water SAR Mask (`flooded_2022`):** `206` buildings (`0.6%`) — concentrated along riverbanks and the Ganaja floodplain.
  * **Located in Low-Lying Drainage Zone (`HAND < 5.0 m`):** `6,579` buildings (`18.8%`).
  * **Combined Union (`SAR ∪ HAND < 5.0 m`):** **`6,669` exposed buildings (`19.0%`)**.
* **Exported Vector Artifacts:**
  * `data/processed/lokoja_flood_2022.geojson` — simplified Oct 2022 inundation polygons.
  * `data/processed/lokoja_exposed_buildings.geojson` — `6,669` exposed buildings tagged with `elev_m`, `hand_m`, `flooded_2022`, and `high_risk_terrain`.

---

## Day 4 — Spatial Feature Engineering, ML Iteration (v1 → v4) & `hydrovision` Package (`notebooks/04_ml_flood_susceptibility.ipynb`, `src/hydrovision/`)

### 1. Problem Formulation & Spatial Leakage Prevention
* **Objective:** Replace static heuristic thresholds (`HAND < 3.0 m`) with a calibrated supervised ML model predicting continuous **0–100% flood susceptibility** at 90 m resolution across Lokoja (`373 × 372 = 138,756` pixels).
* **Grid Alignment:** Resampled 30 m Sentinel-1 dry/flood bands (`lokoja_s1_flood_2022.tif`) onto the exact 90 m terrain grid (`lokoja_terrain.tif`) via `rasterio.warp.reproject` (`Resampling.bilinear`).
* **Why Random Pixel Splits Fail in Geospatial ML:** Adjacent pixels share nearly identical terrain and flood labels due to spatial autocorrelation. A random train/test split leaks nearby pixels across folds and inflates validation metrics. All models were evaluated using strict **geographic splits** (North vs. South of `7.80°N` in v1–v2; **4-fold longitudinal spatial block cross-validation** across the tile in v3–v4).

### 2. Engineering Progression & Failure Mode Diagnostics (v1 → v4)
* **Iteration v1 — Baseline `HistGradientBoostingClassifier` (North $\ge 7.80^\circ\text{N}$ Train / South $< 7.80^\circ\text{N}$ Test):**
  * *Features:* `elevation_m`, `hand_m`, `slope_deg`, `local_relief_m`, `log_hand`, `hand_ratio`.
  * *Metrics:* Spatial Test `ROC-AUC = 0.964`, `PR-AUC = 0.396`, `Best F1 = 0.500` at threshold `0.319` (`Precision = 0.353`, `Recall = 0.853`).
  * *Diagnosis (Critical Failure Mode):* Permutation importance revealed `elevation_m` contributed **`+0.3420` ROC-AUC** vs. only `+0.0055` for `hand_m`. The model memorized the local sea-level altitude of the Niger river bed (~35–38 m) instead of learning transferable hydrology, meaning it would fail on higher-elevation river cities (e.g., Makurdi at ~95 m). In addition, `log_hand` had `+0.0000` importance because decision trees are invariant to monotonic transformations, and the base-rate drop from North (`18.6%` flooded confluence) to South (`4.1%` flooded gorge) caused probability over-prediction.
* **Iteration v2 — Scale-Invariant Hydrology (Dropped Raw `elevation_m`, N $\rightarrow$ S Split):**
  * *Changes:* Removed `elevation_m` and `log_hand`; engineered `dist_to_channel_m` (Euclidean distance to `HAND <= 0.5 m`), `hand_slope`, and multi-scale relief (`relief_3`, `relief_9`, `relief_21`); applied morphological opening/closing (`2×2` kernel) to denoise single-pixel SAR speckle; added physical monotonic constraints (`monotonic_cst = [-1, -1, -1, ...]`).
  * *Metrics:* Spatial Test `ROC-AUC = 0.893`, `PR-AUC = 0.206`, `Best F1 = 0.288` at threshold `0.388` (`Precision = 0.191`, `Recall = 0.592`).
  * *Diagnosis:* Feature ranking became physically sound (`hand_m: +0.1303`, `hand_slope: +0.0674`, `relief_9: +0.0482` PR-AUC), proving the model was genuinely using terrain drainage. However, longitudinal river slope (the river bed drops ~6 m from North to South) and the 4.5× confluence-to-gorge class imbalance degraded N $\rightarrow$ S test precision.
* **Iteration v3 — Valley-Relative Elevation + 4-Fold Longitudinal Spatial Block CV:**
  * *Changes:* Engineered `height_above_valley` (`dem - minimum_filter(dem, 27)`, measuring height above the local ~2.4 km valley floor to capture longitudinal river gradient without absolute altitude), `valley_hand_min` (`minimum_filter(hand, 17)`), and `vv_dry_smooth` (Gaussian-smoothed dry-season backscatter to distinguish permanent channel/sandbars from urban concrete/vegetation). Switched to 4-fold West-to-East spatial block CV so every fold spans both the confluence and downstream valley.
  * *Metrics:* Out-of-Fold `ROC-AUC = 0.931`, `PR-AUC = 0.634`, `Best F1 = 0.583` at threshold `0.329` (`Precision = 0.539`, `Recall = 0.636`) — more than tripling PR-AUC and doubling F1 over v2.
* **Iteration v4 — Confidence-Weighted, Isotonic-Calibrated Ensemble + Neighborhood Connectivity (Production Model):**
  * *Changes:*
    1. **Confidence Sample Weights:** Assigned weight `1.5` to unambiguous flooded cores (`VV_flood < -19.5 dB` & `VV_drop < -4.5 dB`) and clear dry highlands (`VV_flood > -15.0 dB` & `HAND > 4.0 m`), while down-weighting noisy riverbank/sandbar boundary pixels to `0.4`.
    2. **Hydrological Neighborhood Connectivity:** Added `frac_low_hand_5` (~450 m window) and `frac_low_hand_15` (~1.35 km window) measuring the local fraction of pixels with `HAND < 3.0 m`.
    3. **Calibrated Diverse Ensemble:** Blended isotonic-calibrated `HistGradientBoostingClassifier` (`weight = 0.65`, with physical monotonic constraints `MONO_V4 = [-1, -1, -1, -1, 0, -1, 0, 0, 0, 0]`) and `ExtraTreesClassifier` (`weight = 0.35`).
  * *Metrics (4-Fold Spatial CV):*
    * **Out-of-Fold ROC-AUC:** `0.949`
    * **Out-of-Fold PR-AUC:** `0.649`
    * **Brier Score:** `0.0616` (well-calibrated probabilities)
    * **Best F1 Score:** **`0.637` at threshold `0.474`** (`Precision = 0.536`, `Recall = 0.785`) — calibration moved the optimal decision threshold naturally near `0.50`.

### 3. Production Package Architecture & Point-Verification Smoke Test
* **Modular Python Package (`src/hydrovision/`):**
  * `src/hydrovision/features.py`: Implements `align_band_to_grid()` and `build_v4_features()` producing the 10-channel scale-invariant feature tensor (`FEATURES_V4`).
  * `src/hydrovision/model.py` & `src/hydrovision/__init__.py`: Implements `load_model_artifact()`, `predict_probability_grid()`, `run_raster_inference()`, and `score_point()`.
  * **Artifacts Generated:** `models/lokoja_hgb_flood.joblib` (v4 ensemble + CV metadata) and `data/processed/lokoja_flood_prob.tif` (continuous `float32` flood susceptibility GeoTIFF).
* **End-to-End Point Verification (`score_point` across Lokoja):**
  * **Niger–Benue Confluence / Ganaja Floodplain (`6.76°E, 7.78°N`):** `elev = 35.0 m`, `HAND = 0.0 m`, `prob = 0.832` $\rightarrow$ **`HIGH`**
  * **Lokoja Town Center (`6.74°E, 7.80°N`):** `elev = 68.0 m`, `HAND = 5.7 m`, `prob = 0.002` $\rightarrow$ **`MODERATE`** (elevated terrain buffer, low model probability)
  * **Mount Patti Ridge (`6.72°E, 7.82°N`):** `elev = 399.0 m`, `HAND = 239.0 m`, `prob = 0.000` $\rightarrow$ **`LOW`**



  ## Day 5 — Zero-Shot Cross-City Transfer (Lokoja $\rightarrow$ Makurdi) & 7-Year Flood Recurrence (2018–2024) (`notebooks/05_transfer_and_recurrence.ipynb`, `Untitled3.ipynb`)

### 1. Why Zero-Shot Cross-City Generalization Is the Ultimate Test of Scale-Invariant ML
* **The Altitude Trap in Geospatial ML:**
  * A model trained in a single river basin can achieve high in-basin validation scores while secretly memorizing local sea-level elevation (`elevation_m`) or regional datum offsets.
  * In **Lokoja** (Niger–Benue confluence), the active river channel and low-lying floodplain sit around **`~35.0 m`** above sea level. A naive threshold or altitude-dependent model (`v1`) learns that low elevation equals flood risk.
  * In **Makurdi** (~160 km upstream along the Benue River), the median flooded riverbed elevation is **`70.0 m`**—roughly double Lokoja's riverbed altitude. Any model or rule tied to Lokoja's ~35–38 m sea-level band breaks completely upon deployment to a higher-elevation basin.
* **How HydroVision `v4` Solves Transfer Without Retraining:**
  * `src/hydrovision/features.py` computes **10 scale-invariant terrain and radar context features** (`FEATURES_V4`): `hand_m`, `height_above_valley`, `dist_to_channel_m`, `valley_hand_min_17`, `hand_slope`, `slope_deg`, `relief_9`, `vv_dry_smooth`, `frac_low_hand_5`, and `frac_low_hand_15`.
  * Physical monotonicity constraints (`MONO_V4 = [-1, -1, -1, -1, 0, -1, 0, 0, 0, 0]`) enforce that higher `HAND`, greater height above the local valley floor (`minimum_filter(dem, 27)`), greater distance from drainage channels (`distance_transform_edt(hand > 0.5)`), higher minimum `HAND` in the local valley window (`minimum_filter(hand, 17)`), and steeper terrain slopes reduce flood susceptibility.
  * Because raw `dem` is **never** passed as a feature—and local relief/valley-floor differentials subtract out regional elevation offsets—the Lokoja-trained `v4` ensemble (`HistGradientBoostingClassifier` + `ExtraTreesClassifier`, `0.65 / 0.35` blend, isotonic probability calibration) can run **zero-shot** on Makurdi.

### 2. Google Earth Engine Acquisition & Operational Lessons Learned
* **Service Account Authentication & Session Persistence in Colab:**
  * Google Colab runtimes are ephemeral: kernel restarts wipe `/content/` files (including uploaded service account JSON keys and exported `.tif` rasters).
  * Initializing Earth Engine reliably in Colab requires `ee.ServiceAccountCredentials("hydrovision-ee@master-streamer-516812-f0.iam.gserviceaccount.com", key_path)` paired with `ee.Initialize(credentials, project="master-streamer-516812-f0")` after ensuring the key JSON (`master-streamer-516812-f0-1acbe532acdc.json`) is present in `/content/` (or mounted from Google Drive).
* **Homogeneous Collection Band Names & Pixel Download Limits:**
  * When stacking yearly Sentinel-1 inundation masks (`2018` through `2024`) into an `ee.ImageCollection` to compute a multi-year mean recurrence frequency, giving each yearly image a distinct band name (`flood_2018`, `flood_2019`, ...) triggers a `400 INVALID_ARGUMENT` error because image collection reducers require homogeneous band schemas across images. Standardizing every annual mask to `.rename("flood")`, applying `.unmask(0)` so sparse acquisition edges do not poison multi-year averages with `NaN`, and exporting at `scale=150` (~150 m) avoided direct `getPixels` timeouts/size limits over the full `[6.60, 7.65, 6.90, 7.95]` Lokoja bounding box.
* **Raster Grid Alignment Before Pixelwise Comparison:**
  * `lokoja_flood_prob.tif` has shape `(373, 372)` (~90 m grid matching `lokoja_terrain.tif`), whereas `lokoja_flood_freq_2018_2024.tif` exported at `150 m` has shape `(223, 223)`.
  * Comparing two rasters with different dimensions or affine transforms raises a `ValueError` or misaligns pixels spatially. Using `align_band_to_grid()` (`rasterio.warp.reproject`) resamples `lokoja_flood_freq_2018_2024.tif` onto `lokoja_flood_prob.tif`'s exact `(373, 372)` grid, transform, and CRS prior to masking and cross-tabulation.

### 3. Quantitative Results: Makurdi Zero-Shot Transfer & Lokoja 7-Year Recurrence
* **Zero-Shot Cross-City Generalization (`Lokoja v4 Model` $\rightarrow$ `Makurdi`, ROI `[8.45, 7.65, 8.65, 7.82]`):**
  * **Makurdi Median Flooded Riverbed Elevation:** **`70.0 m`** (vs. `~35.0 m` in Lokoja).
  * **Naive Raw-Elevation Rule (`elevation <= 38.0 m`) Recall on Makurdi:** **`0.0%`** (completely misses Makurdi's river and floodplains).
  * **HydroVision `v4` Zero-Shot Makurdi ROC-AUC:** **`0.932`**
  * **HydroVision `v4` Zero-Shot Makurdi PR-AUC:** **`0.553`**
  * **Spatial Pattern:** The predicted susceptibility map captures the main Benue River channel as well as adjacent low-lying oxbow and floodplain lobes without any Makurdi training labels.
* **Lokoja Multi-Year Flood Recurrence (`2018–2024`, 7 Peak Wet Seasons: Sep 15–Oct 31 vs. Dry Baseline: Jan 1–Mar 31):**
  * **Chronic Floodplain (`>= 50%` of years, i.e., flooded in $\ge 4$ of 7 years):** Mean `v4` flood probability = **`0.715`**.
  * **Occasional Flood Zone (`1–49%` of years):** Mean `v4` flood probability = **`0.477`** — aligning closely with `v4`'s optimal F1 operating threshold (`0.474`), capturing intermittent/fringe floodplains and extreme-event margins (such as October 2022).
  * **Never Observed Flooded (`0%` of years in 2018–2024 SAR):** Mean `v4` flood probability = **`0.046`** — suppressing false alarms across elevated terrain and dry inland areas.

### 4. Engineering & Portfolio Takeaways
* **Why `v1` $\rightarrow$ `v4` Matters in Production:** Anyone can get a high ROC-AUC inside a single city by leaking `elevation_m`. Proving **`0.932` zero-shot ROC-AUC** on a second river city (`Makurdi`) at double the elevation—while separating **chronic (`0.715`)**, **occasional (`0.477`)**, and **never-flooded (`0.046`)** zones across **7 years (`2018–2024`)**—demonstrates genuine hydrological feature engineering rather than memorization.
* **New & Updated Artifacts:**
  * `data/processed/makurdi_terrain.tif` & `data/processed/makurdi_s1_flood_2022.tif` (Makurdi zero-shot benchmark inputs)
  * `data/processed/makurdi_flood_prob.tif` (Zero-shot `v4` susceptibility prediction for Makurdi)
  * `data/processed/lokoja_flood_freq_2018_2024.tif` (7-year Sentinel-1 annual flood recurrence raster)
  * `notebooks/05_transfer_and_recurrence.ipynb` (Cross-city transfer evaluation & multi-year recurrence notebook)