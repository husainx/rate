# Running Migrations on Vercel Production

## Quick Fix: Run Migrations Manually

### Step 1: Install Vercel CLI (if not already installed)
```bash
npm i -g vercel
```

### Step 2: Login to Vercel
```bash
vercel login
```

### Step 3: Pull Production Environment Variables
```bash
cd /Users/boris/Documents/Dev/rate
vercel env pull .env.local
```

This will download your production `DATABASE_URL` and other environment variables.

### Step 4: Run Migrations
```bash
npm run db:migrate:prod
```

This will apply all pending migrations (including `0001_remarkable_owl.sql` which creates the `emoji_collections` table).

### Step 5: Verify
Check the output to ensure migrations completed successfully. You should see:
```
✅ Migrations completed successfully!
```

---

## Option 2: Trigger Redeploy (Automatic Migration)

If you prefer to let the `postbuild` script handle it:

1. **Make a small change** (like adding a comment) and commit:
   ```bash
   git commit --allow-empty -m "Trigger redeploy to run migrations"
   git push origin main
   ```

2. **Or redeploy from Vercel Dashboard:**
   - Go to your Vercel project
   - Click "Redeploy" on the latest deployment
   - Migrations will run automatically via the `postbuild` script

---

## Option 3: Check Migration Status

To see which migrations have been applied:

```bash
# Pull production env
vercel env pull .env.local

# Check migration status (you can add this to package.json)
# Or connect to your database and check:
# SELECT * FROM "__drizzle_migrations";
```

---

## Troubleshooting

### If migrations fail:

1. **Check DATABASE_URL is set correctly:**
   ```bash
   vercel env ls
   ```

2. **Verify database connection:**
   ```bash
   vercel env pull .env.local
   npm run db:studio  # Should connect to production DB
   ```

3. **Check build logs in Vercel Dashboard:**
   - Go to your project → Deployments
   - Click on the latest deployment
   - Check the "Build Logs" for migration output

### If table already exists error:

The migration script handles "already exists" errors gracefully, but if you see issues:
- The table might have been partially created
- You can manually check: `SELECT * FROM "emoji_collections" LIMIT 1;`

---

## Expected Migration Files

Your project should have these migrations:
- `0000_chunky_the_spike.sql` - Initial schema
- `0001_remarkable_owl.sql` - Creates `emoji_collections` and `emoji_items` tables
- `0002_loving_doctor_doom.sql` - Any additional changes

All should be committed to git and available in Vercel deployments.
