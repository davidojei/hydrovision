"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { CityConfig, CityKey, OverlayLayer, getOverlayUrl } from "@/lib/api";

interface FloodMapProps {
  city: CityKey;
  cityConfig: CityConfig;
  layer: OverlayLayer;
  minProb: number;
  showBuildings: boolean;
  buildingsGeoJson: GeoJSON.FeatureCollection | null;
  selectedPin: { lon: number; lat: number; risk: string } | null;
  onMapClick: (lon: number, lat: number) => void;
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

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [cityConfig.center[1], cityConfig.center[0]],
      zoom: 11,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      {
        attribution: "&copy; OpenStreetMap &copy; CARTO",
        subdomains: "abcd",
        maxZoom: 18,
      }
    ).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      onMapClick(Number(e.latlng.lng.toFixed(5)), Number(e.latlng.lat.toFixed(5)));
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cityConfig) return;
    map.fitBounds(cityConfig.leaflet_bounds, { padding: [18, 18] });
  }, [city, cityConfig]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cityConfig) return;

    if (overlayRef.current) {
      overlayRef.current.remove();
    }

    const activeLayer: OverlayLayer =
      layer === "freq_7yr" && !cityConfig.has_7yr_recurrence ? "flood_prob" : layer;

    const url = getOverlayUrl(city, activeLayer, minProb);
    const overlay = L.imageOverlay(url, cityConfig.leaflet_bounds, {
      opacity: 0.85,
      interactive: false,
    }).addTo(map);

    overlayRef.current = overlay;
  }, [city, cityConfig, layer, minProb]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (buildingsLayerRef.current) {
      buildingsLayerRef.current.remove();
      buildingsLayerRef.current = null;
    }

    if (city === "lokoja" && showBuildings && buildingsGeoJson) {
      const geoLayer = L.geoJSON(buildingsGeoJson, {
        style: (feature) => {
          const flooded = Boolean(feature?.properties?.flooded_2022);
          return {
            color: flooded ? "#ef4444" : "#f59e0b",
            weight: 1,
            fillColor: flooded ? "#ef4444" : "#f59e0b",
            fillOpacity: 0.55,
          };
        },
      }).addTo(map);
      buildingsLayerRef.current = geoLayer;
    }
  }, [city, showBuildings, buildingsGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (selectedPin) {
      const color =
        selectedPin.risk === "HIGH"
          ? "#ef4444"
          : selectedPin.risk === "MODERATE"
          ? "#f3c23c"
          : "#2ad882";

      markerRef.current = L.circleMarker([selectedPin.lat, selectedPin.lon], {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(map);
    }
  }, [selectedPin]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-white/10">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex items-center gap-2 rounded-full border border-white/10 bg-[#121316]/90 px-3 py-1 text-[11px] text-zinc-300 backdrop-blur">
        <span className="h-2 w-2 rounded-full bg-[#2ad882] animate-pulse" />
        Click anywhere inside basin bounds to score pixel
      </div>
    </div>
  );
}
