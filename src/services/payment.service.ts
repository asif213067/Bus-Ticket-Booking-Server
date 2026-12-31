import crypto from "node:crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import { Booking, type BookingDocument } from "../models/booking.model.js";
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

const SSLCOMMERZ_SANDBOX_BASE = "https://sandbox.sslcommerz.com";

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;
}

async function confirmBookingWithSeats(booking: BookingDocument, paidAt: Date) {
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
  const paidAt = new Date();
  await confirmBookingWithSeats(booking, paidAt);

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

  return { payment, booking };
}

export interface SslCommerzValidationResult {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string | number;
  currency?: string;
  currency_type?: string;
  currency_amount?: string | number;
  bank_tran_id?: string;
  card_type?: string;
  value_a?: string;
  value_b?: string;
}

function getSslCommerzSandboxConfig() {
  if (env.SSLCOMMERZ_IS_LIVE) {
    throw createHttpError(
      400,
      "Live SSLCommerz mode is disabled; only sandbox mode is supported.",
    );
  }
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    throw createHttpError(
      500,
      "SSLCommerz sandbox credentials are not configured on the server.",
    );
  }
  return {
    storeId: env.SSLCOMMERZ_STORE_ID,
    storePassword: env.SSLCOMMERZ_STORE_PASSWORD,
  };
}

