import mongoose from "mongoose";
import { env } from "../config/env.js";
import type { HttpError } from "../middleware/errorHandler.js";
import { Bus } from "../models/bus.model.js";
import {
  Company,
  type CompanyStatus,
  type ICompany,
} from "../models/company.model.js";
import { Route } from "../models/route.model.js";
import { Trip } from "../models/trip.model.js";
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

export type PublicCoachType = "AC" | "Non-AC" | "Sleeper" | "Business Class";

function deriveCoachTypes(
  buses: Array<{ category: string; name?: string; seatLayout?: { name?: string } }>,
): PublicCoachType[] {
  const set = new Set<PublicCoachType>();
  for (const b of buses) {
    if (b.category === "non_ac") {
      set.add("Non-AC");
    } else if (b.category === "ac_sleeper") {
      set.add("Sleeper");
      set.add("AC");
    } else if (b.category === "ac") {
      set.add("AC");
    }
    const label = `${b.name || ""} ${b.seatLayout?.name || ""}`.toLowerCase();
    if (label.includes("business") || label.includes("scania") || label.includes("volvo")) {
      set.add("Business Class");
    }
  }
  const order: PublicCoachType[] = ["AC", "Non-AC", "Sleeper", "Business Class"];
  return order.filter((t) => set.has(t));
}

export async function listPublicCompanies(filters?: {
  search?: string | undefined;
  coachType?: string | undefined;
}) {
  const query: Record<string, unknown> = { status: "approved" };
  if (filters?.search?.trim()) {
    const regex = new RegExp(filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ name: regex }, { description: regex }, { address: regex }];
  }

  const companies = await Company.find(query)
    .select("_id name slug email phone address website counters description logo isVerified createdAt")
    .sort({ isVerified: -1, name: 1 })
    .lean();

  if (companies.length === 0) return [];

  const companyIds = companies.map((c) => c._id);

  const [buses, routes, tripCounts] = await Promise.all([
    Bus.find({ company: { $in: companyIds }, status: "active" })
      .select("company category name seatLayout.name")
      .lean(),
    Route.find({ company: { $in: companyIds }, isActive: true })
      .populate("origin", "city")
      .populate("destination", "city")
      .select("company origin destination")
      .lean(),
    Trip.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { company: { $in: companyIds }, status: "scheduled" } },
      { $group: { _id: "$company", count: { $sum: 1 } } },
    ]),
  ]);

  const busesByCompany = new Map<string, typeof buses>();
  for (const b of buses) {
    const key = b.company.toString();
    const list = busesByCompany.get(key) || [];
    list.push(b);
    busesByCompany.set(key, list);
  }

  const citiesByCompany = new Map<string, Set<string>>();
  const routeCountByCompany = new Map<string, number>();
  for (const r of routes) {
    const key = r.company.toString();
    routeCountByCompany.set(key, (routeCountByCompany.get(key) || 0) + 1);
    const citySet = citiesByCompany.get(key) || new Set<string>();
    const orig = r.origin as unknown as { city?: string } | null;
    const dest = r.destination as unknown as { city?: string } | null;
    if (orig?.city) citySet.add(orig.city);
    if (dest?.city) citySet.add(dest.city);
    citiesByCompany.set(key, citySet);
  }

  const tripsByCompany = new Map<string, number>(
    tripCounts.map((t) => [t._id.toString(), t.count]),
  );

  const requestedCoachTypes = filters?.coachType
    ? filters.coachType
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const enriched = companies.map((c) => {
    const key = c._id.toString();
    const companyBuses = busesByCompany.get(key) || [];
    const coachTypes = deriveCoachTypes(companyBuses);
    const coverageCities = Array.from(citiesByCompany.get(key) || []);

    return {
      ...c,
      fleetCount: companyBuses.length,
      routeCount: routeCountByCompany.get(key) || 0,
      activeTripCount: tripsByCompany.get(key) || 0,
      coachTypes,
      coverageCities,
    };
  });

  if (requestedCoachTypes.length > 0) {
    return enriched.filter((c) =>
      requestedCoachTypes.some((ct) => c.coachTypes.includes(ct as PublicCoachType)),
    );
  }

  return enriched;
}

export async function getPublicCompanyById(idOrSlug: string) {
  const filter: Record<string, unknown> = mongoose.isValidObjectId(idOrSlug)
    ? { _id: idOrSlug, status: "approved" }
    : { slug: idOrSlug.toLowerCase(), status: "approved" };

  const company = await Company.findOne(filter)
    .select(
      "_id name slug email phone address website counters description logo licenseNumber isVerified reservationPaymentDeadlineHours createdAt",
    )
    .lean();

  if (!company) {
    throw createHttpError(404, "Bus operator not found.");
  }

  const [buses, routes, upcomingTrips] = await Promise.all([
    Bus.find({ company: company._id, status: "active" })
      .select("_id name busNumber category totalSeats amenities seatLayout.name")
      .sort({ category: 1, name: 1 })
      .lean(),
    Route.find({ company: company._id, isActive: true })
      .populate("origin", "name city district")
      .populate("destination", "name city district")
      .select("_id name origin destination distanceKm estimatedDurationMinutes")
      .sort({ name: 1 })
      .lean(),
    Trip.find({ company: company._id, status: "scheduled" })
      .populate("bus", "_id name busNumber category totalSeats amenities images")
      .populate("route", "_id name origin destination distanceKm estimatedDurationMinutes")
      .populate({
        path: "route",
        populate: [
          { path: "origin", select: "name city" },
          { path: "destination", select: "name city" },
        ],
      })
      .select(
        "_id company bus route busCategory departureTime arrivalTime journeyDate baseFare totalSeats availableSeats status",
      )
      .sort({ journeyDate: 1, departureTime: 1 })
      .limit(8)
      .lean(),
  ]);

  const coachTypes = deriveCoachTypes(buses);
  const coverageSet = new Set<string>();
  for (const r of routes) {
    const orig = r.origin as unknown as { city?: string } | null;
    const dest = r.destination as unknown as { city?: string } | null;
    if (orig?.city) coverageSet.add(orig.city);
    if (dest?.city) coverageSet.add(dest.city);
  }

  const activeTripCount = await Trip.countDocuments({
    company: company._id,
    status: "scheduled",
  });

  return {
    ...company,
    coachTypes,
    coverageCities: Array.from(coverageSet),
    fleet: {
      totalBuses: buses.length,
      buses: buses.map((b) => ({
        _id: b._id,
        name: b.name,
        busNumber: b.busNumber,
        category: b.category,
        totalSeats: b.totalSeats,
        amenities: b.amenities,
        seatLayoutName: b.seatLayout?.name,
      })),
    },
    routes,
    activeTripCount,
    upcomingTrips: upcomingTrips.map((t) => ({
      ...t,
      company: {
        _id: company._id,
        name: company.name,
        slug: company.slug,
        logo: company.logo,
        isVerified: company.isVerified,
      },
    })),
  };
}
