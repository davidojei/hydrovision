"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Compass,
  Crosshair,
  Droplets,
  Globe2,
  Layers,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import {
  CityConfig,
  CityKey,
  HealthResponse,
  OverlayLayer,
  ScoreResponse,
  fetchCities,
  fetchExposedBuildings,
  fetchHealth,
  scorePoint,
} from "@/lib/api";

const FloodMap = dynamic(() => import("@/components/FloodMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-white/10 bg-[#141518] text-xs text-zinc-400">
      Loading Interactive Flood Map...
    </div>
  ),
});

const PRESET_POINTS: Record<CityKey, { label: string; lon: number; lat: number }[]> = {
  lokoja: [
    { label: "Ganaja Floodplain", lon: 6.76, lat: 7.78 },
    { label: "River Confluence", lon: 6.775, lat: 7.805 },
    { label: "Mount Patti Hill", lon: 6.72, lat: 7.82 },
  ],
  makurdi: [
    { label: "Benue South Bank", lon: 8.54, lat: 7.735 },
    { label: "Wadata Lowland", lon: 8.51, lat: 7.742 },
    { label: "High-Level Upland", lon: 8.53, lat: 7.705 },
  ],
};

export default function HydroVisionDashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cities, setCities] = useState<Record<CityKey, CityConfig> | null>(null);
  const [activeCity, setActiveCity] = useState<CityKey>("lokoja");
  const [activeLayer, setActiveLayer] = useState<OverlayLayer>("flood_prob");
  const [minProb, setMinProb] = useState<number>(0.15);
  const [showBuildings, setShowBuildings] = useState<boolean>(false);
  const [buildingsData, setBuildingsData] = useState<GeoJSON.FeatureCollection | null>(null);

  const [score, setScore] = useState<ScoreResponse | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [loadingScore, setLoadingScore] = useState<boolean>(false);

  const handleScore = useCallback(async (city: CityKey, lon: number, lat: number) => {
    setLoadingScore(true);
    setScoreError(null);
    try {
      const res = await scorePoint(city, lon, lat);
      setScore(res);
    } catch (err) {
      setScoreError(err instanceof Error ? err.message : "Clicked outside mapped city area");
    } finally {
      setLoadingScore(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const [h, c] = await Promise.all([fetchHealth(), fetchCities()]);
        setHealth(h);
        setCities(c);
        await handleScore("lokoja", 6.76, 7.78);
      } catch {
        setScoreError("Backend server offline. Start FastAPI on port 8000.");
      }
    }
    init();
  }, [handleScore]);

  const switchCity = async (nextCity: CityKey) => {
    setActiveCity(nextCity);
    if (nextCity === "makurdi" && activeLayer === "freq_7yr") {
      setActiveLayer("flood_prob");
    }
    const preset = PRESET_POINTS[nextCity][0];
    await handleScore(nextCity, preset.lon, preset.lat);
  };

  const toggleBuildings = async () => {
    const next = !showBuildings;
    setShowBuildings(next);
    if (next && !buildingsData) {
      const geo = await fetchExposedBuildings(false);
      if (geo) {
        setBuildingsData(geo);
      } else {
        setShowBuildings(false);
        setScoreError("Could not load building footprints from server.");
      }
    }
  };

  const currentCityCfg = cities?.[activeCity];

  return (
    <div className="min-h-screen bg-[#0d0e10] p-3 text-zinc-100 md:p-5">
      <div className="mx-auto flex max-w-[1480px] flex-col overflow-visible rounded-[26px] border border-white/10 bg-[#141518] shadow-2xl lg:flex-row">
        {/* CLEAN ALIGNED ICON RAIL WITH UNIVERSAL HOVER TOOLTIPS */}
        <aside className="relative z-[2000] flex items-center justify-between border-b border-white/10 bg-[#111215] px-4 py-3 rounded-t-[26px] lg:w-16 lg:flex-col lg:rounded-l-[26px] lg:rounded-tr-none lg:border-b-0 lg:border-r lg:py-6">
          <div className="flex items-center gap-3 lg:flex-col lg:gap-4">
            {/* Top Brand Badge */}
            <div className="group relative flex items-center justify-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f3c23c]/15 text-[#f3c23c] transition group-hover:bg-[#f3c23c]/25">
                <Droplets className="h-5 w-5" />
              </div>
              <div className="pointer-events-none invisible opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100 absolute left-0 top-12 z-[9999] whitespace-nowrap rounded-xl border border-white/20 bg-[#181a20] px-3 py-2 text-xs text-white shadow-2xl lg:left-14 lg:top-1/2 lg:-translate-y-1/2">
                <div className="font-semibold text-[#f3c23c]">HydroVision AI</div>
                <div className="text-[11px] text-zinc-300">Satellite Flood Monitoring</div>
              </div>
            </div>

            <div className="hidden h-px w-6 bg-white/10 lg:block" />

            <nav className="flex items-center gap-2.5 lg:flex-col lg:gap-3.5">
              {/* 1. AI Flood Risk */}
              <div className="group relative flex items-center justify-center">
                <button
                  onClick={() => setActiveLayer("flood_prob")}
                  aria-label="Predicted Flood Risk Map"
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                    activeLayer === "flood_prob"
                      ? "bg-white text-black shadow"
                      : "text-zinc-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Compass className="h-4 w-4" />
                </button>
                <div className="pointer-events-none invisible opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100 absolute left-0 top-12 z-[9999] whitespace-nowrap rounded-xl border border-white/20 bg-[#181a20] px-3 py-2 text-xs text-white shadow-2xl lg:left-14 lg:top-1/2 lg:-translate-y-1/2">
                  <div className="font-semibold text-[#f3c23c]">AI Flood Risk Map</div>
                  <div className="text-[11px] text-zinc-300">Red = High chance of flooding</div>
                </div>
              </div>

              {/* 2. Past Floods (7-Yr History) */}
              <div className="group relative flex items-center justify-center">
                <button
                  onClick={() => activeCity === "lokoja" && setActiveLayer("freq_7yr")}
                  disabled={activeCity !== "lokoja"}
                  aria-label="Past Flood History (2018-2024)"
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                    activeLayer === "freq_7yr"
                      ? "bg-white text-black shadow"
                      : "text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                  }`}
                >
                  <Activity className="h-4 w-4" />
                </button>
                <div className="pointer-events-none invisible opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100 absolute left-0 top-12 z-[9999] whitespace-nowrap rounded-xl border border-white/20 bg-[#181a20] px-3 py-2 text-xs text-white shadow-2xl lg:left-14 lg:top-1/2 lg:-translate-y-1/2">
                  <div className="font-semibold text-[#f3c23c]">Past Floods (2018–2024)</div>
                  <div className="text-[11px] text-zinc-300">
                    {activeCity === "lokoja"
                      ? "7 years of real satellite flood history"
                      : "Only available for Lokoja"}
                  </div>
                </div>
              </div>

              {/* 3. Ground Height Above River */}
              <div className="group relative flex items-center justify-center">
                <button
                  onClick={() => setActiveLayer("hand")}
                  aria-label="Ground Height Above River"
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                    activeLayer === "hand"
                      ? "bg-white text-black shadow"
                      : "text-zinc-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Layers className="h-4 w-4" />
                </button>
                <div className="pointer-events-none invisible opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100 absolute left-0 top-12 z-[9999] whitespace-nowrap rounded-xl border border-white/20 bg-[#181a20] px-3 py-2 text-xs text-white shadow-2xl lg:left-14 lg:top-1/2 lg:-translate-y-1/2">
                  <div className="font-semibold text-[#f3c23c]">Ground Height Above River</div>
                  <div className="text-[11px] text-zinc-300">Low-lying valleys near water channels</div>
                </div>
              </div>

              {/* 4. Buildings at Risk */}
              <div className="group relative flex items-center justify-center">
                <button
                  onClick={toggleBuildings}
                  disabled={activeCity !== "lokoja"}
                  aria-label="Show Buildings at Risk"
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                    showBuildings
                      ? "bg-[#f3c23c] text-black shadow"
                      : "text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                  }`}
                >
                  <Building2 className="h-4 w-4" />
                </button>
                <div className="pointer-events-none invisible opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100 absolute right-0 top-12 z-[9999] whitespace-nowrap rounded-xl border border-white/20 bg-[#181a20] px-3 py-2 text-xs text-white shadow-2xl lg:left-14 lg:right-auto lg:top-1/2 lg:-translate-y-1/2">
                  <div className="font-semibold text-[#f3c23c]">Buildings &amp; Homes at Risk</div>
                  <div className="text-[11px] text-zinc-300">
                    {activeCity === "lokoja"
                      ? "Red = Hit in 2022 • Yellow = Low-lying zone"
                      : "Only available for Lokoja"}
                  </div>
                </div>
              </div>
            </nav>
          </div>

          {/* Beeping / Pulsating Connection Status Dot */}
          <div className="group relative flex h-10 w-10 items-center justify-center">
            <span className="relative flex h-3 w-3 items-center justify-center">
              {health && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2ad882] opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                  health
                    ? "bg-[#2ad882] shadow-[0_0_8px_#2ad882]"
                    : "bg-red-500 shadow-[0_0_8px_#ef4444]"
                }`}
              />
            </span>

            <div className="pointer-events-none invisible opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100 absolute right-0 top-12 z-[9999] whitespace-nowrap rounded-xl border border-white/20 bg-[#181a20] px-3 py-2 text-xs text-white shadow-2xl lg:left-14 lg:right-auto lg:top-1/2 lg:-translate-y-1/2">
              {health ? "AI Server Connected (Live)" : "AI Server Offline"}
            </div>
          </div>
        </aside>
        <main className="grid flex-1 grid-cols-1 gap-5 p-5 lg:grid-cols-12 lg:p-7">
          {/* LEFT COLUMN: CITY SWITCHER + HERO NUMBER + MAP */}
          <section className="flex flex-col justify-between lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-white">
                  HydroVision Flood Monitor
                </h1>
                <p className="mt-1 text-[11px] font-medium uppercase tracking-widest text-zinc-400">
                  SATELLITE RADAR + TERRAIN HEIGHT{" "}
                  <span className="text-[#2ad882]">
                    • AI MODEL {health?.model_version?.toUpperCase() || "V4"}
                  </span>
                </p>
              </div>

              {/* City Switcher Pills */}
              <div className="flex rounded-full border border-white/10 bg-[#1b1d21] p-1 text-xs">
                <button
                  onClick={() => switchCity("lokoja")}
                  className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                    activeCity === "lokoja"
                      ? "bg-[#f3c23c] text-black"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Lokoja City
                </button>
                <button
                  onClick={() => switchCity("makurdi")}
                  className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                    activeCity === "makurdi"
                      ? "bg-[#f3c23c] text-black"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Makurdi (New City Test)
                </button>
              </div>
            </div>

            {/* Hero Metric */}
            <div className="mt-5">
              <div className="text-xs text-zinc-400">
                {activeCity === "lokoja"
                  ? "Total Land Flooded in October 2022"
                  : "AI Accuracy on Untrained City (Makurdi)"}
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-5xl font-light tracking-tight text-white sm:text-6xl">
                  {activeCity === "lokoja" ? "131.6" : "93.2"}
                </span>
                <span className="text-3xl font-light text-zinc-400 sm:text-4xl">
                  {activeCity === "lokoja" ? "km²" : "% accuracy"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2ad882]/40 bg-[#2ad882]/10 px-3 py-1 text-xs font-medium text-[#2ad882]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2ad882]" />
                  {activeCity === "lokoja"
                    ? "Niger & Benue Rivers"
                    : "Works Without Local Training"}
                </span>

                {/* Plain-English Sensitivity Filter */}
                <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#1b1d21] px-3 py-1 text-xs text-zinc-300">
                  <SlidersHorizontal className="h-3 w-3 text-zinc-400" />
                  <span>Hide Risk Below: {(minProb * 100).toFixed(0)}%</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.75}
                    step={0.05}
                    value={minProb}
                    onChange={(e) => setMinProb(parseFloat(e.target.value))}
                    className="h-1 w-16 accent-[#f3c23c]"
                  />
                </div>
              </div>
            </div>

            {/* Interactive Map */}
            <div className="my-5 h-[330px] w-full sm:h-[360px]">
              {currentCityCfg ? (
                <FloodMap
                  city={activeCity}
                  cityConfig={currentCityCfg}
                  layer={activeLayer}
                  minProb={minProb}
                  showBuildings={showBuildings}
                  buildingsGeoJson={buildingsData}
                  selectedPin={
                    score
                      ? { lon: score.lon, lat: score.lat, risk: score.risk_level }
                      : null
                  }
                  onMapClick={(lon, lat) => handleScore(activeCity, lon, lat)}
                />
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-white/10 bg-[#181a1e] text-xs text-zinc-400">
                  Waiting for FastAPI (`uvicorn api.main:app --port 8000`)...
                </div>
              )}
            </div>

            {/* Bottom 3-Column Plain-English Stats */}
            <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-4">
              <div>
                <div className="text-[11px] text-zinc-400">AI Accuracy Score</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {currentCityCfg ? `${(currentCityCfg.stats.roc_auc * 100).toFixed(1)}%` : "94.9%"}{" "}
                  <span className="text-xs font-normal text-[#2ad882]">
                    (Validated)
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[11px] text-zinc-400">River Channel Height</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {currentCityCfg?.stats.median_riverbed_m ?? 35.0} m above sea
                </div>
              </div>

              <div>
                <div className="text-[11px] text-zinc-400">Buildings at Risk</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {activeCity === "lokoja" ? "6,669 (206 Hit in '22)" : "Terrain Only"}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN: SELECTED POINT CARD + LAYER CONTROLS + PAST FLOOD COMPARISON */}
          <section className="flex flex-col gap-5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3c23c] text-xs font-bold text-black">
                  HV
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    SELECTED BASIN
                  </div>
                  <div className="text-sm font-medium text-white">
                    {currentCityCfg?.stats.name || "Lokoja (Niger–Benue Confluence)"}
                  </div>
                </div>
              </div>

              {/* Quick Sample Locations */}
              <div className="hidden flex-wrap gap-1.5 sm:flex">
                {PRESET_POINTS[activeCity].map((pt) => (
                  <button
                    key={pt.label}
                    onClick={() => handleScore(activeCity, pt.lon, pt.lat)}
                    className="rounded-full border border-white/10 bg-[#1c1e22] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-[#f3c23c]/60 hover:text-white"
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* AMBER CARD: CLICKED LOCATION REPORT */}
              <div className="honeycomb-gold flex flex-col justify-between rounded-[22px] p-5 text-zinc-950 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/90 text-zinc-900 shadow-sm">
                      <Crosshair className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-black/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#f3c23c]">
                      {loadingScore
                        ? "CHECKING..."
                        : `DANGER: ${score?.risk_level || "HIGH"}`}
                    </span>
                  </div>

                  <h2 className="mt-4 text-xl font-semibold tracking-tight text-zinc-950">
                    Clicked Spot Report
                  </h2>

                  {scoreError ? (
                    <p className="mt-2 text-xs font-medium text-red-900">{scoreError}</p>
                  ) : score ? (
                    <div className="mt-3 space-y-1 text-xs font-medium text-zinc-900">
                      <div className="flex justify-between">
                        <span className="opacity-75">GPS Location:</span>
                        <span className="font-mono font-semibold">
                          {score.lat.toFixed(4)}°N, {score.lon.toFixed(4)}°E
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-75">Chance of Flooding:</span>
                        <span className="font-bold">
                          {score.flood_probability !== null
                            ? `${(score.flood_probability * 100).toFixed(1)}%`
                            : "N/A"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-75">Height Above River:</span>
                        <span className="font-semibold">
                          {score.hand_m} m ({score.elevation_m} m ASL)
                        </span>
                      </div>
                      {score.recurrence_7yr_pct !== null && (
                        <div className="flex justify-between">
                          <span className="opacity-75">Flooded in Past 7 Yrs:</span>
                          <span className="font-semibold">
                            {score.recurrence_7yr_pct}% of years
                          </span>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                <button
                  onClick={() => {
                    const nextPt = PRESET_POINTS[activeCity][1];
                    handleScore(activeCity, nextPt.lon, nextPt.lat);
                  }}
                  className="mt-5 w-full rounded-xl border border-zinc-950/30 bg-white/35 py-2.5 text-xs font-semibold text-zinc-950 backdrop-blur transition hover:bg-white/60"
                >
                  Check Main River Channel
                </button>
              </div>

              {/* OFF-WHITE CARD: MAP VIEW SWITCHER */}
              <div className="flex flex-col justify-between rounded-[22px] bg-[#eaeaea] p-5 text-zinc-900 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-zinc-900 shadow-sm">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {activeLayer === "flood_prob"
                        ? "AI RISK VIEW"
                        : activeLayer === "freq_7yr"
                        ? "PAST FLOODS"
                        : "GROUND HEIGHT"}
                    </span>
                  </div>

                  <h2 className="mt-4 text-xl font-semibold tracking-tight text-zinc-950">
                    Map View &amp; AI Specs
                  </h2>

                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Prediction Engine</span>
                      <span className="font-semibold text-zinc-950">
                        Tree Ensemble (v4)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Cross-City Ready</span>
                      <span className="rounded-full bg-[#2ad882] px-2.5 py-0.5 text-[10px] font-bold text-zinc-950">
                        YES (NO ALTITUDE BIAS)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">High-Risk Cutoff</span>
                      <span className="font-mono font-semibold text-zinc-950">
                        {((health?.optimal_threshold ?? 0.474) * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-1.5">
                  {(["flood_prob", "freq_7yr", "hand"] as OverlayLayer[]).map((lyr) => {
                    const disabled = lyr === "freq_7yr" && activeCity !== "lokoja";
                    return (
                      <button
                        key={lyr}
                        disabled={disabled}
                        onClick={() => setActiveLayer(lyr)}
                        className={`rounded-xl border py-2 text-[11px] font-semibold transition ${
                          activeLayer === lyr
                            ? "border-zinc-950 bg-zinc-950 text-white"
                            : "border-zinc-400/60 bg-white text-zinc-800 hover:bg-zinc-200 disabled:opacity-35"
                        }`}
                      >
                        {lyr === "flood_prob"
                          ? "Flood Risk"
                          : lyr === "freq_7yr"
                          ? "Past Floods"
                          : "Ground"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* BOTTOM-RIGHT PANEL: REAL-WORLD ACCURACY CHECK */}
            <div className="honeycomb-dark flex flex-1 flex-col justify-between rounded-[22px] border border-white/10 p-6">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs text-zinc-400">
                    Average AI Risk Score on Repeatedly Flooded Land (2018–2024)
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-light text-white sm:text-5xl">
                      71.5
                    </span>
                    <span className="text-2xl font-light text-zinc-400">% predicted risk</span>
                  </div>
                </div>

                <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-xs text-zinc-400">
                  <MapPin className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-6 grid grid-cols-3 items-end gap-4 pt-4">
                <div>
                  <div className="mb-2 text-right">
                    <div className="text-lg font-medium text-zinc-300">4.6%</div>
                    <div className="text-[10px] text-zinc-500">Dry High Ground</div>
                  </div>
                  <div className="h-10 rounded-t-lg border-t-2 border-zinc-500 bg-gradient-to-b from-zinc-500/25 to-transparent" />
                </div>

                <div>
                  <div className="mb-2 text-right">
                    <div className="text-lg font-medium text-zinc-200">47.7%</div>
                    <div className="text-[10px] text-zinc-400">Floods Sometimes</div>
                  </div>
                  <div className="h-20 rounded-t-lg border-t-2 border-zinc-300 bg-gradient-to-b from-zinc-400/25 to-transparent" />
                </div>

                <div>
                  <div className="mb-2 text-right">
                    <div className="text-xl font-semibold text-[#2ad882]">71.5%</div>
                    <div className="text-[10px] text-[#2ad882]/80">Floods Almost Every Yr</div>
                  </div>
                  <div className="h-28 rounded-t-lg border-t-2 border-[#2ad882] bg-gradient-to-b from-[#2ad882]/35 to-transparent" />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#1c1e22] px-3 py-1 text-xs text-zinc-300">
                  <Globe2 className="h-3.5 w-3.5 text-[#2ad882]" />
                  <span>{activeCity === "lokoja" ? "Verified on 7 Yrs of Satellite Data" : "Makurdi Portability Check"}</span>
                </div>
                <span className="text-[11px] text-zinc-400">
                  Higher bars = AI assigns higher risk to known flood zones
                </span>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}