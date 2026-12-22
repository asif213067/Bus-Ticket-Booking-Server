import { Router } from "express";
import {
  createBusController,
  deleteBusController,
  getBusByIdController,
  getBusTemplatesController,
  listBusesController,
  updateBusController,
  updateBusLayoutController,
  updateBusStatusController,
} from "../controllers/bus.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const busRouter = Router();

busRouter.use(authenticate, authorize("operator", "admin"));

busRouter.get("/templates", getBusTemplatesController);
busRouter.post("/", createBusController);
busRouter.get("/", listBusesController);
busRouter.get("/:id", getBusByIdController);
busRouter.patch("/:id", updateBusController);
busRouter.patch("/:id/layout", updateBusLayoutController);
busRouter.patch("/:id/status", updateBusStatusController);
busRouter.delete("/:id", deleteBusController);

export default busRouter;
