import { Router } from "express";
import { isDatabaseConnected } from "../config/db.js";

const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const connected = isDatabaseConnected();

  res.status(connected ? 200 : 503).json({
    success: connected,
    status: connected ? "healthy" : "unhealthy",
    database: connected ? "connected" : "disconnected",
    message: connected
      ? "Pathik API is operational."
      : "Database is not connected.",
  });
});

export default healthRouter;
