# Customer Rating Platform – Implementation Guide (Next.js + Drizzle)

This guide explains how to build the multi-location customer rating system using a single Next.js codebase for both kiosk and admin experiences, with Drizzle ORM powering PostgreSQL data access.

## 1. Architecture Overview

- One Next.js (App Router) project serves the kiosk UI, the admin dashboard, and API route handlers.
- Drizzle ORM manages schemas, type-safe queries, and migrations against PostgreSQL.
- Devices (iPads) authenticate via provisioning tokens; admins use Auth.js (NextAuth) with SSO/MFA.
- Redis (optional) handles caching/live metrics; storage services (S3, etc.) hold generated reports.
- Server Actions + React Query keep admin data up-to-date; Server-Sent Events or Pusher provide live feeds.

## 2. Project Setup

```bash
npx create-next-app@latest customer-ratings --typescript --eslint
cd customer-ratings

npm install drizzle-orm drizzle-kit pg postgres zod
npm install next-auth @auth/core @tanstack/react-query
npm install tailwindcss postcss autoprefixer
npx tailwindcss init -p
```

Configure `tsconfig.json` paths for `@/lib`, `@/components`, etc., and add secrets to `.env.local`:

```
DATABASE_URL=postgres://user:pass@host:5432/ratings
AUTH_SECRET=generated
AUTH_TRUST_HOST=true
```

## 3. Drizzle Configuration & Schema

`drizzle.config.ts`

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
```

`src/lib/db/index.ts`

```ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

const client = postgres(process.env.DATABASE_URL!, { prepare: false });
export const db = drizzle(client, { logger: process.env.NODE_ENV === "development" });
```

`src/lib/db/schema.ts`

```ts
import {
  pgTable, serial, integer, varchar, boolean,
  timestamp, uuid, text,
} from "drizzle-orm/pg-core";

export const locations = pgTable("locations", {
  id: serial("id").primaryKey(),
  parentId: integer("parent_id").references(() => locations.id),
  organization: varchar("organization", { length: 120 }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  type: varchar("type", { length: 40 }).notNull(), // region/store/department
  createdAt: timestamp("created_at").defaultNow(),
});

export const devices = pgTable("devices", {
  id: serial("id").primaryKey(),
  locationId: integer("location_id").references(() => locations.id).notNull(),
  label: varchar("label", { length: 80 }).notNull(),
  pairingCode: varchar("pairing_code", { length: 10 }).notNull(),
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
```

Generate/apply migrations:

```bash
npx drizzle-kit generate
npx drizzle-kit push
```

## 4. API Route Handlers (Next.js)

- `app/api/auth/[...nextauth]/route.ts`: configure admin authentication.
- `app/api/devices/route.ts`: admin CRUD + provisioning codes.
- `app/api/devices/pair/route.ts`: exchange QR token + PIN for a device token.
- `app/api/ratings/route.ts`: ingest ratings; GET for admin listing.
- `app/api/locations/route.ts`: manage hierarchical locations.
- `app/api/ratings/stream/route.ts`: SSE feed for live dashboards.

Example rating submission handler:

```ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ratings } from "@/lib/db/schema";
import { z } from "zod";

const payload = z.object({
  deviceToken: z.string().uuid(),
  score: z.number().min(1).max(5),
  comment: z.string().max(1000).optional(),
  customerName: z.string().max(120).optional(),
  contact: z.string().max(160).optional(),
});

export async function POST(req: Request) {
  const parsed = payload.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 422 });

  const device = await db.query.devices.findFirst({
    where: (d, { eq }) => eq(d.token, parsed.data.deviceToken),
  });
  if (!device) return NextResponse.json({ error: "Unknown device" }, { status: 401 });

  await db.insert(ratings).values({
    deviceId: device.id,
    locationId: device.locationId,
    score: parsed.data.score,
    comment: parsed.data.comment,
    customerName: parsed.data.customerName,
    contact: parsed.data.contact,
  });

  return NextResponse.json({ ok: true });
}
```

## 5. Kiosk Front End (iPad Web)

- Route group `app/(kiosk)/...` with minimal chrome, offline-friendly PWA config, and local device token storage.
- Full-screen rating buttons (1–5); if score < 5, prompt for optional name/contact/comment before submitting.
- Use React Query mutations to `POST /api/ratings` and queue offline submissions (IndexedDB/localStorage).
- Provide `/kiosk/setup` to enter pairing code; store returned device token in `localStorage`.
- Support multiple languages & accessibility (large touch targets, ARIA labels).

## 6. Admin Dashboard

- `app/(admin)/dashboard` protected by middleware that checks Auth.js session.
- Modules: Locations tree, Device management, Live feed (SSE), Analytics (TanStack Table + charts), Feedback inbox.
- Use Server Actions for CRUD; React Query for live lists. Cache aggregates in a `daily_metrics` table.
- Add notifications (Slack/webhooks) when low-score rates spike or devices go offline.

## 7. Device Provisioning Workflow (QR + PIN)

1. Admin generates a provisioning bundle for a location that includes:
   - A QR code encoding the location/device stub ID and a short-lived pairing token.
   - A 6–8 digit human-entered PIN (`devices.pairingPin`) that rotates whenever a new QR is generated.
2. Staff scans the QR on `/kiosk/setup`, which pre-fills the hidden token.
3. Staff enters the PIN to confirm physical possession and prevent QR leakage abuse.
4. API validates both the QR token and PIN before issuing a device token that is stored locally.
5. Device sends periodic heartbeats to `/api/devices/heartbeat`; admin UI flags offline devices.

## 8. Reporting & Background Jobs

- Nightly job (Vercel Cron/Next.js queued route) aggregates scores per location/day.
- Store exports (CSV/PDF) in object storage and email via scheduled report configs.
- Provide API/webhook for BI tools or Slack notifications for low scores.

## 9. Rules & Delivery Guidelines

1. **Single Repository**: Keep kiosk, admin, and backend APIs inside the same Next.js project for consistency.
2. **Type Safety**: Every DB access goes through Drizzle models; no raw SQL in UI components.
3. **Security**: Device tokens scoped per location and only issued after QR + PIN pairing; admin endpoints require authenticated roles. Encrypt contact details at rest.
4. **Accessibility**: Kiosk UI must pass WCAG AA touch target sizes and offer multi-language toggles.
5. **Offline Resilience**: Kiosks queue ratings when offline and retry automatically.
6. **Auditability**: Track admin actions (CRUD on locations/devices) with timestamped audit tables/logs.
7. **Data Governance**: Only show customer contact data to authorized users and respect deletion requests (GDPR/CCPA).
8. **Testing**: Add unit tests for schema helpers, integration tests for API endpoints, and smoke tests for kiosk flows before deployment.

## 10. Deployment Checklist

- Set `DATABASE_URL`, `AUTH_SECRET`, Pusher/SSE keys, and any storage credentials in production env.
- Run `npx drizzle-kit push` during CI/CD before `next build`.
- Deploy via Vercel (preferred) or containerized Next.js on your cloud provider.
- Configure Sentry/Datadog for monitoring and enable automated PostgreSQL backups.

Following this playbook yields a unified, full web implementation powered entirely by Next.js and Drizzle, covering kiosk collection, admin oversight, analytics, and reporting.
