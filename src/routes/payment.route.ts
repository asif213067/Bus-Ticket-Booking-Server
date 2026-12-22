import { Router } from "express";
import {
  getMyPaymentHistoryController,
  listCompanyPaymentsController,
  simulatePaymentController,
} from "../controllers/payment.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const paymentRouter = Router();

paymentRouter.use(authenticate);

paymentRouter.post("/simulate", simulatePaymentController);
paymentRouter.get("/my", getMyPaymentHistoryController);
paymentRouter.get(
  "/company",
  authorize("operator", "admin"),
  listCompanyPaymentsController,
);

export default paymentRouter;
