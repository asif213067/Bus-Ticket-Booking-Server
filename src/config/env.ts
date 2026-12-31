import "dotenv/config";

const REQUIRED_ENV_VARS = [
  "CLIENT_URL",
  "BETTER_AUTH_URL",
  "MONGODB_CLIENT",
  "MONGODB_NAME",
] as const;

const missingVars = REQUIRED_ENV_VARS.filter(
  (key) => !process.env[key]?.trim(),
);

if (missingVars.length > 0) {
  console.error(
    `[Startup Error] Missing required environment variable(s): ${missingVars.join(", ")}`,
  );
  process.exit(1);
}

const rawPort = process.env.PORT?.trim();
const port = rawPort ? Number(rawPort) : 5000;

if (!Number.isInteger(port) || port <= 0) {
  console.error(
    `[Startup Error] Invalid PORT value: "${rawPort}". Expected a positive integer.`,
  );
  process.exit(1);
}

const rawMode = process.env.OPERATOR_REGISTRATION_MODE?.trim().toLowerCase();
const operatorRegistrationMode = rawMode || "demo";

if (
  operatorRegistrationMode !== "demo" &&
  operatorRegistrationMode !== "production"
) {
  console.error(
    `[Startup Error] Invalid OPERATOR_REGISTRATION_MODE: "${rawMode}". Expected "demo" or "production".`,
  );
  process.exit(1);
}

export const env = {
  PORT: port,
  NODE_ENV: process.env.NODE_ENV?.trim() || "development",
  CLIENT_URL: process.env.CLIENT_URL!.trim(),
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL!.trim(),
  MONGODB_CLIENT: process.env.MONGODB_CLIENT!.trim(),
  MONGODB_NAME: process.env.MONGODB_NAME!.trim(),
  OPERATOR_REGISTRATION_MODE: operatorRegistrationMode as "demo" | "production",
  SSLCOMMERZ_STORE_ID: process.env.SSLCOMMERZ_STORE_ID?.trim() || "",
  SSLCOMMERZ_STORE_PASSWORD: process.env.SSLCOMMERZ_STORE_PASSWORD?.trim() || "",
  SSLCOMMERZ_IS_LIVE: process.env.SSLCOMMERZ_IS_LIVE?.trim().toLowerCase() === "true",
} as const;
