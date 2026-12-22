import mongoose from "mongoose";
import { env } from "../config/env.js";
import type { HttpError } from "../middleware/errorHandler.js";
import {
  Company,
  type CompanyStatus,
  type ICompany,
} from "../models/company.model.js";
import { User } from "../models/user.model.js";

function createHttpError(statusCode: number, message: string): HttpError {
  const error = new Error(message) as HttpError;
  error.statusCode = statusCode;
  return error;
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface RegisterCompanyInput {
  name: string;
  email: string;
  phone: string;
  address?: string;
  description?: string;
  logo?: string;
  licenseNumber?: string;
}

export interface UpdateCompanyInput {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  description?: string;
  logo?: string;
  licenseNumber?: string;
  reservationPaymentDeadlineHours?: number;
}

export interface ReviewCompanyInput {
  status: Exclude<CompanyStatus, "pending">;
  rejectionReason?: string;
  isVerified?: boolean;
}

export async function registerCompany(
  userId: string,
  input: RegisterCompanyInput,
  mode: "demo" | "production" = env.OPERATOR_REGISTRATION_MODE,
) {
  const existingOwned = await Company.findOne({ owner: userId }).lean();
  if (existingOwned) {
    throw createHttpError(409, "You have already registered a company.");
  }

  const slug = generateSlug(input.name);
  if (!slug) {
    throw createHttpError(400, "Company name must contain alphanumeric characters.");
  }

  const duplicateName = await Company.findOne({
    $or: [{ name: input.name.trim() }, { slug }],
  }).lean();
  if (duplicateName) {
    throw createHttpError(409, "A company with this name already exists.");
  }

  const isDemo = mode === "demo";

  const company = await Company.create({
    name: input.name.trim(),
    slug,
    owner: userId,
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    ...(input.address !== undefined ? { address: input.address.trim() } : {}),
    ...(input.description !== undefined
      ? { description: input.description.trim() }
      : {}),
    ...(input.logo !== undefined ? { logo: input.logo.trim() } : {}),
    ...(input.licenseNumber !== undefined
      ? { licenseNumber: input.licenseNumber.trim() }
      : {}),
    status: isDemo ? "approved" : "pending",
    isVerified: isDemo,
  });

  const user = await User.findById(userId);
  if (!user) {
    throw createHttpError(404, "User account not found.");
  }

  user.companyId = company._id;
  if (isDemo && user.role === "passenger") {
    user.role = "operator";
  }
  await user.save();

  return {
    company,
    registrationMode: mode,
    rolePromoted: isDemo && user.role === "operator",
  };
}

export async function getOperatorCompany(userId: string) {
  const company = await Company.findOne({ owner: userId }).select("-__v").lean();
  if (!company) {
    throw createHttpError(404, "Company profile not found for this operator.");
  }
  return company;
}

export async function updateOperatorCompany(
  userId: string,
  input: UpdateCompanyInput,
) {
  const company = await Company.findOne({ owner: userId });
  if (!company) {
    throw createHttpError(404, "Company profile not found for this operator.");
  }

  if (company.status !== "approved") {
    throw createHttpError(
      403,
      `Company profile cannot be updated while status is "${company.status}".`,
    );
  }

  if (input.name !== undefined) {
    const trimmedName = input.name.trim();
    const newSlug = generateSlug(trimmedName);
    if (!newSlug) {
      throw createHttpError(400, "Company name must contain alphanumeric characters.");
    }

    const conflict = await Company.findOne({
      _id: { $ne: company._id },
      $or: [{ name: trimmedName }, { slug: newSlug }],
    }).lean();
    if (conflict) {
      throw createHttpError(409, "Another company with this name already exists.");
    }

    company.name = trimmedName;
    company.slug = newSlug;
  }

  if (input.email !== undefined) company.email = input.email.trim().toLowerCase();
  if (input.phone !== undefined) company.phone = input.phone.trim();
  if (input.address !== undefined) company.address = input.address.trim();
  if (input.description !== undefined) company.description = input.description.trim();
  if (input.logo !== undefined) company.logo = input.logo.trim();
  if (input.licenseNumber !== undefined) company.licenseNumber = input.licenseNumber.trim();
  if (input.reservationPaymentDeadlineHours !== undefined) {
    company.reservationPaymentDeadlineHours = input.reservationPaymentDeadlineHours;
  }

  await company.save();
  return company;
}

export async function listCompanies(statusFilter?: CompanyStatus) {
  const query: Partial<Pick<ICompany, "status">> = {};
  if (statusFilter) {
    query.status = statusFilter;
  }

  return Company.find(query)
    .populate("owner", "name email phone role status")
    .select("-__v")
    .sort({ createdAt: -1 })
    .lean();
}

export async function getCompanyById(companyId: string) {
  if (!mongoose.isValidObjectId(companyId)) {
    throw createHttpError(400, "Invalid company ID.");
  }

  const company = await Company.findById(companyId)
    .populate("owner", "name email phone role status")
    .populate("reviewedBy", "name email role")
    .select("-__v")
    .lean();

  if (!company) {
    throw createHttpError(404, "Company not found.");
  }

  return company;
}

export async function reviewCompanyStatus(
  companyId: string,
  adminId: string,
  input: ReviewCompanyInput,
) {
  if (!mongoose.isValidObjectId(companyId)) {
    throw createHttpError(400, "Invalid company ID.");
  }

  const company = await Company.findById(companyId);
  if (!company) {
    throw createHttpError(404, "Company not found.");
  }

  if (input.status === "rejected" && !input.rejectionReason?.trim()) {
    throw createHttpError(400, "Rejection reason is required when rejecting a company.");
  }

  company.status = input.status;
  company.reviewedBy = new mongoose.Types.ObjectId(adminId);
  company.reviewedAt = new Date();

  if (input.status === "approved") {
    company.isVerified = input.isVerified ?? true;
    company.set("rejectionReason", undefined);

    const owner = await User.findById(company.owner);
    if (owner) {
      owner.companyId = company._id;
      if (owner.role === "passenger") {
        owner.role = "operator";
      }
      await owner.save();
    }
  } else {
    company.isVerified = false;
    if (input.rejectionReason !== undefined) {
      company.rejectionReason = input.rejectionReason.trim();
    }
  }

  await company.save();
  return company;
}
