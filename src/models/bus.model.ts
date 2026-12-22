import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export const BUS_CATEGORIES = ["non_ac", "ac", "ac_sleeper"] as const;
export type BusCategory = (typeof BUS_CATEGORIES)[number];

export const BUS_STATUSES = ["active", "maintenance", "inactive"] as const;
export type BusStatus = (typeof BUS_STATUSES)[number];

export const DECK_NAMES = ["lower", "upper"] as const;
export type DeckName = (typeof DECK_NAMES)[number];

export const BOOKABLE_SEAT_TYPES = [
  "seat",
  "single_berth",
  "double_berth",
] as const;

export const SEAT_CELL_TYPES = [
  ...BOOKABLE_SEAT_TYPES,
  "aisle",
  "empty",
  "driver",
  "door",
  "stairs",
] as const;
export type SeatCellType = (typeof SEAT_CELL_TYPES)[number];

export interface IBusLayoutCell {
  code?: string;
  type: SeatCellType;
  row: number;
  col: number;
  isBookable: boolean;
  fareMultiplier: number;
}

export interface IBusDeck {
  deck: DeckName;
  rows: number;
  cols: number;
  cells: IBusLayoutCell[];
}

export interface IBusSeatLayout {
  name?: string;
  totalDecks: number;
  decks: IBusDeck[];
}

export interface IBus {
  company: mongoose.Types.ObjectId;
  name: string;
  busNumber: string;
  category: BusCategory;
  amenities: string[];
  images: string[];
  seatLayout: IBusSeatLayout;
  totalSeats: number;
  status: BusStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type BusDocument = HydratedDocument<IBus>;

const layoutCellSchema = new Schema<IBusLayoutCell>(
  {
    code: {
      type: String,
      trim: true,
      maxlength: 20,
    },
    type: {
      type: String,
      enum: SEAT_CELL_TYPES,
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
    isBookable: {
      type: Boolean,
      required: true,
    },
    fareMultiplier: {
      type: Number,
      default: 1,
      min: 0.1,
    },
  },
  { _id: false },
);

const deckSchema = new Schema<IBusDeck>(
  {
    deck: {
      type: String,
      enum: DECK_NAMES,
      required: true,
    },
    rows: {
      type: Number,
      required: true,
      min: 1,
      max: 30,
    },
    cols: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
    },
    cells: {
      type: [layoutCellSchema],
      required: true,
    },
  },
  { _id: false },
);

const seatLayoutSchema = new Schema<IBusSeatLayout>(
  {
    name: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    totalDecks: {
      type: Number,
      required: true,
      min: 1,
      max: 2,
    },
    decks: {
      type: [deckSchema],
      required: true,
    },
  },
  { _id: false },
);

const busSchema = new Schema<IBus>(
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
      maxlength: 120,
    },
    busNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    category: {
      type: String,
      enum: BUS_CATEGORIES,
      required: true,
    },
    amenities: {
      type: [String],
      default: [],
    },
    images: {
      type: [String],
      default: [],
    },
    seatLayout: {
      type: seatLayoutSchema,
      required: true,
    },
    totalSeats: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: BUS_STATUSES,
      default: "active",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

busSchema.index({ company: 1, busNumber: 1 }, { unique: true });
busSchema.index({ company: 1, status: 1, category: 1 });

export const Bus: Model<IBus> =
  (mongoose.models.Bus as Model<IBus> | undefined) ||
  mongoose.model<IBus>("Bus", busSchema);
