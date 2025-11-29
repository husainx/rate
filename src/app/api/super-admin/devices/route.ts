/**
 * This route forwards to Elysia at /api/admin/super-admin/devices
 * See: src/lib/elysia/routes/admin.ts
 */

import { elysiaApp, modifyRequestForElysia } from "@/app/api/[[...slug]]/route";

// Re-export handlers that forward to Elysia
export async function GET(req: Request) {
  // Modify the request to map /api/super-admin/devices to /api/admin/super-admin/devices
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
