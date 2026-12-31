import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { Bus, type BusCategory } from "../models/bus.model.js";
import { Company } from "../models/company.model.js";
import { Location } from "../models/location.model.js";
import { Route } from "../models/route.model.js";
import { Trip, type ITripSeat } from "../models/trip.model.js";
import { TripSchedule } from "../models/tripSchedule.model.js";
import { User } from "../models/user.model.js";
import {
  getDefaultSeatLayoutTemplates,
  validateAndNormalizeSeatLayout,
} from "../services/bus.service.js";

/**
 * Idempotent seed script for Pathik's permanent Bangladesh intercity network
 * (64 districts, 22 real operators, buses, multi-stop routes) plus illustrative
 * demo schedules. Preserves all existing production records.
 */

const DISTRICTS_64: Array<{ city: string; division: string }> = [
  // Dhaka Division (13)
  { city: "Dhaka", division: "Dhaka" },
  { city: "Faridpur", division: "Dhaka" },
  { city: "Gazipur", division: "Dhaka" },
  { city: "Gopalganj", division: "Dhaka" },
  { city: "Kishoreganj", division: "Dhaka" },
  { city: "Madaripur", division: "Dhaka" },
  { city: "Manikganj", division: "Dhaka" },
  { city: "Munshiganj", division: "Dhaka" },
  { city: "Narayanganj", division: "Dhaka" },
  { city: "Narsingdi", division: "Dhaka" },
  { city: "Rajbari", division: "Dhaka" },
  { city: "Shariatpur", division: "Dhaka" },
  { city: "Tangail", division: "Dhaka" },
  // Chattogram Division (11)
  { city: "Bandarban", division: "Chattogram" },
  { city: "Brahmanbaria", division: "Chattogram" },
  { city: "Chandpur", division: "Chattogram" },
  { city: "Chattogram", division: "Chattogram" },
  { city: "Cox's Bazar", division: "Chattogram" },
  { city: "Cumilla", division: "Chattogram" },
  { city: "Feni", division: "Chattogram" },
  { city: "Khagrachhari", division: "Chattogram" },
  { city: "Lakshmipur", division: "Chattogram" },
  { city: "Noakhali", division: "Chattogram" },
  { city: "Rangamati", division: "Chattogram" },
  // Rajshahi Division (8)
  { city: "Bogura", division: "Rajshahi" },
  { city: "Chapainawabganj", division: "Rajshahi" },
  { city: "Joypurhat", division: "Rajshahi" },
  { city: "Naogaon", division: "Rajshahi" },
  { city: "Natore", division: "Rajshahi" },
  { city: "Pabna", division: "Rajshahi" },
  { city: "Rajshahi", division: "Rajshahi" },
  { city: "Sirajganj", division: "Rajshahi" },
  // Khulna Division (10)
  { city: "Bagerhat", division: "Khulna" },
  { city: "Chuadanga", division: "Khulna" },
  { city: "Jashore", division: "Khulna" },
  { city: "Jhenaidah", division: "Khulna" },
  { city: "Khulna", division: "Khulna" },
  { city: "Kushtia", division: "Khulna" },
  { city: "Magura", division: "Khulna" },
  { city: "Meherpur", division: "Khulna" },
  { city: "Narail", division: "Khulna" },
  { city: "Satkhira", division: "Khulna" },
  // Barishal Division (6)
  { city: "Barguna", division: "Barishal" },
  { city: "Barishal", division: "Barishal" },
  { city: "Bhola", division: "Barishal" },
  { city: "Jhalokati", division: "Barishal" },
  { city: "Patuakhali", division: "Barishal" },
  { city: "Pirojpur", division: "Barishal" },
  // Sylhet Division (4)
  { city: "Habiganj", division: "Sylhet" },
  { city: "Moulvibazar", division: "Sylhet" },
  { city: "Sunamganj", division: "Sylhet" },
  { city: "Sylhet", division: "Sylhet" },
  // Rangpur Division (8)
  { city: "Dinajpur", division: "Rangpur" },
  { city: "Gaibandha", division: "Rangpur" },
  { city: "Kurigram", division: "Rangpur" },
  { city: "Lalmonirhat", division: "Rangpur" },
  { city: "Nilphamari", division: "Rangpur" },
  { city: "Panchagarh", division: "Rangpur" },
  { city: "Rangpur", division: "Rangpur" },
  { city: "Thakurgaon", division: "Rangpur" },
  // Mymensingh Division (4)
  { city: "Jamalpur", division: "Mymensingh" },
  { city: "Mymensingh", division: "Mymensingh" },
  { city: "Netrokona", division: "Mymensingh" },
  { city: "Sherpur", division: "Mymensingh" },
];

