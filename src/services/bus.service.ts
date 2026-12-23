import mongoose from "mongoose";
import type { AuthenticatedUser } from "../middleware/auth.middleware.js";
import {
  BOOKABLE_SEAT_TYPES,
  Bus,
  BUS_STATUSES,
  DECK_NAMES,
  SEAT_CELL_TYPES,
  type BusCategory,
  type BusStatus,
  type DeckName,
  type IBusDeck,
  type IBusLayoutCell,
  type IBusSeatLayout,
  type SeatCellType,
} from "../models/bus.model.js";
import { Company } from "../models/company.model.js";
import { createHttpError } from "../utils/httpError.js";

export interface SeatLayoutInput {
  name?: string;
  totalDecks: number;
  decks: Array<{
    deck: DeckName;
    rows: number;
    cols: number;
    cells: Array<{
      code?: string;
      type: SeatCellType;
      row: number;
      col: number;
      fareMultiplier?: number;
    }>;
  }>;
}

export interface CreateBusInput {
  company?: string;
  name: string;
  busNumber: string;
  category: BusCategory;
  amenities?: string[];
  images?: string[];
  seatLayout: SeatLayoutInput;
  status?: BusStatus;
}

export interface UpdateBusInput {
  name?: string;
  busNumber?: string;
  category?: BusCategory;
  amenities?: string[];
  images?: string[];
  seatLayout?: SeatLayoutInput;
  status?: BusStatus;
}

export interface ListBusesQuery {
  company?: string;
  category?: BusCategory;
  status?: BusStatus;
}

function isBookableType(type: SeatCellType): boolean {
  return (BOOKABLE_SEAT_TYPES as readonly string[]).includes(type);
}

