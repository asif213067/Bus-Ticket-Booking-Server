import type { RequestHandler } from "express";
import { LOCATION_TYPES, type LocationType } from "../models/location.model.js";
import * as locationService from "../services/location.service.js";

function isNonEmptyString(value: unknown, min = 1, max = 250): value is string {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

/** Public: list active locations (supports city, type, and search filters). */
export const listLocationsController: RequestHandler = async (req, res, next) => {
  try {
    const { city, type, search } = req.query;
    const query: locationService.ListLocationsQuery = {};

    if (typeof city === "string" && city.trim()) query.city = city.trim();
    if (typeof search === "string" && search.trim()) query.search = search.trim();
    if (typeof type === "string" && type.trim()) {
      if (!LOCATION_TYPES.includes(type as LocationType)) {
        res.status(400).json({
          success: false,
          message: `Invalid location type. Allowed: ${LOCATION_TYPES.join(", ")}.`,
        });
        return;
      }
      query.type = type as LocationType;
    }

    const locations = await locationService.listLocations(query);
    res.status(200).json({ success: true, data: locations });
  } catch (error) {
    next(error);
  }
};

/** Public: get location details by ID. */
export const getLocationByIdController: RequestHandler = async (req, res, next) => {
  try {
    const location = await locationService.getLocationById(req.params.id as string);
    res.status(200).json({ success: true, data: location });
  } catch (error) {
    next(error);
  }
};

/** Admin: create a new location. */
export const createLocationController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (!isNonEmptyString(body.name, 2, 120)) {
      res.status(400).json({ success: false, message: "Location name is required (2-120 characters)." });
      return;
    }
    if (!isNonEmptyString(body.city, 2, 80)) {
      res.status(400).json({ success: false, message: "City is required (2-80 characters)." });
      return;
    }

    const input: locationService.CreateLocationInput = {
      name: body.name,
      city: body.city,
    };

    if (body.type !== undefined) {
      if (typeof body.type !== "string" || !LOCATION_TYPES.includes(body.type as LocationType)) {
        res.status(400).json({
          success: false,
          message: `Invalid type. Allowed: ${LOCATION_TYPES.join(", ")}.`,
        });
        return;
      }
      input.type = body.type as LocationType;
    }

    if (body.district !== undefined) {
      if (!isNonEmptyString(body.district, 1, 80)) {
        res.status(400).json({ success: false, message: "District must be 1-80 characters." });
        return;
      }
      input.district = body.district;
    }

    if (body.address !== undefined) {
      if (!isNonEmptyString(body.address, 1, 250)) {
        res.status(400).json({ success: false, message: "Address must be 1-250 characters." });
        return;
      }
      input.address = body.address;
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        res.status(400).json({ success: false, message: "isActive must be a boolean." });
        return;
      }
      input.isActive = body.isActive;
    }

    const location = await locationService.createLocation(req.user!.id, input);
    res.status(201).json({ success: true, data: location });
  } catch (error) {
    next(error);
  }
};

/** Admin: update an existing location. */
export const updateLocationController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const updates: locationService.UpdateLocationInput = {};

    if (body.name !== undefined) {
      if (!isNonEmptyString(body.name, 2, 120)) {
        res.status(400).json({ success: false, message: "Location name must be 2-120 characters." });
        return;
      }
      updates.name = body.name;
    }

    if (body.city !== undefined) {
      if (!isNonEmptyString(body.city, 2, 80)) {
        res.status(400).json({ success: false, message: "City must be 2-80 characters." });
        return;
      }
      updates.city = body.city;
    }

    if (body.type !== undefined) {
      if (typeof body.type !== "string" || !LOCATION_TYPES.includes(body.type as LocationType)) {
        res.status(400).json({
          success: false,
          message: `Invalid type. Allowed: ${LOCATION_TYPES.join(", ")}.`,
        });
        return;
      }
      updates.type = body.type as LocationType;
    }

    if (body.district !== undefined) {
      if (!isNonEmptyString(body.district, 1, 80)) {
        res.status(400).json({ success: false, message: "District must be 1-80 characters." });
        return;
      }
      updates.district = body.district;
    }

    if (body.address !== undefined) {
      if (!isNonEmptyString(body.address, 1, 250)) {
        res.status(400).json({ success: false, message: "Address must be 1-250 characters." });
        return;
      }
      updates.address = body.address;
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

    const location = await locationService.updateLocation(req.params.id as string, updates);
    res.status(200).json({ success: true, data: location });
  } catch (error) {
    next(error);
  }
};

/** Admin: delete an unused location. */
export const deleteLocationController: RequestHandler = async (req, res, next) => {
  try {
    await locationService.deleteLocation(req.params.id as string);
    res.status(200).json({ success: true, message: "Location deleted successfully." });
  } catch (error) {
    next(error);
  }
};
