import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";
import {
  BOOKING_CHANNELS,
  PAYMENT_STATUSES,
  type BookingChannel,
  type PaymentStatus,
} from "./booking.model.js";

export const PAYMENT_METHODS = [
  "bkash",
  "nagad",
  "rocket",
  "card",
  "cash",
  "sslcommerz",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface IPayment {
  paymentId: string;
  booking: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  company: mongoose.Types.ObjectId;
  channel: BookingChannel;
  method: PaymentMethod;
  transactionRef: string;
  amount: number;
  currency: "BDT";
  status: PaymentStatus;
  isSimulated: boolean;
  gatewayProvider?: "sslcommerz";
  gatewaySessionKey?: string;
  gatewayValId?: string;
  gatewayBankTranId?: string;
  gatewayCardType?: string;
  failureReason?: string;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentDocument = HydratedDocument<IPayment>;

const paymentSchema = new Schema<IPayment>(
  {
    paymentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    channel: {
      type: String,
      enum: BOOKING_CHANNELS,
      default: "online",
      required: true,
    },
    method: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
    },
    transactionRef: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "BDT",
      required: true,
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "pending",
      required: true,
    },
    isSimulated: {
      type: Boolean,
      default: true,
      required: true,
    },
    gatewayProvider: {
      type: String,
      enum: ["sslcommerz"],
    },
    gatewaySessionKey: {
      type: String,
      trim: true,
    },
    gatewayValId: {
      type: String,
      trim: true,
    },
    gatewayBankTranId: {
      type: String,
      trim: true,
    },
    gatewayCardType: {
      type: String,
      trim: true,
    },
    failureReason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    paidAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

paymentSchema.index({ booking: 1, createdAt: -1 });
paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ company: 1, status: 1, createdAt: -1 });

export const Payment: Model<IPayment> =
  (mongoose.models.Payment as Model<IPayment> | undefined) ||
  mongoose.model<IPayment>("Payment", paymentSchema);