/** Validate seat/berth layout structure, coordinates, deck rules, and unique identifiers. */
export function validateAndNormalizeSeatLayout(
  category: BusCategory,
  layout: SeatLayoutInput,
): { seatLayout: IBusSeatLayout; totalSeats: number } {
  if (layout.totalDecks !== 1 && layout.totalDecks !== 2) {
    throw createHttpError(400, "totalDecks must be 1 (single-deck) or 2 (double-deck).");
  }

  if (!Array.isArray(layout.decks) || layout.decks.length !== layout.totalDecks) {
    throw createHttpError(
      400,
      `decks array must contain exactly ${layout.totalDecks} deck configuration(s).`,
    );
  }

  const seenDecks = new Set<DeckName>();
  const seenSeatCodes = new Set<string>();
  const normalizedDecks: IBusDeck[] = [];
  let totalSeats = 0;
  let sleeperBerthCount = 0;

  for (const deckInput of layout.decks) {
    if (!DECK_NAMES.includes(deckInput.deck)) {
      throw createHttpError(400, `Invalid deck "${deckInput.deck}". Allowed: ${DECK_NAMES.join(", ")}.`);
    }
    if (seenDecks.has(deckInput.deck)) {
      throw createHttpError(400, `Duplicate deck "${deckInput.deck}" in seat layout.`);
    }
    seenDecks.add(deckInput.deck);

    if (
      !Number.isInteger(deckInput.rows) ||
      deckInput.rows < 1 ||
      deckInput.rows > 30 ||
      !Number.isInteger(deckInput.cols) ||
      deckInput.cols < 1 ||
      deckInput.cols > 10
    ) {
      throw createHttpError(
        400,
        `Deck "${deckInput.deck}" rows (1-30) and cols (1-10) must be valid integers.`,
      );
    }

    if (!Array.isArray(deckInput.cells) || deckInput.cells.length === 0) {
      throw createHttpError(400, `Deck "${deckInput.deck}" must contain at least one cell.`);
    }

    const seenCoords = new Set<string>();
    const normalizedCells: IBusLayoutCell[] = [];

    for (const cell of deckInput.cells) {
      if (!SEAT_CELL_TYPES.includes(cell.type)) {
        throw createHttpError(
          400,
          `Invalid cell type "${cell.type}". Allowed: ${SEAT_CELL_TYPES.join(", ")}.`,
        );
      }

      if (
        !Number.isInteger(cell.row) ||
        cell.row < 1 ||
        cell.row > deckInput.rows ||
        !Number.isInteger(cell.col) ||
        cell.col < 1 ||
        cell.col > deckInput.cols
      ) {
        throw createHttpError(
          400,
          `Cell position (row ${cell.row}, col ${cell.col}) is out of bounds for deck "${deckInput.deck}" (${deckInput.rows}x${deckInput.cols}).`,
        );
      }

      const coordKey = `${cell.row}:${cell.col}`;
      if (seenCoords.has(coordKey)) {
        throw createHttpError(
          400,
          `Duplicate cell position (row ${cell.row}, col ${cell.col}) in deck "${deckInput.deck}".`,
        );
      }
      seenCoords.add(coordKey);

      const bookable = isBookableType(cell.type);
      const trimmedCode = cell.code?.trim();

      if (bookable) {
        if (!trimmedCode) {
          throw createHttpError(
            400,
            `Bookable ${cell.type} at (row ${cell.row}, col ${cell.col}) in deck "${deckInput.deck}" must have a seat/berth code.`,
          );
        }

        const codeKey = trimmedCode.toUpperCase();
        if (seenSeatCodes.has(codeKey)) {
          throw createHttpError(
            400,
            `Duplicate seat/berth identifier "${trimmedCode}" in bus layout.`,
          );
        }
        seenSeatCodes.add(codeKey);
        totalSeats += 1;

        if (cell.type === "single_berth" || cell.type === "double_berth") {
          sleeperBerthCount += 1;
        }
      }

      const fareMultiplier = cell.fareMultiplier ?? 1;
      if (typeof fareMultiplier !== "number" || fareMultiplier < 0.1) {
        throw createHttpError(400, "fareMultiplier must be a number >= 0.1.");
      }

      normalizedCells.push({
        ...(trimmedCode ? { code: trimmedCode } : {}),
        type: cell.type,
        row: cell.row,
        col: cell.col,
        isBookable: bookable,
        fareMultiplier,
      });
    }

    normalizedDecks.push({
      deck: deckInput.deck,
      rows: deckInput.rows,
      cols: deckInput.cols,
      cells: normalizedCells,
    });
  }

  if (layout.totalDecks === 1 && !seenDecks.has("lower")) {
    throw createHttpError(400, 'Single-deck layout must use the "lower" deck.');
  }
  if (layout.totalDecks === 2 && (!seenDecks.has("lower") || !seenDecks.has("upper"))) {
    throw createHttpError(400, 'Multi-deck layout must include both "lower" and "upper" decks.');
  }

  if (totalSeats < 1) {
    throw createHttpError(400, "Seat layout must contain at least 1 bookable seat or berth.");
  }

  if (category === "ac_sleeper" && sleeperBerthCount < 1) {
    throw createHttpError(
      400,
      'AC Sleeper bus layout must include at least one "single_berth" or "double_berth".',
    );
  }

  return {
    seatLayout: {
      ...(layout.name?.trim() ? { name: layout.name.trim() } : {}),
      totalDecks: layout.totalDecks,
      decks: normalizedDecks,
    },
    totalSeats,
  };
}

/** Generate standard 2x2 seating layout template for Non-AC and AC buses. */
function buildStandardSeatingLayout(name: string, seatRows = 10): SeatLayoutInput {
  const cells: SeatLayoutInput["decks"][number]["cells"] = [
    { type: "door", row: 1, col: 1 },
    { type: "empty", row: 1, col: 2 },
    { type: "aisle", row: 1, col: 3 },
    { type: "empty", row: 1, col: 4 },
    { type: "driver", row: 1, col: 5 },
  ];

  const rowLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let i = 0; i < seatRows; i++) {
    const rowNum = i + 2;
    const prefix = rowLetters[i] ?? `R${i + 1}`;
    cells.push(
      { code: `${prefix}1`, type: "seat", row: rowNum, col: 1 },
      { code: `${prefix}2`, type: "seat", row: rowNum, col: 2 },
      { type: "aisle", row: rowNum, col: 3 },
      { code: `${prefix}3`, type: "seat", row: rowNum, col: 4 },
      { code: `${prefix}4`, type: "seat", row: rowNum, col: 5 },
    );
  }

  return {
    name,
    totalDecks: 1,
    decks: [{ deck: "lower", rows: seatRows + 1, cols: 5, cells }],
  };
}

