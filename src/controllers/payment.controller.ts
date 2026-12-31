import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { PAYMENT_METHODS, type PaymentMethod } from "../models/payment.model.js";
import * as paymentService from "../services/payment.service.js";

const ONLINE_METHODS = PAYMENT_METHODS.filter(
  (m) => m !== "cash" && m !== "sslcommerz",
);
const SIMULATED_OUTCOMES = ["success", "failed", "pending"] as const;

function getPrimaryClientUrl(): string {
  return (
    env.CLIENT_URL.split(",")[0]?.trim().replace(/\/+$/, "") ||
    "http://localhost:3000"
  );
}

function getCallbackField(
  req: Parameters<RequestHandler>[0],
  key: string,
): string | undefined {
  const bodyVal = (req.body as Record<string, unknown> | undefined)?.[key];
  if (typeof bodyVal === "string" && bodyVal.trim()) return bodyVal.trim();
  const queryVal = req.query?.[key];
  if (typeof queryVal === "string" && queryVal.trim()) return queryVal.trim();
  return undefined;
}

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
      !ONLINE_METHODS.includes(
        body.method as Exclude<PaymentMethod, "cash" | "sslcommerz">,
      )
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
      method: body.method as Exclude<PaymentMethod, "cash" | "sslcommerz">,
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

/** Authenticated user: initiate an SSLCommerz sandbox session. */
export const initSslCommerzController: RequestHandler = async (req, res, next) => {
  try {
    const { bookingId } = (req.body || {}) as { bookingId?: unknown };
    if (typeof bookingId !== "string" || !bookingId.trim()) {
      res.status(400).json({ success: false, message: "bookingId is required." });
      return;
    }

    const host = req.get("host");
    if (!host) {
      res.status(400).json({ success: false, message: "Missing Host header." });
      return;
    }
    const serverBaseUrl = `${req.protocol}://${host}`;
    const result = await paymentService.initSslCommerzPayment(
      req.user!,
      bookingId.trim(),
      serverBaseUrl,
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

/** SSLCommerz callback: success redirect (validates via SSLCommerz API before confirming). */
export const sslCommerzSuccessController: RequestHandler = async (req, res, next) => {
  try {
    const tranId = getCallbackField(req, "tran_id");
    const valId = getCallbackField(req, "val_id");
    const result = await paymentService.verifyAndConfirmSslCommerzPayment({
      ...(tranId ? { tran_id: tranId } : {}),
      ...(valId ? { val_id: valId } : {}),
    });

    const clientUrl = getPrimaryClientUrl();
    const qs = new URLSearchParams();
    if (result.bookingId) qs.set("bookingId", result.bookingId);
    if (tranId) qs.set("tran_id", tranId);

    if (result.outcome === "confirmed" || result.outcome === "already_confirmed") {
      res.redirect(302, `${clientUrl}/payment/success?${qs.toString()}`);
      return;
    }

    qs.set("reason", result.outcome === "expired" ? "expired" : "invalid");
    res.redirect(302, `${clientUrl}/payment/failed?${qs.toString()}`);
  } catch (error) {
    next(error);
  }
};

/** SSLCommerz callback: failure redirect. */
export const sslCommerzFailController: RequestHandler = async (req, res, next) => {
  try {
    const tranId = getCallbackField(req, "tran_id");
    const result = await paymentService.handleSslCommerzFailureOrCancel(
      tranId,
      "failed",
    );
    const clientUrl = getPrimaryClientUrl();
    const qs = new URLSearchParams({ reason: "failed" });
    if (result.bookingId) qs.set("bookingId", result.bookingId);
    if (tranId) qs.set("tran_id", tranId);
    res.redirect(302, `${clientUrl}/payment/failed?${qs.toString()}`);
  } catch (error) {
    next(error);
  }
};

/** SSLCommerz callback: customer cancellation redirect. */
export const sslCommerzCancelController: RequestHandler = async (req, res, next) => {
  try {
    const tranId = getCallbackField(req, "tran_id");
    const result = await paymentService.handleSslCommerzFailureOrCancel(
      tranId,
      "cancelled",
    );
    const clientUrl = getPrimaryClientUrl();
    const qs = new URLSearchParams();
    if (result.bookingId) qs.set("bookingId", result.bookingId);
    if (tranId) qs.set("tran_id", tranId);
    const query = qs.toString();
    res.redirect(
      302,
      `${clientUrl}/payment/cancelled${query ? `?${query}` : ""}`,
    );
  } catch (error) {
    next(error);
  }
};

/** SSLCommerz IPN webhook (server-to-server). */
export const sslCommerzIpnController: RequestHandler = async (req, res, next) => {
  try {
    const tranId = getCallbackField(req, "tran_id");
    const valId = getCallbackField(req, "val_id");
    const status = getCallbackField(req, "status")?.toUpperCase();

    if (status === "FAILED") {
      await paymentService.handleSslCommerzFailureOrCancel(tranId, "failed");
      res.status(200).json({ success: true, message: "IPN failure recorded." });
      return;
    }

    if (status === "CANCELLED") {
      await paymentService.handleSslCommerzFailureOrCancel(tranId, "cancelled");
      res.status(200).json({ success: true, message: "IPN cancellation recorded." });
      return;
    }

    const result = await paymentService.verifyAndConfirmSslCommerzPayment({
      ...(tranId ? { tran_id: tranId } : {}),
      ...(valId ? { val_id: valId } : {}),
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};
