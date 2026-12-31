import { Router } from "express";
import {
  getMyPaymentHistoryController,
  initSslCommerzController,
  listCompanyPaymentsController,
  simulatePaymentController,
  sslCommerzCancelController,
  sslCommerzFailController,
  sslCommerzIpnController,
  sslCommerzSuccessController,
} from "../controllers/payment.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const paymentRouter = Router();

// Public SSLCommerz gateway callbacks & IPN (verified via SSLCommerz validation API)
paymentRouter.post("/sslcommerz/success", sslCommerzSuccessController);
paymentRouter.get("/sslcommerz/success", sslCommerzSuccessController);
paymentRouter.post("/sslcommerz/fail", sslCommerzFailController);
paymentRouter.get("/sslcommerz/fail", sslCommerzFailController);
paymentRouter.post("/sslcommerz/cancel", sslCommerzCancelController);
paymentRouter.get("/sslcommerz/cancel", sslCommerzCancelController);
paymentRouter.post("/sslcommerz/ipn", sslCommerzIpnController);

paymentRouter.use(authenticate);

paymentRouter.post("/sslcommerz/init", initSslCommerzController);
paymentRouter.post("/simulate", simulatePaymentController);
paymentRouter.get("/my", getMyPaymentHistoryController);
paymentRouter.get(
  "/company",
  authorize("operator", "admin"),
  listCompanyPaymentsController,
);

export default paymentRouter;
