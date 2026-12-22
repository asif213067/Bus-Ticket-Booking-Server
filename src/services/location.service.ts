import mongoose from "mongoose";
import {
  Location,
  type ILocation,
  type LocationType,
} from "../models/location.model.js";
import { Route } from "../models/route.model.js";
import { createHttpError } from "../utils/httpError.js";

export interface CreateLocationInput {
  name: string;
  city: string;
  type?: LocationType;
  district?: string;
  address?: string;
  isActive?: boolean;
}

export interface UpdateLocationInput {
  name?: string;
  city?: string;
  type?: LocationType;
  district?: string;
  address?: string;
  isActive?: boolean;
}

export interface ListLocationsQuery {
  city?: string;
  type?: LocationType;
  search?: string;
  includeInactive?: boolean;
}

export async function createLocation(
  adminId: string,
  input: CreateLocationInput,
) {
  const name = input.name.trim();
  const city = input.city.trim();
  const type = input.type ?? "city";

  const duplicate = await Location.findOne({
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") },
    city: { $regex: new RegExp(`^${escapeRegex(city)}$`, "i") },
    type,
  }).lean();

  if (duplicate) {
    throw createHttpError(
      409,
      `Location "${name}" (${type}) already exists in ${city}.`,
    );
  }

  return Location.create({
    name,
    city,
    type,
    ...(input.district !== undefined ? { district: input.district.trim() } : {}),
    ...(input.address !== undefined ? { address: input.address.trim() } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    createdBy: adminId,
  });
}

export async function listLocations(query: ListLocationsQuery) {
  const filter: Record<string, unknown> = {};

  if (!query.includeInactive) {
    filter.isActive = true;
  }

  if (query.city) {
    filter.city = { $regex: new RegExp(`^${escapeRegex(query.city)}$`, "i") };
  }

  if (query.type) {
    filter.type = query.type;
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: regex }, { city: regex }, { district: regex }];
  }

  return Location.find(filter)
    .select("-__v")
    .sort({ city: 1, name: 1 })
    .lean();
}

export async function getLocationById(locationId: string) {
  if (!mongoose.isValidObjectId(locationId)) {
    throw createHttpError(400, "Invalid location ID.");
  }

  const location = await Location.findById(locationId).select("-__v").lean();
  if (!location) {
    throw createHttpError(404, "Location not found.");
  }

  return location;
}

export async function updateLocation(
  locationId: string,
  input: UpdateLocationInput,
) {
  if (!mongoose.isValidObjectId(locationId)) {
    throw createHttpError(400, "Invalid location ID.");
  }

  const location = await Location.findById(locationId);
  if (!location) {
    throw createHttpError(404, "Location not found.");
  }

  const nextName = input.name !== undefined ? input.name.trim() : location.name;
  const nextCity = input.city !== undefined ? input.city.trim() : location.city;
  const nextType = input.type !== undefined ? input.type : location.type;

  const duplicate = await Location.findOne({
    _id: { $ne: location._id },
    name: { $regex: new RegExp(`^${escapeRegex(nextName)}$`, "i") },
    city: { $regex: new RegExp(`^${escapeRegex(nextCity)}$`, "i") },
    type: nextType,
  }).lean();

  if (duplicate) {
    throw createHttpError(
      409,
      `Location "${nextName}" (${nextType}) already exists in ${nextCity}.`,
    );
  }

  location.name = nextName;
  location.city = nextCity;
  location.type = nextType;
  if (input.district !== undefined) location.district = input.district.trim();
  if (input.address !== undefined) location.address = input.address.trim();
  if (input.isActive !== undefined) location.isActive = input.isActive;

  await location.save();
  return location;
}

export async function deleteLocation(locationId: string) {
  if (!mongoose.isValidObjectId(locationId)) {
    throw createHttpError(400, "Invalid location ID.");
  }

  const referencedRoute = await Route.findOne({
    $or: [
      { origin: locationId },
      { destination: locationId },
      { "stops.location": locationId },
    ],
  }).lean();

  if (referencedRoute) {
    throw createHttpError(
      409,
      "Cannot delete location because it is referenced by an existing route.",
    );
  }

  const deleted = await Location.findByIdAndDelete(locationId).lean();
  if (!deleted) {
    throw createHttpError(404, "Location not found.");
  }

  return deleted;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type { ILocation };
