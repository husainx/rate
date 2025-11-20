# Vercel Deployment Guide

This guide explains how to deploy your application to Vercel with database migrations and seeding.

## Prerequisites

1. A Vercel account
2. A PostgreSQL database (e.g., Vercel Postgres, Supabase, Neon, or any PostgreSQL provider)
3. Your database connection string

## Step 1: Set Up Environment Variables in Vercel

1. Go to your Vercel project settings
2. Navigate to **Settings** → **Environment Variables**
3. Add the following environment variables:

   - `DATABASE_URL`: Your PostgreSQL connection string
     ```
     postgresql://user:password@host:port/database?sslmode=require
     ```

   - `AUTH_SECRET`: A random secret for NextAuth (generate with `openssl rand -base64 32`)

   - `AUTH_TRUST_HOST`: Set to `true`

   - `NEXTAUTH_URL`: Your production URL (e.g., `https://your-app.vercel.app`)

## Step 2: Configure Build Settings

The project is configured to automatically run migrations after the build completes using the `postbuild` script.

### Option A: Automatic Migrations (Recommended)

The `postbuild` script in `package.json` will automatically run migrations after each build:

```json
"postbuild": "npm run db:migrate:prod"
```

This means:
- ✅ Migrations run automatically on every deployment
- ✅ No manual intervention needed
- ✅ Ensures database schema is always up to date

### Option B: Manual Migrations

If you prefer to run migrations manually:

1. Remove or comment out the `postbuild` script in `package.json`
2. After deployment, run migrations manually using Vercel CLI:
   ```bash
   vercel env pull .env.local
   npm run db:migrate
   ```

## Step 3: Seeding the Database

### Option 1: One-Time Seed via Vercel CLI (Recommended for Production)

After your first deployment:

1. Pull environment variables locally:
   ```bash
   vercel env pull .env.local
   ```

2. Run the production seed script:
   ```bash
   npm run db:seed:prod
   ```

   This script will:
   - Check if the database is already seeded
   - Only seed if tables are empty
   - Create admin user, location types, locations, and devices (minimal data)

### Option 2: Seed via API Endpoint (For Re-seeding)

You can create an API endpoint for seeding (only enable in production when needed):

```typescript
// src/app/api/admin/seed/route.ts
import { NextResponse } from 'next/server';
// ... import seed logic
```

⚠️ **Security Note**: Always protect seed endpoints with authentication and only enable when needed.

### Option 3: Add to Build Script (Not Recommended)

You could add seeding to the build process, but this is **not recommended** because:
- It runs on every deployment
- It can cause conflicts if data already exists
- It's slower and unnecessary for most deployments

## Step 4: Deploy to Vercel

1. **Via Vercel CLI:**
   ```bash
   vercel
   ```

2. **Via GitHub Integration:**
   - Push your code to GitHub
   - Connect your repository to Vercel
   - Vercel will automatically deploy on every push

## Step 5: Verify Deployment

After deployment:

1. Check the build logs in Vercel dashboard to ensure migrations ran successfully
2. Visit your deployed app
3. Try logging in with the seeded admin credentials:
   - Email: `husainhabyb@gmail.com`
   - Password: `admin@123`

## Troubleshooting

### Migrations Not Running

If migrations fail:

1. Check that `DATABASE_URL` is set correctly in Vercel environment variables
2. Verify your database allows connections from Vercel's IP addresses
3. Check build logs for error messages
4. Ensure `drizzle-orm` and `postgres` packages are in `dependencies` (not `devDependencies`)

### Connection Issues

- Ensure your database connection string uses SSL: `?sslmode=require`
- Check that your database provider allows connections from Vercel
- Verify firewall rules if using a self-hosted database

### Seeding Issues

- The production seed script checks if data exists before seeding
- If you need to re-seed, you'll need to manually clear the database first
- Check the seed script logs for specific error messages

## Migration Workflow

### Local Development

1. Make schema changes in `src/lib/db/schema.ts`
2. Generate migration: `npm run db:generate`
3. Review the generated migration in `drizzle/` folder
4. Apply locally: `npm run db:migrate`

For detailed database workflow, see [DATABASE_WORKFLOW.md](./DATABASE_WORKFLOW.md).

### Production Deployment

1. Commit your migration files to git
2. Push to your repository
3. Vercel will:
   - Install dependencies
   - Build the Next.js app
   - Run `postbuild` script (migrations)
   - Deploy the application

## Best Practices

1. **Always test migrations locally** before deploying
2. **Review generated migrations** before committing
3. **Use migrations for schema changes**, not `db:push` in production
4. **Seed only once** or when explicitly needed
5. **Backup your database** before running migrations in production
6. **Monitor build logs** to ensure migrations complete successfully

## Additional Resources

- [Vercel Environment Variables](https://vercel.com/docs/concepts/projects/environment-variables)
- [Drizzle ORM Migrations](https://orm.drizzle.team/docs/migrations)
- [Next.js Deployment](https://nextjs.org/docs/deployment)