interface OperatorSeed {
  name: string;
  slug: string;
  description: string;
  address: string;
  buses: Array<{ name: string; busNumber: string; category: BusCategory }>;
  routes: Array<{
    name: string;
    origin: string;
    destination: string;
    stops?: string[];
    distanceKm: number;
    durationMinutes: number;
    demoFare: number;
    demoDepartureHour: number;
    category: BusCategory;
    recurrenceType?: "daily" | "weekly";
    daysOfWeek?: number[];
  }>;
}

const OPERATORS: OperatorSeed[] = [
  {
    name: "Green Line Paribahan",
    slug: "green-line-paribahan",
    description: "[Demo Seed] Luxury Scania & Volvo AC double-decker intercity coach operator.",
    address: "Rajarbagh, Dhaka",
    buses: [
      { name: "Green Line Scania AC", busNumber: "GL-AC-101", category: "ac" },
      { name: "Green Line Sleeper", busNumber: "GL-SLP-102", category: "ac_sleeper" },
    ],
    routes: [
      {
        name: "Dhaka - Chattogram Express",
        origin: "Dhaka",
        destination: "Chattogram",
        stops: ["Cumilla", "Feni"],
        distanceKm: 250,
        durationMinutes: 330,
        demoFare: 1200,
        demoDepartureHour: 7,
        category: "ac",
      },
      {
        name: "Dhaka - Cox's Bazar Sleeper",
        origin: "Dhaka",
        destination: "Cox's Bazar",
        stops: ["Cumilla", "Chattogram"],
        distanceKm: 400,
        durationMinutes: 540,
        demoFare: 1800,
        demoDepartureHour: 22,
        category: "ac_sleeper",
        recurrenceType: "weekly",
        daysOfWeek: [4, 5, 6],
      },
      {
        name: "Dhaka - Sylhet Business",
        origin: "Dhaka",
        destination: "Sylhet",
        stops: ["Habiganj", "Moulvibazar"],
        distanceKm: 245,
        durationMinutes: 315,
        demoFare: 1100,
        demoDepartureHour: 9,
        category: "ac",
      },
    ],
  },
  {
    name: "Hanif Enterprise",
    slug: "hanif-enterprise",
    description: "[Demo Seed] Nationwide intercity AC & Non-AC bus network across Bangladesh.",
    address: "Gabtoli, Dhaka",
    buses: [
      { name: "Hanif Hino Non-AC", busNumber: "HE-NAC-201", category: "non_ac" },
      { name: "Hanif Volvo AC", busNumber: "HE-AC-202", category: "ac" },
    ],
    routes: [
      {
        name: "Dhaka - Rajshahi Highway",
        origin: "Dhaka",
        destination: "Rajshahi",
        stops: ["Tangail", "Sirajganj", "Natore"],
        distanceKm: 255,
        durationMinutes: 345,
        demoFare: 650,
        demoDepartureHour: 8,
        category: "non_ac",
      },
      {
        name: "Dhaka - Dinajpur Corridor",
        origin: "Dhaka",
        destination: "Dinajpur",
        stops: ["Bogura", "Gaibandha", "Rangpur"],
        distanceKm: 390,
        durationMinutes: 480,
        demoFare: 950,
        demoDepartureHour: 21,
        category: "ac",
      },
      {
        name: "Dhaka - Khulna Express",
        origin: "Dhaka",
        destination: "Khulna",
        stops: ["Faridpur", "Jashore"],
        distanceKm: 235,
        durationMinutes: 300,
        demoFare: 700,
        demoDepartureHour: 10,
        category: "non_ac",
      },
    ],
  },
  {
    name: "Ena Transport",
    slug: "ena-transport",
    description: "[Demo Seed] High-frequency operator serving Sylhet and Mymensingh divisions.",
    address: "Mohakhali, Dhaka",
    buses: [
      { name: "Ena Hyundai AC", busNumber: "ET-AC-301", category: "ac" },
      { name: "Ena Hino Chair", busNumber: "ET-NAC-302", category: "non_ac" },
    ],
    routes: [
      {
        name: "Dhaka - Sylhet Express",
        origin: "Dhaka",
        destination: "Sylhet",
        stops: ["Narsingdi", "Brahmanbaria", "Habiganj"],
        distanceKm: 245,
        durationMinutes: 315,
        demoFare: 950,
        demoDepartureHour: 10,
        category: "ac",
      },
      {
        name: "Dhaka - Sunamganj Link",
        origin: "Dhaka",
        destination: "Sunamganj",
        stops: ["Habiganj", "Sylhet"],
        distanceKm: 310,
        durationMinutes: 390,
        demoFare: 780,
        demoDepartureHour: 7,
        category: "non_ac",
      },
      {
        name: "Dhaka - Mymensingh - Sherpur",
        origin: "Dhaka",
        destination: "Sherpur",
        stops: ["Gazipur", "Mymensingh", "Jamalpur"],
        distanceKm: 205,
        durationMinutes: 270,
        demoFare: 480,
        demoDepartureHour: 13,
        category: "non_ac",
      },
      {
        name: "Dhaka - Netrokona",
        origin: "Dhaka",
        destination: "Netrokona",
        stops: ["Gazipur", "Mymensingh"],
        distanceKm: 165,
        durationMinutes: 240,
        demoFare: 450,
        demoDepartureHour: 15,
        category: "non_ac",
      },
    ],
  },
  {
    name: "Shohagh Paribahan",
    slug: "shohagh-paribahan",
    description: "[Demo Seed] Premium Scania & Mercedes-Benz intercity coach service.",
    address: "Malibagh, Dhaka",
    buses: [
      { name: "Shohagh Scania AC", busNumber: "SP-AC-401", category: "ac" },
      { name: "Shohagh Elite Sleeper", busNumber: "SP-SLP-402", category: "ac_sleeper" },
    ],
    routes: [
      {
        name: "Dhaka - Khulna Business",
        origin: "Dhaka",
        destination: "Khulna",
        stops: ["Jashore"],
        distanceKm: 235,
        durationMinutes: 285,
        demoFare: 1150,
        demoDepartureHour: 8,
        category: "ac",
      },
      {
        name: "Dhaka - Cox's Bazar Elite",
        origin: "Dhaka",
        destination: "Cox's Bazar",
        stops: ["Chattogram"],
        distanceKm: 400,
        durationMinutes: 550,
        demoFare: 1750,
        demoDepartureHour: 22,
        category: "ac_sleeper",
      },
    ],
  },
  {
    name: "Desh Travels",
    slug: "desh-travels",
    description: "[Demo Seed] Modern Hyundai Universe & sleeper coaches serving western & coastal corridors.",
    address: "Kallyanpur, Dhaka",
    buses: [
      { name: "Desh Hyundai AC", busNumber: "DT-AC-501", category: "ac" },
      { name: "Desh Sleeper Coach", busNumber: "DT-SLP-502", category: "ac_sleeper" },
    ],
    routes: [
      {
        name: "Dhaka - Chapainawabganj",
        origin: "Dhaka",
        destination: "Chapainawabganj",
        stops: ["Natore", "Rajshahi"],
        distanceKm: 305,
        durationMinutes: 400,
        demoFare: 1150,
        demoDepartureHour: 14,
        category: "ac",
      },
      {
        name: "Dhaka - Bandarban Hill Coach",
        origin: "Dhaka",
        destination: "Bandarban",
        stops: ["Cumilla", "Chattogram"],
        distanceKm: 320,
        durationMinutes: 450,
        demoFare: 1500,
        demoDepartureHour: 21,
        category: "ac_sleeper",
      },
    ],
  },
  {
    name: "Shyamoli NR Travels",
    slug: "shyamoli-nr-travels",
    description: "[Demo Seed] Wide-coverage AC and Non-AC operator serving North Bengal, Chittagong Hill Tracts & West.",
    address: "Asad Gate, Dhaka",
    buses: [
      { name: "Shyamoli Hino Non-AC", busNumber: "SN-NAC-601", category: "non_ac" },
      { name: "Shyamoli Volvo AC", busNumber: "SN-AC-602", category: "ac" },
    ],
    routes: [
      {
        name: "Dhaka - Panchagarh North",
        origin: "Dhaka",
        destination: "Panchagarh",
        stops: ["Bogura", "Rangpur", "Nilphamari", "Thakurgaon"],
        distanceKm: 445,
        durationMinutes: 540,
        demoFare: 1200,
        demoDepartureHour: 20,
        category: "ac",
      },
      {
        name: "Dhaka - Rangamati Express",
        origin: "Dhaka",
        destination: "Rangamati",
        stops: ["Cumilla", "Chattogram"],
        distanceKm: 315,
        durationMinutes: 440,
        demoFare: 850,
        demoDepartureHour: 22,
        category: "non_ac",
      },
      {
        name: "Dhaka - Khagrachhari Express",
        origin: "Dhaka",
        destination: "Khagrachhari",
        stops: ["Cumilla", "Feni"],
        distanceKm: 270,
        durationMinutes: 390,
        demoFare: 800,
        demoDepartureHour: 23,
        category: "non_ac",
      },
    ],
  },
  {
    name: "SR Travels",
    slug: "sr-travels",
    description: "[Demo Seed] North Bengal specialist serving Bogura, Rangpur, Gaibandha & Pabna.",
    address: "Gabtoli, Dhaka",
    buses: [
      { name: "SR Hino Chair", busNumber: "SR-NAC-701", category: "non_ac" },
      { name: "SR Hyundai AC", busNumber: "SR-AC-702", category: "ac" },
    ],
    routes: [
      {
        name: "Dhaka - Bogura Express",
        origin: "Dhaka",
        destination: "Bogura",
        stops: ["Tangail", "Sirajganj"],
        distanceKm: 195,
        durationMinutes: 285,
        demoFare: 580,
        demoDepartureHour: 11,
        category: "non_ac",
      },
      {
        name: "Dhaka - Kurigram North",
        origin: "Dhaka",
        destination: "Kurigram",
        stops: ["Bogura", "Gaibandha", "Rangpur"],
        distanceKm: 350,
        durationMinutes: 450,
        demoFare: 1050,
        demoDepartureHour: 21,
        category: "ac",
      },
    ],
  },
  {
    name: "Nabil Paribahan",
    slug: "nabil-paribahan",
    description: "[Demo Seed] Popular northern corridor operator connecting Dhaka with Rangpur, Dinajpur & Rajshahi.",
    address: "Technical, Dhaka",
    buses: [
      { name: "Nabil Scania AC", busNumber: "NB-AC-801", category: "ac" },
      { name: "Nabil Sleeper", busNumber: "NB-SLP-802", category: "ac_sleeper" },
    ],
    routes: [
      {
        name: "Dhaka - Lalmonirhat Express",
        origin: "Dhaka",
        destination: "Lalmonirhat",
        stops: ["Bogura", "Rangpur"],
        distanceKm: 345,
        durationMinutes: 440,
        demoFare: 1100,
        demoDepartureHour: 21,
        category: "ac",
      },
      {
        name: "Dhaka - Dinajpur Sleeper",
        origin: "Dhaka",
        destination: "Dinajpur",
        stops: ["Bogura", "Rangpur"],
        distanceKm: 380,
        durationMinutes: 470,
        demoFare: 1450,
        demoDepartureHour: 22,
        category: "ac_sleeper",
      },
    ],
  },
  {
    name: "National Travels",
    slug: "national-travels",
    description: "[Demo Seed] Intercity operator serving Rajshahi and Chapainawabganj corridors.",
    address: "Kallyanpur, Dhaka",
    buses: [{ name: "National Hino AC", busNumber: "NT-AC-901", category: "ac" }],
    routes: [
      {
        name: "Dhaka - Rajshahi Direct",
        origin: "Dhaka",
        destination: "Rajshahi",
        stops: ["Natore"],
        distanceKm: 255,
        durationMinutes: 330,
        demoFare: 1050,
        demoDepartureHour: 15,
        category: "ac",
      },
    ],
  },
  {
    name: "Grameen Travels",
    slug: "grameen-travels",
    description: "[Demo Seed] Regional & intercity operator serving Rajshahi & Bogura routes.",
    address: "Gabtoli, Dhaka",
    buses: [{ name: "Grameen Chair Coach", busNumber: "GT-NAC-1001", category: "non_ac" }],
    routes: [
      {
        name: "Dhaka - Rajshahi Economy",
        origin: "Dhaka",
        destination: "Rajshahi",
        stops: ["Tangail", "Sirajganj", "Natore"],
        distanceKm: 255,
        durationMinutes: 360,
        demoFare: 620,
        demoDepartureHour: 12,
        category: "non_ac",
      },
    ],
  },
  {
    name: "Shah Fateh Ali Paribahan",
    slug: "shah-fateh-ali",
    description: "[Demo Seed] Established North Bengal operator serving Bogura, Naogaon & Joypurhat.",
    address: "Mohakhali, Dhaka",
    buses: [{ name: "Shah Fateh Ali Coach", busNumber: "SFA-NAC-1101", category: "non_ac" }],
    routes: [
      {
        name: "Dhaka - Joypurhat Corridor",
        origin: "Dhaka",
        destination: "Joypurhat",
        stops: ["Bogura", "Naogaon"],
        distanceKm: 265,
        durationMinutes: 360,
        demoFare: 650,
        demoDepartureHour: 9,
        category: "non_ac",
      },
    ],
  },
  {
    name: "TR Travels",
    slug: "tr-travels",
    description: "[Demo Seed] Intercity AC & Non-AC operator serving Bogura and Sirajganj.",
    address: "Gabtoli, Dhaka",
    buses: [{ name: "TR Hyundai AC", busNumber: "TR-AC-1201", category: "ac" }],
    routes: [
      {
        name: "Dhaka - Bogura Business",
        origin: "Dhaka",
        destination: "Bogura",
        stops: ["Tangail", "Sirajganj"],
        distanceKm: 195,
        durationMinutes: 275,
        demoFare: 950,
        demoDepartureHour: 16,
        category: "ac",
      },
    ],
  },
  {
    name: "Pabna Express",
    slug: "pabna-express",
    description: "[Demo Seed] Dedicated Dhaka–Pabna corridor operator via Jamuna Bridge.",
    address: "Gabtoli, Dhaka",
    buses: [
      { name: "Pabna Express Chair", busNumber: "PE-NAC-1301", category: "non_ac" },
      { name: "Pabna Express AC", busNumber: "PE-AC-1302", category: "ac" },
    ],
    routes: [
      {
        name: "Dhaka - Pabna Corridor",
        origin: "Dhaka",
        destination: "Pabna",
        stops: ["Tangail", "Sirajganj"],
        distanceKm: 210,
        durationMinutes: 270,
        demoFare: 550,
        demoDepartureHour: 8,
        category: "non_ac",
      },
      {
        name: "Dhaka - Pabna AC Express",
        origin: "Dhaka",
        destination: "Pabna",
        stops: ["Tangail", "Sirajganj"],
        distanceKm: 210,
        durationMinutes: 260,
        demoFare: 900,
        demoDepartureHour: 17,
        category: "ac",
      },
      {
        name: "Pabna - Chattogram Evening Express",
        origin: "Pabna",
        destination: "Chattogram",
        stops: ["Dhaka", "Cumilla"],
        distanceKm: 455,
        durationMinutes: 570,
        demoFare: 1450,
        demoDepartureHour: 18,
        category: "ac",
        recurrenceType: "weekly",
        daysOfWeek: [6, 1, 3],
      },
    ],
  },
  {
    name: "Saintmartin Hyundai",
    slug: "saintmartin-hyundai",
    description: "[Demo Seed] Luxury Hyundai AC & Sleeper coaches for Chattogram & Cox's Bazar.",
    address: "Arambagh, Dhaka",
    buses: [{ name: "Saintmartin Universe Sleeper", busNumber: "SM-SLP-1401", category: "ac_sleeper" }],
    routes: [
      {
        name: "Dhaka - Cox's Bazar Hyundai",
        origin: "Dhaka",
        destination: "Cox's Bazar",
        stops: ["Chattogram"],
        distanceKm: 400,
        durationMinutes: 540,
        demoFare: 1750,
        demoDepartureHour: 21,
        category: "ac_sleeper",
      },
    ],
  },
  {
    name: "London Express",
    slug: "london-express",
    description: "[Demo Seed] Premium MAN AC & Sleeper coaches serving Sylhet and Cox's Bazar.",
    address: "Fakirapool, Dhaka",
    buses: [{ name: "London Express MAN Sleeper", busNumber: "LE-SLP-1501", category: "ac_sleeper" }],
    routes: [
      {
        name: "Dhaka - Sylhet MAN Sleeper",
        origin: "Dhaka",
        destination: "Sylhet",
        stops: ["Moulvibazar"],
        distanceKm: 245,
        durationMinutes: 310,
        demoFare: 1450,
        demoDepartureHour: 23,
        category: "ac_sleeper",
      },
    ],
  },
  {
    name: "Saudia Coach Service",
    slug: "saudia-coach-service",
    description: "[Demo Seed] Long-standing operator serving Chattogram, Cox's Bazar & Khulna.",
    address: "Sayedabad, Dhaka",
    buses: [{ name: "Saudia Hino 1J", busNumber: "SC-NAC-1601", category: "non_ac" }],
    routes: [
      {
        name: "Dhaka - Chattogram Highway",
        origin: "Dhaka",
        destination: "Chattogram",
        stops: ["Cumilla", "Feni"],
        distanceKm: 250,
        durationMinutes: 360,
        demoFare: 680,
        demoDepartureHour: 10,
        category: "non_ac",
      },
    ],
  },
  {
    name: "Star Line Paribahan",
    slug: "star-line-paribahan",
    description: "[Demo Seed] Eastern corridor operator serving Cumilla, Feni & Noakhali.",
    address: "Sayedabad, Dhaka",
    buses: [{ name: "Star Line AC", busNumber: "SL-AC-1701", category: "ac" }],
    routes: [
      {
        name: "Dhaka - Feni - Noakhali",
        origin: "Dhaka",
        destination: "Noakhali",
        stops: ["Cumilla", "Feni", "Lakshmipur"],
        distanceKm: 190,
        durationMinutes: 270,
        demoFare: 650,
        demoDepartureHour: 9,
        category: "ac",
      },
    ],
  },
  {
    name: "Tisha Paribahan",
    slug: "tisha-paribahan",
    description: "[Demo Seed] Eastern regional operator serving Cumilla, Brahmanbaria & Chandpur.",
    address: "Sayedabad, Dhaka",
    buses: [{ name: "Tisha Chair Coach", busNumber: "TP-NAC-1801", category: "non_ac" }],
    routes: [
      {
        name: "Dhaka - Cumilla - Chandpur",
        origin: "Dhaka",
        destination: "Chandpur",
        stops: ["Narayanganj", "Cumilla"],
        distanceKm: 135,
        durationMinutes: 210,
        demoFare: 380,
        demoDepartureHour: 11,
        category: "non_ac",
      },
      {
        name: "Dhaka - Kishoreganj - Brahmanbaria",
        origin: "Dhaka",
        destination: "Brahmanbaria",
        stops: ["Narsingdi", "Kishoreganj"],
        distanceKm: 145,
        durationMinutes: 220,
        demoFare: 400,
        demoDepartureHour: 14,
        category: "non_ac",
      },
    ],
  },
  {
    name: "Sakura Paribahan",
    slug: "sakura-paribahan",
    description: "[Demo Seed] Southern division specialist serving Barishal, Patuakhali & Barguna.",
    address: "Gabtoli, Dhaka",
    buses: [
      { name: "Sakura Hino Chair", busNumber: "SK-NAC-1901", category: "non_ac" },
      { name: "Sakura AC Coach", busNumber: "SK-AC-1902", category: "ac" },
    ],
    routes: [
      {
        name: "Dhaka - Barishal - Barguna",
        origin: "Dhaka",
        destination: "Barguna",
        stops: ["Barishal", "Jhalokati", "Pirojpur"],
        distanceKm: 265,
        durationMinutes: 360,
        demoFare: 680,
        demoDepartureHour: 8,
        category: "non_ac",
      },
      {
        name: "Dhaka - Patuakhali - Bhola",
        origin: "Dhaka",
        destination: "Bhola",
        stops: ["Barishal", "Patuakhali"],
        distanceKm: 245,
        durationMinutes: 340,
        demoFare: 950,
        demoDepartureHour: 10,
        category: "ac",
      },
    ],
  },
  {
    name: "Tungipara Express",
    slug: "tungipara-express",
    description: "[Demo Seed] Padma Bridge corridor operator serving Munshiganj, Madaripur, Gopalganj & Bagerhat.",
    address: "Gulistan, Dhaka",
    buses: [{ name: "Tungipara Chair Coach", busNumber: "TE-NAC-2001", category: "non_ac" }],
    routes: [
      {
        name: "Dhaka - Gopalganj - Bagerhat",
        origin: "Dhaka",
        destination: "Bagerhat",
        stops: ["Munshiganj", "Shariatpur", "Madaripur", "Gopalganj"],
        distanceKm: 215,
        durationMinutes: 270,
        demoFare: 580,
        demoDepartureHour: 7,
        category: "non_ac",
      },
    ],
  },
  {
    name: "Eagle Paribahan",
    slug: "eagle-paribahan",
    description: "[Demo Seed] Southwestern corridor operator serving Faridpur, Jashore, Narail, Khulna & Satkhira.",
    address: "Gabtoli, Dhaka",
    buses: [{ name: "Eagle Comfort AC", busNumber: "EP-AC-2101", category: "ac" }],
    routes: [
      {
        name: "Dhaka - Khulna - Satkhira",
        origin: "Dhaka",
        destination: "Satkhira",
        stops: ["Faridpur", "Narail", "Jashore", "Khulna"],
        distanceKm: 295,
        durationMinutes: 360,
        demoFare: 1150,
        demoDepartureHour: 9,
        category: "ac",
      },
    ],
  },
  {
    name: "Golden Line Paribahan",
    slug: "golden-line-paribahan",
    description: "[Demo Seed] Western Padma corridor operator serving Rajbari, Faridpur, Magura, Kushtia & Meherpur.",
    address: "Gabtoli, Dhaka",
    buses: [{ name: "Golden Line Chair", busNumber: "GLP-NAC-2201", category: "non_ac" }],
    routes: [
      {
        name: "Dhaka - Kushtia - Meherpur",
        origin: "Dhaka",
        destination: "Meherpur",
        stops: ["Manikganj", "Rajbari", "Faridpur", "Magura", "Jhenaidah", "Chuadanga", "Kushtia"],
        distanceKm: 290,
        durationMinutes: 390,
        demoFare: 720,
        demoDepartureHour: 8,
        category: "non_ac",
      },
    ],
  },
];

function formatDhakaDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function main() {
  await connectDB();

  // 1. Ensure a dedicated seed admin user exists without touching real users
  let seedAdmin = await User.findOne({ email: "seed-admin@pathik.demo" });
  if (!seedAdmin) {
    seedAdmin = await User.create({
      name: "Pathik Network Seeder",
      email: "seed-admin@pathik.demo",
      emailVerified: true,
      role: "admin",
      status: "active",
    });
  }

  // 2. Seed all 64 districts into Location collection idempotently
  const cityLocationMap = new Map<string, mongoose.Types.ObjectId>();
  let locationsCreated = 0;

  for (const item of DISTRICTS_64) {
    let loc = await Location.findOne({
      city: item.city,
      type: "city",
    });
    if (!loc) {
      loc = await Location.create({
        name: item.city,
        city: item.city,
        type: "city",
        district: item.city,
        address: `${item.division} Division, Bangladesh`,
        isActive: true,
        createdBy: seedAdmin._id,
      });
      locationsCreated += 1;
    }
    cityLocationMap.set(item.city, loc._id);
  }

  // 3. Seed permanent Companies, Buses, and Routes idempotently
  const templates = getDefaultSeatLayoutTemplates();
  let companiesCreated = 0;
  let busesCreated = 0;
  let routesCreated = 0;
  let schedulesCreated = 0;
  const todayDhakaStr = formatDhakaDate(new Date());
  let demoTripsCreated = 0;

  const scheduleDates = [0, 1, 2].map((offset) => {
    const d = new Date(Date.now() + offset * 24 * 60 * 60 * 1000);
    return formatDhakaDate(d);
  });

  for (const opSeed of OPERATORS) {
    // Check existing company by slug or name to preserve any production records
    let company = await Company.findOne({
      $or: [{ slug: opSeed.slug }, { name: opSeed.name }],
    });

    if (!company) {
      const opEmail = `seed-op-${opSeed.slug}@pathik.demo`;
      let opUser = await User.findOne({ email: opEmail });
      if (!opUser) {
        opUser = await User.create({
          name: `${opSeed.name} Manager`,
          email: opEmail,
          emailVerified: true,
          role: "operator",
          status: "active",
        });
      }

      const defaultWebsite = `https://${opSeed.slug}.pathik.demo`;
      const defaultCounters = [
        `${opSeed.address} Main Counter`,
        `${opSeed.routes[0]?.destination || "Regional"} Terminal Counter`,
      ];

      company = await Company.create({
        name: opSeed.name,
        slug: opSeed.slug,
        owner: opUser._id,
        email: opEmail,
        phone: "01700000000",
        address: opSeed.address,
        website: defaultWebsite,
        counters: defaultCounters,
        description: opSeed.description,
        status: "approved",
        isVerified: true,
        reviewedBy: seedAdmin._id,
        reviewedAt: new Date(),
        reservationPaymentDeadlineHours: 48,
      });

      if (!opUser.companyId) {
        opUser.companyId = company._id;
        await opUser.save();
      }
      companiesCreated += 1;
    } else if (company.email.endsWith("@pathik.demo")) {
      let changed = false;
      if (!company.website) {
        company.website = `https://${opSeed.slug}.pathik.demo`;
        changed = true;
      }
      if (!company.counters || company.counters.length === 0) {
        company.counters = [
          `${opSeed.address} Main Counter`,
          `${opSeed.routes[0]?.destination || "Regional"} Terminal Counter`,
        ];
        changed = true;
      }
      if (changed) {
        await company.save();
      }
    }

    // Buses for this company
    const categoryBusMap = new Map<BusCategory, mongoose.Types.ObjectId>();
    for (const busSeed of opSeed.buses) {
      let bus = await Bus.findOne({
        company: company._id,
        busNumber: busSeed.busNumber,
      });

      if (!bus) {
        const { seatLayout, totalSeats } = validateAndNormalizeSeatLayout(
          busSeed.category,
          templates[busSeed.category],
        );
        bus = await Bus.create({
          company: company._id,
          name: busSeed.name,
          busNumber: busSeed.busNumber,
          category: busSeed.category,
          amenities:
            busSeed.category === "ac_sleeper"
              ? ["AC", "Sleeper Berth", "Blanket", "Water"]
              : busSeed.category === "ac"
                ? ["AC", "Charging", "Water"]
                : ["Reading Light"],
          images: [],
          seatLayout,
          totalSeats,
          status: "active",
        });
        busesCreated += 1;
      }
      categoryBusMap.set(busSeed.category, bus._id);
    }

    // Routes for this company
    for (const routeSeed of opSeed.routes) {
      const originId = cityLocationMap.get(routeSeed.origin);
      const destId = cityLocationMap.get(routeSeed.destination);
      if (!originId || !destId) continue;

      const stops = (routeSeed.stops ?? [])
        .map((stopCity, idx) => {
          const stopId = cityLocationMap.get(stopCity);
          if (!stopId) return null;
          return {
            location: stopId,
            order: idx + 1,
            isBoardingAllowed: true,
            isDroppingAllowed: true,
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      let route = await Route.findOne({
        company: company._id,
        name: routeSeed.name,
      });

      if (!route) {
        route = await Route.create({
          company: company._id,
          name: routeSeed.name,
          origin: originId,
          destination: destId,
          stops,
          distanceKm: routeSeed.distanceKm,
          estimatedDurationMinutes: routeSeed.durationMinutes,
          isActive: true,
        });
        routesCreated += 1;
      }

      // 4. Seed illustrative date-specific demo trips (kept separate from permanent network data)
      const busId = categoryBusMap.get(routeSeed.category) ?? categoryBusMap.values().next().value;
      if (!busId) continue;

      const busDoc = await Bus.findById(busId).lean();
      if (!busDoc) continue;

      const depHourStr = String(routeSeed.demoDepartureHour).padStart(2, "0");
      const departureTimeStr = `${depHourStr}:00`;
      const recurrenceType = routeSeed.recurrenceType ?? "daily";
      const daysOfWeek =
        recurrenceType === "weekly" && routeSeed.daysOfWeek?.length
          ? routeSeed.daysOfWeek
          : [0, 1, 2, 3, 4, 5, 6];

      let scheduleDoc = await TripSchedule.findOne({
        company: company._id,
        bus: busDoc._id,
        route: route._id,
        departureTimeStr,
      });

      if (!scheduleDoc) {
        scheduleDoc = await TripSchedule.create({
          company: company._id,
          bus: busDoc._id,
          route: route._id,
          busCategory: busDoc.category,
          recurrenceType,
          daysOfWeek,
          departureTimeStr,
          durationMinutes: routeSeed.durationMinutes,
          baseFare: routeSeed.demoFare,
          boardingPoints: [{ location: originId }],
          droppingPoints: [{ location: destId }],
          validFrom: todayDhakaStr,
          validUntil: "2027-12-31",
          isActive: true,
          isDemo: true,
        });
        schedulesCreated += 1;
      }

      for (const journeyDate of scheduleDates) {
        const dayOfWeek = new Date(`${journeyDate}T12:00:00+06:00`).getUTCDay();
        if (!daysOfWeek.includes(dayOfWeek)) continue;

        const departureTime = new Date(`${journeyDate}T${depHourStr}:00:00+06:00`);
        const arrivalTime = new Date(
          departureTime.getTime() + routeSeed.durationMinutes * 60 * 1000,
        );

        const existingTrip = await Trip.findOne({
          bus: busDoc._id,
          route: route._id,
          journeyDate,
        }).lean();

        if (!existingTrip) {
          const seatInventory: ITripSeat[] = [];
          for (const deck of busDoc.seatLayout.decks) {
            for (const cell of deck.cells) {
              if (!cell.isBookable || !cell.code) continue;
              seatInventory.push({
                code: cell.code,
                deck: deck.deck,
                type: cell.type as ITripSeat["type"],
                row: cell.row,
                col: cell.col,
                fare: Math.round(routeSeed.demoFare * (cell.fareMultiplier ?? 1)),
                status: "available",
              });
            }
          }

          await Trip.create({
            company: company._id,
            bus: busDoc._id,
            route: route._id,
            schedule: scheduleDoc._id,
            busCategory: busDoc.category,
            departureTime,
            arrivalTime,
            journeyDate,
            baseFare: routeSeed.demoFare,
            boardingPoints: [{ location: originId, time: departureTime }],
            droppingPoints: [{ location: destId, time: arrivalTime }],
            seatInventory,
            totalSeats: seatInventory.length,
            availableSeats: seatInventory.length,
            status: "scheduled",
          });
          demoTripsCreated += 1;
        }
      }
    }
  }

  console.log("-----------------------------------");
  console.log("Pathik Network Seed Complete (Idempotent)");
  console.log(`Districts verified: ${cityLocationMap.size} (newly created: ${locationsCreated})`);
  console.log(`Operators verified: ${OPERATORS.length} (newly created: ${companiesCreated})`);
  console.log(`Buses newly created: ${busesCreated}`);
  console.log(`Routes newly created: ${routesCreated}`);
  console.log(`Recurring Schedules newly created: ${schedulesCreated}`);
  console.log(`Demo Trips newly created: ${demoTripsCreated}`);
  console.log("-----------------------------------");

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("[Seed Error]", err);
  await mongoose.disconnect();
  process.exit(1);
});