/** Generate 2-deck AC Sleeper template (Lower + Upper decks). */
function buildSleeperLayout(berthRows = 5): SeatLayoutInput {
  const lowerCells: SeatLayoutInput["decks"][number]["cells"] = [
    { type: "door", row: 1, col: 1 },
    { type: "stairs", row: 1, col: 2 },
    { type: "aisle", row: 1, col: 3 },
    { type: "driver", row: 1, col: 4 },
  ];
  const upperCells: SeatLayoutInput["decks"][number]["cells"] = [
    { type: "stairs", row: 1, col: 1 },
    { type: "aisle", row: 1, col: 2 },
    { type: "empty", row: 1, col: 3 },
    { type: "empty", row: 1, col: 4 },
  ];

  for (let i = 0; i < berthRows; i++) {
    const rowNum = i + 2;
    const idx = i + 1;
    lowerCells.push(
      { code: `L${idx}A`, type: "single_berth", row: rowNum, col: 1 },
      { type: "aisle", row: rowNum, col: 2 },
      { code: `L${idx}B`, type: "single_berth", row: rowNum, col: 3 },
      { code: `L${idx}C`, type: "single_berth", row: rowNum, col: 4 },
    );
    upperCells.push(
      { code: `U${idx}A`, type: "single_berth", row: rowNum, col: 1 },
      { type: "aisle", row: rowNum, col: 2 },
      { code: `U${idx}B`, type: "single_berth", row: rowNum, col: 3 },
      { code: `U${idx}C`, type: "single_berth", row: rowNum, col: 4 },
    );
  }

  return {
    name: "Standard 2-Deck AC Sleeper",
    totalDecks: 2,
    decks: [
      { deck: "lower", rows: berthRows + 1, cols: 4, cells: lowerCells },
      { deck: "upper", rows: berthRows + 1, cols: 4, cells: upperCells },
    ],
  };
}

export function getDefaultSeatLayoutTemplates() {
  return {
    non_ac: buildStandardSeatingLayout("Standard Non-AC 2x2 (40 Seats)", 10),
    ac: buildStandardSeatingLayout("Standard AC 2x2 (40 Seats)", 10),
    ac_sleeper: buildSleeperLayout(5),
  };
}

async function resolveTargetCompanyId(
  actor: AuthenticatedUser,
  requestedCompanyId?: string,
): Promise<string> {
  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company) {
      throw createHttpError(404, "Operator company profile not found.");
    }
    if (company.status !== "approved") {
      throw createHttpError(
        403,
        `Cannot manage buses while company status is "${company.status}".`,
      );
    }
    if (requestedCompanyId && requestedCompanyId !== company._id.toString()) {
      throw createHttpError(403, "Operators cannot manage buses for another company.");
    }
    return company._id.toString();
  }

  if (!requestedCompanyId || !mongoose.isValidObjectId(requestedCompanyId)) {
    throw createHttpError(400, "A valid company ID is required.");
  }

  const company = await Company.findById(requestedCompanyId).lean();
  if (!company) {
    throw createHttpError(404, "Company not found.");
  }
  return company._id.toString();
}

async function findBusWithAccessCheck(actor: AuthenticatedUser, busId: string) {
  if (!mongoose.isValidObjectId(busId)) {
    throw createHttpError(400, "Invalid bus ID.");
  }

  const bus = await Bus.findById(busId);
  if (!bus) {
    throw createHttpError(404, "Bus not found.");
  }

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company || bus.company.toString() !== company._id.toString()) {
      throw createHttpError(403, "Forbidden. You can only manage buses belonging to your own company.");
    }
    if (company.status !== "approved") {
      throw createHttpError(403, `Cannot manage buses while company status is "${company.status}".`);
    }
  }

  return bus;
}

