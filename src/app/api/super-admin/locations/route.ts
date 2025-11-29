/**
 * This route forwards to Elysia at /api/admin/super-admin/locations
 * See: src/lib/elysia/routes/admin.ts
 */

import { elysiaApp, modifyRequestForElysia } from "@/app/api/[[...slug]]/route";

// Re-export handlers that forward to Elysia
export async function GET(req: Request) {
  // Modify the request to map /api/super-admin/locations to /api/admin/super-admin/locations
  const url = new URL(req.url);
  url.pathname = url.pathname.replace("/super-admin/", "/admin/super-admin/");
  const modifiedReq = new Request(url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    // @ts-ignore
    signal: req.signal,
    // @ts-ignore
    redirect: req.redirect,
  });
  return elysiaApp.handle(modifyRequestForElysia(modifiedReq));
}

export const runtime = "nodejs";
export const maxDuration = 20;

