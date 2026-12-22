import crypto from "node:crypto";
import mongoose from "mongoose";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import { Booking } from "../models/booking.model.js";
import { Payment, type PaymentMethod } from "../models/payment.model.js";
import { Refund } from "../models/refund.model.js";
import { Trip } from "../models/trip.model.js";
import { User } from "../models/user.model.js";
import { createHttpError } from "../utils/httpError.js";
import { releaseExpiredReservations } from "./booking.service.js";

export type SimulatedPaymentOutcome = "success" | "failed" | "pending";

export interface SimulatePaymentInput {
  bookingId: string;
  method: Exclude<PaymentMethod, "cash">;
  outcome?: SimulatedPaymentOutcome;
  failureReason?: string;
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;
}

export async function simulatePayment(
  actor: AuthenticatedUser,
  input: SimulatePaymentInput,
) {
  if (!mongoose.isValidObjectId(input.bookingId)) {
    throw createHttpError(400, "Invalid booking ID.");
  }

  await releaseExpiredReservations();

  const booking = await Booking.findById(input.bookingId);
  if (!booking) {
    throw createHttpError(404, "Booking not found.");
  }

  if (actor.role !== "admin" && booking.bookedBy.toString() !== actor.id) {
    throw createHttpError(
      403,
      "Forbidden. You can only pay for your own bookings.",
    );
  }

  if (booking.bookingStatus === "confirmed") {
    throw createHttpError(409, "This booking is already confirmed and paid.");
  }
  if (booking.bookingStatus !== "pending") {
    throw createHttpError(
      409,
      `Cannot process payment for booking in "${booking.bookingStatus}" status.`,
    );
  }
  if (booking.reservationExpiresAt <= new Date()) {
    throw createHttpError(409, "Reservation has expired. Please select seats again.");
  }

  const outcome = input.outcome ?? "success";

  if (outcome === "failed") {
    const payment = await Payment.create({
      paymentId: generateId("PAY"),
      booking: booking._id,
      user: booking.bookedBy,
      company: booking.company,
      channel: booking.bookingChannel,
      method: input.method,
      transactionRef: generateId("TXN"),
      amount: booking.totalAmount,
      currency: "BDT",
      status: "failed",
      isSimulated: true,
      failureReason: input.failureReason?.trim() || "Simulated payment failure.",
    });

    booking.paymentStatus = "failed";
    await booking.save();

    return { payment, booking };
  }

  if (outcome === "pending") {
    const payment = await Payment.create({
      paymentId: generateId("PAY"),
      booking: booking._id,
      user: booking.bookedBy,
      company: booking.company,
      channel: booking.bookingChannel,
      method: input.method,
      transactionRef: generateId("TXN"),
      amount: booking.totalAmount,
      currency: "BDT",
      status: "pending",
      isSimulated: true,
    });

    booking.paymentStatus = "pending";
    await booking.save();

    return { payment, booking };
  }

  // Successful payment: transition reserved seats -> booked and confirm booking
  const seatCodes = booking.seats.map((s) => s.code);
  const updatedTrip = await Trip.findOneAndUpdate(
    {
      _id: booking.trip,
      $and: seatCodes.map((code) => ({
        seatInventory: {
          $elemMatch: { code, status: "reserved", bookingId: booking._id },
        },
      })),
    },
    {
      $set: { "seatInventory.$[seat].status": "booked" },
      $unset: { "seatInventory.$[seat].reservedUntil": "" },
    },
    {
      arrayFilters: [
        { "seat.code": { $in: seatCodes }, "seat.bookingId": booking._id },
      ],
      returnDocument: "after",
    },
  );

  if (!updatedTrip) {
    throw createHttpError(
      409,
      "Reserved seats are no longer held for this booking.",
    );
  }

  const paidAt = new Date();
  const payment = await Payment.create({
    paymentId: generateId("PAY"),
    booking: booking._id,
    user: booking.bookedBy,
    company: booking.company,
    channel: booking.bookingChannel,
    method: input.method,
    transactionRef: generateId("TXN"),
    amount: booking.totalAmount,
    currency: "BDT",
    status: "successful",
    isSimulated: true,
    paidAt,
  });

  const qrPayload = JSON.stringify({
    ref: booking.bookingReference,
    tripId: booking.trip.toString(),
    seats: seatCodes,
    passenger: booking.passenger.name,
    phone: booking.passenger.phone,
    issuedAt: paidAt.toISOString(),
  });

  booking.bookingStatus = "confirmed";
  booking.paymentStatus = "successful";
  booking.confirmedAt = paidAt;
  booking.qrPayload = qrPayload;
  await booking.save();

  return { payment, booking };
}

export async function getMyPaymentHistory(actor: AuthenticatedUser) {
  const [payments, refunds, user] = await Promise.all([
    Payment.find({ user: actor.id })
      .populate("booking", "bookingReference bookingStatus totalAmount")
      .populate("company", "name slug")
      .select("-__v")
      .sort({ createdAt: -1 })
      .lean(),
    Refund.find({ user: actor.id })
      .populate("booking", "bookingReference")
      .select("-__v")
      .sort({ createdAt: -1 })
      .lean(),
    User.findById(actor.id).select("demoBalance").lean(),
  ]);

  return {
    demoBalance: user?.demoBalance ?? 0,
    payments,
    refunds,
  };
}

export async function listCompanyPayments(actor: AuthenticatedUser) {
  if (actor.role === "operator" && !actor.companyId) {
    throw createHttpError(404, "Operator company profile not found.");
  }

  const filter: Record<string, unknown> =
    actor.role === "operator" ? { company: actor.companyId } : {};

  return Payment.find(filter)
    .populate("booking", "bookingReference bookingStatus")
    .populate("user", "name email")
    .select("-__v")
    .sort({ createdAt: -1 })
    .lean();
}
