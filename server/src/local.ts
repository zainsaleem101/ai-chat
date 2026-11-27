import "dotenv/config";
import { startServer } from "./server";

void startServer().catch((error: unknown) => {
  console.error("Failed to start the server.", error);
  process.exitCode = 1;
});
