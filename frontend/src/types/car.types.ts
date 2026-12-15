export type FuelType = "Diesel" | "Petrol" | "Electric" | "Hybrid";
export type TransmissionType = "Automatic" | "Manual";
export type CategoryType =
  | "SUV"
  | "Van"
  | "Sedan"
  | "Pickup"
  | "Luxury"
  | "Hatchback"
  | "MPV"
  | "Minibus"
  | "Bus";

export interface Car {
  id: number;
  group: string;
  brand: string;
  model: string;
  category: CategoryType;
  fuel: FuelType;
  doors: number;
  people: number;
  transmission: TransmissionType;
  images: string[];
  pricePerDay: number;
  highlight: boolean;
  description: string;
  features: string[];
  /** Set when the car comes from the API (the old static data has neither). */
  slug?: string;
  /** false = an administrator marked the vehicle unavailable. */
  available?: boolean;
}