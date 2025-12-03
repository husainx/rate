/**
 * Seed utilities using drizzle-seed package
 * Provides helper functions for generating realistic test data
 */
import { seed } from "drizzle-seed";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/lib/db/schema";

/**
 * Helper function to generate random pairing code
 */
export function generatePairingCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

/**
 * Helper function to generate random PIN
 */
export function generatePin(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Generate a random rating score with realistic distribution
 * 60% chance of 4-5, 30% chance of 3, 10% chance of 1-2
 */
export function generateRatingScore(): number {
  const rand = Math.random();
  if (rand < 0.6) {
    return Math.random() < 0.5 ? 4 : 5;
  } else if (rand < 0.9) {
    return 3;
  } else {
    return Math.random() < 0.5 ? 1 : 2;
  }
}

/**
 * Generate a random date within the past N days
 */
export function generateDateWithinDays(days: number): Date {
  const now = new Date();
  const daysAgo = Math.floor(Math.random() * days);
  const hoursAgo = Math.floor(Math.random() * 24);
  const minutesAgo = Math.floor(Math.random() * 60);

  const date = new Date(now);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(date.getHours() - hoursAgo);
  date.setMinutes(date.getMinutes() - minutesAgo);

  return date;
}

/**
 * Sample data for ratings
 */
export const sampleComments = [
  "Great service!",
  "Very satisfied",
  "Could be better",
  "Excellent experience",
  "Needs improvement",
  "Outstanding service",
  "Average experience",
  "Highly recommend",
  "Not impressed",
  "Fantastic!",
  null,
  null,
  null,
];

export const sampleCustomerNames = [
  "John Doe",
  "Jane Smith",
  "Bob Johnson",
  "Alice Williams",
  "Charlie Brown",
  "Diana Prince",
  "Frank Miller",
  "Grace Lee",
  "Henry Davis",
  "Ivy Chen",
  null,
  null,
  null,
];

export const sampleContacts = [
  "john.doe@email.com",
  "jane.smith@email.com",
  "+1234567890",
  "bob.j@email.com",
  "+1987654321",
  null,
  null,
  null,
  null,
];

/**
 * Randomly pick an item from an array
 */
export function randomPick<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

/**
 * Seed database using drizzle-seed for more realistic data
 * This is an advanced seeding option using the drizzle-seed package
 */
export async function seedWithDrizzleSeed(databaseUrl: string) {
  const client = postgres(databaseUrl, { prepare: false });
  const db = drizzle(client, { schema });

  try {
    console.log("🌱 Seeding with drizzle-seed...");

    // Use drizzle-seed to generate data
    await seed(db, schema);

    console.log("✅ Seeding with drizzle-seed completed!");
  } catch (error) {
    console.error("Error seeding with drizzle-seed:", error);
    throw error;
  } finally {
    await client.end();
  }
}
