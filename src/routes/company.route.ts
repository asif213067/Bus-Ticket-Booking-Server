import { Router } from "express";
import {
  getCompanyByIdController,
  getMyCompanyController,
  listCompaniesController,
  registerCompanyController,
  reviewCompanyStatusController,
  updateMyCompanyController,
} from "../controllers/company.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const companyRouter = Router();

companyRouter.use(authenticate);

// Operator registration (available to authenticated passengers/operators)
companyRouter.post(
  "/register",
  authorize("passenger", "operator", "admin"),
  registerCompanyController,
);

// Operator own company management (passengers blocked -> 403)
companyRouter.get("/me", authorize("operator", "admin"), getMyCompanyController);
companyRouter.patch("/me", authorize("operator", "admin"), updateMyCompanyController);

// Admin company review & management (passengers & operators blocked -> 403)
companyRouter.get("/", authorize("admin"), listCompaniesController);
companyRouter.get("/:id", authorize("admin"), getCompanyByIdController);
companyRouter.patch(
  "/:id/status",
  authorize("admin"),
  reviewCompanyStatusController,
);

export default companyRouter;
