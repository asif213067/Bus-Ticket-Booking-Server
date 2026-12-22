import crypto from "node:crypto";
import mongoose from "mongoose";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import {
  Booking,
  type BookingForOption,
  type BookingStatus,
  type IBookingSeatSnapshot,
} from "../models/booking.model.js";
import { Company } from "../models/company.model.js";
import { Payment } from "../models/payment.model.js";
import { Refund } from "../models/refund.model.js";
import { Trip } from "../models/trip.model.js";
import { User } from "../models/user.model.js";
import { createHttpError } from "../utils/httpError.js";

const SERVICE_CHARGE_RATE = 0.02; // 2% platform service charge

export interface CreateReservationInput {
  tripId: string;
  seatCodes: string[];
  bookingFor: BookingForOption;
  passengerName?: string;
  passengerPhone?: string;
  boardingPoint?: string;
  droppingPoint?: string;
}

function generateReference(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${datePart}-${randPart}`;
}

/** Release expired pending reservations and return their seats to available inventory. */
export async function releaseExpiredReservations(tripId?: string): Promise<void> {
  const now = new Date();
  const filter: Record<string, unknown> = {
    bookingStatus: "pending",
    reservationExpiresAt: { $lte: now },
  };
  if (tripId) {
    filter.trip = tripId;
  }

  const expiredBookings = await Booking.find(filter)
    .select("_id trip")
    .lean();

  if (expiredBookings.length === 0) return;

  const expiredIds = expiredBookings.map((b) => b._id);
  await Booking.updateMany(
    { _id: { $in: expiredIds }, bookingStatus: "pending" },
    { $set: { bookingStatus: "expired" } },
  );

  const affectedTripIds = [
    ...new Set(expiredBookings.map((b) => b.trip.toString())),
  ];

  for (const tId of affectedTripIds) {
    const trip = await Trip.findById(tId);
    if (!trip) continue;

    let changed = false;
    for (const seat of trip.seatInventory) {
      if (
        seat.status === "reserved" &&
        ((seat.reservedUntil && seat.reservedUntil <= now) ||
          (seat.bookingId &&
            expiredIds.some((id) => id.toString() === seat.bookingId?.toString())))
      ) {
        seat.status = "available";
        delete seat.reservedUntil;
        delete seat.bookingId;
        changed = true;
      }
    }

    if (changed) {
      trip.availableSeats = trip.seatInventory.filter(
        (s) => s.status === "available",
      ).length;
      await trip.save();
    }
  }
}

/** Compute reservation payment deadline using company policy, with a 15-min floor for last-minute bookings. */
function computeReservationDeadline(
  departureTime: Date,
  deadlineHours: number,
): Date {
  const now = Date.now();
  const policyDeadline =
    departureTime.getTime() - deadlineHours * 60 * 60 * 1000;
  const minCheckoutHold = now + 15 * 60 * 1000;

  // Never exceed departure time; give at least 15 mins before departure if very close
  const candidate = Math.max(policyDeadline, minCheckoutHold);
  return new Date(Math.min(candidate, departureTime.getTime()));
}

/** Compute cancellation charge & refund amount based on hours remaining before departure. */
export function calculateCancellationPolicy(
  totalAmount: number,
  departureTime: Date,
  now = new Date(),
): { cancellationCharge: number; refundAmount: number; refundPercentage: number } {
  const hoursRemaining =
    (departureTime.getTime() - now.getTime()) / (1000 * 60 * 60);

  let refundPercentage = 0;
  if (hoursRemaining >= 24) {
    refundPercentage = 90;
  } else if (hoursRemaining >= 12) {
    refundPercentage = 75;
  } else if (hoursRemaining >= 2) {
    refundPercentage = 50;
  } else {
    refundPercentage = 0;
  }

  const refundAmount = Math.round((totalAmount * refundPercentage) / 100);
  const cancellationCharge = totalAmount - refundAmount;

  return { cancellationCharge, refundAmount, refundPercentage };
}

export async function createReservation(
  actor: AuthenticatedUser,
  input: CreateReservationInput,
) {
  if (!mongoose.isValidObjectId(input.tripId)) {
    throw createHttpError(400, "Invalid trip ID.");
  }

  const uniqueSeats = [...new Set(input.seatCodes.map((c) => c.trim()))];
  if (uniqueSeats.length === 0) {
    throw createHttpError(400, "At least one seat must be selected.");
  }

  // Release any expired holds on this trip before checking availability
  await releaseExpiredReservations(input.tripId);

  const trip = await Trip.findById(input.tripId).lean();
  if (!trip) {
    throw createHttpError(404, "Trip not found.");
  }
  if (trip.status !== "scheduled" && trip.status !== "boarding") {
    throw createHttpError(
      400,
      `Bookings are not allowed when trip status is "${trip.status}".`,
    );
  }
  if (new Date(trip.departureTime) <= new Date()) {
    throw createHttpError(400, "Cannot book seats for a trip that has already departed.");
  }

  const company = await Company.findById(trip.company)
    .select("reservationPaymentDeadlineHours status")
    .lean();
  if (!company) {
    throw createHttpError(404, "Bus company not found.");
  }

  // Resolve passenger snapshot ("myself" vs "someone_else")
  const passengerName =
    input.bookingFor === "myself"
      ? (input.passengerName?.trim() || actor.name)
      : input.passengerName?.trim();
  const passengerPhone =
    input.bookingFor === "myself"
      ? (input.passengerPhone?.trim() || actor.phone)
      : input.passengerPhone?.trim();

  if (!passengerName || passengerName.length < 2) {
    throw createHttpError(400, "Traveller name is required (at least 2 characters).");
  }
  if (!passengerPhone || passengerPhone.length < 6) {
    throw createHttpError(
      400,
      "Traveller phone number is required (update your profile or provide a phone number).",
    );
  }

  const seatMap = new Map(trip.seatInventory.map((s) => [s.code, s]));
  const seatSnapshots: IBookingSeatSnapshot[] = [];
  let subtotalFare = 0;

  for (const code of uniqueSeats) {
    const seat = seatMap.get(code);
    if (!seat) {
      throw createHttpError(404, `Seat "${code}" does not exist on this trip.`);
    }
    if (seat.status !== "available") {
      throw createHttpError(
        409,
        `Seat "${code}" is no longer available (current status: ${seat.status}).`,
      );
    }
    seatSnapshots.push({
      code: seat.code,
      deck: seat.deck,
      type: seat.type,
      fare: seat.fare,
    });
    subtotalFare += seat.fare;
  }

  // Validate boarding/dropping points if provided, else use trip defaults
  const boardingPoint =
    input.boardingPoint || trip.boardingPoints[0]?.location.toString();
  const droppingPoint =
    input.droppingPoint || trip.droppingPoints[0]?.location.toString();

  if (boardingPoint && !mongoose.isValidObjectId(boardingPoint)) {
    throw createHttpError(400, "Invalid boardingPoint location ID.");
  }
  if (droppingPoint && !mongoose.isValidObjectId(droppingPoint)) {
    throw createHttpError(400, "Invalid droppingPoint location ID.");
  }

  const serviceCharge = Math.round(subtotalFare * SERVICE_CHARGE_RATE);
  const totalAmount = subtotalFare + serviceCharge;
  const reservationExpiresAt = computeReservationDeadline(
    new Date(trip.departureTime),
    company.reservationPaymentDeadlineHours ?? 48,
  );

  const bookingId = new mongoose.Types.ObjectId();

  // Atomically reserve all requested seats only if every one of them is still "available"
  const updatedTrip = await Trip.findOneAndUpdate(
    {
      _id: trip._id,
      status: { $in: ["scheduled", "boarding"] },
      $and: uniqueSeats.map((code) => ({
        seatInventory: { $elemMatch: { code, status: "available" } },
      })),
    },
    {
      $set: {
        "seatInventory.$[seat].status": "reserved",
        "seatInventory.$[seat].reservedUntil": reservationExpiresAt,
        "seatInventory.$[seat].bookingId": bookingId,
      },
      $inc: {
        availableSeats: -uniqueSeats.length,
      },
    },
    {
      arrayFilters: [{ "seat.code": { $in: uniqueSeats } }],
      returnDocument: "after",
    },
  );

  if (!updatedTrip) {
    throw createHttpError(
      409,
      "One or more selected seats were just reserved or booked by another user. Please select other seats.",
    );
  }

  try {
    const booking = await Booking.create({
      _id: bookingId,
      bookingReference: generateReference("PTK"),
      bookedBy: actor.id,
      company: trip.company,
      trip: trip._id,
      bookingChannel: "online",
      bookingFor: input.bookingFor,
      passenger: {
        name: passengerName,
        phone: passengerPhone,
      },
      ...(boardingPoint ? { boardingPoint } : {}),
      ...(droppingPoint ? { droppingPoint } : {}),
      seats: seatSnapshots,
      subtotalFare,
      serviceCharge,
      totalAmount,
      bookingStatus: "pending",
      paymentStatus: "pending",
      reservationExpiresAt,
    });

    return booking;
  } catch (error) {
    // Rollback seat reservation if booking document creation fails
    await Trip.updateOne(
      { _id: trip._id },
      {
        $set: { "seatInventory.$[seat].status": "available" },
        $unset: {
          "seatInventory.$[seat].reservedUntil": "",
          "seatInventory.$[seat].bookingId": "",
        },
        $inc: { availableSeats: uniqueSeats.length },
      },
      { arrayFilters: [{ "seat.bookingId": bookingId }] },
    );
    throw error;
  }
}

async function authorizeBookingRead(actor: AuthenticatedUser, bookingId: string) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createHttpError(400, "Invalid booking ID.");
  }

  const booking = await Booking.findById(bookingId)
    .populate("company", "name slug logo phone email")
    .populate({
      path: "trip",
      select: "departureTime arrivalTime journeyDate busCategory status route bus",
      populate: [
        { path: "bus", select: "name busNumber category" },
        {
          path: "route",
          select: "name origin destination",
          populate: [
            { path: "origin", select: "name city" },
            { path: "destination", select: "name city" },
          ],
        },
      ],
    })
    .populate("boardingPoint", "name city address")
    .populate("droppingPoint", "name city address")
    .select("-__v")
    .lean();

  if (!booking) {
    throw createHttpError(404, "Booking not found.");
  }

  if (actor.role === "admin") {
    return booking;
  }

  const isOwner = booking.bookedBy.toString() === actor.id;
  if (isOwner) {
    return booking;
  }

  if (actor.role === "operator" && actor.companyId) {
    const companyId =
      typeof booking.company === "object" && "_id" in booking.company
        ? booking.company._id.toString()
        : String(booking.company);
    if (companyId === actor.companyId) {
      return booking;
    }
  }

  throw createHttpError(403, "Forbidden. You do not have access to this booking.");
}

export async function getBookingById(actor: AuthenticatedUser, bookingId: string) {
  await releaseExpiredReservations();
  return authorizeBookingRead(actor, bookingId);
}

export async function getBookingTicket(actor: AuthenticatedUser, bookingId: string) {
  const booking = await authorizeBookingRead(actor, bookingId);
  if (booking.bookingStatus !== "confirmed" && booking.bookingStatus !== "completed") {
    throw createHttpError(
      400,
      `Digital ticket is only available for confirmed bookings (current status: ${booking.bookingStatus}).`,
    );
  }
  return booking;
}

export async function getMyBookings(
  actor: AuthenticatedUser,
  category?: "upcoming" | "completed" | "cancelled" | "pending",
) {
  await releaseExpiredReservations();

  const filter: Record<string, unknown> = { bookedBy: actor.id };

  if (category === "upcoming") {
    filter.bookingStatus = "confirmed";
  } else if (category === "completed") {
    filter.bookingStatus = "completed";
  } else if (category === "cancelled") {
    filter.bookingStatus = { $in: ["cancelled", "expired"] };
  } else if (category === "pending") {
    filter.bookingStatus = "pending";
  }

  return Booking.find(filter)
    .populate("company", "name slug logo")
    .populate({
      path: "trip",
      select: "departureTime arrivalTime journeyDate busCategory status route",
      populate: {
        path: "route",
        select: "name origin destination",
        populate: [
          { path: "origin", select: "name city" },
          { path: "destination", select: "name city" },
        ],
      },
    })
    .select("-__v")
    .sort({ createdAt: -1 })
    .lean();
}

export async function listCompanyBookings(
  actor: AuthenticatedUser,
  status?: BookingStatus,
) {
  await releaseExpiredReservations();

  if (actor.role === "operator" && !actor.companyId) {
    throw createHttpError(404, "Operator company profile not found.");
  }

  const filter: Record<string, unknown> = {};
  if (actor.role === "operator") {
    filter.company = actor.companyId;
  }
  if (status) {
    filter.bookingStatus = status;
  }

  return Booking.find(filter)
    .populate("bookedBy", "name email phone")
    .populate("trip", "departureTime journeyDate busCategory status")
    .select("-__v")
    .sort({ createdAt: -1 })
    .lean();
}

export async function getCancellationPreview(
  actor: AuthenticatedUser,
  bookingId: string,
) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createHttpError(400, "Invalid booking ID.");
  }

  const booking = await Booking.findById(bookingId).lean();
  if (!booking) throw createHttpError(404, "Booking not found.");

  if (actor.role !== "admin" && booking.bookedBy.toString() !== actor.id) {
    throw createHttpError(403, "Forbidden. You can only cancel your own bookings.");
  }

  if (booking.bookingStatus !== "confirmed" && booking.bookingStatus !== "pending") {
    throw createHttpError(
      400,
      `Booking cannot be cancelled in "${booking.bookingStatus}" status.`,
    );
  }

  const trip = await Trip.findById(booking.trip).select("departureTime status").lean();
  if (!trip) throw createHttpError(404, "Associated trip not found.");

  if (new Date(trip.departureTime) <= new Date()) {
    throw createHttpError(400, "Cannot cancel a booking after trip departure.");
  }

  if (booking.bookingStatus === "pending") {
    return {
      bookingId: booking._id,
      bookingReference: booking.bookingReference,
      originalAmount: booking.totalAmount,
      cancellationCharge: 0,
      refundAmount: 0,
      refundPercentage: 0,
    };
  }

  const policy = calculateCancellationPolicy(
    booking.totalAmount,
    new Date(trip.departureTime),
  );

  return {
    bookingId: booking._id,
    bookingReference: booking.bookingReference,
    originalAmount: booking.totalAmount,
    ...policy,
  };
}

export async function cancelBooking(
  actor: AuthenticatedUser,
  bookingId: string,
  reason?: string,
) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createHttpError(400, "Invalid booking ID.");
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) throw createHttpError(404, "Booking not found.");

  if (actor.role !== "admin" && booking.bookedBy.toString() !== actor.id) {
    throw createHttpError(403, "Forbidden. You can only cancel your own bookings.");
  }

  if (booking.bookingStatus !== "confirmed" && booking.bookingStatus !== "pending") {
    throw createHttpError(
      400,
      `Booking cannot be cancelled in "${booking.bookingStatus}" status.`,
    );
  }

  const trip = await Trip.findById(booking.trip);
  if (!trip) throw createHttpError(404, "Associated trip not found.");

  if (new Date(trip.departureTime) <= new Date()) {
    throw createHttpError(400, "Cannot cancel a booking after trip departure.");
  }

  const wasConfirmed = booking.bookingStatus === "confirmed";
  const seatCodes = booking.seats.map((s) => s.code);

  // Release seats back to available inventory
  for (const seat of trip.seatInventory) {
    if (
      seatCodes.includes(seat.code) &&
      seat.bookingId?.toString() === booking._id.toString()
    ) {
      seat.status = "available";
      delete seat.reservedUntil;
      delete seat.bookingId;
    }
  }
  trip.availableSeats = trip.seatInventory.filter(
    (s) => s.status === "available",
  ).length;
  await trip.save();

  booking.bookingStatus = "cancelled";
  booking.cancelledAt = new Date();
  if (reason?.trim()) {
    booking.cancellationReason = reason.trim();
  }

  let refundRecord = null;
  let newDemoBalance: number | undefined;

  if (wasConfirmed) {
    const policy = calculateCancellationPolicy(
      booking.totalAmount,
      new Date(trip.departureTime),
    );

    const payment = await Payment.findOne({
      booking: booking._id,
      status: "successful",
    });

    if (payment) {
      if (policy.refundAmount >= booking.totalAmount) {
        booking.paymentStatus = "refunded";
        payment.status = "refunded";
      } else if (policy.refundAmount > 0) {
        booking.paymentStatus = "partially_refunded";
        payment.status = "partially_refunded";
      }
      await payment.save();

      refundRecord = await Refund.create({
        refundId: generateReference("REF"),
        booking: booking._id,
        payment: payment._id,
        user: booking.bookedBy,
        company: booking.company,
        originalAmount: booking.totalAmount,
        cancellationCharge: policy.cancellationCharge,
        refundAmount: policy.refundAmount,
        refundPercentage: policy.refundPercentage,
        status: "completed",
        creditedTo: "demo_balance",
        processedAt: new Date(),
      });

      if (policy.refundAmount > 0) {
        const updatedUser = await User.findByIdAndUpdate(
          booking.bookedBy,
          { $inc: { demoBalance: policy.refundAmount } },
          { returnDocument: "after" },
        )
          .select("demoBalance")
          .lean();
        newDemoBalance = updatedUser?.demoBalance;
      }
    }
  }

  await booking.save();

  return {
    booking,
    refund: refundRecord,
    ...(newDemoBalance !== undefined ? { demoBalance: newDemoBalance } : {}),
  };
}
