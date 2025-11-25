# How to Run Seed Script on Vercel

## Option 1: Using Vercel CLI (Recommended) ✅

This is the **safest and recommended** approach for production seeding.

### Step-by-Step Instructions

1. **Install Vercel CLI** (if not already installed):
   ```bash
   npm i -g vercel
   ```

2. **Login to Vercel**:
   ```bash
   vercel login
   ```

3. **Link your project** (if not already linked):
   ```bash
   cd /path/to/your/project
   vercel link
   ```
   Select your project when prompted.

4. **Pull environment variables**:
   ```bash
   vercel env pull .env.local
   ```
   This downloads all environment variables from Vercel to your local `.env.local` file.

   ⚠️ **Note:** This will overwrite your local `.env.local` file! Make a backup if needed.

5. **Run the production seed script**:
   ```bash
   npm run db:seed:prod
   ```

   The script will show which database it's connecting to for safety.

   The script will:
   - ✅ Check if database is already seeded
   - ✅ Only seed if tables are empty (safe to run multiple times)
   - ✅ Create admin user, location types, locations, and devices

6. **Verify the seed**:
   ```bash
   # Check that data was created
   npm run db:studio
   # Or visit your app and try logging in
   ```

### What Gets Seeded

- **Admin User:**
  - Email: `husainhabyb@gmail.com`
  - Password: `admin@123`
  - Role: `admin`

- **Location Types:** Region, Store, Department
- **Locations:** 4 main regions + 20 stores
- **Devices:** 30 devices distributed across locations

### When to Run

- ✅ **First deployment** - After initial database setup
- ✅ **New production environment** - When setting up a new environment
- ✅ **After database reset** - If you need to reset and reseed

### Safety Features

The production seed script (`scripts/seed-production.ts`) includes safety checks:
- Checks if users or location types already exist
- Only runs if database is empty
- Uses `onConflictDoNothing()` to prevent duplicates
- Safe to run multiple times

---

## Option 2: Create a Secure API Endpoint

For cases where you need to seed from the web interface or automate seeding:

### Create the Endpoint

```typescript
// src/app/api/admin/seed/route.ts
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function POST() {
  // 1. Verify authentication
  const session = await getServerSession(authOptions);

  if (!session || session.user?.role !== 'admin') {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }

  // 2. Check if already seeded (optional extra check)
  // ... your check logic

  // 3. Run seed script
  try {
    // Import and run seed logic
    const { exec } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);

    const { stdout, stderr } = await execAsync('npm run db:seed:prod');

    return NextResponse.json({
      success: true,
      message: 'Database seeded successfully',
      output: stdout
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Seeding failed', details: error.message },
      { status: 500 }
    );
  }
}
```

### Better Approach: Direct Seed Logic

Instead of calling the script, import the seed logic directly:

```typescript
// src/app/api/admin/seed/route.ts
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { seedProduction } from '@/scripts/seed-production-logic';

export async function POST() {
  // Verify admin authentication
  const session = await getServerSession(authOptions);

  if (!session || session.user?.role !== 'admin') {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    await seedProduction();
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}
```

### Usage

```bash
# Call the endpoint (after logging in as admin)
curl -X POST https://your-app.vercel.app/api/admin/seed \
  -H "Cookie: next-auth.session-token=YOUR_SESSION_TOKEN"
```

⚠️ **Security Notes:**
- Always require admin authentication
- Consider adding a secret token check
- Disable the endpoint after use
- Monitor for abuse

---

## Option 3: Vercel Deployment Hook (Advanced)

You can use Vercel's deployment hooks to trigger seeding after deployment:

1. **Create a webhook endpoint** that runs the seed
2. **Configure in Vercel Dashboard** → Settings → Git → Deploy Hooks
3. **Call the hook** after deployment

This is more complex and generally not recommended for seeding.

---

## Option 4: One-Time Build Script (Not Recommended)

You could add seeding to `package.json`:

```json
{
  "scripts": {
    "postbuild": "npm run db:migrate:prod && npm run db:seed:prod"
  }
}
```

❌ **Why this is NOT recommended:**
- Runs on EVERY deployment
- Can cause conflicts if data exists
- Slower builds
- Not idempotent (unless your seed script handles it)

---

## Recommended Workflow

### First Deployment

1. Deploy your app to Vercel
2. Wait for deployment to complete
3. Run migrations automatically (via `postbuild` hook)
4. **Manually run seed** using Option 1 (Vercel CLI):
   ```bash
   vercel env pull .env.local
   npm run db:seed:prod
   ```

### Subsequent Deployments

- Migrations run automatically ✅
- Seeding is NOT needed (data already exists) ✅
- Only re-seed if you reset the database

---

## Troubleshooting

### "DATABASE_URL not found"

Make sure you've pulled environment variables:
```bash
vercel env pull .env.local
```

### "Database already seeded"

This is expected! The script checks if data exists and skips seeding. This is a safety feature.

### "Connection refused"

- Check that your database allows connections from your IP
- Verify `DATABASE_URL` is correct
- Ensure database is running and accessible

### "Permission denied"

- Make sure you're logged into Vercel CLI
- Verify you have access to the project
- Check that environment variables are set in Vercel dashboard

---

## Quick Reference

### Method 1: Using Vercel CLI (Overwrites local .env.local)

```bash
# 1. Pull env vars from Vercel (overwrites .env.local)
vercel env pull .env.local

# 2. Run production seed (now uses production DATABASE_URL)
npm run db:seed:prod

# 3. Restore local .env.local if needed
# (You may want to backup first: cp .env.local .env.local.backup)
```

### Method 2: Pass DATABASE_URL Directly (Recommended)

```bash
# Run with production DATABASE_URL without modifying local files
DATABASE_URL="postgresql://user:pass@host:port/db" npm run db:seed:prod
```

### Method 3: Use a Separate Production Config File

```bash
# 1. Pull to a separate file
vercel env pull .env.production

# 2. Load from that file
DATABASE_URL=$(grep DATABASE_URL .env.production | cut -d '=' -f2) npm run db:seed:prod
```

**The script will show which database it's connecting to for safety!**

---

## Summary

✅ **Best Practice:** Use Vercel CLI (Option 1)
- Safe and controlled
- Can be run on-demand
- Easy to verify
- No security concerns

For more details, see:
- [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md)
- [DATABASE_WORKFLOW.md](./DATABASE_WORKFLOW.md)
