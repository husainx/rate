import {
  pgTable, serial, integer, varchar, boolean,
  timestamp, uuid, text, unique, index, date, real,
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

// Daily aggregated stats table for fast report generation
export const feedbackDailyDeviceStats = pgTable(
  "feedback_daily_device_stats",
  {
    id: serial("id").primaryKey(),
    day: date("day").notNull(), // e.g. 2025-11-27
    deviceId: integer("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    primaryLocationId: integer("primary_location_id").references(
      () => locations.id,
      { onDelete: "set null" },
    ),
    secondaryLocationId: integer("secondary_location_id").references(
      () => locations.id,
      { onDelete: "set null" },
    ),
    vendorId: integer("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    count1: integer("count_1").default(0).notNull(),
    count2: integer("count_2").default(0).notNull(),
    count3: integer("count_3").default(0).notNull(),
    count4: integer("count_4").default(0).notNull(),
    count5: integer("count_5").default(0).notNull(),
    totalCount: integer("total_count").default(0).notNull(),
    avgRating: real("avg_rating"),
    lowCount: integer("low_count").default(0).notNull(),
    contactLowCount: integer("contact_low_count").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    // 👉 guarantees 1 record per device per day
    uniqueDayDevice: unique("feedback_daily_device_stats_day_device_uniq").on(
      table.day,
      table.deviceId,
    ),
    primaryLocationDayIdx: index(
      "feedback_daily_device_stats_primary_location_day_idx",
    ).on(table.primaryLocationId, table.day),
    secondaryLocationDayIdx: index(
      "feedback_daily_device_stats_secondary_location_day_idx",
    ).on(table.secondaryLocationId, table.day),
    vendorDayIdx: index("feedback_daily_device_stats_vendor_day_idx").on(
      table.vendorId,
      table.day,
    ),
    // Composite indexes for analytics queries (vendorId + location + date)
    vendorPrimaryDayIdx: index("feedback_daily_device_stats_vendor_primary_day_idx").on(
      table.vendorId,
      table.primaryLocationId,
      table.day,
    ),
    vendorSecondaryDayIdx: index("feedback_daily_device_stats_vendor_secondary_day_idx").on(
      table.vendorId,
      table.secondaryLocationId,
      table.day,
    ),
  }),
);

// Hourly aggregated stats table for fast report generation
export const feedbackHourlyDeviceStats = pgTable(
  "feedback_hourly_device_stats",
  {
    id: serial("id").primaryKey(),
    // Start of the hour (e.g. 2025-11-27 14:00:00)
    hour: timestamp("hour").notNull(),
    deviceId: integer("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    primaryLocationId: integer("primary_location_id").references(
      () => locations.id,
      { onDelete: "set null" },
    ),
    secondaryLocationId: integer("secondary_location_id").references(
      () => locations.id,
      { onDelete: "set null" },
    ),
    vendorId: integer("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    count1: integer("count_1").default(0).notNull(),
    count2: integer("count_2").default(0).notNull(),
    count3: integer("count_3").default(0).notNull(),
    count4: integer("count_4").default(0).notNull(),
    count5: integer("count_5").default(0).notNull(),
    totalCount: integer("total_count").default(0).notNull(),
    avgRating: real("avg_rating"),
    lowCount: integer("low_count").default(0).notNull(),
    contactLowCount: integer("contact_low_count").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    // 👉 guarantees 1 record per device per hour
    uniqueHourDevice: unique(
      "feedback_hourly_device_stats_hour_device_uniq",
    ).on(table.hour, table.deviceId),
    primaryLocationHourIdx: index(
      "feedback_hourly_device_stats_primary_location_hour_idx",
    ).on(table.primaryLocationId, table.hour),
    secondaryLocationHourIdx: index(
      "feedback_hourly_device_stats_secondary_location_hour_idx",
    ).on(table.secondaryLocationId, table.hour),
    vendorHourIdx: index("feedback_hourly_device_stats_vendor_hour_idx").on(
      table.vendorId,
      table.hour,
    ),
    // Composite indexes for analytics queries (vendorId + location + hour)
    vendorPrimaryHourIdx: index("feedback_hourly_device_stats_vendor_primary_hour_idx").on(
      table.vendorId,
      table.primaryLocationId,
      table.hour,
    ),
    vendorSecondaryHourIdx: index("feedback_hourly_device_stats_vendor_secondary_hour_idx").on(
      table.vendorId,
      table.secondaryLocationId,
      table.hour,
    ),
  }),
);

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
  dailyDeviceStats: many(feedbackDailyDeviceStats),
  hourlyDeviceStats: many(feedbackHourlyDeviceStats),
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
  dailyStatsAsPrimary: many(feedbackDailyDeviceStats, {
    relationName: "primaryLocation",
  }),
  dailyStatsAsSecondary: many(feedbackDailyDeviceStats, {
    relationName: "secondaryLocation",
  }),
  hourlyStatsAsPrimary: many(feedbackHourlyDeviceStats, {
    relationName: "primaryLocationHourly",
  }),
  hourlyStatsAsSecondary: many(feedbackHourlyDeviceStats, {
    relationName: "secondaryLocationHourly",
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
  dailyStats: many(feedbackDailyDeviceStats),
  hourlyStats: many(feedbackHourlyDeviceStats),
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

export const feedbackDailyDeviceStatsRelations = relations(feedbackDailyDeviceStats, ({ one }) => ({
  device: one(devices, {
    fields: [feedbackDailyDeviceStats.deviceId],
    references: [devices.id],
  }),
  primaryLocation: one(locations, {
    fields: [feedbackDailyDeviceStats.primaryLocationId],
    references: [locations.id],
    relationName: "primaryLocation",
  }),
  secondaryLocation: one(locations, {
    fields: [feedbackDailyDeviceStats.secondaryLocationId],
    references: [locations.id],
    relationName: "secondaryLocation",
  }),
  vendor: one(vendors, {
    fields: [feedbackDailyDeviceStats.vendorId],
    references: [vendors.id],
  }),
}));

export const feedbackHourlyDeviceStatsRelations = relations(feedbackHourlyDeviceStats, ({ one }) => ({
  device: one(devices, {
    fields: [feedbackHourlyDeviceStats.deviceId],
    references: [devices.id],
  }),
  primaryLocation: one(locations, {
    fields: [feedbackHourlyDeviceStats.primaryLocationId],
    references: [locations.id],
    relationName: "primaryLocationHourly",
  }),
  secondaryLocation: one(locations, {
    fields: [feedbackHourlyDeviceStats.secondaryLocationId],
    references: [locations.id],
    relationName: "secondaryLocationHourly",
  }),
  vendor: one(vendors, {
    fields: [feedbackHourlyDeviceStats.vendorId],
    references: [vendors.id],
  }),
}));
