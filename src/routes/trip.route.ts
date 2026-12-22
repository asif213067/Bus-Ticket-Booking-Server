import { Router } from "express";
import {
  createTripController,
  getTripByIdController,
  listManagedTripsController,
  lockTripSeatsController,
  searchTripsController,
  unlockTripSeatsController,
  updateTripStatusController,
} from "../controllers/trip.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const tripRouter = Router();

// Operator & Admin management list (must be declared before /:id)
tripRouter.get(
  "/manage",
  authenticate,
  authorize("operator", "admin"),
  listManagedTripsController,
);

// Public search & trip details
tripRouter.get("/", searchTripsController);
tripRouter.get("/:id", getTripByIdController);

// Operator & Admin trip scheduling and manual seat locking
tripRouter.post("/", authenticate, authorize("operator", "admin"), createTripController);
tripRouter.patch(
  "/:id/status",
  authenticate,
  authorize("operator", "admin"),
  updateTripStatusController,
);
tripRouter.patch(
  "/:id/seats/lock",
  authenticate,
  authorize("operator", "admin"),
  lockTripSeatsController,
);
tripRouter.patch(
  "/:id/seats/unlock",
  authenticate,
  authorize("operator", "admin"),
  unlockTripSeatsController,
);

export default tripRouter;
