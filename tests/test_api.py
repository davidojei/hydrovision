from io import BytesIO
from pathlib import Path
import sys

from fastapi.testclient import TestClient
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api.main import app


def test_health_and_cities():
    with TestClient(app) as client:
        r_health = client.get("/api/v1/health")
        assert r_health.status_code == 200
        h = r_health.json()
        assert h["status"] == "ok"
        assert h["model_version"] == "v4"
        assert "lokoja" in h["loaded_cities"]
        assert "makurdi" in h["loaded_cities"]

        r_cities = client.get("/api/v1/cities")
        assert r_cities.status_code == 200
        cities = r_cities.json()
        assert cities["lokoja"]["zero_shot"] is False
        assert cities["lokoja"]["has_7yr_recurrence"] is True
        assert cities["makurdi"]["zero_shot"] is True
        assert cities["makurdi"]["has_7yr_recurrence"] is False


def test_cors_for_nextjs():
    with TestClient(app) as client:
        resp = client.options(
            "/api/v1/score",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert resp.status_code == 200
        assert resp.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_score_endpoints_and_error_cases():
    with TestClient(app) as client:
        # 1. Lokoja high-risk floodplain
        r_high = client.post("/api/v1/score", json={"city": "lokoja", "lon": 6.76, "lat": 7.78})
        assert r_high.status_code == 200
        d_high = r_high.json()
        assert d_high["risk_level"] == "HIGH"
        assert d_high["flood_probability"] > 0.5
        assert d_high["recurrence_7yr_pct"] is not None

        # 2. Lokoja Mount Patti ridge
        r_low = client.post("/api/v1/score", json={"city": "lokoja", "lon": 6.72, "lat": 7.82})
        assert r_low.status_code == 200
        assert r_low.json()["risk_level"] == "LOW"

        # 3. Makurdi zero-shot transfer
        r_mak = client.post("/api/v1/score", json={"city": "makurdi", "lon": 8.54, "lat": 7.735})
        assert r_mak.status_code == 200
        d_mak = r_mak.json()
        assert d_mak["zero_shot_transfer"] is True
        assert d_mak["recurrence_7yr_pct"] is None

        # 4. Out-of-bounds coordinate -> 400
        r_oob = client.post("/api/v1/score", json={"city": "lokoja", "lon": 3.38, "lat": 6.52})
        assert r_oob.status_code == 400


def test_raster_overlays_and_geojson_layers():
    with TestClient(app) as client:
        # Valid RGBA PNG overlay
        r_png = client.get("/api/v1/layers/lokoja/overlay.png?layer=flood_prob&min_prob=0.15")
        assert r_png.status_code == 200
        assert r_png.headers["content-type"] == "image/png"
        img = Image.open(BytesIO(r_png.content))
        assert img.mode == "RGBA"
        assert img.size == (372, 373)

        # Invalid layer for Makurdi -> 400
        r_bad = client.get("/api/v1/layers/makurdi/overlay.png?layer=freq_7yr")
        assert r_bad.status_code == 400

        # Exposed buildings GeoJSON filter
        r_bld = client.get("/api/v1/layers/lokoja/buildings?flooded_2022_only=true&limit=500")
        assert r_bld.status_code == 200
        bld = r_bld.json()
        assert bld["type"] == "FeatureCollection"
        assert bld["count"] == 206
        assert len(bld["features"]) == 206

        # Flood 2022 polygons GeoJSON
        r_fld = client.get("/api/v1/layers/lokoja/flood-2022")
        assert r_fld.status_code == 200
        assert r_fld.json()["type"] == "FeatureCollection"