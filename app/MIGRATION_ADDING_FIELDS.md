# Guide: Adding New Fields to Existing Tables

## Overview

Adding new fields to existing tables is a common and safe operation when done correctly. This guide explains the proper workflow and best practices.

## Safe Workflow

### 1. Edit the Schema

Edit `src/lib/db/schema.ts` to add your new field:

```typescript
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  // ... existing fields ...

  // ✅ NEW FIELD - Add here
  phoneNumber: varchar("phone_number", { length: 20 }), // Nullable field
  // OR
  status: varchar("status", { length: 20 }).default("active").notNull(), // With default
});
```

### 2. Generate Migration

```bash
npm run db:generate
```

This will create a new migration file (e.g., `drizzle/0005_*.sql`) with an `ALTER TABLE` statement.

### 3. Review the Generated Migration

Check the generated SQL file to ensure it's correct:

```sql
-- Example: Adding a nullable field
ALTER TABLE "users" ADD COLUMN "phone_number" varchar(20);

-- Example: Adding a field with default value
ALTER TABLE "users" ADD COLUMN "status" varchar(20) DEFAULT 'active' NOT NULL;
```

### 4. Apply the Migration

```bash
npm run db:migrate
```

## Field Type Guidelines

### ✅ Safe: Nullable Fields

Fields that can be `null` are **always safe** to add:

```typescript
// ✅ Safe - nullable field
phoneNumber: varchar("phone_number", { length: 20 }), // No .notNull()
```

**Why it's safe:** Existing rows will have `NULL` for this field, which is valid.

### ✅ Safe: Fields with Default Values

Fields with default values are safe even if `notNull()`:

```typescript
// ✅ Safe - has default value
status: varchar("status", { length: 20 }).default("active").notNull(),
isActive: boolean("is_active").default(true).notNull(),
createdAt: timestamp("created_at").defaultNow(),
```

**Why it's safe:** Existing rows will automatically get the default value.

### ⚠️ Requires Care: NOT NULL Without Default

Fields that are `notNull()` without a default require special handling:

```typescript
// ⚠️ Requires migration strategy
requiredField: varchar("required_field", { length: 100 }).notNull(),
```

**Options:**

1. **Make it nullable first, then update, then make NOT NULL:**
   ```typescript
   // Step 1: Add as nullable
   requiredField: varchar("required_field", { length: 100 }),
   // Generate migration, apply it
   // Step 2: Update existing rows
   // UPDATE users SET required_field = 'default_value' WHERE required_field IS NULL;
   // Step 3: Make it NOT NULL
   requiredField: varchar("required_field", { length: 100 }).notNull(),
   // Generate another migration
   ```

2. **Or use a default value:**
   ```typescript
   // Better: Add with default
   requiredField: varchar("required_field", { length: 100 }).default("default").notNull(),
   ```

## Real Example from This Project

Looking at `drizzle/0001_sour_lightspeed.sql`, here's how `vendor_id` was safely added:

```sql
-- Step 1: Add column as nullable
ALTER TABLE "users" ADD COLUMN "vendor_id" integer;

-- Step 2: Update existing rows with default value
UPDATE "users" SET "vendor_id" = (SELECT "id" FROM "vendors" WHERE "slug" = 'default-vendor' LIMIT 1)
WHERE "vendor_id" IS NULL;

-- Step 3: Make it NOT NULL (for locations table)
ALTER TABLE "locations" ALTER COLUMN "vendor_id" SET NOT NULL;
```

## Common Scenarios

### Scenario 1: Adding Optional Field

```typescript
// Schema change
export const users = pgTable("users", {
  // ... existing fields ...
  bio: text("bio"), // Optional field
});
```

**Generated migration:**
```sql
ALTER TABLE "users" ADD COLUMN "bio" text;
```

**Result:** ✅ Safe - existing rows get `NULL`

### Scenario 2: Adding Field with Default

```typescript
// Schema change
export const users = pgTable("users", {
  // ... existing fields ...
  lastLoginAt: timestamp("last_login_at").defaultNow(),
});
```

**Generated migration:**
```sql
ALTER TABLE "users" ADD COLUMN "last_login_at" timestamp DEFAULT now();
```

**Result:** ✅ Safe - existing rows get `now()` as default

### Scenario 3: Adding Required Field

```typescript
// Schema change - BAD approach
export const users = pgTable("users", {
  // ... existing fields ...
  requiredField: varchar("required_field", { length: 100 }).notNull(), // ❌ No default!
});
```

**Problem:** This will fail on existing rows because they can't have NULL and there's no default.

**Solution:** Use one of these approaches:

**Option A: Add with default**
```typescript
requiredField: varchar("required_field", { length: 100 }).default("default_value").notNull(),
```

**Option B: Two-step migration**
```typescript
// Migration 1: Add as nullable
requiredField: varchar("required_field", { length: 100 }),

// After applying migration, update data:
// UPDATE users SET required_field = 'default_value' WHERE required_field IS NULL;

// Migration 2: Make NOT NULL
requiredField: varchar("required_field", { length: 100 }).notNull(),
```

## Best Practices

1. **Always review generated migrations** before applying
2. **Test migrations locally** before deploying to production
3. **Use nullable fields** when possible for new fields
4. **Use default values** for required fields
5. **Never modify applied migrations** - create new ones instead
6. **Commit migration files** to git

## Troubleshooting

### Error: "column already exists"

This means the field was already added. Check if:
- The migration was already applied
- The field exists in the database but not in your schema

**Solution:** Run `npm run db:fix-migrations` to sync tracking

### Error: "column cannot be null"

This happens when adding a NOT NULL field without a default to a table with existing rows.

**Solution:**
1. Make the field nullable first
2. Update existing rows with values
3. Then make it NOT NULL in a second migration

### Migration tracking issues

If migrations seem out of sync:

```bash
npm run db:fix-migrations
```

## Summary

✅ **Safe to add:**
- Nullable fields
- Fields with default values
- Fields with `.defaultNow()` or `.defaultRandom()`

⚠️ **Requires strategy:**
- NOT NULL fields without defaults (use two-step migration or add default)

❌ **Will fail:**
- NOT NULL fields without defaults on tables with existing data

## Quick Reference

```bash
# 1. Edit schema
vim src/lib/db/schema.ts

# 2. Generate migration
npm run db:generate

# 3. Review migration file
cat drizzle/0005_*.sql

# 4. Apply migration
npm run db:migrate

# 5. Test your application
npm run dev
```
