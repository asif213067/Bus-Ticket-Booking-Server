import type { RequestHandler } from "express";
import { BUS_CATEGORIES, type BusCategory } from "../models/bus.model.js";
import { TRIP_STATUSES, type TripStatus } from "../models/trip.model.js";
import {
  RECURRENCE_TYPES,
  type RecurrenceType,
} from "../models/tripSchedule.model.js";
import * as tripService from "../services/trip.service.js";

const SORT_OPTIONS = [
  "fare_asc",
  "fare_desc",
  "departure_asc",
  "departure_desc",
  "duration_asc",
] as const;

function parsePoints(
  raw: unknown,
  label: string,
): { points?: tripService.TripPointInput[]; error?: string } {
  if (!Array.isArray(raw)) {
    return { error: `${label} must be an array.` };
  }
  const parsed: tripService.TripPointInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return { error: `Each ${label} item must be an object.` };
    }
    const obj = item as Record<string, unknown>;
    if (typeof obj.location !== "string" || !obj.location.trim()) {
      return { error: `Each ${label} item must include a valid location ID.` };
    }
    const point: tripService.TripPointInput = { location: obj.location.trim() };
    if (obj.time !== undefined) {
      if (typeof obj.time !== "string" || !obj.time.trim()) {
        return { error: `Each ${label} time must be a valid ISO date string.` };
      }
      point.time = obj.time.trim();
    }
    parsed.push(point);
  }
  return { points: parsed };
}

/** Public: search available scheduled trips with filters & sorting. */
export const searchTripsController: RequestHandler = async (req, res, next) => {
  try {
    const {
      origin,
      destination,
      journeyDate,
      busCategory,
      company,
      minFare,
      maxFare,
      minSeats,
      sortBy,
    } = req.query;

    const query: tripService.SearchTripsQuery = {};

    if (typeof origin === "string" && origin.trim()) query.origin = origin.trim();
    if (typeof destination === "string" && destination.trim()) {
      query.destination = destination.trim();
    }
    if (typeof company === "string" && company.trim()) query.company = company.trim();

    if (typeof journeyDate === "string" && journeyDate.trim()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(journeyDate.trim())) {
        res.status(400).json({
          success: false,
          message: "journeyDate must be in YYYY-MM-DD format.",
        });
        return;
      }
      query.journeyDate = journeyDate.trim();
    }

    if (typeof busCategory === "string" && busCategory.trim()) {
      if (!BUS_CATEGORIES.includes(busCategory as BusCategory)) {
        res.status(400).json({
          success: false,
          message: `Invalid busCategory. Allowed: ${BUS_CATEGORIES.join(", ")}.`,
        });
        return;
      }
      query.busCategory = busCategory as BusCategory;
    }

    if (typeof minFare === "string" && minFare.trim()) {
      const val = Number(minFare);
      if (Number.isNaN(val) || val < 0) {
        res.status(400).json({ success: false, message: "minFare must be >= 0." });
        return;
      }
      query.minFare = val;
    }

    if (typeof maxFare === "string" && maxFare.trim()) {
      const val = Number(maxFare);
      if (Number.isNaN(val) || val < 0) {
        res.status(400).json({ success: false, message: "maxFare must be >= 0." });
        return;
      }
      query.maxFare = val;
    }

    if (typeof minSeats === "string" && minSeats.trim()) {
      const val = Number(minSeats);
      if (!Number.isInteger(val) || val < 1) {
        res.status(400).json({ success: false, message: "minSeats must be a positive integer." });
        return;
      }
      query.minSeats = val;
    }

    if (typeof sortBy === "string" && sortBy.trim()) {
      if (!SORT_OPTIONS.includes(sortBy as (typeof SORT_OPTIONS)[number])) {
        res.status(400).json({
          success: false,
          message: `Invalid sortBy. Allowed: ${SORT_OPTIONS.join(", ")}.`,
        });
        return;
      }
      query.sortBy = sortBy as (typeof SORT_OPTIONS)[number];
    }

    const trips = await tripService.searchTrips(query);
    res.status(200).json({ success: true, data: trips });
  } catch (error) {
    next(error);
  }
};

