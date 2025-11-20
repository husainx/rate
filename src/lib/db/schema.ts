import {
  pgTable, serial, integer, varchar, boolean,
  timestamp, uuid, text,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  password: varchar("password", { length: 255 }).notNull(), // bcrypt hashed
  name: varchar("name", { length: 120 }),
  role: varchar("role", { length: 20 }).default("admin").notNull(), // admin, user, etc.
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const locationTypes = pgTable("location_types", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 40 }).notNull().unique(), // region/store/department
  createdAt: timestamp("created_at").defaultNow(),
});

// @ts-expect-error - Self-referencing table causes TypeScript error but works at runtime
export const locations = pgTable("locations", {
  id: serial("id").primaryKey(),
  // @ts-expect-error - Circular reference is handled by Drizzle at runtime
  parentId: integer("parent_id").references(() => locations.id),
  name: varchar("name", { length: 120 }).notNull(),
  typeId: integer("type_id").references(() => locationTypes.id).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const devices = pgTable("devices", {
  id: serial("id").primaryKey(),
  locationId: integer("location_id").references(() => locations.id).notNull(),
  label: varchar("label", { length: 80 }).notNull(),
  pairingCode: varchar("pairing_code", { length: 10 }).notNull(),
  pairingPin: varchar("pairing_pin", { length: 8 }), // 6-8 digit PIN for QR+PIN provisioning
  pairingToken: uuid("pairing_token"), // Short-lived token encoded in QR
  pairingTokenExpiresAt: timestamp("pairing_token_expires_at"), // Expiration for pairing token
  token: uuid("token").defaultRandom().notNull(),
  lastSeenAt: timestamp("last_seen_at"),
  active: boolean("active").default(true),
});

export const ratings = pgTable("ratings", {
  id: serial("id").primaryKey(),
  deviceId: integer("device_id").references(() => devices.id).notNull(),
  locationId: integer("location_id").references(() => locations.id).notNull(),
  score: integer("score").notNull(),
  comment: text("comment"),
  customerName: varchar("customer_name", { length: 120 }),
  contact: varchar("contact", { length: 160 }),
  createdAt: timestamp("created_at").defaultNow(),
});

// Relations
export const locationTypesRelations = relations(locationTypes, ({ many }) => ({
  locations: many(locations),
}));

export const locationsRelations = relations(locations, ({ many, one }) => ({
  devices: many(devices),
  ratings: many(ratings),
  parent: one(locations, {
    fields: [locations.parentId],
    references: [locations.id],
  }),
  type: one(locationTypes, {
    fields: [locations.typeId],
    references: [locationTypes.id],
  }),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  location: one(locations, {
    fields: [devices.locationId],
    references: [locations.id],
  }),
  ratings: many(ratings),
}));

export const ratingsRelations = relations(ratings, ({ one }) => ({
  device: one(devices, {
    fields: [ratings.deviceId],
    references: [devices.id],
  }),
  location: one(locations, {
    fields: [ratings.locationId],
    references: [locations.id],
  }),
}));
