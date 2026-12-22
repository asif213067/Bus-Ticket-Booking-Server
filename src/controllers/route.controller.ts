import type { RequestHandler } from "express";
import * as routeService from "../services/route.service.js";

function isNonEmptyString(value: unknown, min = 1, max = 150): value is string {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

function parseStops(
  rawStops: unknown,
): { stops?: routeService.RouteStopInput[]; error?: string } {
  if (!Array.isArray(rawStops)) {
    return { error: "stops must be an array." };
  }

  const parsed: routeService.RouteStopInput[] = [];

  for (const item of rawStops) {
    if (!item || typeof item !== "object") {
      return { error: "Each stop must be an object." };
    }
    const s = item as Record<string, unknown>;

    if (typeof s.location !== "string" || !s.location.trim()) {
      return { error: "Each stop must include a valid location ID." };
    }
    if (typeof s.order !== "number" || !Number.isInteger(s.order) || s.order < 1) {
      return { error: "Each stop order must be a positive integer." };
    }

    const stop: routeService.RouteStopInput = {
      location: s.location.trim(),
      order: s.order,
    };

    if (s.distanceFromOriginKm !== undefined) {
      if (typeof s.distanceFromOriginKm !== "number" || s.distanceFromOriginKm < 0) {
        return { error: "distanceFromOriginKm must be a non-negative number." };
      }
      stop.distanceFromOriginKm = s.distanceFromOriginKm;
    }

    if (s.estimatedMinutesFromOrigin !== undefined) {
      if (
        typeof s.estimatedMinutesFromOrigin !== "number" ||
        s.estimatedMinutesFromOrigin < 0
      ) {
        return { error: "estimatedMinutesFromOrigin must be a non-negative number." };
      }
      stop.estimatedMinutesFromOrigin = s.estimatedMinutesFromOrigin;
    }

    if (s.isBoardingAllowed !== undefined) {
      if (typeof s.isBoardingAllowed !== "boolean") {
        return { error: "isBoardingAllowed must be a boolean." };
      }
      stop.isBoardingAllowed = s.isBoardingAllowed;
    }

    if (s.isDroppingAllowed !== undefined) {
      if (typeof s.isDroppingAllowed !== "boolean") {
        return { error: "isDroppingAllowed must be a boolean." };
      }
      stop.isDroppingAllowed = s.isDroppingAllowed;
    }

    parsed.push(stop);
  }

  return { stops: parsed };
}

/** Public: search active routes by origin, destination, company, or stop. */
export const searchRoutesController: RequestHandler = async (req, res, next) => {
  try {
    const { origin, destination, company, stop } = req.query;
    const query: routeService.SearchRoutesQuery = {};

    if (typeof origin === "string" && origin.trim()) query.origin = origin.trim();
    if (typeof destination === "string" && destination.trim()) {
      query.destination = destination.trim();
    }
    if (typeof company === "string" && company.trim()) query.company = company.trim();
    if (typeof stop === "string" && stop.trim()) query.stop = stop.trim();

    const routes = await routeService.searchRoutes(query);
    res.status(200).json({ success: true, data: routes });
  } catch (error) {
    next(error);
  }
};

/** Public: get route details by ID. */
export const getRouteByIdController: RequestHandler = async (req, res, next) => {
  try {
    const route = await routeService.getRouteById(req.params.id as string);
    res.status(200).json({ success: true, data: route });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: create a new route. */
export const createRouteController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (!isNonEmptyString(body.name, 2, 150)) {
      res.status(400).json({ success: false, message: "Route name is required (2-150 characters)." });
      return;
    }
    if (typeof body.origin !== "string" || !body.origin.trim()) {
      res.status(400).json({ success: false, message: "Origin location ID is required." });
      return;
    }
    if (typeof body.destination !== "string" || !body.destination.trim()) {
      res.status(400).json({ success: false, message: "Destination location ID is required." });
      return;
    }

    const input: routeService.CreateRouteInput = {
      name: body.name,
      origin: body.origin.trim(),
      destination: body.destination.trim(),
    };

    if (body.company !== undefined) {
      if (typeof body.company !== "string" || !body.company.trim()) {
        res.status(400).json({ success: false, message: "company must be a valid ID string." });
        return;
      }
      input.company = body.company.trim();
    }

    if (body.stops !== undefined) {
      const { stops, error } = parseStops(body.stops);
      if (error) {
        res.status(400).json({ success: false, message: error });
        return;
      }
      if (stops !== undefined) {
        input.stops = stops;
      }
    }

    if (body.distanceKm !== undefined) {
      if (typeof body.distanceKm !== "number" || body.distanceKm < 0) {
        res.status(400).json({ success: false, message: "distanceKm must be a non-negative number." });
        return;
      }
      input.distanceKm = body.distanceKm;
    }

    if (body.estimatedDurationMinutes !== undefined) {
      if (
        typeof body.estimatedDurationMinutes !== "number" ||
        body.estimatedDurationMinutes < 1
      ) {
        res.status(400).json({
          success: false,
          message: "estimatedDurationMinutes must be at least 1.",
        });
        return;
      }
      input.estimatedDurationMinutes = body.estimatedDurationMinutes;
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        res.status(400).json({ success: false, message: "isActive must be a boolean." });
        return;
      }
      input.isActive = body.isActive;
    }

    const route = await routeService.createRoute(req.user!, input);
    res.status(201).json({ success: true, data: route });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: update a route. */
export const updateRouteController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const updates: routeService.UpdateRouteInput = {};

    if (body.name !== undefined) {
      if (!isNonEmptyString(body.name, 2, 150)) {
        res.status(400).json({ success: false, message: "Route name must be 2-150 characters." });
        return;
      }
      updates.name = body.name;
    }

    if (body.origin !== undefined) {
      if (typeof body.origin !== "string" || !body.origin.trim()) {
        res.status(400).json({ success: false, message: "origin must be a valid ID string." });
        return;
      }
      updates.origin = body.origin.trim();
    }

    if (body.destination !== undefined) {
      if (typeof body.destination !== "string" || !body.destination.trim()) {
        res.status(400).json({ success: false, message: "destination must be a valid ID string." });
        return;
      }
      updates.destination = body.destination.trim();
    }

    if (body.stops !== undefined) {
      const { stops, error } = parseStops(body.stops);
      if (error) {
        res.status(400).json({ success: false, message: error });
        return;
      }
      if (stops !== undefined) {
        updates.stops = stops;
      }
    }

    if (body.distanceKm !== undefined) {
      if (typeof body.distanceKm !== "number" || body.distanceKm < 0) {
        res.status(400).json({ success: false, message: "distanceKm must be a non-negative number." });
        return;
      }
      updates.distanceKm = body.distanceKm;
    }

    if (body.estimatedDurationMinutes !== undefined) {
      if (
        typeof body.estimatedDurationMinutes !== "number" ||
        body.estimatedDurationMinutes < 1
      ) {
        res.status(400).json({
          success: false,
          message: "estimatedDurationMinutes must be at least 1.",
        });
        return;
      }
      updates.estimatedDurationMinutes = body.estimatedDurationMinutes;
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        res.status(400).json({ success: false, message: "isActive must be a boolean." });
        return;
      }
      updates.isActive = body.isActive;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, message: "No valid fields provided for update." });
      return;
    }

    const route = await routeService.updateRoute(
      req.user!,
      req.params.id as string,
      updates,
    );
    res.status(200).json({ success: true, data: route });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: delete a route. */
export const deleteRouteController: RequestHandler = async (req, res, next) => {
  try {
    await routeService.deleteRoute(req.user!, req.params.id as string);
    res.status(200).json({ success: true, message: "Route deleted successfully." });
  } catch (error) {
    next(error);
  }
};
