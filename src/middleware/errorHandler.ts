import type { ErrorRequestHandler, RequestHandler } from "express";

export interface HttpError extends Error {
  statusCode?: number;
}

/** Handle unmatched API routes with a consistent 404 JSON response. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found.",
  });
};

/** Centralized Express error handler. */
export const errorHandler: ErrorRequestHandler = (
  err: HttpError,
  _req,
  res,
  _next,
) => {
  const statusCode =
    typeof err.statusCode === "number" && err.statusCode >= 400
      ? err.statusCode
      : 500;

  if (statusCode >= 500) {
    console.error("[Server Error]", err);
  }

  res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500 && process.env.NODE_ENV === "production"
        ? "Internal server error."
        : err.message || "Internal server error.",
  });
};
