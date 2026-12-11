import express from "express";

const app = express();

const PORT = process.env.PORT || 5000;

// Middleware
app.use(express.json());

// Home route
app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Pathik Server is running successfully!",
  });
});

// Health check
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    status: "healthy",
    message: "Pathik API is operational.",
  });
});

// Start server
app.listen(PORT, "0.0.0.0", () => {
  console.log("-----------------------------------");
  console.log("Pathik Server Started Successfully");
  console.log(`Port: ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
  console.log("-----------------------------------");
});
