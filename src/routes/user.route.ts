import { Router } from "express";
import {
  getMyProfile,
  getRoleAccessStatus,
  listUsers,
  updateMyProfile,
  updateUserRole,
} from "../controllers/user.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

const userRouter = Router();

userRouter.use(authenticate);

userRouter.get("/me", getMyProfile);
userRouter.patch("/me", updateMyProfile);

// Role-scoped access endpoints
userRouter.get("/passenger/access", authorize("passenger", "admin"), getRoleAccessStatus);
userRouter.get("/operator/access", authorize("operator", "admin"), getRoleAccessStatus);
userRouter.get("/admin/access", authorize("admin"), getRoleAccessStatus);

// Admin user management
userRouter.get("/", authorize("admin"), listUsers);
userRouter.patch("/:id/role", authorize("admin"), updateUserRole);

export default userRouter;

