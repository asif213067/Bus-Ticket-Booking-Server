import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import companyRouter from "./routes/company.route.js";
import healthRouter from "./routes/health.route.js";
import userRouter from "./routes/user.route.js";

const app = express();

app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json());

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Pathik Server is running successfully!",
  });
});

app.use("/health", healthRouter);
app.use("/api/users", userRouter);
app.use("/api/companies", companyRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
