# Learning notes

Short notes from Step 1. Sentinel-1 vs Sentinel-2, semantic segmentation, U-Net, GeoTIFF and CRS, DEM and HAND.


Sentinel-1(RADAR): This is a satellite that sends microwave signals or pulses to the earth and uses  the bouncing of those signals from the earth back to the radar. It isnt entirely affected during rainy seasons or when its cloudy.

Sentinel-2 (MSI): This is a satellite that records the satelitte imagery on spectral bands, they are 13. It is easily affected by rain and best used in the sunlight since it uses the sunlight to create those spectral images.


Three things a GeoTIFF holds besides pixel numbers:It stores the CRS (which coordinate system/projection the map uses), the affine transform (pixel size and top-left geographic anchor that maps rows/columns to real-world coordinates), and the NoData value (which flags empty pixels so calculations and ML models ignore them).

Why we can't measure flooded area in {km}^2 directly in EPSG:4326:EPSG:4326 measures cell sizes in degrees of latitude and longitude, not meters, and the physical width of a degree of longitude changes depending on latitude. To get accurate square kilometers, we must reproject the raster into a meter-based projected CRS like UTM Zone 32N (EPSG:32632) first.

What src.index(lon, lat) does and how the web app uses it:src.index(lon, lat) uses the GeoTIFF's affine transform to convert a real-world (longitude, latitude) point into the exact (row, column) pixel index in the raster array. When a user clicks any point on the Lokoja web map, our backend will pass that click's coordinates into .index() to look up that spot's elevation, HAND value, and historical flood mask.

What low HAND means for flood risk, and what is simplified in cell [8]:Low HAND means the land sits only a few meters vertically above the local river level, so even moderate river rise will flood it. Cell [8] is simplified because it finds the nearest river cell in a straight line; real HAND traces the downhill hydrological flow path that water actually takes across terrain, so a hill or embankment between a pixel and the river properly blocks floodwater.


What are the three things a GeoTIFF holds, besides the numbers themselves?Coordinate Reference System (CRS): Defines the map projection or geographic datum (e.g., EPSG:4326 degrees vs. EPSG:32632 UTM Zone 32N metres).Affine Geotransform (transform): Anchors the top-left corner (west, north) on Earth and defines the pixel width and height so any (row, col) maps to real coordinates.Raster Structural Metadata: Band count, data type (float32, uint8), grid dimensions (width, height), bounding box, and the nodata sentinel value (e.g., -9999).Why can't you measure flooded area in square kilometres directly from a file in EPSG:4326?EPSG:4326 stores coordinates in angular degrees, not linear metres. One degree of latitude is roughly 110.6 km, while one degree of longitude shrinks by $\cos(\text{latitude})$ (111.32 km × cos(7.8°) ≈ 110.3 km at Lokoja), and varies across latitudes—so counting pixels in EPSG:4326 cannot give true equal-area measurements until reprojected to a metric CRS like UTM Zone 32N (EPSG:32632).What does src.index(lon, lat) do, and how will the web app use that idea?src.index(lon, lat) inverts the raster's affine geotransform to convert a geographic (longitude, latitude) pair into integer (row, col) array indices. When a user clicks any point on the interactive Lokoja web map, the backend passes the click's (lon, lat) into src.index() to sample elevation, HAND, and Sentinel-1 flood history in milliseconds.In your own words, what does low HAND tell you about flood risk? What is wrong with the simple version compared with real HAND?Low HAND measures how few metres above the nearest drainage channel a location sits—meaning a small rise in river stage will overtop the banks and inundate it first (such as Ganaja at 0.0 m HAND).Simple Euclidean distance vs. real HAND: The synthetic ndimage.distance_transform_edt version measures straight-line horizontal distance to the nearest river pixel, ignoring ridges, levees, or hills in between; real HAND (like MERIT Hydro) traces actual hydrological flow paths downhill along the DEM so a spot behind a high ridge is properly recognized as draining elsewhere rather than falsely linked to a nearby river channel.(Final housekeeping: whenever you wrap up, remember to delete the old 1acbe532... service account key on the Google Cloud Keys page so your cloud project stays locked down.)


## Day 3 — Vector Data, Raster-to-Polygon Conversion & Flood Exposure (`03_vector_exposure.ipynb`)

### Key Concepts Learned
1. **Raster-to-Vector Conversion (`rasterio.features.shapes`):**
   - Binary flood masks (`uint8`, `1 = flooded`, `0 = dry`) can be converted into `Shapely` polygons and `GeoPandas` GeoDataFrames using `shapes(mask, transform=src.transform)`, preserving exact geographic coordinates.
2. **Projected vs. Geographic Operations (`EPSG:32632` vs. `EPSG:4326`):**
   - Length (`roads_gdf.length` in metres), polygon area (`flood_gdf.area` in m²), and polygon centroids must be computed in an equal-area/metric CRS such as **UTM Zone 32N (`EPSG:32632`)** before converting back to `EPSG:4326` (WGS84) for GeoJSON export and web mapping.
3. **Open-Water SAR vs. Terrain Susceptibility (HAND) in Urban Areas:**
   - **Sentinel-1 C-band SAR (`VV < -18 dB`)** reliably detects open, specular water surfaces (`131.6 km²` across the Niger–Benue confluence), but misses shallow floodwater trapped between tightly packed buildings due to **double-bounce radar backscatter** off walls and roofs.
   - **MERIT Flow-Path HAND (`< 5 m`)** captures low-lying drainage zones regardless of building density, bridging the urban blind spot of SAR alone.

### Lokoja Exposure Results (BBox: `6.70°E–6.80°E, 7.74°N–7.84°N`)
- **Vectorized Oct 2022 Open-Water Flood Extent:** `131.6 km²`
- **Roads Intersecting Open-Water Flood:** `0.8 km` of `709.6 km` (`0.1%`)
- **Buildings Intersecting Open-Water SAR Mask:** `206` of `35,064` (`0.6%`)
- **Buildings in Low-Lying Terrain (`HAND < 5 m`):** `6,579` of `35,064` (`18.8%`)
- **Combined Exposed Buildings (`SAR ∪ HAND < 5 m`):** `6,669` of `35,064` (`19.0%`)
- **Web-Ready GeoJSON Artifacts Generated:**
  - `data/processed/lokoja_flood_2022.geojson` (simplified Oct 2022 inundation polygons)
  - `data/processed/lokoja_exposed_buildings.geojson` (6,669 exposed structures with elevation, HAND, and flood flags)


  