export async function createBus(actor: AuthenticatedUser, input: CreateBusInput) {
  const companyId = await resolveTargetCompanyId(actor, input.company);
  const trimmedNumber = input.busNumber.trim();

  const duplicate = await Bus.findOne({
    company: companyId,
    busNumber: trimmedNumber,
  }).lean();
  if (duplicate) {
    throw createHttpError(409, `Bus number "${trimmedNumber}" already exists in this company.`);
  }

  const { seatLayout, totalSeats } = validateAndNormalizeSeatLayout(
    input.category,
    input.seatLayout,
  );

  return Bus.create({
    company: companyId,
    name: input.name.trim(),
    busNumber: trimmedNumber,
    category: input.category,
    amenities: input.amenities ?? [],
    images: input.images ?? [],
    seatLayout,
    totalSeats,
    status: input.status ?? "active",
  });
}

export async function listBuses(actor: AuthenticatedUser, query: ListBusesQuery) {
  const filter: Record<string, unknown> = {};

  if (actor.role === "operator") {
    const company = await Company.findOne({ owner: actor.id }).lean();
    if (!company) {
      throw createHttpError(404, "Operator company profile not found.");
    }
    filter.company = company._id;
  } else if (query.company) {
    if (!mongoose.isValidObjectId(query.company)) {
      throw createHttpError(400, "Invalid company ID filter.");
    }
    filter.company = query.company;
  }

  if (query.category) filter.category = query.category;
  if (query.status) filter.status = query.status;

  return Bus.find(filter)
    .populate("company", "name slug status isVerified")
    .select("-__v")
    .sort({ createdAt: -1 })
    .lean();
}

export async function getBusById(actor: AuthenticatedUser, busId: string) {
  const bus = await findBusWithAccessCheck(actor, busId);
  return Bus.findById(bus._id)
    .populate("company", "name slug status isVerified")
    .select("-__v")
    .lean();
}

export async function updateBus(
  actor: AuthenticatedUser,
  busId: string,
  input: UpdateBusInput,
) {
  const bus = await findBusWithAccessCheck(actor, busId);

  if (input.busNumber !== undefined) {
    const trimmedNumber = input.busNumber.trim();
    const conflict = await Bus.findOne({
      _id: { $ne: bus._id },
      company: bus.company,
      busNumber: trimmedNumber,
    }).lean();
    if (conflict) {
      throw createHttpError(409, `Bus number "${trimmedNumber}" already exists in this company.`);
    }
    bus.busNumber = trimmedNumber;
  }

  const nextCategory = input.category ?? bus.category;
  if (input.seatLayout !== undefined) {
    const { seatLayout, totalSeats } = validateAndNormalizeSeatLayout(
      nextCategory,
      input.seatLayout,
    );
    bus.seatLayout = seatLayout;
    bus.totalSeats = totalSeats;
  } else if (input.category !== undefined && input.category !== bus.category) {
    // Re-validate existing layout against the new category (e.g. changing to ac_sleeper)
    const { totalSeats } = validateAndNormalizeSeatLayout(nextCategory, bus.seatLayout);
    bus.totalSeats = totalSeats;
  }

  if (input.name !== undefined) bus.name = input.name.trim();
  if (input.category !== undefined) bus.category = input.category;
  if (input.amenities !== undefined) bus.amenities = input.amenities;
  if (input.images !== undefined) bus.images = input.images;
  if (input.status !== undefined) bus.status = input.status;

  await bus.save();
  return bus;
}

export async function updateBusLayout(
  actor: AuthenticatedUser,
  busId: string,
  layout: SeatLayoutInput,
) {
  const bus = await findBusWithAccessCheck(actor, busId);
  const { seatLayout, totalSeats } = validateAndNormalizeSeatLayout(bus.category, layout);
  bus.seatLayout = seatLayout;
  bus.totalSeats = totalSeats;
  await bus.save();
  return bus;
}

export async function updateBusStatus(
  actor: AuthenticatedUser,
  busId: string,
  status: BusStatus,
) {
  if (!BUS_STATUSES.includes(status)) {
    throw createHttpError(400, `Invalid status. Allowed: ${BUS_STATUSES.join(", ")}.`);
  }
  const bus = await findBusWithAccessCheck(actor, busId);
  bus.status = status;
  await bus.save();
  return bus;
}

export async function deleteBus(actor: AuthenticatedUser, busId: string) {
  const bus = await findBusWithAccessCheck(actor, busId);
  await bus.deleteOne();
}
