import type { RequestHandler } from "express";
import {
  BOOKING_FOR_OPTIONS,
  BOOKING_STATUSES,
  type BookingForOption,
  type BookingStatus,
} from "../models/booking.model.js";
import * as bookingService from "../services/booking.service.js";

const MY_CATEGORIES = ["upcoming", "completed", "cancelled", "pending"] as const;

/** Authenticated user: reserve seats on a trip and create a pending booking. */
export const createReservationController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (typeof body.tripId !== "string" || !body.tripId.trim()) {
      res.status(400).json({ success: false, message: "tripId is required." });
      return;
    }

    if (
      !Array.isArray(body.seatCodes) ||
      body.seatCodes.length === 0 ||
      !body.seatCodes.every((c) => typeof c === "string" && c.trim().length > 0)
    ) {
      res.status(400).json({
        success: false,
        message: "seatCodes must be a non-empty array of seat code strings.",
      });
      return;
    }

    const bookingFor = body.bookingFor ?? "myself";
    if (
      typeof bookingFor !== "string" ||
      !BOOKING_FOR_OPTIONS.includes(bookingFor as BookingForOption)
    ) {
      res.status(400).json({
        success: false,
        message: `Invalid bookingFor. Allowed: ${BOOKING_FOR_OPTIONS.join(", ")}.`,
      });
      return;
    }

    const input: bookingService.CreateReservationInput = {
      tripId: body.tripId.trim(),
      seatCodes: body.seatCodes as string[],
      bookingFor: bookingFor as BookingForOption,
    };

    if (body.passengerName !== undefined) {
      if (typeof body.passengerName !== "string") {
        res.status(400).json({ success: false, message: "passengerName must be a string." });
        return;
      }
      input.passengerName = body.passengerName;
    }

    if (body.passengerPhone !== undefined) {
      if (typeof body.passengerPhone !== "string") {
        res.status(400).json({ success: false, message: "passengerPhone must be a string." });
        return;
      }
      input.passengerPhone = body.passengerPhone;
    }

    if (body.boardingPoint !== undefined) {
      if (typeof body.boardingPoint !== "string" || !body.boardingPoint.trim()) {
        res.status(400).json({ success: false, message: "boardingPoint must be a valid ID string." });
        return;
      }
      input.boardingPoint = body.boardingPoint.trim();
    }

    if (body.droppingPoint !== undefined) {
      if (typeof body.droppingPoint !== "string" || !body.droppingPoint.trim()) {
        res.status(400).json({ success: false, message: "droppingPoint must be a valid ID string." });
        return;
      }
      input.droppingPoint = body.droppingPoint.trim();
    }

    const booking = await bookingService.createReservation(req.user!, input);
    res.status(201).json({ success: true, data: booking });
  } catch (error) {
    next(error);
  }
};

/** Authenticated user: list own bookings by category. */
export const getMyBookingsController: RequestHandler = async (req, res, next) => {
  try {
    const { category } = req.query;
    let parsedCategory: (typeof MY_CATEGORIES)[number] | undefined;

    if (typeof category === "string" && category.trim()) {
      if (!MY_CATEGORIES.includes(category as (typeof MY_CATEGORIES)[number])) {
        res.status(400).json({
          success: false,
          message: `Invalid category. Allowed: ${MY_CATEGORIES.join(", ")}.`,
        });
        return;
      }
      parsedCategory = category as (typeof MY_CATEGORIES)[number];
    }

    const bookings = await bookingService.getMyBookings(req.user!, parsedCategory);
    res.status(200).json({ success: true, data: bookings });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: list company bookings (or all bookings for admin). */
export const listCompanyBookingsController: RequestHandler = async (req, res, next) => {
  try {
    const { status } = req.query;
    let statusFilter: BookingStatus | undefined;

    if (typeof status === "string" && status.trim()) {
      if (!BOOKING_STATUSES.includes(status as BookingStatus)) {
        res.status(400).json({
          success: false,
          message: `Invalid status. Allowed: ${BOOKING_STATUSES.join(", ")}.`,
        });
        return;
      }
      statusFilter = status as BookingStatus;
    }

    const bookings = await bookingService.listCompanyBookings(req.user!, statusFilter);
    res.status(200).json({ success: true, data: bookings });
  } catch (error) {
    next(error);
  }
};

/** Get booking details (owner, company operator, or admin). */
export const getBookingByIdController: RequestHandler = async (req, res, next) => {
  try {
    const booking = await bookingService.getBookingById(req.user!, req.params.id as string);
    res.status(200).json({ success: true, data: booking });
  } catch (error) {
    next(error);
  }
};

/** Get confirmed digital ticket with QR payload. */
export const getBookingTicketController: RequestHandler = async (req, res, next) => {
  try {
    const ticket = await bookingService.getBookingTicket(req.user!, req.params.id as string);
    res.status(200).json({ success: true, data: ticket });
  } catch (error) {
    next(error);
  }
};

/** Preview cancellation charge and simulated refund amount. */
export const getCancellationPreviewController: RequestHandler = async (req, res, next) => {
  try {
    const preview = await bookingService.getCancellationPreview(
      req.user!,
      req.params.id as string,
    );
    res.status(200).json({ success: true, data: preview });
  } catch (error) {
    next(error);
  }
};

/** Cancel a booking, release seats, and credit simulated refund to demoBalance. */
export const cancelBookingController: RequestHandler = async (req, res, next) => {
  try {
    const { reason } = (req.body || {}) as { reason?: unknown };
    if (reason !== undefined && typeof reason !== "string") {
      res.status(400).json({ success: false, message: "reason must be a string." });
      return;
    }

    const result = await bookingService.cancelBooking(
      req.user!,
      req.params.id as string,
      reason,
    );
    res.status(200).json({
      success: true,
      message: result.refund
        ? `Ticket cancelled successfully! ৳${result.refund.refundAmount} has been credited to your demo account balance.`
        : "Booking cancelled successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
