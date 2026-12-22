import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { User, USER_ROLES, type UserRole } from "../models/user.model.js";

/** Return the currently authenticated user's profile. */
export const getMyProfile: RequestHandler = async (req, res, next) => {
  try {
    const user = await User.findById(req.user!.id).select("-__v").lean();
    if (!user) {
      res.status(404).json({ success: false, message: "User not found." });
      return;
    }

    res.status(200).json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
};

/** Update allowed profile fields (name, phone, image) for the authenticated user. */
export const updateMyProfile: RequestHandler = async (req, res, next) => {
  try {
    const { name, phone, image } = req.body as {
      name?: unknown;
      phone?: unknown;
      image?: unknown;
    };

    const updates: Record<string, string> = {};

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100) {
        res.status(400).json({
          success: false,
          message: "Name must be between 2 and 100 characters.",
        });
        return;
      }
      updates.name = name.trim();
    }

    if (phone !== undefined) {
      if (typeof phone !== "string" || phone.trim().length > 20) {
        res.status(400).json({
          success: false,
          message: "Phone number must be a valid string up to 20 characters.",
        });
        return;
      }
      updates.phone = phone.trim();
    }

    if (image !== undefined) {
      if (typeof image !== "string") {
        res.status(400).json({
          success: false,
          message: "Image must be a valid URL string.",
        });
        return;
      }
      updates.image = image.trim();
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({
        success: false,
        message: "No valid profile fields provided for update.",
      });
      return;
    }

    const updated = await User.findByIdAndUpdate(req.user!.id, updates, {
      new: true,
      runValidators: true,
    })
      .select("-__v")
      .lean();

    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

/** Admin: list all users with optional role filter. */
export const listUsers: RequestHandler = async (req, res, next) => {
  try {
    const roleFilter = req.query.role;
    const query: Record<string, unknown> = {};

    if (typeof roleFilter === "string" && roleFilter.trim()) {
      if (!USER_ROLES.includes(roleFilter as UserRole)) {
        res.status(400).json({
          success: false,
          message: `Invalid role filter. Allowed values: ${USER_ROLES.join(", ")}.`,
        });
        return;
      }
      query.role = roleFilter;
    }

    const users = await User.find(query)
      .select("-__v")
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ success: true, data: users });
  } catch (error) {
    next(error);
  }
};

/** Admin: update a user's role. */
export const updateUserRole: RequestHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body as { role?: unknown };

    if (!id || !mongoose.isValidObjectId(id)) {
      res.status(400).json({ success: false, message: "Invalid user ID." });
      return;
    }

    if (typeof role !== "string" || !USER_ROLES.includes(role as UserRole)) {
      res.status(400).json({
        success: false,
        message: `Invalid role. Allowed values: ${USER_ROLES.join(", ")}.`,
      });
      return;
    }

    const updated = await User.findByIdAndUpdate(
      id,
      { role },
      { new: true, runValidators: true },
    )
      .select("-__v")
      .lean();

    if (!updated) {
      res.status(404).json({ success: false, message: "User not found." });
      return;
    }

    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

/** Role-verification handler for protected role-scoped routes. */
export const getRoleAccessStatus: RequestHandler = (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      userId: req.user!.id,
      role: req.user!.role,
    },
  });
};

