import mongoose from "mongoose";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import { Bus, type BusCategory } from "../models/bus.model.js";
import { Company } from "../models/company.model.js";
import { Location } from "../models/location.model.js";
import { Route } from "../models/route.model.js";
import {
  Trip,
  TRIP_STATUSES,
  type BookableSeatType,
  type ITripPoint,
  type ITripSeat,
  type TripStatus,
} from "../models/trip.model.js";
import {
  TripSchedule,
  type RecurrenceType,
} from "../models/tripSchedule.model.js";
import { createHttpError } from "../utils/httpError.js";
import { releaseExpiredReservations } from "./booking.service.js";

export interface TripPointInput {
  location: string;
  time?: string;
}

export interface CreateTripInput {
  company?: string;
  bus: string;
  route: string;
  departureTime: string;
  arrivalTime: string;
  journeyDate?: string;
  baseFare: number;
  boardingPoints?: TripPointInput[];
  droppingPoints?: TripPointInput[];
}

export interface SearchTripsQuery {
  origin?: string;
  destination?: string;
  journeyDate?: string;
  busCategory?: BusCategory;
  company?: string;
  minFare?: number;
  maxFare?: number;
  minSeats?: number;
  sortBy?: "fare_asc" | "fare_desc" | "departure_asc" | "departure_desc" | "duration_asc";
}

export interface AdminListTripsQuery {
  company?: string;
  journeyDate?: string;
  status?: TripStatus;
}

function formatDhakaDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getDhakaDayOfWeek(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00+06:00`).getUTCDay();
}

export interface CreateTripScheduleInput {
  company?: string;
  bus: string;
  route: string;
  recurrenceType: RecurrenceType;
  daysOfWeek?: number[];
  departureTimeStr: string;
  durationMinutes: number;
  baseFare: number;
  validFrom?: string;
  validUntil?: string;
  boardingPoints?: TripPointInput[];
  droppingPoints?: TripPointInput[];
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
        `Cannot manage trips while company status is "${company.status}".`,
      );
    }
    if (requestedCompanyId && requestedCompanyId !== company._id.toString()) {
      throw createHttpError(403, "Operators cannot manage trips for another company.");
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

async function validateTripPoints(
  points: TripPointInput[],
  label: string,
): Promise<ITripPoint[]> {
  if (points.length === 0) return [];

  const locationIds = points.map((p) => p.location);
  for (const id of locationIds) {
    if (!mongoose.isValidObjectId(id)) {
      throw createHttpError(400, `Invalid ${label} location ID: "${id}".`);
    }
  }

  const uniqueIds = [...new Set(locationIds)];
  const existing = await Location.find({
    _id: { $in: uniqueIds },
    isActive: true,
  })
    .select("_id")
    .lean();

  if (existing.length !== uniqueIds.length) {
    throw createHttpError(
      400,
      `One or more ${label} locations do not exist or are inactive.`,
    );
  }

  return points.map((p) => {
    let parsedTime: Date | undefined;
    if (p.time !== undefined) {
      parsedTime = new Date(p.time);
      if (Number.isNaN(parsedTime.getTime())) {
        throw createHttpError(400, `Invalid ${label} time: "${p.time}".`);
      }
    }
    return {
      location: new mongoose.Types.ObjectId(p.location),
      ...(parsedTime !== undefined ? { time: parsedTime } : {}),
    };
  });
}

async function findTripWithAccessCheck(actor: AuthenticatedUser, tripId: string) {
  if (!mongoose.isValidObjectId(tripId)) {
    throw createHttpError(400, "Invalid trip ID.");
  }

  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw createHttpError(404, "Trip not found.");
  }

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company || trip.company.toString() !== company._id.toString()) {
      throw createHttpError(
        403,
        "Forbidden. You can only manage trips belonging to your own company.",
      );
    }
    if (company.status !== "approved") {
      throw createHttpError(
        403,
        `Cannot manage trips while company status is "${company.status}".`,
      );
    }
  }

  return trip;
}

export async function createTrip(actor: AuthenticatedUser, input: CreateTripInput) {
  const companyId = await resolveTargetCompanyId(actor, input.company);

  if (!mongoose.isValidObjectId(input.bus)) {
    throw createHttpError(400, "Invalid bus ID.");
  }
  if (!mongoose.isValidObjectId(input.route)) {
    throw createHttpError(400, "Invalid route ID.");
  }

  const departureTime = new Date(input.departureTime);
  const arrivalTime = new Date(input.arrivalTime);
  if (Number.isNaN(departureTime.getTime()) || Number.isNaN(arrivalTime.getTime())) {
    throw createHttpError(400, "Invalid departureTime or arrivalTime.");
  }
  if (arrivalTime <= departureTime) {
    throw createHttpError(400, "arrivalTime must be after departureTime.");
  }

  const journeyDate = input.journeyDate?.trim() || formatDhakaDate(departureTime);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
    throw createHttpError(400, "journeyDate must be in YYYY-MM-DD format.");
  }
  if (departureTime <= new Date()) {
    throw createHttpError(400, "Cannot schedule a trip in the past.");
  }

  const [bus, route] = await Promise.all([
    Bus.findById(input.bus).lean(),
    Route.findById(input.route).lean(),
  ]);

  if (!bus) throw createHttpError(404, "Bus not found.");
  if (bus.company.toString() !== companyId) {
    throw createHttpError(403, "Bus does not belong to your company.");
  }
  if (bus.status !== "active") {
    throw createHttpError(400, `Cannot schedule trip with bus in "${bus.status}" status.`);
  }

  if (!route) throw createHttpError(404, "Route not found.");
  if (route.company.toString() !== companyId) {
    throw createHttpError(403, "Route does not belong to your company.");
  }
  if (!route.isActive) {
    throw createHttpError(400, "Cannot schedule trip on an inactive route.");
  }

  // Prevent scheduling the same bus on overlapping trips
  const overlapping = await Trip.findOne({
    bus: bus._id,
    status: { $ne: "cancelled" },
    departureTime: { $lt: arrivalTime },
    arrivalTime: { $gt: departureTime },
  }).lean();

  if (overlapping) {
    throw createHttpError(
      409,
      "This bus already has an overlapping scheduled trip in the given time window.",
    );
  }

  const boardingPoints =
    input.boardingPoints && input.boardingPoints.length > 0
      ? await validateTripPoints(input.boardingPoints, "boarding point")
      : [{ location: route.origin, time: departureTime }];

  const droppingPoints =
    input.droppingPoints && input.droppingPoints.length > 0
      ? await validateTripPoints(input.droppingPoints, "dropping point")
      : [{ location: route.destination, time: arrivalTime }];

  // Generate independent trip-level seat inventory from the bus's seat layout
  const seatInventory: ITripSeat[] = [];
  for (const deck of bus.seatLayout.decks) {
    for (const cell of deck.cells) {
      if (!cell.isBookable || !cell.code) continue;
      seatInventory.push({
        code: cell.code,
        deck: deck.deck,
        type: cell.type as BookableSeatType,
        row: cell.row,
        col: cell.col,
        fare: Math.round(input.baseFare * (cell.fareMultiplier ?? 1)),
        status: "available",
      });
    }
  }

  if (seatInventory.length === 0) {
    throw createHttpError(400, "Assigned bus layout has no bookable seats.");
  }

  return Trip.create({
    company: companyId,
    bus: bus._id,
    route: route._id,
    busCategory: bus.category,
    departureTime,
    arrivalTime,
    journeyDate,
    baseFare: input.baseFare,
    boardingPoints,
    droppingPoints,
    seatInventory,
    totalSeats: seatInventory.length,
    availableSeats: seatInventory.length,
    status: "scheduled",
  });
}

async function materializeTripsForDate(
  journeyDate: string,
  context: {
    routeIds?: mongoose.Types.ObjectId[] | undefined;
    busCategory?: BusCategory | undefined;
    company?: string | undefined;
  },
) {
  const now = new Date();
  const todayDhaka = formatDhakaDate(now);
  if (journeyDate < todayDhaka) return;

  const dayOfWeek = getDhakaDayOfWeek(journeyDate);
  const scheduleFilter: Record<string, unknown> = {
    isActive: true,
    daysOfWeek: dayOfWeek,
    validFrom: { $lte: journeyDate },
    $or: [
      { validUntil: { $exists: false } },
      { validUntil: null },
      { validUntil: { $gte: journeyDate } },
    ],
  };

  if (context.routeIds) {
    scheduleFilter.route = { $in: context.routeIds };
  }
  if (context.busCategory) {
    scheduleFilter.busCategory = context.busCategory;
  }
  if (context.company) {
    scheduleFilter.company = context.company;
  }

  const schedules = await TripSchedule.find(scheduleFilter).lean();
  if (schedules.length === 0) return;

  const existingTrips = await Trip.find({
    schedule: { $in: schedules.map((s) => s._id) },
    journeyDate,
  })
    .select("schedule")
    .lean();

  const existingSet = new Set(
    existingTrips.map((t) => t.schedule?.toString()).filter(Boolean),
  );

  const missingSchedules = schedules.filter(
    (s) => !existingSet.has(s._id.toString()),
  );
  if (missingSchedules.length === 0) return;

  const busIds = [...new Set(missingSchedules.map((s) => s.bus.toString()))];
  const routeIds = [...new Set(missingSchedules.map((s) => s.route.toString()))];

  const [buses, routes] = await Promise.all([
    Bus.find({ _id: { $in: busIds }, status: "active" }).lean(),
    Route.find({ _id: { $in: routeIds }, isActive: true }).lean(),
  ]);

  const busMap = new Map(buses.map((b) => [b._id.toString(), b]));
  const routeMap = new Map(routes.map((r) => [r._id.toString(), r]));

  for (const sched of missingSchedules) {
    const departureTime = new Date(
      `${journeyDate}T${sched.departureTimeStr}:00+06:00`,
    );
    if (Number.isNaN(departureTime.getTime()) || departureTime <= now) {
      continue;
    }
    const arrivalTime = new Date(
      departureTime.getTime() + sched.durationMinutes * 60_000,
    );

    const bus = busMap.get(sched.bus.toString());
    const route = routeMap.get(sched.route.toString());
    if (!bus || !route) continue;

    const seatInventory: ITripSeat[] = [];
    for (const deck of bus.seatLayout.decks) {
      for (const cell of deck.cells) {
        if (!cell.isBookable || !cell.code) continue;
        seatInventory.push({
          code: cell.code,
          deck: deck.deck,
          type: cell.type as BookableSeatType,
          row: cell.row,
          col: cell.col,
          fare: Math.round(sched.baseFare * (cell.fareMultiplier ?? 1)),
          status: "available",
        });
      }
    }
    if (seatInventory.length === 0) continue;

    const boardingPoints: ITripPoint[] =
      sched.boardingPoints.length > 0
        ? sched.boardingPoints.map((p) => ({
            location: p.location,
            time: departureTime,
          }))
        : [{ location: route.origin, time: departureTime }];

    const droppingPoints: ITripPoint[] =
      sched.droppingPoints.length > 0
        ? sched.droppingPoints.map((p) => ({
            location: p.location,
            time: arrivalTime,
          }))
        : [{ location: route.destination, time: arrivalTime }];

    try {
      await Trip.create({
        company: sched.company,
        bus: bus._id,
        route: route._id,
        schedule: sched._id,
        busCategory: bus.category,
        departureTime,
        arrivalTime,
        journeyDate,
        baseFare: sched.baseFare,
        boardingPoints,
        droppingPoints,
        seatInventory,
        totalSeats: seatInventory.length,
        availableSeats: seatInventory.length,
        status: "scheduled",
      });
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code !== 11000) throw err;
    }
  }
}

export async function searchTrips(query: SearchTripsQuery) {
  await releaseExpiredReservations();
  const now = new Date();
  const todayDhaka = formatDhakaDate(now);

  if (query.journeyDate && query.journeyDate < todayDhaka) {
    return [];
  }

  const filter: Record<string, unknown> = {
    status: { $in: ["scheduled", "boarding"] },
    departureTime: { $gt: now },
  };

  if (query.journeyDate) {
    filter.journeyDate = query.journeyDate;
  }

  if (query.busCategory) {
    filter.busCategory = query.busCategory;
  }

  if (query.company) {
    if (!mongoose.isValidObjectId(query.company)) {
      throw createHttpError(400, "Invalid company ID filter.");
    }
    filter.company = query.company;
  }

  if (query.minFare !== undefined || query.maxFare !== undefined) {
    const fareFilter: Record<string, number> = {};
    if (query.minFare !== undefined) fareFilter.$gte = query.minFare;
    if (query.maxFare !== undefined) fareFilter.$lte = query.maxFare;
    filter.baseFare = fareFilter;
  }

  if (query.minSeats !== undefined) {
    filter.availableSeats = { $gte: query.minSeats };
  }

  if (query.origin || query.destination) {
    const routeConditions: Record<string, unknown>[] = [{ isActive: true }];

    if (query.origin) {
      if (!mongoose.isValidObjectId(query.origin)) {
        throw createHttpError(400, "Invalid origin location ID.");
      }
      routeConditions.push({
        $or: [
          { origin: query.origin },
          {
            stops: {
              $elemMatch: { location: query.origin, isBoardingAllowed: true },
            },
          },
        ],
      });
    }

    if (query.destination) {
      if (!mongoose.isValidObjectId(query.destination)) {
        throw createHttpError(400, "Invalid destination location ID.");
      }
      routeConditions.push({
        $or: [
          { destination: query.destination },
          {
            stops: {
              $elemMatch: {
                location: query.destination,
                isDroppingAllowed: true,
              },
            },
          },
        ],
      });
    }

    const candidateRoutes = await Route.find({ $and: routeConditions })
      .select("_id origin destination stops")
      .lean();

    const matchingRouteIds = candidateRoutes
      .filter((r) => {
        if (!query.origin || !query.destination) return true;
        const originOrder =
          r.origin.toString() === query.origin
            ? 0
            : (r.stops.find((s) => s.location.toString() === query.origin)?.order ??
              -1);
        const destOrder =
          r.destination.toString() === query.destination
            ? Number.MAX_SAFE_INTEGER
            : (r.stops.find((s) => s.location.toString() === query.destination)
                ?.order ?? -1);
        return originOrder >= 0 && destOrder > originOrder;
      })
      .map((r) => r._id);

    if (matchingRouteIds.length === 0) {
      return [];
    }
    filter.route = { $in: matchingRouteIds };
  }

  const routeIdsContext = Array.isArray(
    (filter.route as { $in?: mongoose.Types.ObjectId[] } | undefined)?.$in,
  )
    ? (filter.route as { $in: mongoose.Types.ObjectId[] }).$in
    : undefined;

  if (query.journeyDate) {
    await materializeTripsForDate(query.journeyDate, {
      routeIds: routeIdsContext,
      busCategory: query.busCategory,
      company: query.company,
    });
  } else {
    const tomorrowDhaka = addDaysToDateStr(todayDhaka, 1);
    await Promise.all([
      materializeTripsForDate(todayDhaka, {
        routeIds: routeIdsContext,
        busCategory: query.busCategory,
        company: query.company,
      }),
      materializeTripsForDate(tomorrowDhaka, {
        routeIds: routeIdsContext,
        busCategory: query.busCategory,
        company: query.company,
      }),
    ]);
  }

  let sortOption: Record<string, 1 | -1> = { departureTime: 1 };
  if (query.sortBy === "fare_asc") sortOption = { baseFare: 1 };
  else if (query.sortBy === "fare_desc") sortOption = { baseFare: -1 };
  else if (query.sortBy === "departure_desc") sortOption = { departureTime: -1 };

  const trips = await Trip.find(filter)
    .populate("company", "name slug logo isVerified")
    .populate("bus", "name busNumber category amenities images totalSeats")
    .populate({
      path: "route",
      select: "name origin destination stops distanceKm estimatedDurationMinutes",
      populate: [
        { path: "origin", select: "name city type" },
        { path: "destination", select: "name city type" },
      ],
    })
    .populate("boardingPoints.location", "name city type address")
    .populate("droppingPoints.location", "name city type address")
    .select("-seatInventory -__v")
    .sort(sortOption)
    .lean();

  if (query.sortBy === "duration_asc") {
    trips.sort(
      (a, b) =>
        new Date(a.arrivalTime).getTime() -
        new Date(a.departureTime).getTime() -
        (new Date(b.arrivalTime).getTime() - new Date(b.departureTime).getTime()),
    );
  }

  return trips;
}

export async function getTripById(tripId: string) {
  if (!mongoose.isValidObjectId(tripId)) {
    throw createHttpError(400, "Invalid trip ID.");
  }

  await releaseExpiredReservations(tripId);

  const trip = await Trip.findById(tripId)
    .populate("company", "name slug logo isVerified reservationPaymentDeadlineHours")
    .populate("bus", "name busNumber category amenities images seatLayout totalSeats")
    .populate({
      path: "route",
      select: "name origin destination stops distanceKm estimatedDurationMinutes",
      populate: [
        { path: "origin", select: "name city type" },
        { path: "destination", select: "name city type" },
        { path: "stops.location", select: "name city type" },
      ],
    })
    .populate("boardingPoints.location", "name city type address")
    .populate("droppingPoints.location", "name city type address")
    .select("-__v")
    .lean();

  if (!trip) {
    throw createHttpError(404, "Trip not found.");
  }

  return trip;
}

export async function listTripsForRole(
  actor: AuthenticatedUser,
  query: AdminListTripsQuery,
) {
  const filter: Record<string, unknown> = {};

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company) {
      throw createHttpError(404, "Operator company profile not found.");
    }
    filter.company = company._id;
  } else if (query.company) {
    if (!mongoose.isValidObjectId(query.company)) {
      throw createHttpError(400, "Invalid company ID filter.");
    }
    filter.company = query.company;
  }

  if (query.journeyDate) filter.journeyDate = query.journeyDate;
  if (query.status) filter.status = query.status;

  return Trip.find(filter)
    .populate("company", "name slug")
    .populate("bus", "name busNumber category")
    .populate({
      path: "route",
      select: "name origin destination",
      populate: [
        { path: "origin", select: "name city" },
        { path: "destination", select: "name city" },
      ],
    })
    .select("-seatInventory -__v")
    .sort({ departureTime: -1 })
    .lean();
}

export async function updateTripStatus(
  actor: AuthenticatedUser,
  tripId: string,
  status: TripStatus,
) {
  if (!TRIP_STATUSES.includes(status)) {
    throw createHttpError(400, `Invalid status. Allowed: ${TRIP_STATUSES.join(", ")}.`);
  }

  const trip = await findTripWithAccessCheck(actor, tripId);
  trip.status = status;
  await trip.save();
  return trip;
}

export async function lockTripSeats(
  actor: AuthenticatedUser,
  tripId: string,
  seatCodes: string[],
  reason?: string,
) {
  const trip = await findTripWithAccessCheck(actor, tripId);

  if (trip.status === "cancelled" || trip.status === "completed") {
    throw createHttpError(
      400,
      `Cannot lock seats on a trip with status "${trip.status}".`,
    );
  }

  const normalizedCodes = [...new Set(seatCodes.map((c) => c.trim()))];
  const seatMap = new Map(trip.seatInventory.map((s) => [s.code, s]));

  for (const code of normalizedCodes) {
    const seat = seatMap.get(code);
    if (!seat) {
      throw createHttpError(404, `Seat "${code}" does not exist on this trip.`);
    }
    if (seat.status !== "available") {
      throw createHttpError(
        409,
        `Seat "${code}" cannot be locked because its current status is "${seat.status}".`,
      );
    }
  }

  const now = new Date();
  const lockOwnerId = new mongoose.Types.ObjectId(actor.id);
  for (const code of normalizedCodes) {
    const seat = seatMap.get(code)!;
    seat.status = "locked";
    seat.lockedBy = lockOwnerId;
    seat.lockedAt = now;
    if (reason?.trim()) {
      seat.lockReason = reason.trim();
    }
  }

  trip.availableSeats = trip.seatInventory.filter(
    (s) => s.status === "available",
  ).length;
  await trip.save();

  return {
    tripId: trip._id,
    availableSeats: trip.availableSeats,
    lockedSeats: normalizedCodes,
  };
}

export async function unlockTripSeats(
  actor: AuthenticatedUser,
  tripId: string,
  seatCodes: string[],
) {
  const trip = await findTripWithAccessCheck(actor, tripId);

  const normalizedCodes = [...new Set(seatCodes.map((c) => c.trim()))];
  const seatMap = new Map(trip.seatInventory.map((s) => [s.code, s]));

  for (const code of normalizedCodes) {
    const seat = seatMap.get(code);
    if (!seat) {
      throw createHttpError(404, `Seat "${code}" does not exist on this trip.`);
    }
    if (seat.status !== "locked") {
      throw createHttpError(
        409,
        `Seat "${code}" cannot be unlocked because its current status is "${seat.status}".`,
      );
    }
  }

  for (const code of normalizedCodes) {
    const seat = seatMap.get(code)!;
    seat.status = "available";
    delete seat.lockedBy;
    delete seat.lockReason;
    delete seat.lockedAt;
  }

  trip.availableSeats = trip.seatInventory.filter(
    (s) => s.status === "available",
  ).length;
  await trip.save();

  return {
    tripId: trip._id,
    availableSeats: trip.availableSeats,
    unlockedSeats: normalizedCodes,
  };
}

export async function createTripSchedule(
  actor: AuthenticatedUser,
  input: CreateTripScheduleInput,
) {
  const companyId = await resolveTargetCompanyId(actor, input.company);

  if (!mongoose.isValidObjectId(input.bus)) {
    throw createHttpError(400, "Invalid bus ID.");
  }
  if (!mongoose.isValidObjectId(input.route)) {
    throw createHttpError(400, "Invalid route ID.");
  }

  const [bus, route] = await Promise.all([
    Bus.findById(input.bus).lean(),
    Route.findById(input.route).lean(),
  ]);

  if (!bus) throw createHttpError(404, "Bus not found.");
  if (bus.company.toString() !== companyId) {
    throw createHttpError(403, "Bus does not belong to your company.");
  }
  if (bus.status !== "active") {
    throw createHttpError(400, `Cannot schedule bus in "${bus.status}" status.`);
  }

  if (!route) throw createHttpError(404, "Route not found.");
  if (route.company.toString() !== companyId) {
    throw createHttpError(403, "Route does not belong to your company.");
  }
  if (!route.isActive) {
    throw createHttpError(400, "Cannot schedule on an inactive route.");
  }

  const daysOfWeek =
    input.recurrenceType === "daily"
      ? [0, 1, 2, 3, 4, 5, 6]
      : [...new Set(input.daysOfWeek || [])].sort((a, b) => a - b);

  if (daysOfWeek.length === 0) {
    throw createHttpError(
      400,
      "At least one operating day of week is required for weekly schedules.",
    );
  }

  const validFrom = input.validFrom?.trim() || formatDhakaDate(new Date());

  const boardingPoints =
    input.boardingPoints && input.boardingPoints.length > 0
      ? await validateTripPoints(input.boardingPoints, "boarding point")
      : [{ location: route.origin }];

  const droppingPoints =
    input.droppingPoints && input.droppingPoints.length > 0
      ? await validateTripPoints(input.droppingPoints, "dropping point")
      : [{ location: route.destination }];

  return TripSchedule.create({
    company: companyId,
    bus: bus._id,
    route: route._id,
    busCategory: bus.category,
    recurrenceType: input.recurrenceType,
    daysOfWeek,
    departureTimeStr: input.departureTimeStr.trim(),
    durationMinutes: input.durationMinutes,
    baseFare: input.baseFare,
    boardingPoints,
    droppingPoints,
    validFrom,
    ...(input.validUntil ? { validUntil: input.validUntil.trim() } : {}),
    isActive: true,
  });
}

export async function listTripSchedulesForRole(actor: AuthenticatedUser) {
  const filter: Record<string, unknown> = {};
  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company) {
      throw createHttpError(404, "Operator company profile not found.");
    }
    filter.company = company._id;
  }

  return TripSchedule.find(filter)
    .populate("company", "name slug")
    .populate("bus", "name busNumber category")
    .populate({
      path: "route",
      select: "name origin destination",
      populate: [
        { path: "origin", select: "name city" },
        { path: "destination", select: "name city" },
      ],
    })
    .sort({ createdAt: -1 })
    .lean();
}

export async function updateTripScheduleStatus(
  actor: AuthenticatedUser,
  scheduleId: string,
  isActive: boolean,
) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw createHttpError(400, "Invalid schedule ID.");
  }

  const schedule = await TripSchedule.findById(scheduleId);
  if (!schedule) {
    throw createHttpError(404, "Recurring schedule not found.");
  }

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company || schedule.company.toString() !== company._id.toString()) {
      throw createHttpError(
        403,
        "Forbidden. You can only manage schedules belonging to your own company.",
      );
    }
  }

  schedule.isActive = isActive;
  await schedule.save();
  return schedule;
}

export async function updateTripSchedule(
  actor: AuthenticatedUser,
  scheduleId: string,
  input: Partial<CreateTripScheduleInput> & { isActive?: boolean },
) {
  if (!mongoose.isValidObjectId(scheduleId)) {
    throw createHttpError(400, "Invalid schedule ID.");
  }

  const schedule = await TripSchedule.findById(scheduleId);
  if (!schedule) {
    throw createHttpError(404, "Recurring schedule not found.");
  }

  const companyId = await resolveTargetCompanyId(actor, schedule.company.toString());
  if (schedule.company.toString() !== companyId) {
    throw createHttpError(
      403,
      "Forbidden. You can only manage schedules belonging to your own company.",
    );
  }

  if (input.bus !== undefined) {
    if (!mongoose.isValidObjectId(input.bus)) {
      throw createHttpError(400, "Invalid bus ID.");
    }
    const bus = await Bus.findById(input.bus).lean();
    if (!bus) throw createHttpError(404, "Bus not found.");
    if (bus.company.toString() !== companyId) {
      throw createHttpError(403, "Bus does not belong to your company.");
    }
    if (bus.status !== "active") {
      throw createHttpError(400, `Cannot assign bus in "${bus.status}" status.`);
    }
    schedule.bus = bus._id;
    schedule.busCategory = bus.category;
  }

  if (input.route !== undefined) {
    if (!mongoose.isValidObjectId(input.route)) {
      throw createHttpError(400, "Invalid route ID.");
    }
    const route = await Route.findById(input.route).lean();
    if (!route) throw createHttpError(404, "Route not found.");
    if (route.company.toString() !== companyId) {
      throw createHttpError(403, "Route does not belong to your company.");
    }
    if (!route.isActive) {
      throw createHttpError(400, "Cannot assign an inactive route.");
    }
    schedule.route = route._id;
    schedule.boardingPoints = [{ location: route.origin }];
    schedule.droppingPoints = [{ location: route.destination }];
  }

  if (input.recurrenceType !== undefined) {
    schedule.recurrenceType = input.recurrenceType;
    if (input.recurrenceType === "daily") {
      schedule.daysOfWeek = [0, 1, 2, 3, 4, 5, 6];
    }
  }

  if (input.daysOfWeek !== undefined && schedule.recurrenceType === "weekly") {
    const uniqueDays = [...new Set(input.daysOfWeek)].sort((a, b) => a - b);
    if (uniqueDays.length === 0) {
      throw createHttpError(
        400,
        "At least one operating day is required for weekly schedules.",
      );
    }
    schedule.daysOfWeek = uniqueDays;
  }

  if (input.departureTimeStr !== undefined) {
    schedule.departureTimeStr = input.departureTimeStr.trim();
  }
  if (input.durationMinutes !== undefined) {
    schedule.durationMinutes = input.durationMinutes;
  }
  if (input.baseFare !== undefined) {
    schedule.baseFare = input.baseFare;
  }
  if (input.validFrom !== undefined) {
    schedule.validFrom = input.validFrom.trim();
  }
  if (input.validUntil !== undefined) {
    if (input.validUntil.trim()) {
      schedule.validUntil = input.validUntil.trim();
    } else {
      schedule.set("validUntil", undefined);
    }
  }
  if (input.isActive !== undefined) {
    schedule.isActive = input.isActive;
  }

  await schedule.save();
  return schedule;
}
