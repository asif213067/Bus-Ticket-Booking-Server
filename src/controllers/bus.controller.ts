import type { RequestHandler } from "express";
import {
  BUS_CATEGORIES,
  BUS_STATUSES,
  type BusCategory,
  type BusStatus,
} from "../models/bus.model.js";
import * as busService from "../services/bus.service.js";

function isNonEmptyString(value: unknown, min = 1, max = 120): value is string {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim().length > 0);
}

/** Operator/Admin: return default data-driven seat layout templates for the 3 bus categories. */
export const getBusTemplatesController: RequestHandler = (_req, res) => {
  res.status(200).json({
    success: true,
    data: busService.getDefaultSeatLayoutTemplates(),
  });
};

/** Operator/Admin: create a new bus with a validated seat layout. */
export const createBusController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (!isNonEmptyString(body.name, 2, 120)) {
      res.status(400).json({ success: false, message: "Bus name is required (2-120 characters)." });
      return;
    }

    if (!isNonEmptyString(body.busNumber, 2, 60)) {
      res.status(400).json({ success: false, message: "Bus number is required (2-60 characters)." });
      return;
    }

    if (
      typeof body.category !== "string" ||
      !BUS_CATEGORIES.includes(body.category as BusCategory)
    ) {
      res.status(400).json({
        success: false,
        message: `Invalid category. Allowed: ${BUS_CATEGORIES.join(", ")}.`,
      });
      return;
    }

    if (!body.seatLayout || typeof body.seatLayout !== "object") {
      res.status(400).json({ success: false, message: "seatLayout object is required." });
      return;
    }

    const input: busService.CreateBusInput = {
      name: body.name,
      busNumber: body.busNumber,
      category: body.category as BusCategory,
      seatLayout: body.seatLayout as busService.SeatLayoutInput,
    };

    if (body.company !== undefined) {
      if (typeof body.company !== "string" || !body.company.trim()) {
        res.status(400).json({ success: false, message: "company must be a valid ID string." });
        return;
      }
      input.company = body.company.trim();
    }

    if (body.amenities !== undefined) {
      if (!isStringArray(body.amenities)) {
        res.status(400).json({ success: false, message: "amenities must be an array of non-empty strings." });
        return;
      }
      input.amenities = body.amenities.map((a) => a.trim());
    }

    if (body.images !== undefined) {
      if (!isStringArray(body.images)) {
        res.status(400).json({ success: false, message: "images must be an array of non-empty URL strings." });
        return;
      }
      input.images = body.images.map((img) => img.trim());
    }

    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !BUS_STATUSES.includes(body.status as BusStatus)) {
        res.status(400).json({
          success: false,
          message: `Invalid status. Allowed: ${BUS_STATUSES.join(", ")}.`,
        });
        return;
      }
      input.status = body.status as BusStatus;
    }

    const bus = await busService.createBus(req.user!, input);
    res.status(201).json({ success: true, data: bus });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: list buses (scoped to operator's own company, or filterable by admin). */
export const listBusesController: RequestHandler = async (req, res, next) => {
  try {
    const { company, category, status } = req.query;
    const query: busService.ListBusesQuery = {};

    if (typeof company === "string" && company.trim()) query.company = company.trim();
    if (typeof category === "string" && category.trim()) {
      if (!BUS_CATEGORIES.includes(category as BusCategory)) {
        res.status(400).json({
          success: false,
          message: `Invalid category filter. Allowed: ${BUS_CATEGORIES.join(", ")}.`,
        });
        return;
      }
      query.category = category as BusCategory;
    }
    if (typeof status === "string" && status.trim()) {
      if (!BUS_STATUSES.includes(status as BusStatus)) {
        res.status(400).json({
          success: false,
          message: `Invalid status filter. Allowed: ${BUS_STATUSES.join(", ")}.`,
        });
        return;
      }
      query.status = status as BusStatus;
    }

    const buses = await busService.listBuses(req.user!, query);
    res.status(200).json({ success: true, data: buses });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: get bus details by ID. */
export const getBusByIdController: RequestHandler = async (req, res, next) => {
  try {
    const bus = await busService.getBusById(req.user!, req.params.id as string);
    res.status(200).json({ success: true, data: bus });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: update bus info and/or seat layout. */
export const updateBusController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const updates: busService.UpdateBusInput = {};

    if (body.name !== undefined) {
      if (!isNonEmptyString(body.name, 2, 120)) {
        res.status(400).json({ success: false, message: "Bus name must be 2-120 characters." });
        return;
      }
      updates.name = body.name;
    }

    if (body.busNumber !== undefined) {
      if (!isNonEmptyString(body.busNumber, 2, 60)) {
        res.status(400).json({ success: false, message: "Bus number must be 2-60 characters." });
        return;
      }
      updates.busNumber = body.busNumber;
    }

    if (body.category !== undefined) {
      if (typeof body.category !== "string" || !BUS_CATEGORIES.includes(body.category as BusCategory)) {
        res.status(400).json({
          success: false,
          message: `Invalid category. Allowed: ${BUS_CATEGORIES.join(", ")}.`,
        });
        return;
      }
      updates.category = body.category as BusCategory;
    }

    if (body.amenities !== undefined) {
      if (!isStringArray(body.amenities)) {
        res.status(400).json({ success: false, message: "amenities must be an array of non-empty strings." });
        return;
      }
      updates.amenities = body.amenities.map((a) => a.trim());
    }

    if (body.images !== undefined) {
      if (!isStringArray(body.images)) {
        res.status(400).json({ success: false, message: "images must be an array of non-empty URL strings." });
        return;
      }
      updates.images = body.images.map((img) => img.trim());
    }

    if (body.seatLayout !== undefined) {
      if (!body.seatLayout || typeof body.seatLayout !== "object") {
        res.status(400).json({ success: false, message: "seatLayout must be a valid object." });
        return;
      }
      updates.seatLayout = body.seatLayout as busService.SeatLayoutInput;
    }

    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !BUS_STATUSES.includes(body.status as BusStatus)) {
        res.status(400).json({
          success: false,
          message: `Invalid status. Allowed: ${BUS_STATUSES.join(", ")}.`,
        });
        return;
      }
      updates.status = body.status as BusStatus;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, message: "No valid fields provided for update." });
      return;
    }

    const bus = await busService.updateBus(req.user!, req.params.id as string, updates);
    res.status(200).json({ success: true, data: bus });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: assign or update a bus seat layout. */
export const updateBusLayoutController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const layout = (body.seatLayout ?? body) as busService.SeatLayoutInput;

    if (!layout || typeof layout !== "object") {
      res.status(400).json({ success: false, message: "Valid seatLayout payload is required." });
      return;
    }

    const bus = await busService.updateBusLayout(req.user!, req.params.id as string, layout);
    res.status(200).json({ success: true, data: bus });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: update bus operational status. */
export const updateBusStatusController: RequestHandler = async (req, res, next) => {
  try {
    const { status } = req.body as { status?: unknown };
    if (typeof status !== "string" || !BUS_STATUSES.includes(status as BusStatus)) {
      res.status(400).json({
        success: false,
        message: `Invalid status. Allowed: ${BUS_STATUSES.join(", ")}.`,
      });
      return;
    }

    const bus = await busService.updateBusStatus(
      req.user!,
      req.params.id as string,
      status as BusStatus,
    );
    res.status(200).json({ success: true, data: bus });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: delete a bus. */
export const deleteBusController: RequestHandler = async (req, res, next) => {
  try {
    await busService.deleteBus(req.user!, req.params.id as string);
    res.status(200).json({ success: true, message: "Bus deleted successfully." });
  } catch (error) {
    next(error);
  }
};
