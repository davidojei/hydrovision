FROM python:3.12-slim

# rasterio's bundled GDAL still needs libexpat from the system.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libexpat1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements-api.txt .
RUN pip install --no-cache-dir -r requirements-api.txt

# List any other system libraries the Python packages still can't find
# (prints nothing when everything is fine; delete once deploys are green).
RUN (find /usr/local/lib/python3.12/site-packages -name '*.so*' -type f -exec ldd {} + 2>/dev/null | grep 'not found' | sort -u) || true

# Fail the build, not the deploy, if any package can't load.
RUN python -c "import rasterio, scipy, sklearn, matplotlib, PIL, joblib; print('imports ok')"

COPY api/ ./api/
COPY src/ ./src/
COPY data/processed/ ./data/processed/
COPY models/ ./models/

EXPOSE 8000
CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]