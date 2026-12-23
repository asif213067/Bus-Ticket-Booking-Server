import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export const COMPANY_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "suspended",
] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export interface ICompany {
  name: string;
  slug: string;
  owner: mongoose.Types.ObjectId;
  email: string;
  phone: string;
  address?: string;
  website?: string;
  counters?: string[];
  description?: string;
  logo?: string;
  licenseNumber?: string;
  status: CompanyStatus;
  isVerified: boolean;
  rejectionReason?: string;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  reservationPaymentDeadlineHours: number;
  createdAt: Date;
  updatedAt: Date;
}

export type CompanyDocument = HydratedDocument<ICompany>;

const companySchema = new Schema<ICompany>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    address: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    website: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    counters: {
      type: [String],
      default: [],
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    logo: {
      type: String,
      trim: true,
    },
    licenseNumber: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    status: {
      type: String,
      enum: COMPANY_STATUSES,
      default: "pending",
      required: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
      required: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    reviewedAt: {
      type: Date,
    },
    reservationPaymentDeadlineHours: {
      type: Number,
      default: 48,
      min: 1,
      max: 168,
    },
  },
  {
    timestamps: true,
  },
);

companySchema.index({ status: 1, isVerified: 1 });

export const Company: Model<ICompany> =
  (mongoose.models.Company as Model<ICompany> | undefined) ||
  mongoose.model<ICompany>("Company", companySchema);
