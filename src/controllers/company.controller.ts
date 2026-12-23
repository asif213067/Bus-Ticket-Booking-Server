import type { RequestHandler } from "express";
import { COMPANY_STATUSES, type CompanyStatus } from "../models/company.model.js";
import * as companyService from "../services/company.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isNonEmptyString(value: unknown, min = 1, max = 500): value is string {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

/** Register a new bus company (supports Demo Mode and Production Mode). */
export const registerCompanyController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (!isNonEmptyString(body.name, 2, 120)) {
      res.status(400).json({
        success: false,
        message: "Company name is required (2-120 characters).",
      });
      return;
    }

    if (typeof body.email !== "string" || !EMAIL_REGEX.test(body.email.trim())) {
      res.status(400).json({
        success: false,
        message: "A valid company email address is required.",
      });
      return;
    }

    if (!isNonEmptyString(body.phone, 6, 20)) {
      res.status(400).json({
        success: false,
        message: "A valid company phone number is required (6-20 characters).",
      });
      return;
    }

    const input: companyService.RegisterCompanyInput = {
      name: body.name,
      email: body.email,
      phone: body.phone,
    };

    if (body.address !== undefined) {
      if (!isNonEmptyString(body.address, 1, 250)) {
        res.status(400).json({ success: false, message: "Address must be 1-250 characters." });
        return;
      }
      input.address = body.address;
    }

    if (body.description !== undefined) {
      if (!isNonEmptyString(body.description, 1, 1000)) {
        res.status(400).json({ success: false, message: "Description must be 1-1000 characters." });
        return;
      }
      input.description = body.description;
    }

    if (body.logo !== undefined) {
      if (typeof body.logo !== "string" || !body.logo.trim()) {
        res.status(400).json({ success: false, message: "Logo must be a valid URL string." });
        return;
      }
      input.logo = body.logo;
    }

    if (body.licenseNumber !== undefined) {
      if (!isNonEmptyString(body.licenseNumber, 1, 100)) {
        res.status(400).json({ success: false, message: "License number must be 1-100 characters." });
        return;
      }
      input.licenseNumber = body.licenseNumber;
    }

    const result = await companyService.registerCompany(req.user!.id, input);

    res.status(201).json({
      success: true,
      message:
        result.registrationMode === "demo"
          ? "Company registered and approved automatically (Demo Mode)."
          : "Company registration submitted for admin approval (Production Mode).",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/** Get the authenticated operator's own company profile. */
export const getMyCompanyController: RequestHandler = async (req, res, next) => {
  try {
    const company = await companyService.getOperatorCompany(req.user!.id);
    res.status(200).json({ success: true, data: company });
  } catch (error) {
    next(error);
  }
};

/** Update the authenticated operator's own approved company profile. */
export const updateMyCompanyController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const updates: companyService.UpdateCompanyInput = {};

    if (body.name !== undefined) {
      if (!isNonEmptyString(body.name, 2, 120)) {
        res.status(400).json({ success: false, message: "Company name must be 2-120 characters." });
        return;
      }
      updates.name = body.name;
    }

    if (body.email !== undefined) {
      if (typeof body.email !== "string" || !EMAIL_REGEX.test(body.email.trim())) {
        res.status(400).json({ success: false, message: "Valid company email is required." });
        return;
      }
      updates.email = body.email;
    }

    if (body.phone !== undefined) {
      if (!isNonEmptyString(body.phone, 6, 20)) {
        res.status(400).json({ success: false, message: "Phone must be 6-20 characters." });
        return;
      }
      updates.phone = body.phone;
    }

    if (body.address !== undefined) {
      if (!isNonEmptyString(body.address, 1, 250)) {
        res.status(400).json({ success: false, message: "Address must be 1-250 characters." });
        return;
      }
      updates.address = body.address;
    }

    if (body.description !== undefined) {
      if (!isNonEmptyString(body.description, 1, 1000)) {
        res.status(400).json({ success: false, message: "Description must be 1-1000 characters." });
        return;
      }
      updates.description = body.description;
    }

    if (body.logo !== undefined) {
      if (typeof body.logo !== "string" || !body.logo.trim()) {
        res.status(400).json({ success: false, message: "Logo must be a valid URL string." });
        return;
      }
      updates.logo = body.logo;
    }

    if (body.licenseNumber !== undefined) {
      if (!isNonEmptyString(body.licenseNumber, 1, 100)) {
        res.status(400).json({ success: false, message: "License number must be 1-100 characters." });
        return;
      }
      updates.licenseNumber = body.licenseNumber;
    }

    if (body.reservationPaymentDeadlineHours !== undefined) {
      const hours = body.reservationPaymentDeadlineHours;
      if (typeof hours !== "number" || !Number.isInteger(hours) || hours < 1 || hours > 168) {
        res.status(400).json({
          success: false,
          message: "reservationPaymentDeadlineHours must be an integer between 1 and 168.",
        });
        return;
      }
      updates.reservationPaymentDeadlineHours = hours;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({
        success: false,
        message: "No valid company fields provided for update.",
      });
      return;
    }

    const company = await companyService.updateOperatorCompany(req.user!.id, updates);
    res.status(200).json({ success: true, data: company });
  } catch (error) {
    next(error);
  }
};

