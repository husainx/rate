import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is not set");
}

// Configure postgres client for serverless environments
// In development, use more connections to handle concurrent requests
// In production/serverless, limit to 1 connection per function instance
const isDevelopment = process.env.NODE_ENV === "development";
const isServerless = process.env.VERCEL === "1" || process.env.AWS_LAMBDA_FUNCTION_NAME;

// Connection pool configuration
// - max: Number of connections in the pool
// - idle_timeout: Close idle connections after this many seconds
// - connect_timeout: Connection timeout in seconds
// - max_lifetime: Maximum lifetime of a connection in seconds
const client = postgres(process.env.DATABASE_URL, {
  prepare: false,
  max: isDevelopment && !isServerless ? 10 : 1, // More connections in local dev
  idle_timeout: 20, // Close idle connections after 20s
  connect_timeout: 10, // 10 second connection timeout
  max_lifetime: 60 * 30, // 30 minutes max connection lifetime
  // Add connection retry logic
  onnotice: isDevelopment ? console.log : () => {},
  // Transform errors to be more helpful
  transform: {
    undefined: null,
  },
});

export const db = drizzle(client, {
  schema,
  logger: process.env.NODE_ENV === "development",
});
