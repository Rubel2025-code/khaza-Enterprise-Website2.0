import type { Car } from "../types/car.types";
import type { Vehicle, VehicleDetail } from "../types/api.types";

/**
 * API vehicle -> the `Car` shape the existing card and modal already render, so their design needs no rewrite.
 * The list endpoint has no description/features (they arrive with the detail request), so they default to empty.
 */
export function toCar(vehicle: Vehicle | VehicleDetail): Car {
  return {
    id: vehicle.id,
    slug: vehicle.slug,
    group: vehicle.group,
    brand: vehicle.brand,
    model: vehicle.model,
    category: vehicle.category,
    fuel: vehicle.fuel_type,
    doors: vehicle.doors ?? 0, // 0 = unknown: the card and modal then hide the "doors" item
    people: vehicle.seating_capacity,
    transmission: vehicle.transmission,
    images: vehicle.images.map((image) => image.image),
    pricePerDay: vehicle.daily_price ?? 0, // 0 = price on request (the UI shows no price)
    highlight: vehicle.is_featured,
    description: "description" in vehicle ? vehicle.description : "",
    features: "features" in vehicle ? vehicle.features : [],
    available: vehicle.is_available,
  };
}
