# Quick Migration & Seeding Reference

A quick reference guide for common database operations.

## Common Commands

```bash
# Generate migration from schema changes
npm run db:generate

# Run migrations (development)
npm run db:migrate

# Run migrations (production)
npm run db:migrate:prod

# Seed development data
npm run db:seed

# Seed production data (safe, checks if empty)
npm run db:seed:prod

# Open Drizzle Studio (visual DB browser)
npm run db:studio

# Push schema directly (dev only, no migrations)
npm run db:push

# Check for schema drift
npm run db:check
```

## Typical Workflows

### Making Schema Changes (Development)

```bash
# 1. Edit schema
vim src/lib/db/schema.ts

# 2. Generate migration
npm run db:generate

# 3. Review migration files
ls -la drizzle/

# 4. Apply migration
npm run db:migrate

# 5. (Optional) Seed test data
npm run db:seed
```

### First Time Setup (Local)

```bash
# 1. Install dependencies
npm install

# 2. Setup .env.local with DATABASE_URL
cp .env.example .env.local

# 3. Run migrations
npm run db:migrate

# 4. Seed development data
npm run db:seed

# 5. Start dev server
npm run dev
```

### Production Deployment

```bash
# 1. Generate and commit migrations
npm run db:generate
git add drizzle/
git commit -m "Add migration"

# 2. Push to production
git push origin main

# 3. (Automatic) Migrations run via postbuild hook

# 4. (First deploy only) Seed production data
npm run db:seed:prod
```

## Migration Files

### Location

All migrations are stored in: `drizzle/`

```
drizzle/
├── 0000_fantastic_black_queen.sql
├── 0001_next_migration.sql
└── meta/
    ├── _journal.json
    ├── 0000_snapshot.json
    └── 0001_snapshot.json
```

### Naming Convention

Drizzle auto-generates names like: `0000_adjective_character_name.sql`

### Never Modify Applied Migrations

Once a migration is applied (especially in production), never modify it. Create a new migration instead.

## Seed Scripts

### Development (`scripts/seed.ts`)

- Rich test data for development
- Can be run multiple times safely
- Creates:
  - Admin user
  - Location types (Region, Store, Department)
  - 4 main locations
  - 20 sub-locations
  - 30 devices
  - ~630 ratings (past 3 months)

### Production (`scripts/seed-production.ts`)

- Minimal essential data only
- Checks if DB is empty before running
- Creates:
  - Admin user
  - Location types
  - 4 main locations
  - 20 sub-locations
  - 30 devices
  - No ratings (production will collect real data)

## Troubleshooting

### "relation does not exist"

Run migrations:
```bash
npm run db:migrate
```

### "DATABASE_URL not set"

Check your `.env.local` or `.env` file:
```bash
echo $DATABASE_URL
```

### Schema drift detected

Generate a new migration:
```bash
npm run db:generate
npm run db:migrate
```

### Need to reset local DB

```bash
npm run db:drop     # Destroys all tables
npm run db:migrate  # Recreate schema
npm run db:seed     # Add test data
```

## Environment Variables

Required in `.env.local`:

```env
DATABASE_URL=postgresql://user:password@host:port/database
AUTH_SECRET=your-secret-here
AUTH_TRUST_HOST=true
NEXTAUTH_URL=http://localhost:3000
```

## Additional Resources

- [DATABASE_WORKFLOW.md](./DATABASE_WORKFLOW.md) - Comprehensive workflow guide
- [SETUP_LOCAL_DB.md](./SETUP_LOCAL_DB.md) - Local PostgreSQL setup
- [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md) - Production deployment
- [Drizzle ORM Docs](https://orm.drizzle.team)
