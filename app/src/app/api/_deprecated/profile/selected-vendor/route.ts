/**
 * DEPRECATED: This route is now handled by Elysia at /api/profile/selected-vendor
 * See: src/lib/elysia/routes/profile.ts
 * This file forwards to Elysia catch-all route.
 */

import { elysiaApp, modifyRequestForElysia } from "@/app/api/[[...slug]]/route";

// Re-export handlers that forward to Elysia
export async function GET(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}

export async function POST(req: Request) {
  return elysiaApp.handle(modifyRequestForElysia(req));
}
