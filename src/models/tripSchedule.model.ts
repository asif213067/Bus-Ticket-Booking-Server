import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";
import { BUS_CATEGORIES, type BusCategory } from "./bus.model.js";
import type { ITripPoint } from "./trip.model.js";

export const RECURRENCE_TYPES = ["daily", "weekly"] as const;
export type RecurrenceType = (typeof RECURRENCE_TYPES)[number];

export interface ITripSchedule {
  company: mongoose.Types.ObjectId;
  bus: mongoose.Types.ObjectId;
  route: mongoose.Types.ObjectId;
  busCategory: BusCategory;
  recurrenceType: RecurrenceType;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  daysOfWeek: number[];
  /** 24-hour Dhaka time "HH:mm" */
  departureTimeStr: string;
  durationMinutes: number;
  baseFare: number;
  boardingPoints: ITripPoint[];
  droppingPoints: ITripPoint[];
  validFrom: string;
  validUntil?: string;
  isActive: boolean;
  isDemo?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type TripScheduleDocument = HydratedDocument<ITripSchedule>;

const tripSchedulePointSchema = new Schema<ITripPoint>(
  {
    location: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
  },
  { _id: false },
);

const tripScheduleSchema = new Schema<ITripSchedule>(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    bus: {
      type: Schema.Types.ObjectId,
      ref: "Bus",
      required: true,
    },
    route: {
      type: Schema.Types.ObjectId,
      ref: "Route",
      required: true,
    },
    busCategory: {
      type: String,
      enum: BUS_CATEGORIES,
      required: true,
    },
    recurrenceType: {
      type: String,
      enum: RECURRENCE_TYPES,
      default: "daily",
      required: true,
    },
    daysOfWeek: {
      type: [Number],
      default: [0, 1, 2, 3, 4, 5, 6],
      validate: {
        validator(arr: number[]) {
          return (
            Array.isArray(arr) &&
            arr.length > 0 &&
            arr.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          );
        },
        message: "daysOfWeek must contain integers between 0 (Sun) and 6 (Sat).",
      },
    },
    departureTimeStr: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 15,
      max: 2880,
    },
    baseFare: {
      type: Number,
      required: true,
      min: 1,
    },
    boardingPoints: {
      type: [tripSchedulePointSchema],
      default: [],
    },
    droppingPoints: {
      type: [tripSchedulePointSchema],
      default: [],
    },
    validFrom: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    validUntil: {
      type: String,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

tripScheduleSchema.index({ company: 1, isActive: 1 });
tripScheduleSchema.index({ route: 1, isActive: 1 });
tripScheduleSchema.index({ bus: 1, departureTimeStr: 1 });

export const TripSchedule: Model<ITripSchedule> =
  (mongoose.models.TripSchedule as Model<ITripSchedule> | undefined) ||
  mongoose.model<ITripSchedule>("TripSchedule", tripScheduleSchema);
