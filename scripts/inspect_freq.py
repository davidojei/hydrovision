import numpy as np, rasterio
D = "data/processed/"
with rasterio.open(D + "lokoja_flood_freq_2018_2024.tif") as f, rasterio.open(D + "lokoja_terrain.tif") as t:
    a = f.read(1).astype("float64")
    ok = np.isfinite(a)
    print("freq   :", f.shape, "res", f.res, "dtype", f.dtypes[0], "nodata", f.nodata)
    print("         bounds", f.bounds)
    print("terrain:", t.shape, "res", t.res)
    print("         bounds", t.bounds)
    print("min/max:", a[ok].min(), a[ok].max(), "| share non-zero:", round(float((a[ok] > 0).mean()), 3))
    print("all multiples of 1/7:", bool(np.allclose(a[ok] * 7, np.round(a[ok] * 7), atol=1e-3)))
    print("distinct values:", np.unique(np.round(a[ok], 3))[:20])
    r, c = f.index(6.7875, 7.9318)
    print("raw value at the floodplain point:", a[r, c])
