import type { HttpError } from "../middleware/errorHandler.js";

/** Create an Error with an HTTP status code for centralized error handling. */
export function createHttpError(statusCode: number, message: string): HttpError {
  const error = new Error(message) as HttpError;
  error.statusCode = statusCode;
  return error;
}
