import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import bookingRouter from "./routes/booking.route.js";
import busRouter from "./routes/bus.route.js";
import companyRouter from "./routes/company.route.js";
import healthRouter from "./routes/health.route.js";
import locationRouter from "./routes/location.route.js";
import paymentRouter from "./routes/payment.route.js";
import routeRouter from "./routes/route.route.js";
import tripRouter from "./routes/trip.route.js";
import userRouter from "./routes/user.route.js";

const app = express();
app.set("trust proxy", 1);

const allowedOrigins = env.CLIENT_URL.split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const standardCors = cors({
  origin(requestOrigin, callback) {
    if (!requestOrigin) {
      callback(null, true);
      return;
    }
    const normalizedOrigin = requestOrigin.replace(/\/+$/, "");
    if (allowedOrigins.includes(normalizedOrigin)) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${requestOrigin} is not allowed by CORS.`));
  },
  credentials: true,
});

const SSLCOMMERZ_CALLBACK_PATHS = new Set([
  "/api/payments/sslcommerz/success",
  "/api/payments/sslcommerz/fail",
  "/api/payments/sslcommerz/cancel",
  "/api/payments/sslcommerz/ipn",
]);

app.use((req, res, next) => {
  if (SSLCOMMERZ_CALLBACK_PATHS.has(req.path)) {
    next();
    return;
  }
  standardCors(req, res, next);
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Pathik Server is running successfully!",
  });
});

app.use("/health", healthRouter);
app.use("/api/users", userRouter);
app.use("/api/companies", companyRouter);
app.use("/api/locations", locationRouter);
app.use("/api/routes", routeRouter);
app.use("/api/buses", busRouter);
app.use("/api/trips", tripRouter);
app.use("/api/bookings", bookingRouter);
app.use("/api/payments", paymentRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
