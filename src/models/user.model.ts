import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export const USER_ROLES = ["passenger", "operator", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["active", "suspended", "pending"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface IUser {
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string;
  phone?: string;
  role: UserRole;
  status: UserStatus;
  companyId?: mongoose.Types.ObjectId;
  demoBalance: number;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    image: {
      type: String,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 20,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: "passenger",
      required: true,
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: "active",
      required: true,
    },
    companyId: {
      type: Schema.Types.ObjectId,
      ref: "Company",
    },
    demoBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    // Share Better Auth's MongoDB "user" collection to avoid duplicate user collections.
    collection: "user",
  },
);

userSchema.index({ role: 1, status: 1 });

export const User: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ||
  mongoose.model<IUser>("User", userSchema);

