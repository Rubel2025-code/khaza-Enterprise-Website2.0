
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../services/api";

type Vehicle = {
  id: number;
  name: string;
  brand: string;
  model: string;
  year: number | null;
  category: string;
  transmission: string;
  fuel_type: string;
  seating_capacity: number;
  doors: number | null;
  registration_number: string;
  daily_price: number | null;
  monthly_price: number | null;
  description: string;
  features: string[];
  is_available: boolean;
  is_featured: boolean;
  is_archived?: boolean;
};

type VehicleForm = {
  name: string;
  brand: string;
  model: string;
  year: string | number;
  category: string;
  transmission: string;
  fuel_type: string;
  seating_capacity: string | number;
  doors: string | number;
  registration_number: string;
  daily_price: string | number;
  monthly_price: string | number;
  description: string;
  features: string;
  is_available: boolean;
  is_featured: boolean;
};

const blank: VehicleForm = {
  name: "",
  brand: "",
  model: "",
  year: new Date().getFullYear(),
  category: "",
  transmission: "",
  fuel_type: "",
  seating_capacity: 5,
  doors: 4,
  registration_number: "",
  daily_price: "",
  monthly_price: "",
  description: "",
  features: "",
  is_available: true,
  is_featured: false,
};

const field =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#8B1A3A] focus:outline-none focus:ring-1 focus:ring-[#8B1A3A]";

const requiredFields = new Set([
  "name",
  "brand",
  "model",
  "category",
  "transmission",
  "fuel_type",
  "seating_capacity",
]);

const labels: Record<string, string> = {
  name: "Vehicle name",
  brand: "Brand",
  model: "Model",
  year: "Year",
  category: "Category",
  transmission: "Transmission",
  fuel_type: "Fuel type",
  seating_capacity: "Seating capacity",
  doors: "Doors",
  registration_number: "Registration number",
  daily_price: "Daily price (BDT)",
  monthly_price: "Monthly price (BDT)",
  description: "Description",
  features: "Features (comma separated)",
};

