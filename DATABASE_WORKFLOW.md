# Database Workflow Guide

This document describes the recommended workflow for managing database migrations and seeding in this project using Drizzle ORM.

## Overview

This project uses:
- **Drizzle ORM** for database operations and schema management
- **PostgreSQL** as the database
- **Drizzle Kit** for migrations and introspection
- **Migration-based workflow** for production deployments

## Prerequisites

Ensure you have a `DATABASE_URL` environment variable set in your `.env.local` or `.env` file:

```bash
DATABASE_URL=postgresql://user:password@host:port/database
```

## Development Workflow

### 1. Making Schema Changes

Edit your schema in `src/lib/db/schema.ts`:

```typescript
export const myNewTable = pgTable("my_new_table", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  // ... more fields
});
```

### 2. Generate Migration Files

After making schema changes, generate a migration:

```bash
npm run db:generate
```

This creates SQL migration files in the `drizzle/` directory.

**Alternative: Push to Database (Development Only)**

For rapid prototyping, you can push schema changes directly without generating migrations:

```bash
npm run db:push
```

⚠️ **Warning**: This bypasses migration history and should only be used in development.

### 3. Run Migrations

Apply pending migrations to your database:

```bash
npm run db:migrate
```

### 4. Seed Development Data

Seed your database with test data:

```bash
npm run db:seed
```

This script:
- Creates an admin user
- Seeds location types, locations, devices
- Generates realistic ratings data for the past 3 months
- Can be run multiple times (uses conflict handling)

## Production Workflow

### 1. Generate and Commit Migrations

```bash
npm run db:generate
git add drizzle/
git commit -m "Add database migration for [feature]"
```

### 2. Deploy Application

When deploying (e.g., to Vercel), migrations run automatically via the `postbuild` script:

```json
"postbuild": "npm run db:migrate:prod"
```

### 3. Seed Production Data (First Deploy Only)

After the first deployment, seed initial data:

```bash
npm run db:seed:prod
```

This production seed script:
- Only runs if the database is empty
- Creates minimal essential data
- Safe to run in production environments

## Available Scripts

### Core Commands

| Command | Description |
|---------|-------------|
| `npm run db:generate` | Generate migration files from schema changes |
| `npm run db:migrate` | Run pending migrations (development) |
| `npm run db:migrate:prod` | Run pending migrations (production) |
| `npm run db:push` | Push schema directly to DB (dev only, no migration files) |
| `npm run db:seed` | Seed development data |
| `npm run db:seed:prod` | Seed production data (safe, checks if empty) |

### Utility Commands

| Command | Description |
|---------|-------------|
| `npm run db:studio` | Open Drizzle Studio (visual database browser) |
| `npm run db:check` | Check for schema drift and issues |
| `npm run db:drop` | Drop all tables (⚠️ destructive) |
| `npm run db:up` | Apply specific migration |

## Migration Best Practices

### 1. Always Generate Migrations for Production

Never use `db:push` in production. Always generate migration files:

```bash
npm run db:generate
```

**Important:** Migration files in the `drizzle/` folder must be committed to git. They should NOT be in `.gitignore`.

### 2. Review Migration Files

Before committing, review the generated SQL in `drizzle/*.sql`:

```sql
CREATE TABLE "new_table" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" varchar(255) NOT NULL
);
```

### 3. Test Migrations Locally

Run migrations on your local database before deploying:

```bash
npm run db:migrate
```

### 4. Handle Data Migrations

For complex data migrations, you can create custom migration scripts:

```typescript
// drizzle/0001_custom_data_migration.sql
UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
```

### 5. Never Modify Applied Migrations

Once a migration is applied (especially in production), never modify it. Create a new migration instead.

### 6. Always Commit Migration Files

The `drizzle/` folder should be tracked in git:
- Migration files are part of your schema history
- They're needed for deployments (e.g., Vercel)
- They should be versioned alongside your code

**Do NOT add `/drizzle` to `.gitignore`**

## Seeding Strategy

### Development Seeds (`scripts/seed.ts`)

- Rich test data for development
- Can be run multiple times
- Includes sample ratings, devices, locations
- Uses `onConflictDoNothing()` for idempotency

### Production Seeds (`scripts/seed-production.ts`)

- Minimal essential data only
- Checks if database is empty before running
- Safe for production deployments
- Creates admin user and basic structure

## Troubleshooting

### Database Tables Don't Exist

If you see "relation does not exist" errors:

```bash
npm run db:migrate
```

### Migration Already Applied Error

Drizzle tracks applied migrations. If you encounter issues:

1. Check `__drizzle_migrations` table in your database
2. Verify migration files exist in `drizzle/` folder
3. Ensure `drizzle.config.ts` points to correct schema and output directory

### Schema Drift

To check for differences between your schema and database:

```bash
npm run db:check
```

### Reset Development Database

If you need to start fresh (⚠️ destroys all data):

```bash
npm run db:drop
npm run db:migrate
npm run db:seed
```

## Environment-Specific Notes

### Local Development

- Use `.env.local` for local database credentials
- Run `db:seed` to populate test data
- Use `db:studio` to browse data visually

### CI/CD Pipelines

- Migrations run automatically on build via `postbuild` hook
- Use `db:seed:prod` for initial production setup
- Ensure `DATABASE_URL` is set in environment variables

### Vercel Deployment

The project is configured to run migrations automatically:
- `postbuild` script executes `db:migrate:prod`
- Migrations run before the application starts
- See `vercel.json` for configuration

## Advanced Topics

### Custom Seed Data

Modify `scripts/seed.ts` to customize seed data for your needs. The file includes utilities like:

```typescript
generatePairingCode() // Random pairing codes
generatePin() // Random PINs
generateRatingScore() // Realistic rating distribution
```

### Using Drizzle Studio

Inspect and modify data visually:

```bash
npm run db:studio
```

Opens a local web interface at `https://local.drizzle.studio`

### Migration Rollbacks

Drizzle doesn't have built-in rollback support. To rollback:

1. Create a new migration that reverses changes
2. Or restore from database backup

## File Structure

```
├── drizzle/                      # Generated migrations (MUST be in git!)
│   ├── 0000_xxx.sql             # Migration SQL files
│   └── meta/                     # Migration metadata
│       ├── _journal.json         # Migration history
│       └── 0000_snapshot.json    # Schema snapshots
├── scripts/
│   ├── migrate.ts                # Migration runner
│   ├── seed.ts                   # Development seed script
│   ├── seed-production.ts        # Production seed script
│   └── seed-utils.ts             # Seed utility functions
├── src/lib/db/
│   ├── index.ts                  # Database connection
│   └── schema.ts                 # Schema definitions
└── drizzle.config.ts             # Drizzle Kit configuration
```

## Resources

- [Drizzle ORM Docs](https://orm.drizzle.team)
- [Drizzle Kit Docs](https://orm.drizzle.team/kit-docs/overview)
- [Migration Guide](https://orm.drizzle.team/docs/migrations)
- [Drizzle Studio](https://orm.drizzle.team/drizzle-studio/overview)
