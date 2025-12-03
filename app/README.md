# Customer Rating Platform

A multi-location customer rating system built with Next.js 16, Drizzle ORM, and PostgreSQL. Supports kiosk mode for iPads and an admin dashboard for managing devices, locations, and viewing ratings.

## Features

- **Kiosk Mode**: Full-screen rating interface for iPads with offline support
- **QR + PIN Provisioning**: Secure device pairing with QR code scanning and PIN entry
- **Admin Dashboard**: Manage devices, locations, and view ratings analytics
- **Real-time Updates**: Server-Sent Events for live rating feeds
- **Offline Resilience**: Queues ratings when offline and retries automatically
- **Type-Safe**: Full TypeScript with Drizzle ORM for database queries

## Prerequisites

- Node.js 20.9 or later
- PostgreSQL database
- npm or yarn

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.local.example` to `.env.local` and fill in your values:
   ```bash
   cp .env.local.example .env.local
   ```

   Required variables:
   - `DATABASE_URL`: PostgreSQL connection string
   - `AUTH_SECRET`: Secret key for NextAuth (generate with `openssl rand -base64 32`)
   - `AUTH_TRUST_HOST`: Set to `true`
   - `NEXTAUTH_URL`: Your app URL (e.g., `http://localhost:3000`)

3. **Set up the database:**

   Run migrations to create the database schema:
   ```bash
   npm run db:migrate
   ```

   Seed with development data (optional):
   ```bash
   npm run db:seed
   ```

   See [SETUP_LOCAL_DB.md](./SETUP_LOCAL_DB.md) for detailed database setup instructions.

4. **Run the development server:**
   ```bash
   npm run dev
   ```

5. **Open your browser:**
   - Kiosk mode: http://localhost:3000/kiosk
   - Admin dashboard: http://localhost:3000/cp/analytics (default path, configurable via `ADMIN_BASE_PATH`)

## Project Structure

```
src/
├── app/
│   ├── (admin)/          # Admin dashboard routes
│   │   └── admin/
│   ├── (kiosk)/          # Kiosk routes
│   │   └── kiosk/
│   ├── api/              # API routes
│   │   ├── auth/         # NextAuth handlers
│   │   ├── devices/      # Device management
│   │   ├── locations/    # Location management
│   │   └── ratings/      # Rating submission & retrieval
│   └── page.tsx          # Home page
├── lib/
│   ├── auth.ts           # NextAuth configuration
│   ├── db/
│   │   ├── index.ts      # Database connection
│   │   └── schema.ts     # Drizzle schema definitions
│   └── utils.ts          # Utility functions
└── middleware.ts         # Route protection middleware
```

## Device Provisioning Workflow

1. Admin creates a device in the admin dashboard
2. Admin generates a QR code + PIN for the device
3. Staff scans QR code on iPad at `/kiosk/setup`
4. Staff enters the 6-digit PIN
5. Device receives a permanent token stored in localStorage
6. Device can now submit ratings

## Database Schema

- **locations**: Hierarchical location structure (region/store/department)
- **devices**: Kiosk devices with pairing credentials
- **ratings**: Customer ratings with scores, comments, and contact info

## Development

### Database Commands

- **Generate migrations**: `npm run db:generate` - Create migration files from schema changes
- **Run migrations**: `npm run db:migrate` - Apply pending migrations
- **Seed data**: `npm run db:seed` - Populate database with test data
- **Database studio**: `npm run db:studio` - Visual database browser
- **Quick prototyping**: `npm run db:push` - Push schema directly (dev only)

For comprehensive database workflow documentation, see [DATABASE_WORKFLOW.md](./DATABASE_WORKFLOW.md).

## Deployment

### Production Deployment

1. **Set environment variables** in your hosting platform:
   - `DATABASE_URL`
   - `AUTH_SECRET`
   - `NEXTAUTH_URL`

2. **Push your code** with migrations:
   ```bash
   git push origin main
   ```

3. **Migrations run automatically** via the `postbuild` hook during deployment

4. **Seed production data** (first deploy only):
   ```bash
   npm run db:seed:prod
   ```

For Vercel-specific deployment instructions, see [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md).

## Authentication

Currently uses NextAuth with placeholder credentials provider. Configure your preferred authentication provider in `src/lib/auth.ts` (e.g., Google OAuth, email/password, etc.).

## License

MIT
