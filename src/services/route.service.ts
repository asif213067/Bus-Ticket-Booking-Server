import mongoose from "mongoose";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import { Company } from "../models/company.model.js";
import { Location } from "../models/location.model.js";
import { Route, type IRouteStop } from "../models/route.model.js";
import { createHttpError } from "../utils/httpError.js";

export interface RouteStopInput {
  location: string;
  order: number;
  distanceFromOriginKm?: number;
  estimatedMinutesFromOrigin?: number;
  isBoardingAllowed?: boolean;
  isDroppingAllowed?: boolean;
}

export interface CreateRouteInput {
  company?: string;
  name: string;
  origin: string;
  destination: string;
  stops?: RouteStopInput[];
  distanceKm?: number;
  estimatedDurationMinutes?: number;
  isActive?: boolean;
}

export interface UpdateRouteInput {
  name?: string;
  origin?: string;
  destination?: string;
  stops?: RouteStopInput[];
  distanceKm?: number;
  estimatedDurationMinutes?: number;
  isActive?: boolean;
}

export interface SearchRoutesQuery {
  origin?: string;
  destination?: string;
  company?: string;
  stop?: string;
}

async function resolveTargetCompanyId(
  actor: AuthenticatedUser,
  requestedCompanyId?: string,
): Promise<string> {
  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company) {
      throw createHttpError(404, "Operator company profile not found.");
    }
    if (company.status !== "approved") {
      throw createHttpError(
        403,
        `Cannot manage routes while company status is "${company.status}".`,
      );
    }
    if (requestedCompanyId && requestedCompanyId !== company._id.toString()) {
      throw createHttpError(
        403,
        "Operators cannot create or manage routes for another company.",
      );
    }
    return company._id.toString();
  }

  if (!requestedCompanyId || !mongoose.isValidObjectId(requestedCompanyId)) {
    throw createHttpError(400, "A valid company ID is required.");
  }

  const company = await Company.findById(requestedCompanyId).lean();
  if (!company) {
    throw createHttpError(404, "Company not found.");
  }

  return company._id.toString();
}

async function validateLocationsAndStops(
  originId: string,
  destinationId: string,
  stopsInput: RouteStopInput[],
): Promise<IRouteStop[]> {
  if (!mongoose.isValidObjectId(originId)) {
    throw createHttpError(400, "Invalid origin location ID.");
  }
  if (!mongoose.isValidObjectId(destinationId)) {
    throw createHttpError(400, "Invalid destination location ID.");
  }
  if (originId === destinationId) {
    throw createHttpError(400, "Origin and destination cannot be the same location.");
  }

  const seenStopLocations = new Set<string>();
  const seenOrders = new Set<number>();
  const normalizedStops: IRouteStop[] = [];

  for (const stop of stopsInput) {
    if (!mongoose.isValidObjectId(stop.location)) {
      throw createHttpError(400, `Invalid stop location ID: "${stop.location}".`);
    }
    if (stop.location === originId || stop.location === destinationId) {
      throw createHttpError(
        400,
        "Intermediate stops cannot duplicate origin or destination.",
      );
    }
    if (seenStopLocations.has(stop.location)) {
      throw createHttpError(400, "Duplicate intermediate stop location.");
    }
    if (seenOrders.has(stop.order)) {
      throw createHttpError(400, "Intermediate stop order values must be unique.");
    }

    seenStopLocations.add(stop.location);
    seenOrders.add(stop.order);

    normalizedStops.push({
      location: new mongoose.Types.ObjectId(stop.location),
      order: stop.order,
      ...(stop.distanceFromOriginKm !== undefined
        ? { distanceFromOriginKm: stop.distanceFromOriginKm }
        : {}),
      ...(stop.estimatedMinutesFromOrigin !== undefined
        ? { estimatedMinutesFromOrigin: stop.estimatedMinutesFromOrigin }
        : {}),
      isBoardingAllowed: stop.isBoardingAllowed ?? true,
      isDroppingAllowed: stop.isDroppingAllowed ?? true,
    });
  }

  normalizedStops.sort((a, b) => a.order - b.order);

  const allLocationIds = [originId, destinationId, ...seenStopLocations];
  const foundLocations = await Location.find({
    _id: { $in: allLocationIds },
    isActive: true,
  })
    .select("_id")
    .lean();

  if (foundLocations.length !== allLocationIds.length) {
    throw createHttpError(
      400,
      "One or more specified locations do not exist or are inactive.",
    );
  }

  return normalizedStops;
}

async function ensureNoDuplicateRoute(
  companyId: string,
  name: string,
  originId: string,
  destinationId: string,
  stops: IRouteStop[],
  excludeRouteId?: string,
) {
  const baseFilter = excludeRouteId ? { _id: { $ne: excludeRouteId } } : {};

  const nameConflict = await Route.findOne({
    ...baseFilter,
    company: companyId,
    name: name.trim(),
  }).lean();

  if (nameConflict) {
    throw createHttpError(
      409,
      `Route "${name.trim()}" already exists for this company.`,
    );
  }

  const candidateRoutes = await Route.find({
    ...baseFilter,
    company: companyId,
    origin: originId,
    destination: destinationId,
  })
    .select("stops")
    .lean();

  const targetStopSignature = stops.map((s) => s.location.toString()).join(",");
  for (const existing of candidateRoutes) {
    const existingSignature = existing.stops
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => s.location.toString())
      .join(",");

    if (existingSignature === targetStopSignature) {
      throw createHttpError(
        409,
        "A route with the same origin, destination, and stops already exists for this company.",
      );
    }
  }
}

