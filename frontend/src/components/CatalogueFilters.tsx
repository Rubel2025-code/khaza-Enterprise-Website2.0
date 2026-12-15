interface CatalogueFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  transmission: string;
  onTransmissionChange: (value: string) => void;
  fuel: string;
  onFuelChange: (value: string) => void;
  startDate: string;
  onStartDateChange: (value: string) => void;
  endDate: string;
  onEndDateChange: (value: string) => void;
  /** Earliest bookable date (today), YYYY-MM-DD. */
  minDate: string;
  dateError: string | null;
  hasActiveFilters: boolean;
  onClear: () => void;
}

const CONTROL =
  "rounded-xl border border-[#E8E3DF] bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition " +
  "focus:border-[#8B1A3A] focus:ring-4 focus:ring-[#8B1A3A]/10";
const LABEL = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500";

export default function CatalogueFilters(props: CatalogueFiltersProps) {
  return (
    <div className="mx-auto max-w-7xl px-6 pt-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="filter-search" className={LABEL}>Search</label>
          <input
            id="filter-search"
            type="search"
            value={props.search}
            onChange={(e) => props.onSearchChange(e.target.value)}
            placeholder="Brand, model or type of vehicle"
            className={`w-full ${CONTROL}`}
          />
        </div>

        <div>
          <label htmlFor="filter-transmission" className={LABEL}>Gearbox</label>
          <select id="filter-transmission" value={props.transmission} onChange={(e) => props.onTransmissionChange(e.target.value)} className={CONTROL}>
            <option value="">Any</option>
            <option value="Automatic">Automatic</option>
            <option value="Manual">Manual</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-fuel" className={LABEL}>Fuel</label>
          <select id="filter-fuel" value={props.fuel} onChange={(e) => props.onFuelChange(e.target.value)} className={CONTROL}>
            <option value="">Any</option>
            <option value="Diesel">Diesel</option>
            <option value="Petrol">Petrol</option>
            <option value="Hybrid">Hybrid</option>
            <option value="Electric">Electric</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-start" className={LABEL}>Available from</label>
          <input id="filter-start" type="date" min={props.minDate} value={props.startDate} onChange={(e) => props.onStartDateChange(e.target.value)} className={CONTROL} />
        </div>

        <div>
          <label htmlFor="filter-end" className={LABEL}>Until</label>
          <input id="filter-end" type="date" min={props.startDate || props.minDate} value={props.endDate} onChange={(e) => props.onEndDateChange(e.target.value)} className={CONTROL} />
        </div>

        {props.hasActiveFilters && (
          <button type="button" onClick={props.onClear} className="pb-2.5 text-sm font-semibold text-[#8B1A3A] hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {props.dateError && (
        <p role="alert" className="mt-2 text-sm text-red-600">{props.dateError}</p>
      )}
    </div>
  );
}
