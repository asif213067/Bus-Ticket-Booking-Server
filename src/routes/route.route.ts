import { Router } from "express";
import {
  createRouteController,
  deleteRouteController,
  getRouteByIdController,
  searchRoutesController,
  updateRouteController,
} from "../controllers/route.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const routeRouter = Router();

// Public route search & details
routeRouter.get("/", searchRoutesController);
routeRouter.get("/:id", getRouteByIdController);

// Operator & Admin route management
routeRouter.post("/", authenticate, authorize("operator", "admin"), createRouteController);
routeRouter.patch("/:id", authenticate, authorize("operator", "admin"), updateRouteController);
routeRouter.delete("/:id", authenticate, authorize("operator", "admin"), deleteRouteController);

export default routeRouter;