export default function AdminVehicles() {
  const [rows, setRows] = useState<Vehicle[]>([]);
  const [form, setForm] = useState<VehicleForm>({ ...blank });
  const [editing, setEditing] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [images, setImages] = useState<File[]>([]);

  const load = async () => {
    try {
      const response = await api.get<any>("/admin/vehicles/", {
        search,
        is_archived: archived ? "true" : "false",
        page_size: 100,
      });

      setRows(Array.isArray(response) ? response : response.results || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load vehicles.");
    }
  };

  useEffect(() => {
    void load();
  }, [search, archived]);

  const start = (vehicle?: Vehicle) => {
    setEditing(vehicle?.id ?? null);
    setShowForm(true);

    setForm(
      vehicle
        ? {
            ...vehicle,
            year: vehicle.year ?? "",
            doors: vehicle.doors ?? "",
            daily_price: vehicle.daily_price ?? "",
            monthly_price: vehicle.monthly_price ?? "",
            features: (vehicle.features || []).join(", "),
          }
        : { ...blank },
    );

    setImages([]);
    setError("");
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");

    const pendingImages = [...images];

    try {
      const payload = {
        ...form,
        year: form.year === "" ? null : Number(form.year),
        seating_capacity: Number(form.seating_capacity),
        doors: form.doors === "" ? null : Number(form.doors),
        daily_price:
          form.daily_price === "" ? null : Number(form.daily_price),
        monthly_price:
          form.monthly_price === "" ? null : Number(form.monthly_price),
        registration_number: form.registration_number.trim() || null,
        features: String(form.features)
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      };

      // Create first to obtain the vehicle ID, then upload its selected photos.
      let vehicleId = editing;

      if (vehicleId !== null) {
        await api.patch(`/admin/vehicles/${vehicleId}/`, payload);
      } else {
        const created = await api.post<{ id: number }>(
          "/admin/vehicles/",
          payload,
        );
        vehicleId = created.id;
        setEditing(vehicleId);
      }

      while (pendingImages.length > 0) {
        const body = new FormData();
        body.append("image", pendingImages[0]);

        await api.post(`/admin/vehicles/${vehicleId}/images/`, body);

        pendingImages.shift();
        setImages([...pendingImages]);
      }

      setForm({ ...blank });
      setEditing(null);
      setShowForm(false);
      setImages([]);
      await load();
    } catch (err) {
      // Keep only photos that were not uploaded, so retrying will not duplicate successful uploads.
      setImages([...pendingImages]);

      setError(
        err instanceof Error
          ? err.message
          : "Could not save the vehicle. If it was already created, edit it and retry the image upload.",
      );
    } finally {
      setBusy(false);
    }
  };

  const archive = async (vehicle: Vehicle) => {
    if (
      !window.confirm(
        `${vehicle.is_archived ? "Restore" : "Archive"} ${vehicle.name}?`,
      )
    ) {
      return;
    }

    try {
      await api.post(
        `/admin/vehicles/${vehicle.id}/${vehicle.is_archived ? "restore/" : "archive/"}`,
        {},
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  };

  const updateField = (key: keyof VehicleForm, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <Link to="/admin" className="text-sm text-[#8B1A3A]">
        ← Dashboard
      </Link>

      <h1 className="my-3 text-3xl font-bold text-[#4A0D20]">
        Vehicle Management
      </h1>

      {error && (
        <p
          role="alert"
          className="mb-3 rounded bg-red-50 p-3 text-red-700"
        >
          {error}
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          className={`${field} max-w-md`}
          placeholder="Search vehicles"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={archived}
            onChange={(event) => setArchived(event.target.checked)}
          />
          Show archived
        </label>

        <button
          onClick={() => start()}
          className="rounded-lg bg-[#8B1A3A] px-4 py-2 text-white"
        >
          + Add vehicle
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={save}
          className="mb-6 grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
        >
          {(
            [
              "name",
              "brand",
              "model",
              "year",
              "category",
              "transmission",
              "fuel_type",
              "seating_capacity",
              "doors",
              "registration_number",
              "daily_price",
              "monthly_price",
              "description",
              "features",
            ] as const
          ).map((key) => (
            <label key={key} className="text-sm">
              <span className="mb-1 block capitalize">
                {labels[key]}
                {requiredFields.has(key) && (
                  <span
                    className="ml-1 font-semibold text-red-600"
                    aria-label="required"
                  >
                    *
                  </span>
                )}
              </span>

              {key === "category" ? (
                <select
                  required
                  className={field}
                  value={form[key]}
                  onChange={(event) => updateField(key, event.target.value)}
                >
                  <option value="">Select category</option>
                  {(
                    [
                      "Sedan",
                      "SUV",
                      "Van",
                      "Pickup",
                      "Luxury",
                      "Hatchback",
                      "MPV",
                      "Minibus",
                      "Bus",
                    ] as const
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              ) : key === "transmission" ? (
                <select
                  required
                  className={field}
                  value={form[key]}
                  onChange={(event) => updateField(key, event.target.value)}
                >
                  <option value="">Select transmission</option>
                  {(["Automatic", "Manual"] as const).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              ) : key === "fuel_type" ? (
                <select
                  required
                  className={field}
                  value={form[key]}
                  onChange={(event) => updateField(key, event.target.value)}
                >
                  <option value="">Select fuel type</option>
                  {(["Diesel", "Petrol", "Electric", "Hybrid"] as const).map(
                    (value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ),
                  )}
                </select>
              ) : (
                <input
                  required={requiredFields.has(key)}
                  type={
                    [
                      "year",
                      "seating_capacity",
                      "doors",
                      "daily_price",
                      "monthly_price",
                    ].includes(key)
                      ? "number"
                      : "text"
                  }
                  min={
                    key === "seating_capacity"
                      ? 1
                      : ["daily_price", "monthly_price"].includes(key)
                        ? 0
                        : undefined
                  }
                  className={field}
                  value={form[key] ?? ""}
                  onChange={(event) => updateField(key, event.target.value)}
                />
              )}
            </label>
          ))}

          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block">
              Vehicle photos{" "}
              <span className="text-xs text-gray-500">(optional)</span>
            </span>

            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) =>
                setImages(Array.from(event.target.files ?? []))
              }
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#fbf5f7] file:px-3 file:py-2 file:text-[#4A0D20]"
            />

            <span className="mt-1 block text-xs text-gray-500">
              JPG, PNG or WebP · up to 5 MB per image · maximum 12 images per
              vehicle.
            </span>

            {images.length > 0 && (
              <span className="mt-1 block text-xs text-[#4A0D20]">
                {images.length} image(s) selected.
              </span>
            )}
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_available}
              onChange={(event) =>
                updateField("is_available", event.target.checked)
              }
            />
            Available
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_featured}
              onChange={(event) =>
                updateField("is_featured", event.target.checked)
              }
            />
            Featured
          </label>

          <div className="flex gap-2 sm:col-span-2">
            <button
              disabled={busy}
              className="rounded-lg bg-[#8B1A3A] px-4 py-2 text-white disabled:opacity-60"
            >
              {busy
                ? "Saving…"
                : editing === null
                  ? "Create vehicle"
                  : "Save vehicle"}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setShowForm(false);
                setForm({ ...blank });
                setImages([]);
                setError("");
              }}
              className="rounded-lg border px-4 py-2"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[850px] text-left text-sm">
          <thead className="bg-[#fbf5f7]">
            <tr>
              {[
                "Vehicle",
                "Category",
                "Daily price",
                "Monthly price",
                "Availability",
                "Actions",
              ].map((heading) => (
                <th key={heading} className="p-3">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.map((vehicle) => (
              <tr key={vehicle.id} className="border-t">
                <td className="p-3 font-semibold">
                  {vehicle.name}
                  <p className="text-xs text-gray-500">
                    {vehicle.brand} {vehicle.model} · {vehicle.year}
                  </p>
                </td>

                <td className="p-3">{vehicle.category}</td>

                <td className="p-3">
                  {vehicle.daily_price == null
                    ? "On request"
                    : `৳${vehicle.daily_price}`}
                </td>

                <td className="p-3">
                  {vehicle.monthly_price == null
                    ? "Not set"
                    : `৳${vehicle.monthly_price}`}
                </td>

                <td className="p-3">
                  {vehicle.is_archived
                    ? "Archived"
                    : vehicle.is_available
                      ? "Available"
                      : "Unavailable"}
                </td>

                <td className="p-3">
                  <button
                    onClick={() => start(vehicle)}
                    className="mr-3 text-[#8B1A3A] underline"
                  >
                    Edit
                  </button>

                  <button
                    onClick={() => void archive(vehicle)}
                    className="text-[#8B1A3A] underline"
                  >
                    {vehicle.is_archived ? "Restore" : "Archive"}
                  </button>
                </td>
              </tr>
            ))}

            {!rows.length && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-gray-500">
                  No vehicles found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