export async function createRoute(
  actor: AuthenticatedUser,
  input: CreateRouteInput,
) {
  const companyId = await resolveTargetCompanyId(actor, input.company);
  const stops = await validateLocationsAndStops(
    input.origin,
    input.destination,
    input.stops ?? [],
  );

  await ensureNoDuplicateRoute(
    companyId,
    input.name,
    input.origin,
    input.destination,
    stops,
  );

  return Route.create({
    company: companyId,
    name: input.name.trim(),
    origin: input.origin,
    destination: input.destination,
    stops,
    ...(input.distanceKm !== undefined ? { distanceKm: input.distanceKm } : {}),
    ...(input.estimatedDurationMinutes !== undefined
      ? { estimatedDurationMinutes: input.estimatedDurationMinutes }
      : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });
}

export async function searchRoutes(query: SearchRoutesQuery) {
  const filter: Record<string, unknown> = { isActive: true };

  if (query.origin) {
    if (!mongoose.isValidObjectId(query.origin)) {
      throw createHttpError(400, "Invalid origin location ID.");
    }
    filter.origin = query.origin;
  }

  if (query.destination) {
    if (!mongoose.isValidObjectId(query.destination)) {
      throw createHttpError(400, "Invalid destination location ID.");
    }
    filter.destination = query.destination;
  }

  if (query.company) {
    if (!mongoose.isValidObjectId(query.company)) {
      throw createHttpError(400, "Invalid company ID.");
    }
    filter.company = query.company;
  }

  if (query.stop) {
    if (!mongoose.isValidObjectId(query.stop)) {
      throw createHttpError(400, "Invalid stop location ID.");
    }
    filter.$or = [
      { origin: query.stop },
      { destination: query.stop },
      { "stops.location": query.stop },
    ];
  }

  return Route.find(filter)
    .populate("company", "name slug logo isVerified")
    .populate("origin", "name city type")
    .populate("destination", "name city type")
    .populate("stops.location", "name city type")
    .select("-__v")
    .sort({ createdAt: -1 })
    .lean();
}

export async function getRouteById(routeId: string) {
  if (!mongoose.isValidObjectId(routeId)) {
    throw createHttpError(400, "Invalid route ID.");
  }

  const route = await Route.findById(routeId)
    .populate("company", "name slug logo isVerified")
    .populate("origin", "name city type")
    .populate("destination", "name city type")
    .populate("stops.location", "name city type")
    .select("-__v")
    .lean();

  if (!route) {
    throw createHttpError(404, "Route not found.");
  }

  return route;
}

export async function updateRoute(
  actor: AuthenticatedUser,
  routeId: string,
  input: UpdateRouteInput,
) {
  if (!mongoose.isValidObjectId(routeId)) {
    throw createHttpError(400, "Invalid route ID.");
  }

  const route = await Route.findById(routeId);
  if (!route) {
    throw createHttpError(404, "Route not found.");
  }

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company || route.company.toString() !== company._id.toString()) {
      throw createHttpError(
        403,
        "Forbidden. You can only manage routes belonging to your own company.",
      );
    }
    if (company.status !== "approved") {
      throw createHttpError(
        403,
        `Cannot manage routes while company status is "${company.status}".`,
      );
    }
  }

  const nextName = input.name !== undefined ? input.name.trim() : route.name;
  const nextOrigin =
    input.origin !== undefined ? input.origin : route.origin.toString();
  const nextDestination =
    input.destination !== undefined
      ? input.destination
      : route.destination.toString();

  const nextStops =
    input.stops !== undefined
      ? await validateLocationsAndStops(nextOrigin, nextDestination, input.stops)
      : await validateLocationsAndStops(
          nextOrigin,
          nextDestination,
          route.stops.map((s) => ({
            location: s.location.toString(),
            order: s.order,
            ...(s.distanceFromOriginKm !== undefined
              ? { distanceFromOriginKm: s.distanceFromOriginKm }
              : {}),
            ...(s.estimatedMinutesFromOrigin !== undefined
              ? { estimatedMinutesFromOrigin: s.estimatedMinutesFromOrigin }
              : {}),
            isBoardingAllowed: s.isBoardingAllowed,
            isDroppingAllowed: s.isDroppingAllowed,
          })),
        );

  await ensureNoDuplicateRoute(
    route.company.toString(),
    nextName,
    nextOrigin,
    nextDestination,
    nextStops,
    route._id.toString(),
  );

  route.name = nextName;
  route.origin = new mongoose.Types.ObjectId(nextOrigin);
  route.destination = new mongoose.Types.ObjectId(nextDestination);
  route.stops = nextStops;
  if (input.distanceKm !== undefined) route.distanceKm = input.distanceKm;
  if (input.estimatedDurationMinutes !== undefined) {
    route.estimatedDurationMinutes = input.estimatedDurationMinutes;
  }
  if (input.isActive !== undefined) route.isActive = input.isActive;

  await route.save();
  return route;
}

export async function deleteRoute(actor: AuthenticatedUser, routeId: string) {
  if (!mongoose.isValidObjectId(routeId)) {
    throw createHttpError(400, "Invalid route ID.");
  }

  const route = await Route.findById(routeId);
  if (!route) {
    throw createHttpError(404, "Route not found.");
  }

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company || route.company.toString() !== company._id.toString()) {
      throw createHttpError(
        403,
        "Forbidden. You can only delete routes belonging to your own company.",
      );
    }
    if (company.status !== "approved") {
      throw createHttpError(
        403,
        `Cannot manage routes while company status is "${company.status}".`,
      );
    }
  }

  await route.deleteOne();
}
