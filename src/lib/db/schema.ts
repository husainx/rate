import {
  pgTable, serial, integer, varchar, boolean,
  timestamp, uuid, text, unique, index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// @ts-ignore - Forward reference to emojiCollections is handled by Drizzle at runtime
export const vendors = pgTable("vendors", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  maxLocations: integer("max_locations"), // null means unlimited
  maxDevices: integer("max_devices"), // null means unlimited
  logoUrl: varchar("logo_url", { length: 500 }), // Vendor logo URL
  // @ts-ignore - Forward reference is handled by Drizzle at runtime
  emojiPackId: integer("emoji_pack_id").references(() => emojiCollections.id), // Assigned emoji pack
  pin: varchar("pin", { length: 20 }), // Global PIN for vendor (nullable)
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  password: varchar("password", { length: 255 }).notNull(), // bcrypt hashed
  name: varchar("name", { length: 120 }),
  role: varchar("role", { length: 20 }).default("admin").notNull(), // admin, user, etc.
  vendorId: integer("vendor_id").references(() => vendors.id),
  imageUrl: varchar("image_url", { length: 500 }), // Profile photo URL
  theme: varchar("theme", { length: 20 }).default("system"), // light, dark, or system
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const locationTypes = pgTable("location_types", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 40 }).notNull(), // region/store/department
  vendorId: integer("vendor_id").references(() => vendors.id).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  uniqueNameVendor: unique().on(table.name, table.vendorId),
}));

// @ts-expect-error - Self-referencing table causes TypeScript error but works at runtime
export const locations = pgTable("locations", {
  id: serial("id").primaryKey(),
  // @ts-expect-error - Circular reference is handled by Drizzle at runtime
  parentId: integer("parent_id").references(() => locations.id),
  name: varchar("name", { length: 120 }).notNull(),
  typeId: integer("type_id").references(() => locationTypes.id).notNull(),
  vendorId: integer("vendor_id").references(() => vendors.id).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  vendorIdIdx: index("locations_vendor_id_idx").on(table.vendorId),
  parentIdIdx: index("locations_parent_id_idx").on(table.parentId),
  vendorParentIdx: index("locations_vendor_parent_idx").on(table.vendorId, table.parentId),
}));

export const deviceProfiles = pgTable("device_profiles", {
  id: serial("id").primaryKey(),
  vendorId: integer("vendor_id").references(() => vendors.id).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  preRatingMessage: text("pre_rating_message"),
  postRatingMessage: text("post_rating_message"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const devices = pgTable("devices", {
  id: serial("id").primaryKey(),
  locationId: integer("location_id").references(() => locations.id).notNull(),
  vendorId: integer("vendor_id").references(() => vendors.id).notNull(),
  deviceProfileId: integer("device_profile_id").references(() => deviceProfiles.id),
  label: varchar("label", { length: 80 }).notNull(),
  pairingCode: varchar("pairing_code", { length: 10 }).notNull(),
  pairingPin: varchar("pairing_pin", { length: 8 }), // 6-8 digit PIN for QR+PIN provisioning
  pairingToken: uuid("pairing_token"), // Short-lived token encoded in QR
  pairingTokenExpiresAt: timestamp("pairing_token_expires_at"), // Expiration for pairing token
  token: uuid("token").defaultRandom().notNull(),
  lastSeenAt: timestamp("last_seen_at"),
  pingRequestedAt: timestamp("ping_requested_at"), // Timestamp when admin requests ping
  exitRequestedAt: timestamp("exit_requested_at"), // Timestamp when admin requests device to exit kiosk
  active: boolean("active").default(true),
}, (table) => ({
  vendorIdIdx: index("devices_vendor_id_idx").on(table.vendorId),
  locationIdIdx: index("devices_location_id_idx").on(table.locationId),
  activeIdx: index("devices_active_idx").on(table.active),
  vendorLocationIdx: index("devices_vendor_location_idx").on(table.vendorId, table.locationId),
  tokenIdx: index("devices_token_idx").on(table.token),
}));

export const ratings = pgTable("ratings", {
  id: serial("id").primaryKey(),
  deviceId: integer("device_id").references(() => devices.id).notNull(),
  locationId: integer("location_id").references(() => locations.id).notNull(),
  vendorId: integer("vendor_id").references(() => vendors.id).notNull(),
  score: integer("score").notNull(),
  comment: text("comment"),
  customerName: varchar("customer_name", { length: 120 }),
  contact: varchar("contact", { length: 160 }),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  vendorIdIdx: index("ratings_vendor_id_idx").on(table.vendorId),
  locationIdIdx: index("ratings_location_id_idx").on(table.locationId),
  deviceIdIdx: index("ratings_device_id_idx").on(table.deviceId),
  createdAtIdx: index("ratings_created_at_idx").on(table.createdAt),
  vendorCreatedIdx: index("ratings_vendor_created_idx").on(table.vendorId, table.createdAt),
  locationCreatedIdx: index("ratings_location_created_idx").on(table.locationId, table.createdAt),
  vendorLocationCreatedIdx: index("ratings_vendor_location_created_idx").on(table.vendorId, table.locationId, table.createdAt),
}));

// Junction table for many-to-many relationship between users and vendors
export const userVendors = pgTable("user_vendors", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id).notNull(),
  vendorId: integer("vendor_id").references(() => vendors.id).notNull(),
  role: varchar("role", { length: 20 }), // Role for this specific vendor (vendor_admin, user, etc.)
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  uniqueUserVendor: unique().on(table.userId, table.vendorId),
  userIdIdx: index("user_vendors_user_id_idx").on(table.userId),
  vendorIdIdx: index("user_vendors_vendor_id_idx").on(table.vendorId),
}));