export async function initSslCommerzPayment(
  actor: AuthenticatedUser,
  bookingId: string,
  serverBaseUrl: string,
) {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createHttpError(400, "Invalid booking ID.");
  }

  const { storeId, storePassword } = getSslCommerzSandboxConfig();
  await releaseExpiredReservations();

  const booking = await Booking.findById(bookingId);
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
      `Cannot initiate payment for booking in "${booking.bookingStatus}" status.`,
    );
  }
  if (booking.reservationExpiresAt <= new Date()) {
    throw createHttpError(409, "Reservation has expired. Please select seats again.");
  }

  const transactionRef = generateId("SSLCZ");
  const payment = await Payment.create({
    paymentId: generateId("PAY"),
    booking: booking._id,
    user: booking.bookedBy,
    company: booking.company,
    channel: booking.bookingChannel,
    method: "sslcommerz",
    transactionRef,
    amount: booking.totalAmount,
    currency: "BDT",
    status: "pending",
    isSimulated: false,
    gatewayProvider: "sslcommerz",
  });

  const normalizedServer = serverBaseUrl.replace(/\/+$/, "");
  const formBody = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: booking.totalAmount.toFixed(2),
    currency: "BDT",
    tran_id: transactionRef,
    success_url: `${normalizedServer}/api/payments/sslcommerz/success`,
    fail_url: `${normalizedServer}/api/payments/sslcommerz/fail`,
    cancel_url: `${normalizedServer}/api/payments/sslcommerz/cancel`,
    ipn_url: `${normalizedServer}/api/payments/sslcommerz/ipn`,
    shipping_method: "NO",
    product_name: `Bus Ticket (${booking.bookingReference})`,
    product_category: "Bus Ticket",
    product_profile: "general",
    cus_name: booking.passenger.name,
    cus_email: actor.email,
    cus_add1: "Dhaka, Bangladesh",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: booking.passenger.phone,
    value_a: booking._id.toString(),
    value_b: booking.bookingReference,
  });

  const response = await fetch(`${SSLCOMMERZ_SANDBOX_BASE}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody.toString(),
  });

  const data = (await response.json().catch(() => ({}))) as {
    status?: string;
    failedreason?: string;
    GatewayPageURL?: string;
    sessionkey?: string;
  };

  if (!response.ok || data.status !== "SUCCESS" || !data.GatewayPageURL) {
    payment.status = "failed";
    payment.failureReason =
      data.failedreason || "Failed to initialize SSLCommerz payment session.";
    await payment.save();
    throw createHttpError(
      502,
      data.failedreason || "Unable to connect to SSLCommerz payment gateway.",
    );
  }

  if (data.sessionkey) {
    payment.gatewaySessionKey = data.sessionkey;
    await payment.save();
  }

  return {
    gatewayUrl: data.GatewayPageURL,
    transactionRef: payment.transactionRef,
    paymentId: payment.paymentId,
  };
}

export async function validateSslCommerzWithGateway(
  valId: string,
): Promise<SslCommerzValidationResult> {
  const { storeId, storePassword } = getSslCommerzSandboxConfig();
  const qs = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    format: "json",
  });

  const response = await fetch(
    `${SSLCOMMERZ_SANDBOX_BASE}/validator/api/validationserverAPI.php?${qs.toString()}`,
  );
  if (!response.ok) {
    throw createHttpError(502, "SSLCommerz validation API request failed.");
  }

  return (await response.json()) as SslCommerzValidationResult;
}

export async function verifyAndConfirmSslCommerzPayment(
  payload: { tran_id?: string; val_id?: string },
  validatorFn: (valId: string) => Promise<SslCommerzValidationResult> = validateSslCommerzWithGateway,
): Promise<{
  outcome: "confirmed" | "already_confirmed" | "failed" | "expired" | "invalid";
  bookingId?: string;
  message: string;
}> {
  const tranId = payload.tran_id?.trim();
  const valId = payload.val_id?.trim();

  if (!tranId) {
    return { outcome: "invalid", message: "Missing transaction reference." };
  }

  const payment = await Payment.findOne({
    transactionRef: tranId,
    isSimulated: false,
    gatewayProvider: "sslcommerz",
  });

  if (!payment) {
    return { outcome: "invalid", message: "Payment transaction not found." };
  }

  const bookingId = payment.booking.toString();

  if (payment.status === "successful") {
    return {
      outcome: "already_confirmed",
      bookingId,
      message: "Payment already verified and confirmed.",
    };
  }

  if (!valId) {
    payment.status = "failed";
    payment.failureReason = "Missing SSLCommerz validation ID (val_id).";
    await payment.save();
    return { outcome: "invalid", bookingId, message: payment.failureReason };
  }

  let validation: SslCommerzValidationResult;
  try {
    validation = await validatorFn(valId);
  } catch {
    return {
      outcome: "invalid",
      bookingId,
      message: "Failed to validate transaction with SSLCommerz.",
    };
  }

  const validStatus =
    validation.status === "VALID" || validation.status === "VALIDATED";
  const amountVal = Number(validation.currency_amount ?? validation.amount ?? NaN);
  const currencyVal = (
    validation.currency_type ||
    validation.currency ||
    ""
  ).toUpperCase();

  if (
    !validStatus ||
    validation.tran_id !== payment.transactionRef ||
    Number.isNaN(amountVal) ||
    Math.abs(amountVal - payment.amount) >= 0.01 ||
    currencyVal !== "BDT"
  ) {
    payment.status = "failed";
    payment.failureReason = "SSLCommerz transaction validation mismatch.";
    await payment.save();
    return {
      outcome: "invalid",
      bookingId,
      message: "Transaction validation failed (amount, currency, or status mismatch).",
    };
  }

  await releaseExpiredReservations();
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    return { outcome: "invalid", bookingId, message: "Associated booking not found." };
  }

  if (booking.bookingStatus === "confirmed") {
    payment.status = "successful";
    payment.gatewayValId = valId;
    payment.paidAt = payment.paidAt || new Date();
    await payment.save();
    return {
      outcome: "already_confirmed",
      bookingId,
      message: "Booking already confirmed.",
    };
  }

  if (
    booking.bookingStatus !== "pending" ||
    booking.reservationExpiresAt <= new Date()
  ) {
    payment.status = "failed";
    payment.failureReason = "Reservation expired before gateway confirmation.";
    await payment.save();
    return {
      outcome: "expired",
      bookingId,
      message: "Reservation expired before payment confirmation.",
    };
  }

  const paidAt = new Date();
  await confirmBookingWithSeats(booking, paidAt);

  payment.status = "successful";
  payment.gatewayValId = valId;
  if (validation.bank_tran_id) payment.gatewayBankTranId = validation.bank_tran_id;
  if (validation.card_type) payment.gatewayCardType = validation.card_type;
  payment.paidAt = paidAt;
  await payment.save();

  return {
    outcome: "confirmed",
    bookingId,
    message: "SSLCommerz payment verified and booking confirmed.",
  };
}

export async function handleSslCommerzFailureOrCancel(
  tranId: string | undefined,
  reason: "failed" | "cancelled",
): Promise<{ bookingId?: string }> {
  const trimmed = tranId?.trim();
  if (!trimmed) return {};

  const payment = await Payment.findOne({
    transactionRef: trimmed,
    isSimulated: false,
    gatewayProvider: "sslcommerz",
  });
  if (!payment) return {};

  const bookingId = payment.booking.toString();

  // Never downgrade an already confirmed payment
  if (payment.status === "successful") {
    return { bookingId };
  }

  payment.status = "failed";
  payment.failureReason =
    reason === "cancelled"
      ? "Payment cancelled by customer on SSLCommerz."
      : "Payment failed on SSLCommerz gateway.";
  await payment.save();

  const booking = await Booking.findById(bookingId);
  if (booking && booking.bookingStatus === "pending") {
    booking.paymentStatus = "failed";
    await booking.save();
  }

  return { bookingId };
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
