/**
 * This route forwards to Elysia at /api/admin/super-admin/locations
 * See: src/lib/elysia/routes/admin.ts
 */

import { elysiaApp, modifyRequestForElysia, createRequestWithBody } from "@/app/api/[[...slug]]/route";

// Re-export handlers that forward to Elysia
export async function GET(req: Request) {
  // Modify the request to map /api/super-admin/locations to /api/admin/super-admin/locations
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/super-admin/", "/admin/super-admin/");
  const modifiedReq = createRequestWithBody(url, req);
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export const runtime = "nodejs";
export const maxDuration = 20;
