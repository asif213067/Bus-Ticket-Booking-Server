import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export const REFUND_STATUSES = ["completed", "failed"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export interface IRefund {
  refundId: string;
  booking: mongoose.Types.ObjectId;
  payment: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  company: mongoose.Types.ObjectId;
  originalAmount: number;
  cancellationCharge: number;
  refundAmount: number;
  refundPercentage: number;
  status: RefundStatus;
  creditedTo: "demo_balance";
  processedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type RefundDocument = HydratedDocument<IRefund>;

const refundSchema = new Schema<IRefund>(
  {
    refundId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      unique: true,
    },
    payment: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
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
    originalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    cancellationCharge: {
      type: Number,
      required: true,
      min: 0,
    },
    refundAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    refundPercentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    status: {
      type: String,
      enum: REFUND_STATUSES,
      default: "completed",
      required: true,
    },
    creditedTo: {
      type: String,
      default: "demo_balance",
      required: true,
    },
    processedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

refundSchema.index({ user: 1, createdAt: -1 });
refundSchema.index({ company: 1, createdAt: -1 });

export const Refund: Model<IRefund> =
  (mongoose.models.Refund as Model<IRefund> | undefined) ||
  mongoose.model<IRefund>("Refund", refundSchema);
