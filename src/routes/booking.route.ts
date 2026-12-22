import { Router } from "express";
import {
  cancelBookingController,
  createReservationController,
  getBookingByIdController,
  getBookingTicketController,
  getCancellationPreviewController,
  getMyBookingsController,
  listCompanyBookingsController,
} from "../controllers/booking.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const bookingRouter = Router();

bookingRouter.use(authenticate);

bookingRouter.post("/reserve", createReservationController);
bookingRouter.get("/my", getMyBookingsController);
bookingRouter.get(
  "/company",
  authorize("operator", "admin"),
  listCompanyBookingsController,
);

bookingRouter.get("/:id", getBookingByIdController);
bookingRouter.get("/:id/ticket", getBookingTicketController);
bookingRouter.get("/:id/cancel-preview", getCancellationPreviewController);
bookingRouter.post("/:id/cancel", cancelBookingController);

export default bookingRouter;
