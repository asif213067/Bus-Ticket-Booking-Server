import { env } from "./src/config/env.js";
import { connectDB } from "./src/config/db.js";
import app from "./src/app.js";

async function startServer(): Promise<void> {
  await connectDB();

  app.listen(env.PORT, () => {
    console.log("-----------------------------------");
    console.log("Pathik Server Started Successfully");
    console.log(`Port: ${env.PORT}`);
    console.log(`Environment: ${env.NODE_ENV}`);
    console.log(`Database: ${env.MONGODB_NAME} (connected)`);
    console.log("-----------------------------------");
  });
}

startServer().catch((error) => {
  console.error("[Startup Error] Failed to connect to MongoDB:", error);
  process.exit(1);
});
