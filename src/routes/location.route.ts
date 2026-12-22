import { Router } from "express";
import {
  createLocationController,
  deleteLocationController,
  getLocationByIdController,
  listLocationsController,
  updateLocationController,
} from "../controllers/location.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const locationRouter = Router();

// Public location endpoints
locationRouter.get("/", listLocationsController);
locationRouter.get("/:id", getLocationByIdController);

// Admin-only location management
locationRouter.post("/", authenticate, authorize("admin"), createLocationController);
locationRouter.patch("/:id", authenticate, authorize("admin"), updateLocationController);
locationRouter.delete("/:id", authenticate, authorize("admin"), deleteLocationController);

export default locationRouter;
