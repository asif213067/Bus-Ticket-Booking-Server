import type { RequestHandler } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User, type UserRole, type UserStatus } from "../models/user.model.js";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  companyId?: string;
  phone?: string;
  image?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const jwksUrl = new URL("/api/auth/jwks", env.BETTER_AUTH_URL);
const jwks = createRemoteJWKSet(jwksUrl);

/** Verify Better Auth Bearer JWT and load authoritative user record from MongoDB. */
export const authenticate: RequestHandler = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        success: false,
        message: "Authentication required. Missing Bearer token.",
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({
        success: false,
        message: "Authentication required. Empty token.",
      });
      return;
    }

    const { payload } = await jwtVerify(token, jwks);
    const userId =
      typeof payload.sub === "string"
        ? payload.sub
        : typeof payload.id === "string"
          ? payload.id
          : null;

    if (!userId || !mongoose.isValidObjectId(userId)) {
      res.status(401).json({
        success: false,
        message: "Invalid authentication token subject.",
      });
      return;
    }

    const user = await User.findById(userId).lean();
    if (!user) {
      res.status(401).json({
        success: false,
        message: "Authenticated user account not found.",
      });
      return;
    }

    if (user.status !== "active") {
      res.status(403).json({
        success: false,
        message: `Account is ${user.status}. Access denied.`,
      });
      return;
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      ...(user.companyId !== undefined
        ? { companyId: user.companyId.toString() }
        : {}),
      ...(user.phone !== undefined ? { phone: user.phone } : {}),
      ...(user.image !== undefined ? { image: user.image } : {}),
    };

    next();
  } catch (error) {
    console.warn(
      `[Auth] JWT verification failed (JWKS: ${jwksUrl.toString()}):`,
      error instanceof Error ? error.message : error,
    );
    res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }
};

/** Enforce role-based access control on authenticated routes. */
export function authorize(...allowedRoles: UserRole[]): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: "Forbidden. You do not have permission to access this resource.",
      });
      return;
    }

    next();
  };
}

