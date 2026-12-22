import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export interface IRouteStop {
  location: mongoose.Types.ObjectId;
  order: number;
  distanceFromOriginKm?: number;
  estimatedMinutesFromOrigin?: number;
  isBoardingAllowed: boolean;
  isDroppingAllowed: boolean;
}

export interface IRoute {
  company: mongoose.Types.ObjectId;
  name: string;
  origin: mongoose.Types.ObjectId;
  destination: mongoose.Types.ObjectId;
  stops: IRouteStop[];
  distanceKm?: number;
  estimatedDurationMinutes?: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type RouteDocument = HydratedDocument<IRoute>;

const routeStopSchema = new Schema<IRouteStop>(
  {
    location: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    order: {
      type: Number,
      required: true,
      min: 1,
    },
    distanceFromOriginKm: {
      type: Number,
      min: 0,
    },
    estimatedMinutesFromOrigin: {
      type: Number,
      min: 0,
    },
    isBoardingAllowed: {
      type: Boolean,
      default: true,
      required: true,
    },
    isDroppingAllowed: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  { _id: false },
);

const routeSchema = new Schema<IRoute>(
  {
    company: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    origin: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    destination: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    stops: {
      type: [routeStopSchema],
      default: [],
    },
    distanceKm: {
      type: Number,
      min: 0,
    },
    estimatedDurationMinutes: {
      type: Number,
      min: 1,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

routeSchema.index({ company: 1, name: 1 }, { unique: true });
routeSchema.index({ origin: 1, destination: 1, isActive: 1 });
routeSchema.index({ "stops.location": 1 });

export const Route: Model<IRoute> =
  (mongoose.models.Route as Model<IRoute> | undefined) ||
  mongoose.model<IRoute>("Route", routeSchema);