// Emoji collections table
// @ts-ignore - Circular reference with vendors is handled by Drizzle at runtime
export const emojiCollections = pgTable("emoji_collections", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description"),
  // @ts-ignore - Forward reference to vendors is handled by Drizzle at runtime
  vendorId: integer("vendor_id").references(() => vendors.id), // null means global/shared collection
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Emoji items table - stores individual emoji files in a collection
export const emojiItems = pgTable("emoji_items", {
  id: serial("id").primaryKey(),
  collectionId: integer("collection_id").references(() => emojiCollections.id).notNull(),
  name: varchar("name", { length: 120 }).notNull(), // Display name for the emoji
  fileUrl: varchar("file_url", { length: 500 }).notNull(), // URL to the emoji file
  fileType: varchar("file_type", { length: 20 }).notNull(), // "lottie" or "png"
  order: integer("order").default(0), // Display order within collection
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  collectionIdIdx: index("emoji_items_collection_id_idx").on(table.collectionId),
}));

// Relations
export const vendorsRelations = relations(vendors, ({ many, one }) => ({
  users: many(users),
  locations: many(locations),
  userVendors: many(userVendors),
  locationTypes: many(locationTypes),
  devices: many(devices),
  ratings: many(ratings),
  deviceProfiles: many(deviceProfiles),
  emojiPack: one(emojiCollections, {
    fields: [vendors.emojiPackId],
    references: [emojiCollections.id],
  }),
  emojiCollections: many(emojiCollections),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  vendor: one(vendors, {
    fields: [users.vendorId],
    references: [vendors.id],
  }),
  userVendors: many(userVendors),
}));

export const locationTypesRelations = relations(locationTypes, ({ many, one }) => ({
  locations: many(locations),
  vendor: one(vendors, {
    fields: [locationTypes.vendorId],
    references: [vendors.id],
  }),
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
  vendor: one(vendors, {
    fields: [locations.vendorId],
    references: [vendors.id],
  }),
}));

export const deviceProfilesRelations = relations(deviceProfiles, ({ one, many }) => ({
  vendor: one(vendors, {
    fields: [deviceProfiles.vendorId],
    references: [vendors.id],
  }),
  devices: many(devices),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  location: one(locations, {
    fields: [devices.locationId],
    references: [locations.id],
  }),
  vendor: one(vendors, {
    fields: [devices.vendorId],
    references: [vendors.id],
  }),
  deviceProfile: one(deviceProfiles, {
    fields: [devices.deviceProfileId],
    references: [deviceProfiles.id],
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
  vendor: one(vendors, {
    fields: [ratings.vendorId],
    references: [vendors.id],
  }),
}));

export const userVendorsRelations = relations(userVendors, ({ one }) => ({
  user: one(users, {
    fields: [userVendors.userId],
    references: [users.id],
  }),
  vendor: one(vendors, {
    fields: [userVendors.vendorId],
    references: [vendors.id],
  }),
}));

export const emojiCollectionsRelations = relations(emojiCollections, ({ one, many }) => ({
  vendor: one(vendors, {
    fields: [emojiCollections.vendorId],
    references: [vendors.id],
  }),
  items: many(emojiItems),
}));

export const emojiItemsRelations = relations(emojiItems, ({ one }) => ({
  collection: one(emojiCollections, {
    fields: [emojiItems.collectionId],
    references: [emojiCollections.id],
  }),
}));
