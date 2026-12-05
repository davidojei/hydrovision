"""Click-to-check flood risk lookup for Lokoja, Kogi State."""

from pathlib import Path
import rasterio

# Resolve paths relative to the project root (hydrovision/)
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_TERRAIN_PATH = PROJECT_ROOT / "data" / "processed" / "lokoja_terrain.tif"
DEFAULT_S1_PATH = (
    PROJECT_ROOT / "data" / "processed" / "lokoja_s1_flood_2022.tif"
)


def check_lokoja_point(
    lon: float,
    lat: float,
    terrain_path: Path = DEFAULT_TERRAIN_PATH,
    s1_path: Path = DEFAULT_S1_PATH,
) -> dict:
  """Return elevation, flow-path HAND, Oct 2022 SAR flood status, and risk tier for (lon, lat)."""
  with rasterio.open(terrain_path) as src_t, rasterio.open(s1_path) as src_s1:
    if not (
        src_t.bounds.left <= lon <= src_t.bounds.right
        and src_t.bounds.bottom <= lat <= src_t.bounds.top
    ):
      return {
          "error": f"({lon}, {lat}) is outside the Lokoja tile bounds.",
          "bounds": {
              "west": src_t.bounds.left,
              "south": src_t.bounds.bottom,
              "east": src_t.bounds.right,
              "north": src_t.bounds.top,
          },
      }

    r_t, c_t = src_t.index(lon, lat)
    elev = float(src_t.read(1)[r_t, c_t])
    hand = float(src_t.read(2)[r_t, c_t])

    r_s1, c_s1 = src_s1.index(lon, lat)
    vv_dry = float(src_s1.read(1)[r_s1, c_s1])
    vv_flood = float(src_s1.read(2)[r_s1, c_s1])

  vv_drop = vv_flood - vv_dry
  flooded_2022 = bool((vv_flood < -18.0) and (vv_drop < -3.0))

  if flooded_2022 or hand < 3.0:
    risk = "HIGH"
  elif hand < 8.0:
    risk = "MODERATE"
  else:
    risk = "LOW"

  return {
      "lon": round(lon, 6),
      "lat": round(lat, 6),
      "elevation_m": round(elev, 1),
      "hand_m": round(hand, 1),
      "vv_dry_db": round(vv_dry, 2),
      "vv_flood_db": round(vv_flood, 2),
      "flooded_oct_2022": flooded_2022,
      "risk_level": risk,
  }


if __name__ == "__main__":
  samples = [
      ("Ganaja Floodplain", 6.76, 7.78),
      ("Lokoja Town Center", 6.74, 7.80),
      ("Mount Patti Ridge", 6.72, 7.82),
  ]
  for label, x, y in samples:
    print(f"{label}: {check_lokoja_point(x, y)}")