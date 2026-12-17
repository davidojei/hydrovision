"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { CityConfig, CityKey, OverlayLayer, getOverlayUrl } from "@/lib/api";
import { PIN_COLORS, type PinKind } from "@/lib/risk";

// On phones, one-finger drag pans the map and traps page scrolling.
// With this on, phones pan with two fingers and one finger scrolls the page.
const TWO_FINGER_PAN_ON_MOBILE = true;

interface FloodMapProps {
  city: CityKey;
  cityConfig: CityConfig;
  layer: OverlayLayer;
  minProb: number;
  showBuildings: boolean;
  buildingsGeoJson: GeoJSON.FeatureCollection | null;
  selectedPin: { lon: number; lat: number; kind: PinKind } | null;
  onMapClick: (lon: number, lat: number) => void;
}

// CARTO's basemap tiles now need a free key (https://carto.com/basemaps/apikey).
// Without one they are stamped "API KEY REQUIRED". Put the key in NEXT_PUBLIC_BASEMAP_KEY.
// Without a key we fall back to OpenStreetMap's own tiles, which are for light use only.
const BASEMAP_KEY = process.env.NEXT_PUBLIC_BASEMAP_KEY;
const BASEMAP_URL = BASEMAP_KEY
  ? `https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png?key=${BASEMAP_KEY}`
  : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const BASEMAP_ATTRIBUTION = BASEMAP_KEY
  ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attribution/">CARTO</a>'
  : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Draw each 90 m cell as a crisp block when zoomed in, so the colour you see under
// the cursor is the cell that gets scored. Zoomed far out, smoothing looks better.
const CRISP_FROM_ZOOM = 11;
function applyCrisp(map: L.Map, overlay: L.ImageOverlay) {
  const el = overlay.getElement();
  if (el) el.style.imageRendering = map.getZoom() >= CRISP_FROM_ZOOM ? "pixelated" : "auto";
}

export default function FloodMap({
  city,
  cityConfig,
  layer,
  minProb,
  showBuildings,
  buildingsGeoJson,
  selectedPin,
  onMapClick,
}: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.ImageOverlay | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const buildingsLayerRef = useRef<L.GeoJSON | null>(null);

  // Always call the newest click handler. Without this, the handler registered
  // at start-up keeps the first city forever (clicks after switching to Makurdi
  // would still be scored against Lokoja).
  const onMapClickRef = useRef(onMapClick);
  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  const initialCenter = useRef(cityConfig.center);
  const [layerLoading, setLayerLoading] = useState(false);
  const [layerError, setLayerError] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const [isTouch, setIsTouch] = useState(false);

  // Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const touch = L.Browser.mobile;
    setIsTouch(touch);

    const map = L.map(container, {
      center: [initialCenter.current[1], initialCenter.current[0]],
      zoom: 11,
      minZoom: 8,
      zoomControl: true,
      attributionControl: true,
      preferCanvas: true,
      dragging: !(TWO_FINGER_PAN_ON_MOBILE && touch),
    });

    L.tileLayer(BASEMAP_URL, {
      attribution: BASEMAP_ATTRIBUTION,
      maxZoom: 18,
    }).addTo(map);

    map.on("zoomend", () => {
      if (overlayRef.current) applyCrisp(map, overlayRef.current);
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      setHintVisible(false);
      onMapClickRef.current(Number(e.latlng.lng.toFixed(5)), Number(e.latlng.lat.toFixed(5)));
    });

    // Leaflet must be told when its box changes size (rotation, layout changes).
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);

    mapRef.current = map;

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
      markerRef.current = null;
      buildingsLayerRef.current = null;
    };
  }, []);

  // Fit the map to the active city.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.invalidateSize();
    map.fitBounds(cityConfig.leaflet_bounds, { padding: [18, 18], animate: false });
  }, [city, cityConfig]);

  // Swap the raster overlay. The old one stays until the new one has loaded.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeLayer: OverlayLayer =
      layer === "freq_7yr" && !cityConfig.has_7yr_recurrence ? "flood_prob" : layer;

    setLayerLoading(true);
    setLayerError(false);

    const previous = overlayRef.current;
    const next = L.imageOverlay(getOverlayUrl(city, activeLayer, minProb), cityConfig.leaflet_bounds, {
      opacity: 0,
      interactive: false,
    });

    next.once("load", () => {
      next.setOpacity(0.85);
      if (previous && previous !== next) previous.remove();
      overlayRef.current = next;
      applyCrisp(map, next);
      setLayerLoading(false);
    });
    next.once("error", () => {
      next.remove();
      setLayerLoading(false);
      setLayerError(true);
    });
    next.addTo(map);

    return () => {
      // If this effect re-runs before the image loaded, drop the unfinished overlay.
      if (overlayRef.current !== next) next.remove();
    };
  }, [city, cityConfig, layer, minProb]);

  // Building footprints.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (buildingsLayerRef.current) {
      buildingsLayerRef.current.remove();
      buildingsLayerRef.current = null;
    }

    if (city === "lokoja" && showBuildings && buildingsGeoJson) {
      buildingsLayerRef.current = L.geoJSON(buildingsGeoJson, {
        interactive: false,
        style: (feature) => {
          const hit = Boolean(feature?.properties?.flooded_2022);
          return {
            color: hit ? "#ef4444" : "#f59e0b",
            weight: 1,
            fillColor: hit ? "#ef4444" : "#f59e0b",
            fillOpacity: 0.55,
          };
        },
      }).addTo(map);
    }
  }, [city, showBuildings, buildingsGeoJson]);

  // The selected-spot pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (selectedPin) {
      markerRef.current = L.circleMarker([selectedPin.lat, selectedPin.lon], {
        radius: 9,
        color: "#ffffff",
        weight: 2.5,
        fillColor: PIN_COLORS[selectedPin.kind],
        fillOpacity: 0.95,
        interactive: false,
      }).addTo(map);
    }
  }, [selectedPin]);

  return (
    <div className="relative isolate h-full w-full overflow-hidden rounded-2xl border border-white/10">
      <div
        ref={containerRef}
        role="region"
        aria-label="Flood risk map. Click or tap a spot to check it."
        className="h-full w-full"
      />

      {hintVisible && (
        <div className="pointer-events-none absolute left-14 top-3 z-[500] max-w-[calc(100%-4.5rem)] rounded-2xl border border-white/10 bg-[#121316]/90 px-3 py-1 text-xs text-zinc-300 backdrop-blur">
          {isTouch
            ? "Tap a spot to check it. Use two fingers to move the map."
            : "Click anywhere on the shaded area to check a spot."}
        </div>
      )}

      {(layerLoading || layerError) && (
        <div
          role="status"
          className="pointer-events-none absolute right-3 top-3 z-[500] rounded-full border border-white/10 bg-[#121316]/90 px-3 py-1 text-xs text-zinc-300 backdrop-blur"
        >
          {layerError ? "Could not load this layer." : "Loading layer…"}
        </div>
      )}
    </div>
  );
}
