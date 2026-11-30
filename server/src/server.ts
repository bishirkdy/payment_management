import { config } from "dotenv";
import { resolve } from "node:path";
import mongoose from "mongoose";
import app from "./app.js";
config({ path: resolve(process.cwd(), "../.env") });
if (
  !process.env.MONGODB_URI ||
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32
)
  throw new Error(
    "Set MONGODB_URI and a JWT_SECRET of at least 32 characters in .env",
  );
try {
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
  });
} catch (error) {
  throw new Error(
    "Cannot connect to MongoDB. Check MONGODB_URI, replica-set availability and database network access; see README.md.",
    { cause: error },
  );
}
await mongoose.syncIndexes();
const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be a valid port number");
const server = app.listen(port, "0.0.0.0", () =>
  console.log(`API listening on port ${port}`),
);
server.on("error", (error) => {
  console.error(
    `Cannot listen on port ${port}. Check whether another process is using it.`,
    error,
  );
  process.exitCode = 1;
});
process.on("SIGINT", () => {
  server.close();
  void mongoose.disconnect();
});