/** Public: get full trip details including bus layout and seat inventory. */
export const getTripByIdController: RequestHandler = async (req, res, next) => {
  try {
    const trip = await tripService.getTripById(req.params.id as string);
    res.status(200).json({ success: true, data: trip });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: list trips belonging to operator's company (or all for admin). */
export const listManagedTripsController: RequestHandler = async (req, res, next) => {
  try {
    const { company, journeyDate, status } = req.query;
    const query: tripService.AdminListTripsQuery = {};

    if (typeof company === "string" && company.trim()) query.company = company.trim();
    if (typeof journeyDate === "string" && journeyDate.trim()) {
      query.journeyDate = journeyDate.trim();
    }
    if (typeof status === "string" && status.trim()) {
      if (!TRIP_STATUSES.includes(status as TripStatus)) {
        res.status(400).json({
          success: false,
          message: `Invalid status. Allowed: ${TRIP_STATUSES.join(", ")}.`,
        });
        return;
      }
      query.status = status as TripStatus;
    }

    const trips = await tripService.listTripsForRole(req.user!, query);
    res.status(200).json({ success: true, data: trips });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: schedule a new trip and initialize its seat inventory. */
export const createTripController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (typeof body.bus !== "string" || !body.bus.trim()) {
      res.status(400).json({ success: false, message: "bus ID is required." });
      return;
    }
    if (typeof body.route !== "string" || !body.route.trim()) {
      res.status(400).json({ success: false, message: "route ID is required." });
      return;
    }
    if (typeof body.departureTime !== "string" || !body.departureTime.trim()) {
      res.status(400).json({ success: false, message: "departureTime is required." });
      return;
    }
    if (typeof body.arrivalTime !== "string" || !body.arrivalTime.trim()) {
      res.status(400).json({ success: false, message: "arrivalTime is required." });
      return;
    }
    if (typeof body.baseFare !== "number" || body.baseFare < 1) {
      res.status(400).json({ success: false, message: "baseFare must be a number >= 1." });
      return;
    }

    const input: tripService.CreateTripInput = {
      bus: body.bus.trim(),
      route: body.route.trim(),
      departureTime: body.departureTime.trim(),
      arrivalTime: body.arrivalTime.trim(),
      baseFare: body.baseFare,
    };

    if (body.company !== undefined) {
      if (typeof body.company !== "string" || !body.company.trim()) {
        res.status(400).json({ success: false, message: "company must be a valid ID string." });
        return;
      }
      input.company = body.company.trim();
    }

    if (body.journeyDate !== undefined) {
      if (typeof body.journeyDate !== "string" || !body.journeyDate.trim()) {
        res.status(400).json({ success: false, message: "journeyDate must be YYYY-MM-DD." });
        return;
      }
      input.journeyDate = body.journeyDate.trim();
    }

    if (body.boardingPoints !== undefined) {
      const { points, error } = parsePoints(body.boardingPoints, "boardingPoints");
      if (error) {
        res.status(400).json({ success: false, message: error });
        return;
      }
      if (points !== undefined) input.boardingPoints = points;
    }

    if (body.droppingPoints !== undefined) {
      const { points, error } = parsePoints(body.droppingPoints, "droppingPoints");
      if (error) {
        res.status(400).json({ success: false, message: error });
        return;
      }
      if (points !== undefined) input.droppingPoints = points;
    }

    const trip = await tripService.createTrip(req.user!, input);
    res.status(201).json({ success: true, data: trip });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: update trip operational status. */
export const updateTripStatusController: RequestHandler = async (req, res, next) => {
  try {
    const { status } = req.body as { status?: unknown };
    if (typeof status !== "string" || !TRIP_STATUSES.includes(status as TripStatus)) {
      res.status(400).json({
        success: false,
        message: `Invalid status. Allowed: ${TRIP_STATUSES.join(", ")}.`,
      });
      return;
    }

    const trip = await tripService.updateTripStatus(
      req.user!,
      req.params.id as string,
      status as TripStatus,
    );
    res.status(200).json({ success: true, data: trip });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: manually lock available seats on a trip. */
export const lockTripSeatsController: RequestHandler = async (req, res, next) => {
  try {
    const { seatCodes, reason } = req.body as { seatCodes?: unknown; reason?: unknown };
    if (
      !Array.isArray(seatCodes) ||
      seatCodes.length === 0 ||
      !seatCodes.every((c) => typeof c === "string" && c.trim().length > 0)
    ) {
      res.status(400).json({
        success: false,
        message: "seatCodes must be a non-empty array of seat code strings.",
      });
      return;
    }

    if (reason !== undefined && typeof reason !== "string") {
      res.status(400).json({ success: false, message: "reason must be a string." });
      return;
    }

    const result = await tripService.lockTripSeats(
      req.user!,
      req.params.id as string,
      seatCodes,
      reason,
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: manually unlock operator-locked seats on a trip. */
export const unlockTripSeatsController: RequestHandler = async (req, res, next) => {
  try {
    const { seatCodes } = req.body as { seatCodes?: unknown };
    if (
      !Array.isArray(seatCodes) ||
      seatCodes.length === 0 ||
      !seatCodes.every((c) => typeof c === "string" && c.trim().length > 0)
    ) {
      res.status(400).json({
        success: false,
        message: "seatCodes must be a non-empty array of seat code strings.",
      });
      return;
    }

    const result = await tripService.unlockTripSeats(
      req.user!,
      req.params.id as string,
      seatCodes,
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: create a recurring bus schedule (daily or selected weekdays). */
export const createTripScheduleController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (typeof body.bus !== "string" || !body.bus.trim()) {
      res.status(400).json({ success: false, message: "bus ID is required." });
      return;
    }
    if (typeof body.route !== "string" || !body.route.trim()) {
      res.status(400).json({ success: false, message: "route ID is required." });
      return;
    }
    if (
      typeof body.recurrenceType !== "string" ||
      !RECURRENCE_TYPES.includes(body.recurrenceType as RecurrenceType)
    ) {
      res.status(400).json({
        success: false,
        message: `recurrenceType must be one of: ${RECURRENCE_TYPES.join(", ")}.`,
      });
      return;
    }
    if (
      typeof body.departureTimeStr !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.departureTimeStr.trim())
    ) {
      res.status(400).json({
        success: false,
        message: "departureTimeStr must be in 24-hour HH:mm format.",
      });
      return;
    }
    if (
      typeof body.durationMinutes !== "number" ||
      body.durationMinutes < 15 ||
      body.durationMinutes > 2880
    ) {
      res.status(400).json({
        success: false,
        message: "durationMinutes must be between 15 and 2880.",
      });
      return;
    }
    if (typeof body.baseFare !== "number" || body.baseFare < 1) {
      res.status(400).json({
        success: false,
        message: "baseFare must be a positive number.",
      });
      return;
    }

    const input: tripService.CreateTripScheduleInput = {
      bus: body.bus.trim(),
      route: body.route.trim(),
      recurrenceType: body.recurrenceType as RecurrenceType,
      departureTimeStr: body.departureTimeStr.trim(),
      durationMinutes: body.durationMinutes,
      baseFare: body.baseFare,
    };

    if (typeof body.company === "string" && body.company.trim()) {
      input.company = body.company.trim();
    }
    if (Array.isArray(body.daysOfWeek)) {
      input.daysOfWeek = body.daysOfWeek.filter(
        (d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6,
      );
    }
    if (typeof body.validFrom === "string" && body.validFrom.trim()) {
      input.validFrom = body.validFrom.trim();
    }
    if (typeof body.validUntil === "string" && body.validUntil.trim()) {
      input.validUntil = body.validUntil.trim();
    }

    const schedule = await tripService.createTripSchedule(req.user!, input);
    res.status(201).json({ success: true, data: schedule });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: list recurring schedules. */
export const listTripSchedulesController: RequestHandler = async (req, res, next) => {
  try {
    const schedules = await tripService.listTripSchedulesForRole(req.user!);
    res.status(200).json({ success: true, data: schedules });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: toggle recurring schedule active state. */
export const updateTripScheduleStatusController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const { isActive } = req.body as { isActive?: unknown };
    if (typeof isActive !== "boolean") {
      res.status(400).json({ success: false, message: "isActive boolean is required." });
      return;
    }

    const schedule = await tripService.updateTripScheduleStatus(
      req.user!,
      req.params.id as string,
      isActive,
    );
    res.status(200).json({ success: true, data: schedule });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: update an existing recurring bus schedule. */
export const updateTripScheduleController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const body = req.body as Record<string, unknown>;
    const updates: Partial<tripService.CreateTripScheduleInput> & {
      isActive?: boolean;
    } = {};

    if (typeof body.bus === "string" && body.bus.trim()) {
      updates.bus = body.bus.trim();
    }
    if (typeof body.route === "string" && body.route.trim()) {
      updates.route = body.route.trim();
    }
    if (body.recurrenceType !== undefined) {
      if (
        typeof body.recurrenceType !== "string" ||
        !RECURRENCE_TYPES.includes(body.recurrenceType as RecurrenceType)
      ) {
        res.status(400).json({
          success: false,
          message: `recurrenceType must be one of: ${RECURRENCE_TYPES.join(", ")}.`,
        });
        return;
      }
      updates.recurrenceType = body.recurrenceType as RecurrenceType;
    }
    if (Array.isArray(body.daysOfWeek)) {
      updates.daysOfWeek = body.daysOfWeek.filter(
        (d): d is number =>
          typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6,
      );
    }
    if (body.departureTimeStr !== undefined) {
      if (
        typeof body.departureTimeStr !== "string" ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.departureTimeStr.trim())
      ) {
        res.status(400).json({
          success: false,
          message: "departureTimeStr must be in 24-hour HH:mm format.",
        });
        return;
      }
      updates.departureTimeStr = body.departureTimeStr.trim();
    }
    if (body.durationMinutes !== undefined) {
      if (
        typeof body.durationMinutes !== "number" ||
        body.durationMinutes < 15 ||
        body.durationMinutes > 2880
      ) {
        res.status(400).json({
          success: false,
          message: "durationMinutes must be between 15 and 2880.",
        });
        return;
      }
      updates.durationMinutes = body.durationMinutes;
    }
    if (body.baseFare !== undefined) {
      if (typeof body.baseFare !== "number" || body.baseFare < 1) {
        res.status(400).json({
          success: false,
          message: "baseFare must be a positive number.",
        });
        return;
      }
      updates.baseFare = body.baseFare;
    }
    if (typeof body.validFrom === "string" && body.validFrom.trim()) {
      updates.validFrom = body.validFrom.trim();
    }
    if (typeof body.validUntil === "string") {
      updates.validUntil = body.validUntil;
    }
    if (typeof body.isActive === "boolean") {
      updates.isActive = body.isActive;
    }

    const schedule = await tripService.updateTripSchedule(
      req.user!,
      req.params.id as string,
      updates,
    );
    res.status(200).json({ success: true, data: schedule });
  } catch (error) {
    next(error);
  }
};
