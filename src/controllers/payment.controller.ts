import type { RequestHandler } from "express";
import { PAYMENT_METHODS, type PaymentMethod } from "../models/payment.model.js";
import * as paymentService from "../services/payment.service.js";

const ONLINE_METHODS = PAYMENT_METHODS.filter((m) => m !== "cash");
const SIMULATED_OUTCOMES = ["success", "failed", "pending"] as const;

/** Authenticated user: process a simulated payment for a pending booking. */
export const simulatePaymentController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (typeof body.bookingId !== "string" || !body.bookingId.trim()) {
      res.status(400).json({ success: false, message: "bookingId is required." });
      return;
    }

    if (
      typeof body.method !== "string" ||
      !ONLINE_METHODS.includes(body.method as Exclude<PaymentMethod, "cash">)
    ) {
      res.status(400).json({
        success: false,
        message: `Invalid online payment method. Allowed: ${ONLINE_METHODS.join(", ")}.`,
      });
      return;
    }

    const outcome = body.outcome ?? "success";
    if (
      typeof outcome !== "string" ||
      !SIMULATED_OUTCOMES.includes(outcome as paymentService.SimulatedPaymentOutcome)
    ) {
      res.status(400).json({
        success: false,
        message: `Invalid simulated outcome. Allowed: ${SIMULATED_OUTCOMES.join(", ")}.`,
      });
      return;
    }

    if (body.failureReason !== undefined && typeof body.failureReason !== "string") {
      res.status(400).json({ success: false, message: "failureReason must be a string." });
      return;
    }

    const result = await paymentService.simulatePayment(req.user!, {
      bookingId: body.bookingId.trim(),
      method: body.method as Exclude<PaymentMethod, "cash">,
      outcome: outcome as paymentService.SimulatedPaymentOutcome,
      ...(body.failureReason !== undefined
        ? { failureReason: body.failureReason }
        : {}),
    });

    res.status(200).json({
      success: outcome === "success",
      message:
        outcome === "success"
          ? "Simulated payment successful and booking confirmed."
          : outcome === "failed"
            ? "Simulated payment failed. Booking remains pending for retry."
            : "Payment is pending verification.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/** Authenticated user: view personal payment history, refund records, and demo balance. */
export const getMyPaymentHistoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const history = await paymentService.getMyPaymentHistory(req.user!);
    res.status(200).json({ success: true, data: history });
  } catch (error) {
    next(error);
  }
};

/** Operator/Admin: view company payment transactions (or all for admin). */
export const listCompanyPaymentsController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const payments = await paymentService.listCompanyPayments(req.user!);
    res.status(200).json({ success: true, data: payments });
  } catch (error) {
    next(error);
  }
};
