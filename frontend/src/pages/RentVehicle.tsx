
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import CarCard from "../components/CarCard";
import CarDetailModal from "../components/CarDetailModal";
import CatalogueFilters from "../components/CatalogueFilters";
import Comments from "../components/Comments";
import HeroRent from "../components/HeroRent";
import { EmptyState, ErrorState, VehicleGridSkeleton } from "../components/StateViews";
import { useAsyncData } from "../hooks/useAsyncData";
import { getVehicle, listVehicles } from "../services/vehicleService";
import type { VehicleFilters } from "../services/vehicleService";
import type { Car, CategoryType } from "../types/car.types";
import { CATEGORIES, FUELS, TRANSMISSIONS, checkDateRange, pickOption, todayLocal } from "../utils/catalogue";
import { toCar } from "../utils/vehicleMapper";

const ALL_CATEGORIES: ("All" | CategoryType)[] = ["All", ...CATEGORIES];
const SEARCH_DEBOUNCE_MS = 350;

const RentVehicle: React.FC = () => {
  const [params, setParams] = useSearchParams();

  const activeCategory = pickOption(params.get("category"), CATEGORIES) || "All";
  const urlSearch = params.get("search") ?? "";
  const transmission = pickOption(params.get("transmission"), TRANSMISSIONS);
  const fuel = pickOption(params.get("fuel_type"), FUELS);
  const startDate = params.get("start_date") ?? "";
  const endDate = params.get("end_date") ?? "";
  const today = todayLocal();
  const range = checkDateRange(startDate, endDate, today);

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [selected, setSelected] = useState<{ car: Car; openId: number } | null>(null);

  // Reference to the horizontal Highlights carousel.
  const highlightsRef = useRef<HTMLDivElement>(null);

  const scrollHighlights = (direction: "left" | "right") => {
    const container = highlightsRef.current;
    if (!container) return;

    container.scrollBy({
      left: direction === "right" ? container.clientWidth * 0.8 : -container.clientWidth * 0.8,
      behavior: "smooth",
    });
  };

  const updateParams = useCallback(
    (changes: Record<string, string>) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== urlSearch) {
        updateParams({ search: searchInput.trim() });
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchInput, urlSearch, updateParams]);

  const datesToSend = range.active && range.valid;

  const filters = useMemo<VehicleFilters>(
    () => ({
      category: activeCategory === "All" ? undefined : activeCategory,
      search: urlSearch || undefined,
      transmission: transmission || undefined,
      fuel_type: fuel || undefined,
      start_date: datesToSend ? startDate : undefined,
      end_date: datesToSend ? endDate : undefined,
    }),
    [activeCategory, urlSearch, transmission, fuel, datesToSend, startDate, endDate],
  );

  const vehicles = useAsyncData(
    (signal) => listVehicles(filters, signal),
    JSON.stringify(filters),
  );

  const featured = useAsyncData(
    (signal) => listVehicles({ is_featured: true }, signal),
    "featured",
  );

  const cars = useMemo(
    () => vehicles.data?.results.map(toCar) ?? [],
    [vehicles.data],
  );

  const highlights = useMemo(
    () => featured.data?.results.map(toCar) ?? [],
    [featured.data],
  );

  const slug = selected?.car.slug;

  const detail = useAsyncData(
    (signal) => (slug ? getVehicle(slug, signal) : Promise.resolve(null)),
    selected ? `${slug}@${selected.openId}` : "closed",
  );

  const detailReady =
    detail.status === "success" &&
    detail.data != null &&
    detail.data.slug === slug;

  const modalCar = useMemo<Car | null>(() => {
    if (!selected) return null;

    return detailReady && detail.data
      ? { ...selected.car, ...toCar(detail.data) }
      : selected.car;
  }, [selected, detailReady, detail.data]);

  const detailsStatus = detailReady
    ? "ready"
    : detail.status === "error"
      ? "error"
      : "loading";

  const openCar = (car: Car) =>
    setSelected({ car, openId: Date.now() });

  const hasActiveFilters = Boolean(
    urlSearch ||
    transmission ||
    fuel ||
    startDate ||
    endDate ||
    activeCategory !== "All",
  );

  const clearFilters = () => {
    setSearchInput("");
    updateParams({
      search: "",
      transmission: "",
      fuel_type: "",
      start_date: "",
      end_date: "",
      category: "",
    });
  };

  return (
    <div className="bg-[#F8F5F2] min-h-screen font-['Barlow',sans-serif]">
      <HeroRent />

      {/* Highlights - Horizontal Carousel */}
      {highlights.length > 0 && (
        <>
          <div className="max-w-7xl mx-auto px-6 pt-12 pb-2">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[#8B1A3A] font-semibold tracking-widest text-xs uppercase mb-2">
                  Top Picks
                </p>

                <h2 className="text-[#1A1A1A] font-bold text-4xl md:text-5xl tracking-tight font-['Barlow_Condensed',sans-serif]">
                  Highlights
                </h2>
              </div>

              {/* Carousel navigation buttons */}
              {highlights.length > 1 && (
                <div className="flex gap-2 pb-1">
                  <button
                    type="button"
                    onClick={() => scrollHighlights("left")}
                    aria-label="Scroll highlights left"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#8B1A3A] text-[#8B1A3A] transition-all hover:bg-[#8B1A3A] hover:text-white"
                  >
                    <span className="text-2xl leading-none">‹</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => scrollHighlights("right")}
                    aria-label="Scroll highlights right"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#8B1A3A] text-[#8B1A3A] transition-all hover:bg-[#8B1A3A] hover:text-white"
                  >
                    <span className="text-2xl leading-none">›</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Scrollable cards */}
          <div className="max-w-7xl mx-auto px-6 pb-14">
            <div
              ref={highlightsRef}
              className="flex gap-7 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {highlights.map((car) => (
                <div
                  key={car.id}
                  className="shrink-0 snap-start w-[calc((100%-28px)/1.5)] sm:w-[calc((100%-56px)/2.5)] lg:w-[calc((100%-84px)/3.5)]"
                >
                  <CarCard car={car} onClick={openCar} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Category Tabs */}
      <div className="bg-white border-b border-[#E8E3DF] sticky top-0 z-10 flex px-6 overflow-x-auto">
        {ALL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => updateParams({ category: cat === "All" ? "" : cat })}
            className={`
              shrink-0 px-5 py-[18px] text-sm font-bold uppercase tracking-wide
              font-['Barlow_Condensed',sans-serif] border-b-[3px] transition-all duration-200
              ${activeCategory === cat
                ? "border-[#8B1A3A] text-[#8B1A3A]"
                : "border-transparent text-gray-400 hover:text-gray-600"}
            `}
          >
            {cat}
          </button>
        ))}

        <div className="ml-auto flex items-center pr-1 pl-4">
          <span className="text-xs text-gray-400 italic whitespace-nowrap">
            {vehicles.data
              ? `${vehicles.data.count} vehicle${vehicles.data.count !== 1 ? "s" : ""}`
              : ""}
          </span>
        </div>
      </div>

      <CatalogueFilters
        search={searchInput}
        onSearchChange={setSearchInput}
        transmission={transmission}
        onTransmissionChange={(value) => updateParams({ transmission: value })}
        fuel={fuel}
        onFuelChange={(value) => updateParams({ fuel_type: value })}
        startDate={startDate}
        onStartDateChange={(value) => updateParams({ start_date: value })}
        endDate={endDate}
        onEndDateChange={(value) => updateParams({ end_date: value })}
        minDate={today}
        dateError={range.message}
        hasActiveFilters={hasActiveFilters}
        onClear={clearFilters}
      />

      {/* All Vehicles */}
      <div className="max-w-7xl mx-auto px-6 pt-10 pb-2">
        <h2 className="text-[#1A1A1A] font-bold text-3xl md:text-4xl tracking-tight font-['Barlow_Condensed',sans-serif]">
          {activeCategory === "All"
            ? "All Vehicles"
            : `${activeCategory} Vehicles`}
        </h2>
      </div>

      {vehicles.status === "error" ? (
        <ErrorState error={vehicles.error} onRetry={vehicles.reload} />
      ) : vehicles.data === undefined ? (
        <VehicleGridSkeleton />
      ) : cars.length > 0 ? (
        <div
          className={`max-w-7xl mx-auto px-6 pb-16 pt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7 transition-opacity ${
            vehicles.isFetching ? "opacity-60" : ""
          }`}
        >
          {cars.map((car) => (
            <CarCard key={car.id} car={car} onClick={openCar} />
          ))}
        </div>
      ) : (
        <EmptyState
          message={
            datesToSend
              ? "No vehicles are available for those dates."
              : "No vehicles match your search."
          }
          actionLabel="Clear filters"
          onAction={clearFilters}
        />
      )}

      <Comments />

      <CarDetailModal
        car={modalCar}
        detailsStatus={detailsStatus}
        onClose={() => setSelected(null)}
      />
    </div>
  );
};

export default RentVehicle;
