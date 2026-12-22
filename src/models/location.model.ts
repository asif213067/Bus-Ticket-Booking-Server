import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export const LOCATION_TYPES = [
  "city",
  "terminal",
  "boarding_point",
  "dropping_point",
] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export interface ILocation {
  name: string;
  city: string;
  type: LocationType;
  district?: string;
  address?: string;
  isActive: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type LocationDocument = HydratedDocument<ILocation>;

const locationSchema = new Schema<ILocation>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    type: {
      type: String,
      enum: LOCATION_TYPES,
      default: "city",
      required: true,
    },
    district: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    address: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

locationSchema.index({ name: 1, city: 1, type: 1 }, { unique: true });
locationSchema.index({ city: 1, isActive: 1 });

export const Location: Model<ILocation> =
  (mongoose.models.Location as Model<ILocation> | undefined) ||
  mongoose.model<ILocation>("Location", locationSchema);