/** Public: list approved bus operators with fleet/route summaries. */
export const listPublicCompaniesController: RequestHandler = async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const coachType = typeof req.query.coachType === "string" ? req.query.coachType : undefined;
    const companies = await companyService.listPublicCompanies({ search, coachType });
    res.status(200).json({ success: true, data: companies });
  } catch (error) {
    next(error);
  }
};

/** Public: get a single approved bus operator's full details by ID or slug. */
export const getPublicCompanyByIdController: RequestHandler = async (req, res, next) => {
  try {
    const company = await companyService.getPublicCompanyById(req.params.id as string);
    res.status(200).json({ success: true, data: company });
  } catch (error) {
    next(error);
  }
};

/** Admin: list all registered companies with optional status filter. */
export const listCompaniesController: RequestHandler = async (req, res, next) => {
  try {
    const rawStatus = req.query.status;
    let statusFilter: CompanyStatus | undefined;

    if (typeof rawStatus === "string" && rawStatus.trim()) {
      if (!COMPANY_STATUSES.includes(rawStatus as CompanyStatus)) {
        res.status(400).json({
          success: false,
          message: `Invalid status filter. Allowed values: ${COMPANY_STATUSES.join(", ")}.`,
        });
        return;
      }
      statusFilter = rawStatus as CompanyStatus;
    }

    const companies = await companyService.listCompanies(statusFilter);
    res.status(200).json({ success: true, data: companies });
  } catch (error) {
    next(error);
  }
};

/** Admin: get company details by ID. */
export const getCompanyByIdController: RequestHandler = async (req, res, next) => {
  try {
    const company = await companyService.getCompanyById(req.params.id as string);
    res.status(200).json({ success: true, data: company });
  } catch (error) {
    next(error);
  }
};

/** Admin: approve, reject, or suspend a company. */
export const reviewCompanyStatusController: RequestHandler = async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>;
    const allowedReviewStatuses = ["approved", "rejected", "suspended"] as const;

    if (
      typeof body.status !== "string" ||
      !allowedReviewStatuses.includes(body.status as (typeof allowedReviewStatuses)[number])
    ) {
      res.status(400).json({
        success: false,
        message: `Invalid status. Allowed values: ${allowedReviewStatuses.join(", ")}.`,
      });
      return;
    }

    if (body.rejectionReason !== undefined && typeof body.rejectionReason !== "string") {
      res.status(400).json({
        success: false,
        message: "rejectionReason must be a string.",
      });
      return;
    }

    if (body.isVerified !== undefined && typeof body.isVerified !== "boolean") {
      res.status(400).json({
        success: false,
        message: "isVerified must be a boolean.",
      });
      return;
    }

    const input: companyService.ReviewCompanyInput = {
      status: body.status as (typeof allowedReviewStatuses)[number],
      ...(body.rejectionReason !== undefined ? { rejectionReason: body.rejectionReason } : {}),
      ...(body.isVerified !== undefined ? { isVerified: body.isVerified } : {}),
    };

    const company = await companyService.reviewCompanyStatus(
      req.params.id as string,
      req.user!.id,
      input,
    );

    res.status(200).json({
      success: true,
      message: `Company status updated to "${company.status}".`,
      data: company,
    });
  } catch (error) {
    next(error);
  }
};
