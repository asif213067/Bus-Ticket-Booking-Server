import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";
import {
  BOOKABLE_SEAT_TYPES,
  BUS_CATEGORIES,
  DECK_NAMES,
  type BusCategory,
  type DeckName,
} from "./bus.model.js";

export const TRIP_STATUSES = [
  "scheduled",
  "boarding",
  "departed",
  "completed",
  "cancelled",
] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const SEAT_INVENTORY_STATUSES = [
  "available",
  "reserved",
  "booked",
  "locked",
] as const;
export type SeatInventoryStatus = (typeof SEAT_INVENTORY_STATUSES)[number];

export type BookableSeatType = (typeof BOOKABLE_SEAT_TYPES)[number];

export interface ITripSeat {
  code: string;
  deck: DeckName;
  type: BookableSeatType;
  row: number;
  col: number;
  fare: number;
  status: SeatInventoryStatus;
  lockedBy?: mongoose.Types.ObjectId;
  lockReason?: string;
  lockedAt?: Date;
  reservedUntil?: Date;
  bookingId?: mongoose.Types.ObjectId;
}

export interface ITripPoint {
  location: mongoose.Types.ObjectId;
  time?: Date;
}

export interface ITrip {
  company: mongoose.Types.ObjectId;
  bus: mongoose.Types.ObjectId;
  route: mongoose.Types.ObjectId;
  schedule?: mongoose.Types.ObjectId;
  busCategory: BusCategory;
  departureTime: Date;
  arrivalTime: Date;
  journeyDate: string;
  baseFare: number;
  boardingPoints: ITripPoint[];
  droppingPoints: ITripPoint[];
  seatInventory: ITripSeat[];
  totalSeats: number;
  availableSeats: number;
  status: TripStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type TripDocument = HydratedDocument<ITrip>;

const tripSeatSchema = new Schema<ITripSeat>(
  {
    code: {
      type: String,
      required: true,
      trim: true,
    },
    deck: {
      type: String,
      enum: DECK_NAMES,
      required: true,
    },
    type: {
      type: String,
      enum: BOOKABLE_SEAT_TYPES,
      required: true,
    },
    row: {
      type: Number,
      required: true,
      min: 1,
    },
    col: {
      type: Number,
      required: true,
      min: 1,
    },
    fare: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: SEAT_INVENTORY_STATUSES,
      default: "available",
      required: true,
    },
    lockedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    lockReason: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    lockedAt: {
      type: Date,
    },
    reservedUntil: {
      type: Date,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
    },
  },
  { _id: false },
);

const tripPointSchema = new Schema<ITripPoint>(
  {
    location: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    time: {
      type: Date,
    },
  },
  { _id: false },
);

const tripSchema = new Schema<ITrip>(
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
    schedule: {
      type: Schema.Types.ObjectId,
      ref: "TripSchedule",
    },
    busCategory: {
      type: String,
      enum: BUS_CATEGORIES,
      required: true,
    },
    departureTime: {
      type: Date,
      required: true,
    },
    arrivalTime: {
      type: Date,
      required: true,
    },
    journeyDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    baseFare: {
      type: Number,
      required: true,
      min: 1,
    },
    boardingPoints: {
      type: [tripPointSchema],
      default: [],
    },
    droppingPoints: {
      type: [tripPointSchema],
      default: [],
    },
    seatInventory: {
      type: [tripSeatSchema],
      required: true,
    },
    totalSeats: {
      type: Number,
      required: true,
      min: 1,
    },
    availableSeats: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: TRIP_STATUSES,
      default: "scheduled",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

tripSchema.index({ journeyDate: 1, status: 1, departureTime: 1 });
tripSchema.index({ company: 1, departureTime: 1 });
tripSchema.index({ bus: 1, departureTime: 1 });
tripSchema.index({ route: 1, journeyDate: 1 });
tripSchema.index(
  { schedule: 1, journeyDate: 1 },
  {
    unique: true,
    partialFilterExpression: { schedule: { $exists: true } },
  },
);

export const Trip: Model<ITrip> =
  (mongoose.models.Trip as Model<ITrip> | undefined) ||
  mongoose.model<ITrip>("Trip", tripSchema);
