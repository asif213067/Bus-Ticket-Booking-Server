import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";
import { BOOKABLE_SEAT_TYPES, DECK_NAMES, type DeckName } from "./bus.model.js";
import { type BookableSeatType } from "./trip.model.js";

export const BOOKING_CHANNELS = ["online", "counter"] as const;
export type BookingChannel = (typeof BOOKING_CHANNELS)[number];

export const BOOKING_FOR_OPTIONS = ["myself", "someone_else"] as const;
export type BookingForOption = (typeof BOOKING_FOR_OPTIONS)[number];

export const BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "cancelled",
  "completed",
  "expired",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "pending",
  "successful",
  "failed",
  "refunded",
  "partially_refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface IBookingSeatSnapshot {
  code: string;
  deck: DeckName;
  type: BookableSeatType;
  fare: number;
}

export interface IPassengerSnapshot {
  name: string;
  phone: string;
}

export interface IBooking {
  bookingReference: string;
  bookedBy: mongoose.Types.ObjectId;
  company: mongoose.Types.ObjectId;
  trip: mongoose.Types.ObjectId;
  bookingChannel: BookingChannel;
  bookingFor: BookingForOption;
  passenger: IPassengerSnapshot;
  boardingPoint?: mongoose.Types.ObjectId;
  droppingPoint?: mongoose.Types.ObjectId;
  seats: IBookingSeatSnapshot[];
  subtotalFare: number;
  serviceCharge: number;
  totalAmount: number;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  reservationExpiresAt: Date;
  qrPayload?: string;
  confirmedAt?: Date;
  cancelledAt?: Date;
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BookingDocument = HydratedDocument<IBooking>;

const bookingSeatSnapshotSchema = new Schema<IBookingSeatSnapshot>(
  {
    code: { type: String, required: true, trim: true },
    deck: { type: String, enum: DECK_NAMES, required: true },
    type: { type: String, enum: BOOKABLE_SEAT_TYPES, required: true },
    fare: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const passengerSnapshotSchema = new Schema<IPassengerSnapshot>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    phone: { type: String, required: true, trim: true, minlength: 6, maxlength: 20 },
  },
  { _id: false },
);

const bookingSchema = new Schema<IBooking>(
  {
    bookingReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    bookedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    trip: {
      type: Schema.Types.ObjectId,
      ref: "Trip",
      required: true,
    },
    bookingChannel: {
      type: String,
      enum: BOOKING_CHANNELS,
      default: "online",
      required: true,
    },
    bookingFor: {
      type: String,
      enum: BOOKING_FOR_OPTIONS,
      default: "myself",
      required: true,
    },
    passenger: {
      type: passengerSnapshotSchema,
      required: true,
    },
    boardingPoint: {
      type: Schema.Types.ObjectId,
      ref: "Location",
    },
    droppingPoint: {
      type: Schema.Types.ObjectId,
      ref: "Location",
    },
    seats: {
      type: [bookingSeatSnapshotSchema],
      required: true,
    },
    subtotalFare: {
      type: Number,
      required: true,
      min: 0,
    },
    serviceCharge: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    bookingStatus: {
      type: String,
      enum: BOOKING_STATUSES,
      default: "pending",
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "pending",
      required: true,
    },
    reservationExpiresAt: {
      type: Date,
      required: true,
    },
    qrPayload: {
      type: String,
    },
    confirmedAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
  },
  {
    timestamps: true,
  },
);

bookingSchema.index({ bookedBy: 1, bookingStatus: 1, createdAt: -1 });
bookingSchema.index({ company: 1, bookingStatus: 1, createdAt: -1 });
bookingSchema.index({ trip: 1, bookingStatus: 1 });
bookingSchema.index({ bookingStatus: 1, reservationExpiresAt: 1 });

export const Booking: Model<IBooking> =
  (mongoose.models.Booking as Model<IBooking> | undefined) ||
  mongoose.model<IBooking>("Booking", bookingSchema);
